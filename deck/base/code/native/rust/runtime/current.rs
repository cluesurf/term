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

    fn plain_path(path: std::path::PathBuf) -> String {
        let text = path.to_string_lossy().to_string();
        #[cfg(windows)]
        {
            if let Some(rest) = text.strip_prefix(r"\\?\UNC\") {
                return format!(r"\\{}", rest);
            }
            if let Some(rest) = text.strip_prefix(r"\\?\") {
                return rest.replace('\\', "/");
            }
            return text.replace('\\', "/");
        }
        #[cfg(not(windows))]
        text
    }

    pub fn directory() -> String {
        std::env::current_dir()
            .map(plain_path)
            .unwrap_or_default()
    }

    pub fn executable() -> String {
        std::env::current_exe()
            .map(plain_path)
            .unwrap_or_default()
    }

    // the executable with every link followed, the empty text when either step is refused
    pub fn program_file() -> String {
        std::env::current_exe()
            .and_then(std::fs::canonicalize)
            .map(plain_path)
            .unwrap_or_default()
    }

    // the exit handlers run first, as node's `exit` event runs before the process ends. Called from one of them, the
    // process ends at once with this code, the handlers after it not run (node's `process.exit` inside an `exit`
    // listener), through _exit, since a second exit(3) from inside the first one's atexit handlers is undefined
    pub fn exit(code: i64) -> ! {
        if ENDING.load(std::sync::atomic::Ordering::SeqCst) {
            let _ = std::io::Write::flush(&mut std::io::stdout());
            let _ = std::io::Write::flush(&mut std::io::stderr());
            #[cfg(unix)]
            {
                extern "C" {
                    fn _exit(code: i32) -> !;
                }
                unsafe { _exit(code as i32) }
            }
        }
        run_exits();
        std::process::exit(code as i32)
    }

    // the handlers of the process's normal end (`listen` of "exit"), as (its number, the handler), in the order they
    // began. Held per-thread inside ExitTable (whose Drop runs them on thread exit) so Rc closures never cross threads
    // and never depend on drop order against a separate guard TLS
    struct ExitTable(std::cell::RefCell<Vec<(i64, std::rc::Rc<dyn Fn()>)>>);

    impl Drop for ExitTable {
        fn drop(&mut self) {
            if ENDED.load(std::sync::atomic::Ordering::SeqCst) {
                return;
            }
            let called: Vec<std::rc::Rc<dyn Fn()>> = self
                .0
                .get_mut()
                .iter()
                .map(|(_, handler)| handler.clone())
                .collect();
            if !called.is_empty() {
                run_exit_list(called);
            }
        }
    }

    thread_local! {
        static EXITS: ExitTable = const { ExitTable(std::cell::RefCell::new(Vec::new())) };
    }
    // whether the exit handlers have run (they run once), whether they are running now, and whether the C library's
    // exit hook is registered
    static ENDED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
    static ENDING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
    static END_HOOKED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

    // every exit handler, in the order they began, once, each called after the table is let go. A panic in one is
    // caught: the handlers may run while the thread's locals are dropped, where a panic would abort the process
    fn run_exit_list(called: Vec<std::rc::Rc<dyn Fn()>>) {
        if ENDED.swap(true, std::sync::atomic::Ordering::SeqCst) {
            return;
        }
        ENDING.store(true, std::sync::atomic::Ordering::SeqCst);
        for handler in called {
            let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| handler()));
        }
        ENDING.store(false, std::sync::atomic::Ordering::SeqCst);
    }

    fn run_exits() {
        if ENDED.load(std::sync::atomic::Ordering::SeqCst) {
            return;
        }
        let called: Vec<std::rc::Rc<dyn Fn()>> = EXITS
            .try_with(|table| {
                table
                    .0
                    .borrow()
                    .iter()
                    .map(|(_, handler)| handler.clone())
                    .collect()
            })
            .unwrap_or_default();
        run_exit_list(called);
    }

    // The handlers run on the thread that listened, the entry's: the program's module values live in its thread
    // locals, so the main thread (which only joins it and prints the answer) would see none of them. The entry's
    // thread ends in one of two ways. It returns (the main returned, or a panic unwound it): Rust drops EXITS with
    // the thread's other locals, and its Drop runs the handlers. Or it calls the C library's exit itself (`exit` above
    // runs them first; the exit 1 of a raise nothing caught does not): the atexit hook below runs them there, on that
    // thread, where its locals are still whole on macOS (glibc's exit drops them first, and so runs ExitTable::drop).
    // The main's own exit after the entry's thread ended finds them run. A signal's default end runs neither.
    // whether this thread listened for the end: no destructor, so it reads the same while the thread's locals drop
    thread_local! { static LISTENED_HERE: std::cell::Cell<bool> = const { std::cell::Cell::new(false) }; }

    #[cfg(unix)]
    extern "C" fn end_at_exit() {
        if LISTENED_HERE.try_with(|here| here.get()).unwrap_or(false) {
            run_exits();
        }
    }

    // the answer is the number `unlisten` takes, from the signals' count
    fn listen_exit(handler: std::rc::Rc<dyn Fn()>) -> i64 {
        let id = LAST.fetch_add(1, std::sync::atomic::Ordering::SeqCst) + 1;

        EXITS.with(|table| {
            table.0.borrow_mut().push((id, handler));
        });
        LISTENED_HERE.with(|here| here.set(true));
        #[cfg(unix)]
        {
            extern "C" {
                fn atexit(handler: extern "C" fn()) -> i32;
            }

            if !END_HOOKED.swap(true, std::sync::atomic::Ordering::SeqCst) {
                unsafe {
                    atexit(end_at_exit);
                }
            }
        }
        id
    }

    // every handler listening on this thread, as (its number, the signal, the handler), in the order they began, as
    // node's process.on keeps them; and the last number given. Signal delivery only sets atomic bits in PENDING, and
    // the entry thread's watcher dispatches them here, so the table stays thread-local with zero unsafe Send/Sync
    thread_local! {
        static HANDLERS: std::cell::RefCell<Vec<(i64, i32, std::rc::Rc<dyn Fn()>)>> =
            const { std::cell::RefCell::new(Vec::new()) };
    }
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
            let called: Vec<std::rc::Rc<dyn Fn()>> = HANDLERS.with(|table| {
                table
                    .borrow()
                    .iter()
                    .filter(|(_, known, _)| *known == signum)
                    .map(|(_, _, handler)| handler.clone())
                    .collect()
            });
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
            let any = HANDLERS.with(|table| !table.borrow().is_empty());
            if !any {
                WATCHING.with(|watching| watching.set(false));
                return;
            }
            crate::__term_sleep(5).await;
        }
    }

    // `signal` is one of "terminate", "interrupt", "hangup", or "exit" for the process's normal end, and the answer the
    // number `unlisten` takes. Anything else is ignored and answers 0
    pub fn listen(signal: String, handler: std::rc::Rc<dyn Fn()>) -> i64 {
        // the numbers are the same on macOS and Linux: SIGHUP 1, SIGINT 2, SIGTERM 15
        let number: i32 = match signal.as_str() {
            "terminate" => 15,
            "interrupt" => 2,
            "hangup" => 1,
            "exit" => return listen_exit(handler),
            _ => return 0,
        };
        let id = LAST.fetch_add(1, std::sync::atomic::Ordering::SeqCst) + 1;

        HANDLERS.with(|table| {
            table.borrow_mut().push((id, number, handler));
        });
        #[cfg(unix)]
        {
            unsafe {
                self::signal(number, notice as *const () as usize);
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
        let removed_exit = EXITS.with(|table| {
            let mut entries = table.0.borrow_mut();
            if let Some(at) = entries.iter().position(|(known, _)| *known == id) {
                entries.remove(at);
                true
            } else {
                false
            }
        });
        if removed_exit {
            return;
        }
        let left: Option<(i32, bool)> = HANDLERS.with(|table| {
            let mut entries = table.borrow_mut();
            if let Some(at) = entries.iter().position(|(known, _, _)| *known == id) {
                let (_, number, _) = entries.remove(at);
                let still = entries.iter().any(|(_, other, _)| *other == number);
                Some((number, still))
            } else {
                None
            }
        });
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

    // how many handlers listen for `signal` now ("terminate", "interrupt", "hangup" or "exit"), 0 for any other name
    pub fn listening(signal: String) -> i64 {
        let number: i32 = match signal.as_str() {
            "terminate" => 15,
            "interrupt" => 2,
            "hangup" => 1,
            "exit" => return EXITS.with(|table| table.0.borrow().len() as i64),
            _ => return 0,
        };
        HANDLERS.with(|table| {
            table
                .borrow()
                .iter()
                .filter(|(_, other, _)| *other == number)
                .count() as i64
        })
    }
}
