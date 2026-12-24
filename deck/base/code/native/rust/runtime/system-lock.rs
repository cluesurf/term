// Rust advisory file lock runtime shim over POSIX `libc::open` (with
// `O_NOFOLLOW`) and `libc::flock`. Stores owned `std::fs::File` handles in a
// monotonic opaque handle table so `0` stays reserved for `busy`, `-1` for OS
// errors, and forged or stale IDs can never target unrelated descriptors.
// Reached only through `@fate/base/system/lock`.
mod system_lock {
    #[cfg(unix)]
    use std::collections::HashMap;
    #[cfg(unix)]
    use std::os::unix::io::{AsRawFd, FromRawFd};
    #[cfg(unix)]
    use std::sync::atomic::{AtomicI64, Ordering};
    #[cfg(unix)]
    use std::sync::{Mutex, OnceLock};

    #[cfg(unix)]
    static NEXT_LOCK_ID: AtomicI64 = AtomicI64::new(1);

    #[cfg(unix)]
    fn locks() -> &'static Mutex<HashMap<i64, std::fs::File>> {
        static LOCKS: OnceLock<Mutex<HashMap<i64, std::fs::File>>> = OnceLock::new();
        LOCKS.get_or_init(|| Mutex::new(HashMap::new()))
    }

    #[cfg(unix)]
    fn next_lock_id() -> i64 {
        loop {
            let candidate = NEXT_LOCK_ID.fetch_add(1, Ordering::Relaxed);
            if candidate > 0 {
                return candidate;
            }
        }
    }

    #[cfg(unix)]
    pub fn try_acquire_lock(
        path: impl AsRef<str>,
        exclusive: bool,
        owner_metadata: impl AsRef<str>,
    ) -> i64 {
        let metadata = owner_metadata.as_ref();
        match std::ffi::CString::new(path.as_ref()) {
            Err(_) => -1i64,
            Ok(c_path) => {
                let descriptor = unsafe {
                    libc::open(
                        c_path.as_ptr(),
                        libc::O_RDWR | libc::O_CREAT | libc::O_CLOEXEC | libc::O_NOFOLLOW,
                        0o600 as libc::c_uint,
                    )
                };
                if descriptor < 0 {
                    return -1i64;
                }
                let file = unsafe { std::fs::File::from_raw_fd(descriptor) };
                if !file.metadata().map(|m| m.is_file()).unwrap_or(false) {
                    return -1i64;
                }
                let fd = file.as_raw_fd();
                let flags = if exclusive {
                    libc::LOCK_EX | libc::LOCK_NB
                } else {
                    libc::LOCK_SH | libc::LOCK_NB
                };
                let lock_result = unsafe { libc::flock(fd, flags) };
                if lock_result != 0 {
                    return 0i64;
                }
                if exclusive && !metadata.is_empty() {
                    unsafe {
                        libc::ftruncate(fd, 0);
                        libc::lseek(fd, 0, libc::SEEK_SET);
                        let raw = metadata.as_bytes();
                        libc::write(
                            fd,
                            raw.as_ptr() as *const libc::c_void,
                            raw.len(),
                        );
                        libc::fsync(fd);
                    }
                }
                let id = next_lock_id();
                if let Ok(mut table) = locks().lock() {
                    table.insert(id, file);
                    id
                } else {
                    unsafe {
                        libc::flock(fd, libc::LOCK_UN);
                    }
                    -1i64
                }
            }
        }
    }

    #[cfg(not(unix))]
    pub fn try_acquire_lock(
        _path: impl AsRef<str>,
        _exclusive: bool,
        _owner_metadata: impl AsRef<str>,
    ) -> i64 {
        -1i64
    }

    #[cfg(unix)]
    pub fn release_lock(handle_id: i64) -> bool {
        if handle_id <= 0 {
            return false;
        }
        let file = match locks().lock() {
            Ok(mut table) => match table.remove(&handle_id) {
                Some(found) => found,
                None => return false,
            },
            Err(_) => return false,
        };
        unsafe {
            libc::flock(file.as_raw_fd(), libc::LOCK_UN);
        }
        drop(file);
        true
    }

    #[cfg(not(unix))]
    pub fn release_lock(_handle_id: i64) -> bool {
        false
    }

    pub fn current_process_id() -> i64 {
        std::process::id() as i64
    }

    #[cfg(unix)]
    pub fn is_process_alive(process_id: i64) -> bool {
        if process_id <= 0 || process_id > i32::MAX as i64 {
            return false;
        }
        let result = unsafe { libc::kill(process_id as libc::pid_t, 0) };
        if result == 0 {
            true
        } else {
            std::io::Error::last_os_error().raw_os_error() == Some(libc::EPERM)
        }
    }

    #[cfg(not(unix))]
    pub fn is_process_alive(process_id: i64) -> bool {
        process_id == (std::process::id() as i64)
    }

    pub fn read_lock_metadata(path: impl AsRef<str>) -> String {
        std::fs::read_to_string(path.as_ref()).unwrap_or_default()
    }

    pub fn remove_stale_lock_file(path: impl AsRef<str>) -> bool {
        let target = path.as_ref();
        match std::fs::symlink_metadata(target) {
            Ok(meta) if meta.file_type().is_file() => std::fs::remove_file(target).is_ok(),
            _ => false,
        }
    }
}
