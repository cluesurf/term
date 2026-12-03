// Whether another process is there (@term/base process/probe, item 1780): kill(2) with signal 0 through extern "C", as
// signal-sender.rs declares it, so it builds with a bare rustc and no crate. A refusal with EPERM (1 on macOS and Linux)
// is a process this one may not signal, which is there. Reached only through the public process/probe API, which hands
// only an id from 1 to the i32 range.
mod process_probe {
    #[cfg(unix)]
    pub fn alive(id: i64) -> bool {
        extern "C" {
            fn kill(pid: i32, signum: i32) -> i32;
        }

        if unsafe { kill(id as i32, 0) } == 0 {
            return true;
        }
        std::io::Error::last_os_error().raw_os_error() == Some(1)
    }

    // no kill(2) off unix
    #[cfg(not(unix))]
    pub fn alive(_id: i64) -> bool {
        false
    }
}
