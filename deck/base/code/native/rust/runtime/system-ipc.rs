// Rust local IPC Unix domain socket runtime shim over `std::os::unix::net`
// and `libc::poll`/`send`/`recv`. Stores owned handles in monotonic opaque
// handle tables (`0` means failure or timeout) so forged or closed IDs can
// never target unrelated descriptors. Reached only through
// `@fate/base/system/ipc`.
mod system_ipc {
    #[cfg(unix)]
    use std::collections::HashMap;
    #[cfg(unix)]
    use std::os::unix::fs::FileTypeExt;
    #[cfg(unix)]
    use std::os::unix::io::AsRawFd;
    #[cfg(unix)]
    use std::os::unix::net::{UnixListener, UnixStream};
    #[cfg(unix)]
    use std::sync::atomic::{AtomicI64, Ordering};
    #[cfg(unix)]
    use std::sync::{Arc, Mutex, OnceLock};

    #[cfg(unix)]
    const MAX_IPC_READ_BYTES: usize = 16 * 1024 * 1024;

    #[cfg(unix)]
    static NEXT_HANDLE_ID: AtomicI64 = AtomicI64::new(1);

    #[cfg(unix)]
    fn servers() -> &'static Mutex<HashMap<i64, Arc<UnixListener>>> {
        static SERVERS: OnceLock<Mutex<HashMap<i64, Arc<UnixListener>>>> = OnceLock::new();
        SERVERS.get_or_init(|| Mutex::new(HashMap::new()))
    }

    #[cfg(unix)]
    fn connections() -> &'static Mutex<HashMap<i64, Arc<UnixStream>>> {
        static CONNECTIONS: OnceLock<Mutex<HashMap<i64, Arc<UnixStream>>>> = OnceLock::new();
        CONNECTIONS.get_or_init(|| Mutex::new(HashMap::new()))
    }

    #[cfg(unix)]
    fn next_id() -> i64 {
        loop {
            let candidate = NEXT_HANDLE_ID.fetch_add(1, Ordering::Relaxed);
            if candidate > 0 {
                return candidate;
            }
        }
    }

    #[cfg(unix)]
    fn clamp_poll_timeout(timeout_milliseconds: i64) -> libc::c_int {
        timeout_milliseconds.clamp(-1, i32::MAX as i64) as libc::c_int
    }

    #[cfg(unix)]
    fn configure_stream(stream: &UnixStream) {
        let _ = stream.set_nonblocking(false);
        #[cfg(any(target_os = "macos", target_os = "ios"))]
        {
            let enable: libc::c_int = 1;
            unsafe {
                libc::setsockopt(
                    stream.as_raw_fd(),
                    libc::SOL_SOCKET,
                    libc::SO_NOSIGPIPE,
                    &enable as *const libc::c_int as *const libc::c_void,
                    std::mem::size_of::<libc::c_int>() as libc::socklen_t,
                );
            }
        }
    }

    #[cfg(unix)]
    fn send_flags() -> libc::c_int {
        #[cfg(any(
            target_os = "linux",
            target_os = "android",
            target_os = "freebsd",
            target_os = "netbsd",
            target_os = "openbsd"
        ))]
        {
            libc::MSG_NOSIGNAL
        }
        #[cfg(not(any(
            target_os = "linux",
            target_os = "android",
            target_os = "freebsd",
            target_os = "netbsd",
            target_os = "openbsd"
        )))]
        {
            0
        }
    }

    #[cfg(unix)]
    pub async fn listen(path: impl AsRef<str>) -> i64 {
        let endpoint_path = path.as_ref().to_string();
        crate::__term_hand_back(move || {
            if let Ok(meta) = std::fs::symlink_metadata(&endpoint_path) {
                if !meta.file_type().is_socket() {
                    return 0i64;
                }
                if std::fs::remove_file(&endpoint_path).is_err() {
                    return 0i64;
                }
            }
            match UnixListener::bind(&endpoint_path) {
                Ok(listener) => {
                    if listener.set_nonblocking(true).is_err() {
                        return 0i64;
                    }
                    let id = next_id();
                    if let Ok(mut table) = servers().lock() {
                        table.insert(id, Arc::new(listener));
                        id
                    } else {
                        0i64
                    }
                }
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
            let listener = match servers().lock() {
                Ok(table) => match table.get(&server_id) {
                    Some(found) => Arc::clone(found),
                    None => return 0i64,
                },
                Err(_) => return 0i64,
            };
            let mut poll_entry = libc::pollfd {
                fd: listener.as_raw_fd(),
                events: libc::POLLIN,
                revents: 0,
            };
            let ready = unsafe {
                libc::poll(&mut poll_entry, 1, clamp_poll_timeout(timeout_milliseconds))
            };
            if ready <= 0 {
                return 0i64;
            }
            match listener.accept() {
                Ok((stream, _)) => {
                    configure_stream(&stream);
                    let id = next_id();
                    if let Ok(mut table) = connections().lock() {
                        table.insert(id, Arc::new(stream));
                        id
                    } else {
                        0i64
                    }
                }
                Err(_) => 0i64,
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
        crate::__term_hand_back(move || match UnixStream::connect(&endpoint_path) {
            Ok(stream) => {
                configure_stream(&stream);
                let id = next_id();
                if let Ok(mut table) = connections().lock() {
                    table.insert(id, Arc::new(stream));
                    id
                } else {
                    0i64
                }
            }
            Err(_) => 0i64,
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
            let stream = match connections().lock() {
                Ok(table) => match table.get(&connection_id) {
                    Some(found) => Arc::clone(found),
                    None => return -1i64,
                },
                Err(_) => return -1i64,
            };
            let descriptor = stream.as_raw_fd();
            let flags = send_flags();
            let mut written: usize = 0;
            while written < raw.len() {
                let count = unsafe {
                    libc::send(
                        descriptor,
                        raw.as_ptr().add(written) as *const libc::c_void,
                        raw.len() - written,
                        flags,
                    )
                };
                if count < 0 {
                    if std::io::Error::last_os_error().raw_os_error() == Some(libc::EINTR) {
                        continue;
                    }
                    return -1i64;
                }
                if count == 0 {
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
            let stream = match connections().lock() {
                Ok(table) => match table.get(&connection_id) {
                    Some(found) => Arc::clone(found),
                    None => return Vec::<u8>::new(),
                },
                Err(_) => return Vec::<u8>::new(),
            };
            let descriptor = stream.as_raw_fd();
            let mut poll_entry = libc::pollfd {
                fd: descriptor,
                events: libc::POLLIN,
                revents: 0,
            };
            let ready = unsafe {
                libc::poll(&mut poll_entry, 1, clamp_poll_timeout(timeout_milliseconds))
            };
            if ready <= 0 {
                return Vec::<u8>::new();
            }
            let capped_bytes = (maximum_bytes as usize).min(MAX_IPC_READ_BYTES);
            let mut buffer = vec![0u8; capped_bytes];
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
            match connections().lock() {
                Ok(mut table) => table.remove(&connection_id).is_some(),
                Err(_) => false,
            }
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
            match servers().lock() {
                Ok(mut table) => table.remove(&server_id).is_some(),
                Err(_) => false,
            }
        })
        .await
    }

    #[cfg(not(unix))]
    pub async fn close_server(_server_id: i64) -> bool {
        false
    }
}
