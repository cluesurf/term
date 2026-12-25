// minimal-shim-ok: OS Unix domain socket and Windows named pipe FFI with opaque handle tables
// Rust local IPC Unix domain socket (`std::os::unix::net`) and Windows
// named pipe (`kernel32.dll` `CreateNamedPipeW`/`CreateFileW`) runtime shim.
// Stores owned handles in monotonic opaque handle tables (`0` means failure
// or timeout) so forged or closed IDs can never target unrelated descriptors.
// Reached only through `@fate/base/system/ipc`.
mod system_ipc {
    #[cfg(any(unix, windows))]
    use std::collections::HashMap;
    #[cfg(unix)]
    use std::os::unix::fs::FileTypeExt;
    #[cfg(unix)]
    use std::os::unix::io::AsRawFd;
    #[cfg(unix)]
    use std::os::unix::net::{UnixListener, UnixStream};
    #[cfg(any(unix, windows))]
    use std::sync::atomic::{AtomicI64, Ordering};
    #[cfg(any(unix, windows))]
    use std::sync::{Arc, Mutex, OnceLock};

    #[cfg(any(unix, windows))]
    const MAX_IPC_READ_BYTES: usize = 16 * 1024 * 1024;

    #[cfg(any(unix, windows))]
    static NEXT_HANDLE_ID: AtomicI64 = AtomicI64::new(1);

    #[cfg(any(unix, windows))]
    fn next_id() -> i64 {
        loop {
            let candidate = NEXT_HANDLE_ID.fetch_add(1, Ordering::Relaxed);
            if candidate > 0 {
                return candidate;
            }
        }
    }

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

    #[cfg(not(any(unix, windows)))]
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

    #[cfg(not(any(unix, windows)))]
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

    #[cfg(not(any(unix, windows)))]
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

    #[cfg(not(any(unix, windows)))]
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

    #[cfg(not(any(unix, windows)))]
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

    #[cfg(not(any(unix, windows)))]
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

    #[cfg(not(any(unix, windows)))]
    pub async fn close_server(_server_id: i64) -> bool {
        false
    }

    #[cfg(windows)]
    mod win32_pipes {
        use super::{next_id, MAX_IPC_READ_BYTES};
        use std::collections::HashMap;
        use std::ffi::c_void;
        use std::sync::{Arc, Mutex, OnceLock};
        use std::time::{Duration, Instant};

        const INVALID_HANDLE_VALUE: isize = -1;
        const PIPE_ACCESS_DUPLEX: u32 = 0x0000_0003;
        const FILE_FLAG_FIRST_PIPE_INSTANCE: u32 = 0x0008_0000;
        const PIPE_TYPE_BYTE: u32 = 0x0000_0000;
        const PIPE_READMODE_BYTE: u32 = 0x0000_0000;
        const PIPE_WAIT: u32 = 0x0000_0000;
        const PIPE_NOWAIT: u32 = 0x0000_0001;
        const PIPE_REJECT_REMOTE_CLIENTS: u32 = 0x0000_0008;
        const PIPE_UNLIMITED_INSTANCES: u32 = 255;
        const PIPE_BUFFER_SIZE: u32 = 65_536;
        const GENERIC_READ: u32 = 0x8000_0000;
        const GENERIC_WRITE: u32 = 0x4000_0000;
        const OPEN_EXISTING: u32 = 3;
        const ERROR_PIPE_CONNECTED: u32 = 535;
        const ERROR_PIPE_LISTENING: u32 = 536;
        const ERROR_PIPE_BUSY: u32 = 231;

        #[link(name = "kernel32")]
        extern "system" {
            fn CreateNamedPipeW(
                lp_name: *const u16,
                dw_open_mode: u32,
                dw_pipe_mode: u32,
                n_max_instances: u32,
                n_out_buffer_size: u32,
                n_in_buffer_size: u32,
                n_default_time_out: u32,
                lp_security_attributes: *mut c_void,
            ) -> isize;
            fn ConnectNamedPipe(h_named_pipe: isize, lp_overlapped: *mut c_void) -> i32;
            fn SetNamedPipeHandleState(
                h_named_pipe: isize,
                lp_mode: *const u32,
                lp_max_collection_count: *const u32,
                lp_collect_data_timeout: *const u32,
            ) -> i32;
            fn WaitNamedPipeW(lp_named_pipe_name: *const u16, n_time_out: u32) -> i32;
            fn CreateFileW(
                lp_file_name: *const u16,
                dw_desired_access: u32,
                dw_share_mode: u32,
                lp_security_attributes: *mut c_void,
                dw_creation_disposition: u32,
                dw_flags_and_attributes: u32,
                h_template_file: isize,
            ) -> isize;
            fn PeekNamedPipe(
                h_named_pipe: isize,
                lp_buffer: *mut c_void,
                n_buffer_size: u32,
                lp_bytes_read: *mut u32,
                lp_total_bytes_avail: *mut u32,
                lp_bytes_left_this_message: *mut u32,
            ) -> i32;
            fn ReadFile(
                h_file: isize,
                lp_buffer: *mut c_void,
                n_number_of_bytes_to_read: u32,
                lp_number_of_bytes_read: *mut u32,
                lp_overlapped: *mut c_void,
            ) -> i32;
            fn WriteFile(
                h_file: isize,
                lp_buffer: *const c_void,
                n_number_of_bytes_to_write: u32,
                lp_number_of_bytes_written: *mut u32,
                lp_overlapped: *mut c_void,
            ) -> i32;
            fn FlushFileBuffers(h_file: isize) -> i32;
            fn DisconnectNamedPipe(h_named_pipe: isize) -> i32;
            fn CloseHandle(h_object: isize) -> i32;
            fn GetLastError() -> u32;
        }

        pub struct OwnedPipeHandle {
            raw: isize,
            is_server_side: bool,
        }

        impl Drop for OwnedPipeHandle {
            fn drop(&mut self) {
                if self.raw != INVALID_HANDLE_VALUE && self.raw != 0 {
                    unsafe {
                        if self.is_server_side {
                            DisconnectNamedPipe(self.raw);
                        }
                        CloseHandle(self.raw);
                    }
                }
            }
        }

        pub struct PipeServer {
            wide_path: Vec<u16>,
            pending: Mutex<isize>,
        }

        impl Drop for PipeServer {
            fn drop(&mut self) {
                if let Ok(mut guard) = self.pending.lock() {
                    let handle = *guard;
                    *guard = INVALID_HANDLE_VALUE;
                    if handle != INVALID_HANDLE_VALUE && handle != 0 {
                        unsafe {
                            CloseHandle(handle);
                        }
                    }
                }
            }
        }

        fn pipe_servers() -> &'static Mutex<HashMap<i64, Arc<PipeServer>>> {
            static PIPE_SERVERS: OnceLock<Mutex<HashMap<i64, Arc<PipeServer>>>> = OnceLock::new();
            PIPE_SERVERS.get_or_init(|| Mutex::new(HashMap::new()))
        }

        fn pipe_connections() -> &'static Mutex<HashMap<i64, Arc<OwnedPipeHandle>>> {
            static PIPE_CONNECTIONS: OnceLock<Mutex<HashMap<i64, Arc<OwnedPipeHandle>>>> =
                OnceLock::new();
            PIPE_CONNECTIONS.get_or_init(|| Mutex::new(HashMap::new()))
        }

        fn encode_local_pipe_path(path: &str) -> Option<Vec<u16>> {
            if !path.starts_with(r"\\.\pipe\") || path.len() <= 9 || path.contains('\0') {
                return None;
            }
            let suffix = &path[9..];
            if suffix.contains('\\') || suffix.contains('/') {
                return None;
            }
            let mut wide: Vec<u16> = path.encode_utf16().collect();
            wide.push(0);
            Some(wide)
        }

        fn create_pipe_instance(wide_path: &[u16], first_instance: bool) -> isize {
            let open_mode = if first_instance {
                PIPE_ACCESS_DUPLEX | FILE_FLAG_FIRST_PIPE_INSTANCE
            } else {
                PIPE_ACCESS_DUPLEX
            };
            let pipe_mode = PIPE_TYPE_BYTE
                | PIPE_READMODE_BYTE
                | PIPE_NOWAIT
                | PIPE_REJECT_REMOTE_CLIENTS;
            unsafe {
                CreateNamedPipeW(
                    wide_path.as_ptr(),
                    open_mode,
                    pipe_mode,
                    PIPE_UNLIMITED_INSTANCES,
                    PIPE_BUFFER_SIZE,
                    PIPE_BUFFER_SIZE,
                    0,
                    std::ptr::null_mut(),
                )
            }
        }

        pub fn listen_sync(endpoint_path: &str) -> i64 {
            let Some(wide_path) = encode_local_pipe_path(endpoint_path) else {
                return 0i64;
            };
            let handle = create_pipe_instance(&wide_path, true);
            if handle == INVALID_HANDLE_VALUE || handle == 0 {
                return 0i64;
            }
            let id = next_id();
            let server = Arc::new(PipeServer {
                wide_path,
                pending: Mutex::new(handle),
            });
            if let Ok(mut table) = pipe_servers().lock() {
                table.insert(id, server);
                id
            } else {
                0i64
            }
        }

        pub fn accept_sync(server_id: i64, timeout_milliseconds: i64) -> i64 {
            if server_id <= 0 {
                return 0i64;
            }
            let server = match pipe_servers().lock() {
                Ok(table) => match table.get(&server_id) {
                    Some(found) => Arc::clone(found),
                    None => return 0i64,
                },
                Err(_) => return 0i64,
            };
            let deadline = if timeout_milliseconds < 0 {
                None
            } else {
                Some(Instant::now() + Duration::from_millis(timeout_milliseconds as u64))
            };
            loop {
                let connected_handle = {
                    let Ok(mut pending) = server.pending.lock() else {
                        return 0i64;
                    };
                    if *pending == INVALID_HANDLE_VALUE || *pending == 0 {
                        *pending = create_pipe_instance(&server.wide_path, false);
                        if *pending == INVALID_HANDLE_VALUE || *pending == 0 {
                            return 0i64;
                        }
                    }
                    let ok = unsafe { ConnectNamedPipe(*pending, std::ptr::null_mut()) };
                    let err = if ok != 0 { 0 } else { unsafe { GetLastError() } };
                    if ok != 0 || err == ERROR_PIPE_CONNECTED {
                        let accepted = *pending;
                        let blocking_mode = PIPE_READMODE_BYTE | PIPE_WAIT;
                        unsafe {
                            SetNamedPipeHandleState(
                                accepted,
                                &blocking_mode,
                                std::ptr::null(),
                                std::ptr::null(),
                            );
                        }
                        *pending = create_pipe_instance(&server.wide_path, false);
                        Some(accepted)
                    } else if err == ERROR_PIPE_LISTENING {
                        None
                    } else {
                        return 0i64;
                    }
                };
                if let Some(accepted) = connected_handle {
                    let id = next_id();
                    let owned = Arc::new(OwnedPipeHandle {
                        raw: accepted,
                        is_server_side: true,
                    });
                    if let Ok(mut table) = pipe_connections().lock() {
                        table.insert(id, owned);
                        return id;
                    }
                    return 0i64;
                }
                if let Some(limit) = deadline {
                    if Instant::now() >= limit {
                        return 0i64;
                    }
                }
                std::thread::sleep(Duration::from_millis(5));
            }
        }

        pub fn connect_sync(endpoint_path: &str, timeout_milliseconds: i64) -> i64 {
            let Some(wide_path) = encode_local_pipe_path(endpoint_path) else {
                return 0i64;
            };
            let wait_ms = timeout_milliseconds.clamp(1, u32::MAX as i64) as u32;
            let deadline = Instant::now() + Duration::from_millis(wait_ms as u64);
            loop {
                let handle = unsafe {
                    CreateFileW(
                        wide_path.as_ptr(),
                        GENERIC_READ | GENERIC_WRITE,
                        0,
                        std::ptr::null_mut(),
                        OPEN_EXISTING,
                        0,
                        0,
                    )
                };
                if handle != INVALID_HANDLE_VALUE && handle != 0 {
                    let id = next_id();
                    let owned = Arc::new(OwnedPipeHandle {
                        raw: handle,
                        is_server_side: false,
                    });
                    if let Ok(mut table) = pipe_connections().lock() {
                        table.insert(id, owned);
                        return id;
                    }
                    return 0i64;
                }
                let err = unsafe { GetLastError() };
                if err != ERROR_PIPE_BUSY || Instant::now() >= deadline {
                    return 0i64;
                }
                let remaining = deadline
                    .saturating_duration_since(Instant::now())
                    .as_millis()
                    .min(u32::MAX as u128) as u32;
                let waited = unsafe { WaitNamedPipeW(wide_path.as_ptr(), remaining.max(1)) };
                if waited == 0 {
                    std::thread::sleep(Duration::from_millis(5));
                }
            }
        }

        pub fn write_sync(connection_id: i64, raw: &[u8]) -> i64 {
            if connection_id <= 0 {
                return -1i64;
            }
            let handle = match pipe_connections().lock() {
                Ok(table) => match table.get(&connection_id) {
                    Some(found) => Arc::clone(found),
                    None => return -1i64,
                },
                Err(_) => return -1i64,
            };
            let mut written: usize = 0;
            while written < raw.len() {
                let remaining = (raw.len() - written).min(u32::MAX as usize) as u32;
                let mut step: u32 = 0;
                let ok = unsafe {
                    WriteFile(
                        handle.raw,
                        raw.as_ptr().add(written) as *const c_void,
                        remaining,
                        &mut step,
                        std::ptr::null_mut(),
                    )
                };
                if ok == 0 || step == 0 {
                    return -1i64;
                }
                written += step as usize;
            }
            unsafe {
                FlushFileBuffers(handle.raw);
            }
            written as i64
        }

        pub fn read_sync(
            connection_id: i64,
            maximum_bytes: i64,
            timeout_milliseconds: i64,
        ) -> Vec<u8> {
            if connection_id <= 0 || maximum_bytes <= 0 {
                return Vec::<u8>::new();
            }
            let handle = match pipe_connections().lock() {
                Ok(table) => match table.get(&connection_id) {
                    Some(found) => Arc::clone(found),
                    None => return Vec::<u8>::new(),
                },
                Err(_) => return Vec::<u8>::new(),
            };
            let deadline = if timeout_milliseconds < 0 {
                None
            } else {
                Some(Instant::now() + Duration::from_millis(timeout_milliseconds as u64))
            };
            loop {
                let mut available: u32 = 0;
                let ok = unsafe {
                    PeekNamedPipe(
                        handle.raw,
                        std::ptr::null_mut(),
                        0,
                        std::ptr::null_mut(),
                        &mut available,
                        std::ptr::null_mut(),
                    )
                };
                if ok == 0 {
                    return Vec::<u8>::new();
                }
                if available > 0 {
                    let capped = (maximum_bytes as usize)
                        .min(MAX_IPC_READ_BYTES)
                        .min(available as usize);
                    let mut buffer = vec![0u8; capped];
                    let mut got: u32 = 0;
                    let read_ok = unsafe {
                        ReadFile(
                            handle.raw,
                            buffer.as_mut_ptr() as *mut c_void,
                            capped as u32,
                            &mut got,
                            std::ptr::null_mut(),
                        )
                    };
                    if read_ok == 0 || got == 0 {
                        return Vec::<u8>::new();
                    }
                    buffer.truncate(got as usize);
                    return buffer;
                }
                if let Some(limit) = deadline {
                    if Instant::now() >= limit {
                        return Vec::<u8>::new();
                    }
                }
                std::thread::sleep(Duration::from_millis(5));
            }
        }

        pub fn close_connection_sync(connection_id: i64) -> bool {
            if connection_id <= 0 {
                return false;
            }
            match pipe_connections().lock() {
                Ok(mut table) => table.remove(&connection_id).is_some(),
                Err(_) => false,
            }
        }

        pub fn close_server_sync(server_id: i64) -> bool {
            if server_id <= 0 {
                return false;
            }
            match pipe_servers().lock() {
                Ok(mut table) => table.remove(&server_id).is_some(),
                Err(_) => false,
            }
        }
    }

    #[cfg(windows)]
    pub async fn listen(path: impl AsRef<str>) -> i64 {
        let endpoint_path = path.as_ref().to_string();
        crate::__term_hand_back(move || win32_pipes::listen_sync(&endpoint_path)).await
    }

    #[cfg(windows)]
    pub async fn accept(server_id: i64, timeout_milliseconds: i64) -> i64 {
        crate::__term_hand_back(move || win32_pipes::accept_sync(server_id, timeout_milliseconds))
            .await
    }

    #[cfg(windows)]
    pub async fn connect(path: impl AsRef<str>, timeout_milliseconds: i64) -> i64 {
        let endpoint_path = path.as_ref().to_string();
        crate::__term_hand_back(move || {
            win32_pipes::connect_sync(&endpoint_path, timeout_milliseconds)
        })
        .await
    }

    #[cfg(windows)]
    pub async fn write(connection_id: i64, payload: impl AsRef<[u8]>) -> i64 {
        let raw = payload.as_ref().to_vec();
        crate::__term_hand_back(move || win32_pipes::write_sync(connection_id, &raw)).await
    }

    #[cfg(windows)]
    pub async fn read(
        connection_id: i64,
        maximum_bytes: i64,
        timeout_milliseconds: i64,
    ) -> Vec<u8> {
        crate::__term_hand_back(move || {
            win32_pipes::read_sync(connection_id, maximum_bytes, timeout_milliseconds)
        })
        .await
    }

    #[cfg(windows)]
    pub async fn close_connection(connection_id: i64) -> bool {
        crate::__term_hand_back(move || win32_pipes::close_connection_sync(connection_id)).await
    }

    #[cfg(windows)]
    pub async fn close_server(server_id: i64) -> bool {
        crate::__term_hand_back(move || win32_pipes::close_server_sync(server_id)).await
    }
}
