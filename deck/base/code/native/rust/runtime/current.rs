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
    // began. Kept apart from the signals' table, so the signal watcher never runs for them
    static EXITS: std::sync::Mutex<Vec<(i64, Trampoline)>> = std::sync::Mutex::new(Vec::new());
    // whether the exit handlers have run (they run once), whether they are running now, and whether the C library's
    // exit hook is registered
    static ENDED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
    static ENDING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
    static END_HOOKED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

    // every exit handler, in the order they began, once, each called after the table is let go. A panic in one is
    // caught: the handlers may run while the thread's locals are dropped, where a panic would abort the process
    fn run_exits() {
        if ENDED.swap(true, std::sync::atomic::Ordering::SeqCst) {
            return;
        }
        let called: Vec<std::rc::Rc<dyn Fn()>> = match EXITS.lock() {
            Ok(table) => table.iter().map(|(_, trampoline)| trampoline.0.clone()).collect(),
            Err(_) => Vec::new(),
        };
        ENDING.store(true, std::sync::atomic::Ordering::SeqCst);
        for handler in called {
            let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| handler()));
        }
        ENDING.store(false, std::sync::atomic::Ordering::SeqCst);
    }

    // The handlers run on the thread that listened, the entry's: the program's module values live in its thread
    // locals, so the main thread (which only joins it and prints the answer) would see none of them. The entry's
    // thread ends in one of two ways. It returns (the main returned, or a panic unwound it): Rust drops this guard with
    // the thread's other locals, and the handlers run. Or it calls the C library's exit itself (`exit` above runs them
    // first; the exit 1 of a raise nothing caught does not): the atexit hook below runs them there, on that thread,
    // where its locals are still whole on macOS (glibc's exit drops them first, and so runs the guard). The main's own
    // exit after the entry's thread ended finds them run. A signal's default end runs neither
    struct EndGuard;

    impl Drop for EndGuard {
        fn drop(&mut self) {
            run_exits();
        }
    }

    thread_local! { static END_GUARD: EndGuard = const { EndGuard }; }
    // whether this thread listened for the end: no destructor, so it reads the same while the thread's locals drop
    thread_local! { static LISTENED_HERE: std::cell::Cell<bool> = const { std::cell::Cell::new(false) }; }

    #[cfg(unix)]
    extern "C" fn end_at_exit() {
        if LISTENED_HERE.with(|here| here.get()) {
            run_exits();
        }
    }

    // the answer is the number `unlisten` takes, from the signals' count
    fn listen_exit(handler: std::rc::Rc<dyn Fn()>) -> i64 {
        let id = LAST.fetch_add(1, std::sync::atomic::Ordering::SeqCst) + 1;

        if let Ok(mut table) = EXITS.lock() {
            table.push((id, Trampoline(handler)));
        }
        END_GUARD.with(|_| {});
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

        if let Ok(mut table) = EXITS.lock() {
            if let Some(at) = table.iter().position(|(known, _)| *known == id) {
                table.remove(at);
                return;
            }
        }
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

    // how many handlers listen for `signal` now ("terminate", "interrupt", "hangup" or "exit"), 0 for any other name
    pub fn listening(signal: String) -> i64 {
        let number: i32 = match signal.as_str() {
            "terminate" => 15,
            "interrupt" => 2,
            "hangup" => 1,
            "exit" => return EXITS.lock().map(|table| table.len() as i64).unwrap_or(0),
            _ => return 0,
        };
        match HANDLERS.lock() {
            Ok(table) => table.iter().filter(|(_, other, _)| *other == number).count() as i64,
            Err(_) => 0,
        }
    }
}
