// Worker runtime for rust (ruling 1747): a worker is a std::thread of its own, started for an entry the program marked
// `worker` and found by name through the compiler's `__term_worker_run` (compile/worker-dispatch.tree), which runs it
// with a raise caught and answers the form of what it raised. The thread shares nothing with its starter: its inbox
// and its outbox are two mpsc channels of text, and the program's thread-local state (the executor, every module's
// state) is the worker thread's own.
//
// The starter's handle is a SeedWorker, an Rc'd record on the starter's thread. A `receive` and a `join` block, so
// each is HANDED BACK (`__term_hand_back`, note/project/term/decision/001-native-work-hands-back-to-the-loop.md): the
// wait runs on the runtime's pool and the program's loop runs everything else meanwhile. The worker's own reads block
// its own thread, as a worker entry is synchronous. Ending the worker sends a marker after every message sent before
// it, and a starter that drops its handle closes the inbox too. The worker's outbox closes when its entry returns,
// after its last message, so the starter reads every message before it reads the end. A thread shares its process's
// heap, so a worker has no memory limit of its own. Reached only through the public worker
// API.
mod termworker {
    use std::cell::RefCell;
    use std::rc::Rc;
    use std::sync::{mpsc, Arc, Mutex};

    enum Inbox {
        Said(String),
        Closed,
    }

    struct Held {
        inbox: mpsc::Sender<Inbox>,
        outbox: Arc<Mutex<mpsc::Receiver<String>>>,
        taken: RefCell<Option<String>>,
        thread: RefCell<Option<std::thread::JoinHandle<String>>>,
        outcome: RefCell<Option<String>>,
    }

    #[derive(Clone)]
    pub struct SeedWorker(Rc<Held>);

    // the worker thread's own end of both channels
    struct Own {
        inbox: mpsc::Receiver<Inbox>,
        outbox: mpsc::Sender<String>,
        taken: Option<String>,
        closed: bool,
    }

    thread_local! {
        static OWN: RefCell<Option<Own>> = const { RefCell::new(None) };
    }

    pub fn start(entry: String) -> SeedWorker {
        let (inbox, inbox_read) = mpsc::channel::<Inbox>();
        let (outbox_write, outbox) = mpsc::channel::<String>();
        let thread = std::thread::Builder::new()
            .name(format!("term-worker {}", entry))
            .stack_size(8 * 1024 * 1024)
            .spawn(move || {
                OWN.with(|own| {
                    *own.borrow_mut() = Some(Own { inbox: inbox_read, outbox: outbox_write, taken: None, closed: false })
                });
                let form = crate::__term_worker_run(&entry);
                // the outbox closes here, after the entry's last message
                OWN.with(|own| *own.borrow_mut() = None);
                form
            })
            .expect("defect: a worker thread could not be started");
        SeedWorker(Rc::new(Held {
            inbox,
            outbox: Arc::new(Mutex::new(outbox)),
            taken: RefCell::new(None),
            thread: RefCell::new(Some(thread)),
            outcome: RefCell::new(None),
        }))
    }

    pub fn post(target: SeedWorker, message: String) {
        let _ = target.0.inbox.send(Inbox::Said(message));
    }

    pub fn close(target: SeedWorker) {
        let _ = target.0.inbox.send(Inbox::Closed);
    }

    // true once the worker sent a message, false once it ended with none left
    pub async fn take(source: SeedWorker) -> bool {
        let outbox = source.0.outbox.clone();
        let got = crate::__term_hand_back(move || outbox.lock().ok().and_then(|read| read.recv().ok())).await;
        match got {
            Some(text) => {
                *source.0.taken.borrow_mut() = Some(text);
                true
            }
            None => false,
        }
    }

    pub fn taken(source: SeedWorker) -> String {
        source.0.taken.borrow_mut().take().unwrap_or_default()
    }

    // the worker's outcome once its thread has ended: empty, or the form of what it raised
    pub async fn join(source: SeedWorker) -> String {
        let known = source.0.outcome.borrow().clone();
        if let Some(form) = known {
            return form;
        }
        let thread = source.0.thread.borrow_mut().take();
        let form = match thread {
            Some(running) => crate::__term_hand_back(move || running.join().unwrap_or_else(|_| "defect".to_string())).await,
            None => String::new(),
        };
        *source.0.outcome.borrow_mut() = Some(form.clone());
        form
    }

    // inside a worker: wait for the next message, true when there is one, false once the inbox closed or outside one
    pub fn own_take() -> bool {
        OWN.with(|own| {
            let mut own = own.borrow_mut();
            let Some(own) = own.as_mut() else { return false };
            if own.closed {
                return false;
            }
            match own.inbox.recv() {
                Ok(Inbox::Said(text)) => {
                    own.taken = Some(text);
                    true
                }
                _ => {
                    own.closed = true;
                    false
                }
            }
        })
    }

    pub fn own_taken() -> String {
        OWN.with(|own| own.borrow_mut().as_mut().and_then(|own| own.taken.take()).unwrap_or_default())
    }

    pub fn own_post(message: String) {
        OWN.with(|own| {
            if let Some(own) = own.borrow().as_ref() {
                let _ = own.outbox.send(message);
            }
        })
    }
}
