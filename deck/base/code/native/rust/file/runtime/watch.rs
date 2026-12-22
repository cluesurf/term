// Filesystem watching for the rust target, over the `notify` crate -- the ecosystem-standard watcher, which uses
// FSEvents on macOS, inotify on Linux and ReadDirectoryChangesW on Windows rather than polling.
//
// The API is PULL, not callback: `watch_open` starts the watcher, `watch_next` awaits the next change, and
// `watch_close` stops it. That is the one shape all four backends can hold (node's fs.watch async iterator, this,
// Swift's DispatchSource, the JVM's WatchService), so the Term API above it is the same everywhere. A callback
// shape is not: it would need a `task` value crossing into a platform thread on three of the four.
//
// `watch_next` polls the channel non-blockingly (`try_recv`) on Term's own loop rather than pinning a blocking
// `recv()` onto the 4-thread `__term_pool` (which deadlocked all async I/O when 4+ watchers were open concurrently).
// On unix, the notify callback rings `crate::__term_ring()` and `WatchNext` waits via `crate::__term_wait_ring()`,
// waking immediately with zero idle wakeups; off unix it uses exponential backoff up to 8 ms via `crate::__TERM_WAKE`.
//
// Reached only through the public file/watch API.
mod watch_file {
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::mpsc::{channel, Receiver};
    use std::sync::{Arc, Mutex};

    #[derive(Clone)]
    pub struct RawWatchEvent {
        pub kind: String,
        pub path: String,
    }

    pub fn event_kind(raw: RawWatchEvent) -> String { raw.kind }
    pub fn event_path(raw: RawWatchEvent) -> String { raw.path }

    // the longest the loop waits between two looks for a filesystem event off unix, in microseconds
    #[cfg(not(unix))]
    const QUIET_MOST: u64 = 8000;

    #[cfg(unix)]
    fn ring() {
        crate::__term_ring();
    }

    #[cfg(not(unix))]
    fn ring() {}

    // the running watcher: the notify handle is held only to keep it alive (dropping it stops the watch and drops the
    // sender, so a waiting `watch_next` answers), and the receiver is where changes arrive
    pub struct WatchState {
        pub keep: Mutex<Option<notify::RecommendedWatcher>>,
        pub take: Mutex<Receiver<RawWatchEvent>>,
        // Closing the channel is not enough. `recv` drains what is already BUFFERED before it answers an error, so a
        // change that landed just before `watch_close` is still delivered afterwards, and a caller looping until
        // the empty event gets one more change than the watcher was open for. This flag is the actual close.
        pub shut: AtomicBool,
        // what the host refused when the watch was opened (refusal.rs), the empty code name when it opened: file/watch
        // raises it (term-self-host-001-1519)
        pub refusal: Vec<String>,
    }

    // runtime-include: refusal.rs

    // a notify error as a refusal of the `watch` step: an io error by its code, a path notify found missing as ENOENT
    fn notify_refused(failure: notify::Error) -> Vec<String> {
        let text = failure.to_string();

        match failure.kind {
            notify::ErrorKind::Io(failure) => refused(&failure, "watch"),
            notify::ErrorKind::PathNotFound => vec!["ENOENT".to_string(), "watch".to_string(), text],
            _ => vec!["?".to_string(), "watch".to_string(), text],
        }
    }

    pub type Watcher = Arc<WatchState>;

    fn name(kind: &notify::EventKind) -> &'static str {
        match kind {
            notify::EventKind::Create(_) => "create",
            notify::EventKind::Remove(_) => "remove",
            notify::EventKind::Modify(_) => "change",
            _ => "other",
        }
    }

    fn empty() -> RawWatchEvent {
        RawWatchEvent {
            kind: String::new(),
            path: String::new(),
        }
    }

    // A path is refused where node's fs.watch refuses it: node opens the path to read first (libuv's open(2) on darwin,
    // inotify's read check on Linux), so a missing path is ENOENT, one under a file ENOTDIR and one the run may not read
    // EACCES, though FSEvents would watch the last. The open is that same check, closed at once
    pub async fn watch_open(path: String, deep: bool) -> Watcher {
        use notify::Watcher as _;

        let (send, take) = channel();

        if let Err(failure) = std::fs::File::open(&path) {
            return Arc::new(WatchState {
                keep: Mutex::new(None),
                take: Mutex::new(take),
                shut: AtomicBool::new(true),
                refusal: refused(&failure, "watch"),
            });
        }

        #[cfg(unix)]
        {
            crate::__term_ring_made();
        }

        let mut refusal = carried();
        let watcher = notify::recommended_watcher(
            move |event: notify::Result<notify::Event>| {
                let event = match event {
                    Ok(event) => event,
                    Err(_) => return,
                };

                let mut sent = false;
                for at in event.paths {
                    if send
                        .send(RawWatchEvent {
                            kind: name(&event.kind).to_string(),
                            path: at.to_string_lossy().to_string(),
                        })
                        .is_ok()
                    {
                        sent = true;
                    }
                }
                if sent {
                    ring();
                }
            },
        );

        let keep = match watcher {
            Ok(mut watcher) => {
                let mode = if deep {
                    notify::RecursiveMode::Recursive
                } else {
                    notify::RecursiveMode::NonRecursive
                };
                match watcher.watch(std::path::Path::new(&path), mode) {
                    Ok(_) => Some(watcher),
                    Err(failure) => {
                        refusal = notify_refused(failure);
                        None
                    }
                }
            }
            Err(failure) => {
                refusal = notify_refused(failure);
                None
            }
        };
        let shut = keep.is_none();

        Arc::new(WatchState {
            keep: Mutex::new(keep),
            take: Mutex::new(take),
            shut: AtomicBool::new(shut),
            refusal,
        })
    }

    pub fn watch_refusal(watcher: Watcher) -> Vec<String> {
        watcher.refusal.clone()
    }

    struct WatchNext {
        watcher: Watcher,
        tries: u32,
    }

    impl std::future::Future for WatchNext {
        type Output = RawWatchEvent;

        fn poll(
            self: std::pin::Pin<&mut Self>,
            cx: &mut std::task::Context<'_>,
        ) -> std::task::Poll<RawWatchEvent> {
            let this = self.get_mut();
            if this.watcher.shut.load(Ordering::SeqCst) {
                crate::__term_progressed();
                return std::task::Poll::Ready(empty());
            }

            let received = match this.watcher.take.lock() {
                Ok(take) => take.try_recv(),
                Err(_) => {
                    crate::__term_progressed();
                    return std::task::Poll::Ready(empty());
                }
            };

            match received {
                Ok(event) => {
                    crate::__term_progressed();
                    if this.watcher.shut.load(Ordering::SeqCst) {
                        std::task::Poll::Ready(empty())
                    } else {
                        std::task::Poll::Ready(event)
                    }
                }
                Err(std::sync::mpsc::TryRecvError::Disconnected) => {
                    crate::__term_progressed();
                    std::task::Poll::Ready(empty())
                }
                Err(std::sync::mpsc::TryRecvError::Empty) => {
                    #[cfg(unix)]
                    {
                        let _ = &mut this.tries;
                        crate::__term_wait_ring();
                    }
                    #[cfg(not(unix))]
                    {
                        // the first look again on the next round, then 50 us doubling up to QUIET_MOST
                        let quiet = if this.tries == 0 {
                            0
                        } else {
                            (50u64 << (this.tries - 1).min(16)).min(QUIET_MOST)
                        };
                        this.tries = this.tries.saturating_add(1);
                        let at = std::time::Instant::now() + std::time::Duration::from_micros(quiet);
                        crate::__TERM_WAKE.with(|wake| {
                            wake.set(Some(wake.get().map_or(at, |soonest| soonest.min(at))))
                        });
                    }
                    cx.waker().wake_by_ref();
                    std::task::Poll::Pending
                }
            }
        }
    }

    // the next change. A closed watcher answers with the empty event rather than blocking forever, so a caller
    // that loops on `watch_next` terminates after `watch_close`.
    pub async fn watch_next(watcher: Watcher) -> RawWatchEvent {
        if watcher.shut.load(Ordering::SeqCst) {
            return empty();
        }
        WatchNext { watcher, tries: 0 }.await
    }

    pub async fn watch_close(watcher: Watcher) {
        watcher.shut.store(true, Ordering::SeqCst);

        if let Ok(mut keep) = watcher.keep.lock() {
            *keep = None;
        }
        ring();
    }
}
