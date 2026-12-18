// Rust advisory file lock runtime shim over POSIX `libc::open` and
// `libc::flock`. Returns `fd + 1` as the opaque handle id so `0` remains
// reserved for `busy` and `-1` for OS errors. Reached only through
// `@term/base/system/lock`.
mod system_lock {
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
                        libc::O_RDWR | libc::O_CREAT | libc::O_CLOEXEC,
                        0o600 as libc::c_uint,
                    )
                };
                if descriptor < 0 {
                    return -1i64;
                }
                let flags = if exclusive {
                    libc::LOCK_EX | libc::LOCK_NB
                } else {
                    libc::LOCK_SH | libc::LOCK_NB
                };
                let lock_result = unsafe { libc::flock(descriptor, flags) };
                if lock_result != 0 {
                    unsafe {
                        libc::close(descriptor);
                    }
                    return 0i64;
                }
                if exclusive && !metadata.is_empty() {
                    unsafe {
                        libc::ftruncate(descriptor, 0);
                        libc::lseek(descriptor, 0, libc::SEEK_SET);
                        let raw = metadata.as_bytes();
                        libc::write(
                            descriptor,
                            raw.as_ptr() as *const libc::c_void,
                            raw.len(),
                        );
                        libc::fsync(descriptor);
                    }
                }
                (descriptor as i64) + 1i64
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
        let descriptor = (handle_id - 1i64) as libc::c_int;
        unsafe {
            libc::flock(descriptor, libc::LOCK_UN);
            libc::close(descriptor) == 0
        }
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
        if process_id <= 0 {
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
        std::fs::remove_file(path.as_ref()).is_ok()
    }
}
