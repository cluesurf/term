// Rust local IPC Unix domain socket runtime shim over `std::os::unix::net`
// and `libc::poll`/`send`/`recv`. Uses `fd + 1` as opaque handle ids so `0`
// means failure or timeout. Reached only through `@term/base/system/ipc`.
mod system_ipc {
    #[cfg(unix)]
    use std::os::unix::io::IntoRawFd;

    #[cfg(unix)]
    pub async fn listen(path: impl AsRef<str>) -> i64 {
        let endpoint_path = path.as_ref().to_string();
        crate::__term_hand_back(move || {
            let _ = std::fs::remove_file(&endpoint_path);
            match std::os::unix::net::UnixListener::bind(&endpoint_path) {
                Ok(listener) => (listener.into_raw_fd() as i64) + 1i64,
                Err(_) => 0i64,
            }
        })
        .await
    }

    #[cfg(not(unix))]
    pub async fn listen(_path: impl AsRef<str>) -> i64 {
        0i64
    }

    #[cfg(unix)]
    pub async fn accept(server_id: i64, timeout_milliseconds: i64) -> i64 {
        crate::__term_hand_back(move || {
            if server_id <= 0 {
                return 0i64;
            }
            let descriptor = (server_id - 1i64) as libc::c_int;
            let mut poll_entry = libc::pollfd {
                fd: descriptor,
                events: libc::POLLIN,
                revents: 0,
            };
            let ready = unsafe {
                libc::poll(&mut poll_entry, 1, timeout_milliseconds as libc::c_int)
            };
            if ready <= 0 {
                return 0i64;
            }
            let client = unsafe {
                libc::accept(descriptor, std::ptr::null_mut(), std::ptr::null_mut())
            };
            if client < 0 {
                0i64
            } else {
                (client as i64) + 1i64
            }
        })
        .await
    }

    #[cfg(not(unix))]
    pub async fn accept(_server_id: i64, _timeout_milliseconds: i64) -> i64 {
        0i64
    }

    #[cfg(unix)]
    pub async fn connect(path: impl AsRef<str>, timeout_milliseconds: i64) -> i64 {
        let endpoint_path = path.as_ref().to_string();
        let _ = timeout_milliseconds;
        crate::__term_hand_back(move || {
            match std::os::unix::net::UnixStream::connect(&endpoint_path) {
                Ok(stream) => (stream.into_raw_fd() as i64) + 1i64,
                Err(_) => 0i64,
            }
        })
        .await
    }

    #[cfg(not(unix))]
    pub async fn connect(_path: impl AsRef<str>, _timeout_milliseconds: i64) -> i64 {
        0i64
    }

    #[cfg(unix)]
    pub async fn write(connection_id: i64, payload: impl AsRef<[u8]>) -> i64 {
        let raw = payload.as_ref().to_vec();
        crate::__term_hand_back(move || {
            if connection_id <= 0 {
                return -1i64;
            }
            let descriptor = (connection_id - 1i64) as libc::c_int;
            let mut written: usize = 0;
            while written < raw.len() {
                let count = unsafe {
                    libc::send(
                        descriptor,
                        raw.as_ptr().add(written) as *const libc::c_void,
                        raw.len() - written,
                        0,
                    )
                };
                if count <= 0 {
                    return -1i64;
                }
                written += count as usize;
            }
            written as i64
        })
        .await
    }

    #[cfg(not(unix))]
    pub async fn write(_connection_id: i64, _payload: impl AsRef<[u8]>) -> i64 {
        -1i64
    }

    #[cfg(unix)]
    pub async fn read(
        connection_id: i64,
        maximum_bytes: i64,
        timeout_milliseconds: i64,
    ) -> Vec<u8> {
        crate::__term_hand_back(move || {
            if connection_id <= 0 || maximum_bytes <= 0 {
                return Vec::<u8>::new();
            }
            let descriptor = (connection_id - 1i64) as libc::c_int;
            let mut poll_entry = libc::pollfd {
                fd: descriptor,
                events: libc::POLLIN,
                revents: 0,
            };
            let ready = unsafe {
                libc::poll(&mut poll_entry, 1, timeout_milliseconds as libc::c_int)
            };
            if ready <= 0 {
                return Vec::<u8>::new();
            }
            let mut buffer = vec![0u8; maximum_bytes as usize];
            let count = unsafe {
                libc::recv(
                    descriptor,
                    buffer.as_mut_ptr() as *mut libc::c_void,
                    buffer.len(),
                    0,
                )
            };
            if count <= 0 {
                Vec::<u8>::new()
            } else {
                buffer.truncate(count as usize);
                buffer
            }
        })
        .await
    }

    #[cfg(not(unix))]
    pub async fn read(
        _connection_id: i64,
        _maximum_bytes: i64,
        _timeout_milliseconds: i64,
    ) -> Vec<u8> {
        Vec::<u8>::new()
    }

    #[cfg(unix)]
    pub async fn close_connection(connection_id: i64) -> bool {
        crate::__term_hand_back(move || {
            if connection_id <= 0 {
                return false;
            }
            let descriptor = (connection_id - 1i64) as libc::c_int;
            unsafe { libc::close(descriptor) == 0 }
        })
        .await
    }

    #[cfg(not(unix))]
    pub async fn close_connection(_connection_id: i64) -> bool {
        false
    }

    #[cfg(unix)]
    pub async fn close_server(server_id: i64) -> bool {
        crate::__term_hand_back(move || {
            if server_id <= 0 {
                return false;
            }
            let descriptor = (server_id - 1i64) as libc::c_int;
            unsafe { libc::close(descriptor) == 0 }
        })
        .await
    }

    #[cfg(not(unix))]
    pub async fn close_server(_server_id: i64) -> bool {
        false
    }
}
