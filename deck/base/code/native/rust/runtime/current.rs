// Current-process runtime. Each of these is an iterator chain or a Result unwrap in Rust, neither of which the seed
// source can express, so they are reduced here to plain values. Reached only through the public process API.
mod current {
    pub fn id() -> i64 {
        std::process::id() as i64
    }

    // the seed list representation: a reference-counted mutable vec
    pub fn arguments() -> std::rc::Rc<std::cell::RefCell<Vec<String>>> {
        // the program's own arguments, as on every backend: the first is the program
        std::rc::Rc::new(std::cell::RefCell::new(std::env::args().skip(1).collect()))
    }

    pub fn directory() -> String {
        std::env::current_dir()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default()
    }

    pub fn executable() -> String {
        std::env::current_exe()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default()
    }

    // the executable with every link followed, the empty text when either step is refused
    pub fn program_file() -> String {
        std::env::current_exe()
            .and_then(std::fs::canonicalize)
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default()
    }

    pub fn exit(code: i64) -> ! {
        std::process::exit(code as i32)
    }

    // the handler is an Rc closure, so not Send by construction. The emitted program is single threaded, and the table
    // keeps the closure alive until it is unlistened, so asserting Send/Sync on the table is sound here.
    struct Trampoline(std::rc::Rc<dyn Fn()>);
    unsafe impl Send for Trampoline {}
    unsafe impl Sync for Trampoline {}

    // every handler listening, as (its number, the signal, the handler), in the order they began, as node's
    // process.on keeps them; and the last number given
    static HANDLERS: std::sync::Mutex<Vec<(i64, i32, Trampoline)>> = std::sync::Mutex::new(Vec::new());
    static LAST: std::sync::atomic::AtomicI64 = std::sync::atomic::AtomicI64::new(0);

    // signal(2) through extern "C", as signals.rs does, so it builds with a bare rustc and no crate
    #[cfg(unix)]
    extern "C" {
        fn signal(signum: i32, handler: usize) -> usize;
    }

    // the signals that came and are not yet handed to their handlers, one bit per signal number (item 1795)
    static PENDING: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);

    // the signal handler only records the signal: it runs on whatever thread the signal lands on (the main thread,
    // blocked in join while the entry runs on its own), where no Term code may run and the per-thread tables (the
    // children of process/child) are empty. The entry thread's watcher below runs the handlers
    #[cfg(unix)]
    extern "C" fn notice(signum: i32) {
        if (0..32).contains(&signum) {
            PENDING.fetch_or(1u32 << signum, std::sync::atomic::Ordering::SeqCst);
        }
    }

    // every handler of each signal recorded since the last look, in the order they began, called after the table is
    // let go, so a handler may listen or unlisten
    fn dispatch() {
        let bits = PENDING.swap(0, std::sync::atomic::Ordering::SeqCst);
        if bits == 0 {
            return;
        }
        for signum in [1i32, 2, 15] {
            if bits & (1u32 << signum) == 0 {
                continue;
            }
            let called: Vec<std::rc::Rc<dyn Fn()>> = match HANDLERS.lock() {
                Ok(table) => table
                    .iter()
                    .filter(|(_, known, _)| *known == signum)
                    .map(|(_, _, trampoline)| trampoline.0.clone())
                    .collect(),
                Err(_) => continue,
            };
            for handler in called {
                handler();
            }
        }
    }

    // whether this thread runs a watcher now
    thread_local! { static WATCHING: std::cell::Cell<bool> = const { std::cell::Cell::new(false) }; }

    // the watcher: queued work of the entry thread's executor, looking for a recorded signal every 5 ms while any
    // handler listens. It ends once none does, and with the entry, as all queued work does
    async fn watch() {
        loop {
            dispatch();
            let any = HANDLERS.lock().map(|table| !table.is_empty()).unwrap_or(false);
            if !any {
                WATCHING.with(|watching| watching.set(false));
                return;
            }
            crate::__term_sleep(5).await;
        }
    }

    // `signal` is one of "terminate", "interrupt", "hangup", and the answer the number `unlisten` takes. Anything else
    // is ignored and answers 0
    pub fn listen(signal: String, handler: std::rc::Rc<dyn Fn()>) -> i64 {
        // the numbers are the same on macOS and Linux: SIGHUP 1, SIGINT 2, SIGTERM 15
        let number: i32 = match signal.as_str() {
            "terminate" => 15,
            "interrupt" => 2,
            "hangup" => 1,
            _ => return 0,
        };
        let id = LAST.fetch_add(1, std::sync::atomic::Ordering::SeqCst) + 1;

        if let Ok(mut table) = HANDLERS.lock() {
            table.push((id, number, Trampoline(handler)));
        }
        #[cfg(unix)]
        {
            unsafe {
                self::signal(number, notice as usize);
            }
        }
        if !WATCHING.with(|watching| watching.replace(true)) {
            crate::__term_spawn(watch());
        }
        id
    }

    // end the handler `listen` answered `id` for. Once no handler listens for its signal, the signal's default comes
    // back (SIG_DFL), so it ends the process as before anything listened, as node's does
    pub fn unlisten(id: i64) {
        let mut left: Option<(i32, bool)> = None;

        if let Ok(mut table) = HANDLERS.lock() {
            if let Some(at) = table.iter().position(|(known, _, _)| *known == id) {
                let (_, number, _) = table.remove(at);
                let still = table.iter().any(|(_, other, _)| *other == number);
                left = Some((number, still));
            }
        }
        #[cfg(unix)]
        {
            if let Some((number, false)) = left {
                unsafe {
                    self::signal(number, 0);
                }
            }
        }
        #[cfg(not(unix))]
        {
            let _ = left;
        }
    }

    // how many handlers listen for `signal` now ("terminate", "interrupt" or "hangup"), 0 for any other name
    pub fn listening(signal: String) -> i64 {
        let number: i32 = match signal.as_str() {
            "terminate" => 15,
            "interrupt" => 2,
            "hangup" => 1,
            _ => return 0,
        };
        match HANDLERS.lock() {
            Ok(table) => table.iter().filter(|(_, other, _)| *other == number).count() as i64,
            Err(_) => 0,
        }
    }
}
