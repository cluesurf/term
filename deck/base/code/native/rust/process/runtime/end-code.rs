// The code a program ends with once it ends by itself (@term/base process/ending, item 1779): node's process.exitCode.
// The C library's exit runs every atexit handler, whoever called it, so the handler applies the kept code only when
// the main thread calls it after the entry's thread has ended: the main's own return. An exit the program calls, and
// the exit 1 of a raise nothing caught, run on the entry's thread, and keep their own code. A signal's handler that
// exits on the main thread while the entry still runs keeps its own code too.
// The entry's end is seen by a thread-local guard on the thread that kept the code, which Rust drops as the thread
// ends, before `join` returns to the main. Declared through extern "C", as signals.rs declares signal(2), so it builds
// with a bare rustc and no crate. Reached only through the public process/ending API.
mod end_code {
    // the code kept, -1 for none
    static KEPT: std::sync::atomic::AtomicI32 = std::sync::atomic::AtomicI32::new(-1);
    // whether the thread that kept a code has ended
    static ENDED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
    // whether the atexit handler is registered
    static HOOKED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

    struct Guard;

    impl Drop for Guard {
        fn drop(&mut self) {
            ENDED.store(true, std::sync::atomic::Ordering::SeqCst);
        }
    }

    std::thread_local! {
        static GUARD: Guard = const { Guard };
    }

    // whether this is the process's main thread, asked of the system: an exit called on another thread may already
    // have destroyed that thread's local data, which std::thread::current() needs
    #[cfg(target_os = "macos")]
    fn on_main_thread() -> bool {
        extern "C" {
            fn pthread_main_np() -> i32;
        }

        unsafe { pthread_main_np() == 1 }
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    fn on_main_thread() -> bool {
        extern "C" {
            fn getpid() -> i32;
            fn gettid() -> i32;
        }

        unsafe { getpid() == gettid() }
    }

    #[cfg(unix)]
    extern "C" fn apply() {
        extern "C" {
            fn _exit(code: i32) -> !;
        }

        let code = KEPT.load(std::sync::atomic::Ordering::SeqCst);
        let main = on_main_thread();
        if code < 0 || !main || !ENDED.load(std::sync::atomic::Ordering::SeqCst) {
            return;
        }
        let _ = std::io::Write::flush(&mut std::io::stdout());
        let _ = std::io::Write::flush(&mut std::io::stderr());
        unsafe { _exit(code) }
    }

    #[cfg(unix)]
    pub fn keep(code: i64) {
        extern "C" {
            fn atexit(handler: extern "C" fn()) -> i32;
        }

        KEPT.store((code & 255) as i32, std::sync::atomic::Ordering::SeqCst);
        GUARD.with(|_| {});
        if !HOOKED.swap(true, std::sync::atomic::Ordering::SeqCst) {
            unsafe {
                atexit(apply);
            }
        }
    }

    // no atexit off unix: the code is kept and never applied
    #[cfg(not(unix))]
    pub fn keep(code: i64) {
        KEPT.store((code & 255) as i32, std::sync::atomic::Ordering::SeqCst);
    }
}
