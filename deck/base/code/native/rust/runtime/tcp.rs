// TCP runtime over std::net with real TLS via rustls (`tokio_rustls::rustls` + `rustls_pemfile`). The opaque handle
// a seed connection / listener holds is `tcp::Connection` / `tcp::Listener` (Clone via internal Arc). Reached only
// through the public TCP API.
//
// A socket wait holds no pool worker (item 1156, ruled 2026-11-10: Term is identical on every backend). Every socket is
// non-blocking, and each accept, read and write is a future the program's loop re-polls: an attempt that would block
// answers pending, so any number of sockets wait at once, as on node, whose sockets are not on libuv's pool either.
// While it waits it notes its descriptor with the loop (`crate::__term_wait_ready`, item 2140), and `__term_block_on`
// waits in kqueue/epoll/poll until it is ready rather than spinning. Off unix it notes a wake time in `__TERM_WAKE`,
// backing off up to 8 ms while quiet. Resolving, binding, connecting and TLS handshakes are HANDED BACK through
// `crate::__term_hand_back`. `secure: true` always performs real TLS and refuses plaintext fallback. `close` and
// `close_server` immediately shut down sockets / drop listeners, and transient `accept` errors retry cleanly without
// panicking.
mod tcp {
    use std::io::{Read, Write};
    use std::net::{Shutdown, SocketAddr, TcpListener, TcpStream, ToSocketAddrs};
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{Arc, Mutex};

    // the longest a quiet socket waits between two attempts off unix, in microseconds
    #[cfg(not(unix))]
    const QUIET_MOST: u64 = 8000;

    enum TlsState {
        Client(tokio_rustls::rustls::ClientConnection),
        Server(tokio_rustls::rustls::ServerConnection),
    }

    impl TlsState {
        fn read_from(&mut self, stream: &TcpStream, buf: &mut [u8]) -> std::io::Result<usize> {
            let mut s = stream;
            match self {
                TlsState::Client(conn) => tokio_rustls::rustls::Stream::new(conn, &mut s).read(buf),
                TlsState::Server(conn) => tokio_rustls::rustls::Stream::new(conn, &mut s).read(buf),
            }
        }

        fn write_to(&mut self, stream: &TcpStream, data: &[u8]) -> std::io::Result<usize> {
            let mut s = stream;
            match self {
                TlsState::Client(conn) => {
                    let mut tls = tokio_rustls::rustls::Stream::new(conn, &mut s);
                    let written = tls.write(data)?;
                    let _ = tls.flush();
                    Ok(written)
                }
                TlsState::Server(conn) => {
                    let mut tls = tokio_rustls::rustls::Stream::new(conn, &mut s);
                    let written = tls.write(data)?;
                    let _ = tls.flush();
                    Ok(written)
                }
            }
        }

        fn close_notify(&mut self, stream: &TcpStream) {
            let mut s = stream;
            match self {
                TlsState::Client(conn) => {
                    conn.send_close_notify();
                    let _ = conn.write_tls(&mut s);
                }
                TlsState::Server(conn) => {
                    conn.send_close_notify();
                    let _ = conn.write_tls(&mut s);
                }
            }
        }
    }

    struct ConnectionInner {
        stream: Option<TcpStream>,
        tls: Option<Mutex<TlsState>>,
        closed: AtomicBool,
    }

    #[derive(Clone)]
    pub struct Connection(Arc<ConnectionInner>);

    impl Connection {
        fn open(stream: TcpStream, tls: Option<TlsState>) -> Self {
            Self(Arc::new(ConnectionInner {
                stream: Some(stream),
                tls: tls.map(Mutex::new),
                closed: AtomicBool::new(false),
            }))
        }

        fn closed_placeholder() -> Self {
            Self(Arc::new(ConnectionInner {
                stream: None,
                tls: None,
                closed: AtomicBool::new(true),
            }))
        }
    }

    struct ListenerInner {
        listener: Mutex<Option<TcpListener>>,
        address: Option<SocketAddr>,
        tls: Option<Arc<tokio_rustls::rustls::ServerConfig>>,
        closed: AtomicBool,
    }

    #[derive(Clone)]
    pub struct Listener(Arc<ListenerInner>);

    impl Listener {
        pub fn local_addr(&self) -> std::io::Result<SocketAddr> {
            if let Ok(guard) = self.0.listener.lock() {
                if let Some(ref listener) = *guard {
                    return listener.local_addr();
                }
            }
            self.0
                .address
                .ok_or_else(|| std::io::Error::new(std::io::ErrorKind::NotConnected, "listener closed"))
        }

        pub fn is_secure(&self) -> bool {
            self.0.tls.is_some()
        }
    }

    // load trusted root CAs from custom pin, bundled Mozilla roots, or OS trust store
    fn load_root_certs() -> Result<tokio_rustls::rustls::RootCertStore, String> {
        let mut store = tokio_rustls::rustls::RootCertStore::empty();
        for env_name in ["FATE_TLS_CA_CERT", "TERM_TLS_CA_CERT", "SSL_CERT_FILE"] {
            if let Ok(path) = std::env::var(env_name) {
                let trimmed = path.trim();
                if !trimmed.is_empty() {
                    let bytes = std::fs::read(trimmed)
                        .map_err(|error| format!("connect tls: {} ({}): {}", env_name, trimmed, error))?;
                    let certs: Vec<_> = rustls_pemfile::certs(&mut bytes.as_slice())
                        .filter_map(|res| res.ok())
                        .collect();
                    if !certs.is_empty() {
                        store.add_parsable_certificates(certs);
                    } else if !bytes.is_empty() {
                        let _ = store.add(tokio_rustls::rustls::pki_types::CertificateDer::from(bytes));
                    }
                    if !store.is_empty() {
                        return Ok(store);
                    }
                    return Err(format!("connect tls: no valid certificates in {}", trimmed));
                }
            }
        }
        let bundled = std::env::var("FATE_TLS_ROOTS")
            .map(|value| value.trim().eq_ignore_ascii_case("bundled"))
            .unwrap_or(false);
        if !bundled {
            store.add_parsable_certificates(rustls_native_certs::load_native_certs().certs);
        }
        if store.is_empty() {
            store.extend(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
        }
        Ok(store)
    }

    fn build_server_tls(certificate: &str, key: &str) -> Result<Arc<tokio_rustls::rustls::ServerConfig>, String> {
        if certificate.trim().is_empty() || key.trim().is_empty() {
            return Err("listen tls: certificate and key are required when secure is true".to_string());
        }
        let chain = rustls_pemfile::certs(&mut certificate.as_bytes())
            .collect::<Result<Vec<_>, _>>()
            .map_err(|error| format!("listen tls: invalid certificate: {}", error))?;
        if chain.is_empty() {
            return Err("listen tls: certificate chain is empty".to_string());
        }
        let private = rustls_pemfile::private_key(&mut key.as_bytes())
            .map_err(|error| format!("listen tls: invalid private key: {}", error))?
            .ok_or_else(|| "listen tls: private key not found".to_string())?;
        let config = tokio_rustls::rustls::ServerConfig::builder()
            .with_no_client_auth()
            .with_single_cert(chain, private)
            .map_err(|error| format!("listen tls: server config: {}", error))?;
        Ok(Arc::new(config))
    }

    // one socket call retried each time the loop polls it, until it no longer would block. `fd` is the socket it waits
    // on, to read or, when `write`, to write. `tries` paces the wait off unix
    #[allow(dead_code)]
    struct Attempt<T, F: FnMut() -> std::io::Result<T> + Unpin> {
        call: F,
        fd: i32,
        write: bool,
        tries: u32,
    }

    impl<T, F: FnMut() -> std::io::Result<T> + Unpin> std::future::Future for Attempt<T, F> {
        type Output = std::io::Result<T>;
        fn poll(
            self: std::pin::Pin<&mut Self>,
            cx: &mut std::task::Context<'_>,
        ) -> std::task::Poll<std::io::Result<T>> {
            let this = self.get_mut();
            loop {
                match (this.call)() {
                    Err(error) if error.kind() == std::io::ErrorKind::Interrupted => continue,
                    Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                        wait(this.fd, this.write, &mut this.tries);
                        cx.waker().wake_by_ref();
                        return std::task::Poll::Pending;
                    }
                    answer => {
                        crate::__term_progressed();
                        return std::task::Poll::Ready(answer);
                    }
                }
            }
        }
    }

    // a socket that would block waits until the loop's kqueue/epoll/poll says it is ready
    #[cfg(unix)]
    fn wait(fd: i32, write: bool, _tries: &mut u32) {
        if fd >= 0 {
            crate::__term_wait_ready(fd, write);
        } else {
            crate::__term_wait_ring();
        }
    }

    // off unix: the first retry on the next round, then 50 us doubling up to QUIET_MOST
    #[cfg(not(unix))]
    fn wait(_fd: i32, _write: bool, tries: &mut u32) {
        let quiet = if *tries == 0 {
            0
        } else {
            (50u64 << (*tries - 1).min(16)).min(QUIET_MOST)
        };
        *tries = tries.saturating_add(1);
        let at = std::time::Instant::now() + std::time::Duration::from_micros(quiet);
        crate::__TERM_WAKE.with(|wake| wake.set(Some(wake.get().map_or(at, |soonest| soonest.min(at)))));
    }

    #[cfg(unix)]
    fn descriptor(socket: &impl std::os::unix::io::AsRawFd) -> i32 {
        socket.as_raw_fd()
    }

    #[cfg(not(unix))]
    fn descriptor<S>(_socket: &S) -> i32 {
        -1
    }

    fn attempt<T, F: FnMut() -> std::io::Result<T> + Unpin>(fd: i32, write: bool, call: F) -> Attempt<T, F> {
        Attempt { call, fd, write, tries: 0 }
    }

    // a listener as tokio::net::TcpListener::bind made it: SO_REUSEADDR on unix (node's listen sets it too), so a
    // server started again at once is not refused while the last one's closed connections wait out TIME_WAIT. std's
    // own bind does not set it. tokio's TcpSocket builds the socket and binds it with no reactor (only its `listen`
    // registers one), and the bound descriptor becomes a std listener.
    #[cfg(unix)]
    fn bind_listener(address: SocketAddr) -> std::io::Result<TcpListener> {
        use std::os::unix::io::{FromRawFd, IntoRawFd};

        let socket = if address.is_ipv4() {
            tokio::net::TcpSocket::new_v4()?
        } else {
            tokio::net::TcpSocket::new_v6()?
        };
        socket.set_reuseaddr(true)?;
        socket.bind(address)?;
        let descriptor = socket.into_raw_fd();
        // owned from here, so an early return below closes it
        let listener = unsafe { TcpListener::from_raw_fd(descriptor) };
        // tokio's own backlog
        if unsafe { libc::listen(descriptor, 1024) } != 0 {
            return Err(std::io::Error::last_os_error());
        }
        listener.set_nonblocking(true)?;
        Ok(listener)
    }

    #[cfg(not(unix))]
    fn bind_listener(address: SocketAddr) -> std::io::Result<TcpListener> {
        let listener = TcpListener::bind(address)?;
        listener.set_nonblocking(true)?;
        Ok(listener)
    }

    // each address the host resolves to, tried in order, as tokio's bind does
    fn listen_at(at: String) -> std::io::Result<TcpListener> {
        let mut last = None;
        for address in at.to_socket_addrs()? {
            match bind_listener(address) {
                Ok(listener) => return Ok(listener),
                Err(error) => last = Some(error),
            }
        }
        Err(last.unwrap_or_else(|| {
            std::io::Error::new(
                std::io::ErrorKind::InvalidInput,
                "could not resolve to any address",
            )
        }))
    }

    // A connect or a listen the system refuses answers Err with the host's words, and network/tcp.tree raises it as
    // `failure`, as node's and kotlin's raise their host error (item 1808). When `secure` is true, real TLS is always
    // required and plaintext fallback is refused.
    pub async fn connect(host: String, port: i64, secure: bool) -> Result<Connection, String> {
        let at = format!("{}:{}", host, port);
        crate::__term_hand_back(move || {
            let mut stream = TcpStream::connect(&at).map_err(|error| format!("connect {}: {}", at, error))?;
            if secure {
                let roots = load_root_certs()?;
                let config = tokio_rustls::rustls::ClientConfig::builder()
                    .with_root_certificates(roots)
                    .with_no_client_auth();
                let server_name = tokio_rustls::rustls::pki_types::ServerName::try_from(host.clone())
                    .map_err(|error| format!("connect tls {}: invalid server name: {}", at, error))?;
                let mut tls = tokio_rustls::rustls::ClientConnection::new(Arc::new(config), server_name)
                    .map_err(|error| format!("connect tls {}: {}", at, error))?;
                while tls.is_handshaking() {
                    tls.complete_io(&mut stream)
                        .map_err(|error| format!("connect tls {}: {}", at, error))?;
                }
                stream
                    .set_nonblocking(true)
                    .map_err(|error| format!("connect tls {}: {}", at, error))?;
                Ok(Connection::open(stream, Some(TlsState::Client(tls))))
            } else {
                stream
                    .set_nonblocking(true)
                    .map_err(|error| format!("connect {}: {}", at, error))?;
                Ok(Connection::open(stream, None))
            }
        })
        .await
    }

    pub async fn listen(
        port: i64,
        host: String,
        secure: bool,
        certificate: String,
        key: String,
    ) -> Result<Listener, String> {
        let at = format!("{}:{}", host, port);
        crate::__term_hand_back(move || {
            let tls = if secure {
                Some(build_server_tls(&certificate, &key)?)
            } else {
                None
            };
            let listener = listen_at(at.clone()).map_err(|error| format!("listen {}: {}", at, error))?;
            let address = listener.local_addr().ok();
            Ok(Listener(Arc::new(ListenerInner {
                listener: Mutex::new(Some(listener)),
                address,
                tls,
                closed: AtomicBool::new(false),
            })))
        })
        .await
    }

    // whether a connect or a listen was refused
    pub fn refused<T>(opened: Result<T, String>) -> bool {
        opened.is_err()
    }

    // the host's words for a refused connect or listen
    pub fn refusal<T>(opened: Result<T, String>) -> String {
        opened.err().unwrap_or_default()
    }

    // the socket a connect or a listen opened, asked only once `refused` said it was not
    pub fn opened<T>(opened: Result<T, String>) -> T {
        match opened {
            Ok(socket) => socket,
            Err(note) => panic!("defect: a refused tcp socket was used: {}", note),
        }
    }

    pub fn is_secure(listener: Listener) -> bool {
        listener.is_secure()
    }

    pub fn bound_port(listener: Listener) -> i64 {
        listener.local_addr().map(|address| address.port() as i64).unwrap_or(0)
    }

    // accept the next incoming connection, retrying transient accept or TLS-handshake errors instead of panicking
    pub async fn accept(listener: Listener) -> Connection {
        loop {
            if listener.0.closed.load(Ordering::SeqCst) {
                return Connection::closed_placeholder();
            }
            let fd = match listener.0.listener.lock() {
                Ok(guard) => match guard.as_ref() {
                    Some(sock) => descriptor(sock),
                    None => return Connection::closed_placeholder(),
                },
                Err(_) => return Connection::closed_placeholder(),
            };
            let accepted = attempt(fd, false, || {
                if listener.0.closed.load(Ordering::SeqCst) {
                    return Err(std::io::Error::new(
                        std::io::ErrorKind::NotConnected,
                        "listener closed",
                    ));
                }
                let guard = listener
                    .0
                    .listener
                    .lock()
                    .map_err(|_| std::io::Error::new(std::io::ErrorKind::Other, "listener lock poisoned"))?;
                match guard.as_ref() {
                    Some(sock) => sock.accept(),
                    None => Err(std::io::Error::new(
                        std::io::ErrorKind::NotConnected,
                        "listener closed",
                    )),
                }
            })
            .await;

            let mut stream = match accepted {
                Ok((stream, _)) => stream,
                Err(_) if listener.0.closed.load(Ordering::SeqCst) => {
                    return Connection::closed_placeholder();
                }
                Err(error)
                    if matches!(
                        error.kind(),
                        std::io::ErrorKind::ConnectionReset
                            | std::io::ErrorKind::ConnectionAborted
                            | std::io::ErrorKind::BrokenPipe
                            | std::io::ErrorKind::TimedOut
                            | std::io::ErrorKind::Interrupted
                    ) =>
                {
                    continue;
                }
                Err(_) => {
                    // transient fd/resource exhaustion (EMFILE/ENFILE/ENOBUFS): back off briefly and retry
                    crate::__term_sleep(10).await;
                    continue;
                }
            };

            if let Some(server_config) = listener.0.tls.clone() {
                let handshaken = crate::__term_hand_back(move || -> Result<Connection, String> {
                    // ensure blocking mode during TLS handshake so complete_io finishes cleanly
                    stream
                        .set_nonblocking(false)
                        .map_err(|error| error.to_string())?;
                    let mut tls = tokio_rustls::rustls::ServerConnection::new(server_config)
                        .map_err(|error| error.to_string())?;
                    while tls.is_handshaking() {
                        tls.complete_io(&mut stream).map_err(|error| error.to_string())?;
                    }
                    stream
                        .set_nonblocking(true)
                        .map_err(|error| error.to_string())?;
                    Ok(Connection::open(stream, Some(TlsState::Server(tls))))
                })
                .await;
                match handshaken {
                    Ok(conn) => return conn,
                    Err(_) => continue,
                }
            }

            // linux gives an accepted socket blocking mode whatever its listener's, and the BSDs pass the listener's on
            if stream.set_nonblocking(true).is_err() {
                continue;
            }
            return Connection::open(stream, None);
        }
    }

    // what one read gives, up to 64 KiB, or the empty text at the end of the stream or on an error
    pub async fn read(connection: Connection) -> String {
        if connection.0.closed.load(Ordering::SeqCst) {
            return String::new();
        }
        let stream = match connection.0.stream.as_ref() {
            Some(stream) => stream,
            None => return String::new(),
        };
        let fd = descriptor(stream);
        let mut buffer = vec![0u8; 65536];
        let count = attempt(fd, false, || {
            if connection.0.closed.load(Ordering::SeqCst) {
                return Ok(0);
            }
            if let Some(ref tls) = connection.0.tls {
                let mut guard = tls
                    .lock()
                    .map_err(|_| std::io::Error::new(std::io::ErrorKind::Other, "tls lock poisoned"))?;
                guard.read_from(stream, &mut buffer)
            } else {
                (&*stream).read(&mut buffer)
            }
        })
        .await;
        match count {
            Ok(count) => String::from_utf8_lossy(&buffer[..count]).to_string(),
            Err(_) => String::new(),
        }
    }

    // how many bytes one write took, 0 on an error
    pub async fn write(connection: Connection, data: String) -> i64 {
        if connection.0.closed.load(Ordering::SeqCst) {
            return 0;
        }
        let stream = match connection.0.stream.as_ref() {
            Some(stream) => stream,
            None => return 0,
        };
        let fd = descriptor(stream);
        let bytes = data.as_bytes();
        attempt(fd, true, || {
            if connection.0.closed.load(Ordering::SeqCst) {
                return Err(std::io::Error::new(std::io::ErrorKind::BrokenPipe, "connection closed"));
            }
            if let Some(ref tls) = connection.0.tls {
                let mut guard = tls
                    .lock()
                    .map_err(|_| std::io::Error::new(std::io::ErrorKind::Other, "tls lock poisoned"))?;
                guard.write_to(stream, bytes)
            } else {
                (&*stream).write(bytes)
            }
        })
        .await
        .map(|count| count as i64)
        .unwrap_or(0)
    }

    // send TLS close_notify if secure and shut down both halves of the TCP socket immediately
    pub async fn close(connection: Connection) {
        if connection.0.closed.swap(true, Ordering::SeqCst) {
            return;
        }
        if let Some(ref stream) = connection.0.stream {
            if let Some(ref tls) = connection.0.tls {
                if let Ok(mut guard) = tls.lock() {
                    guard.close_notify(stream);
                }
            }
            let _ = stream.shutdown(Shutdown::Both);
        }
        #[cfg(unix)]
        crate::__term_ring();
    }

    // drop the underlying TcpListener immediately so the bound port is released right away
    pub async fn close_server(listener: Listener) {
        listener.0.closed.store(true, Ordering::SeqCst);
        if let Ok(mut guard) = listener.0.listener.lock() {
            *guard = None;
        }
        #[cfg(unix)]
        crate::__term_ring();
    }
}
