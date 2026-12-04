// TCP runtime over std::net. The opaque handle a seed connection / listener holds is an Arc-wrapped TcpStream /
// TcpListener (Arc so the handle is Clone, which every emitted struct derives; std's Read and Write are implemented
// for &TcpStream and accept takes &self, so a shared reference is enough). Reached only through the public TCP API.
//
// A socket wait holds no pool worker (item 1156, ruled 2026-11-10: Term is identical on every backend). Every socket is
// non-blocking, and each accept, read and write is a future the program's loop re-polls: an attempt that would block
// answers pending, so any number of sockets wait at once, as on node, whose sockets are not on libuv's pool either.
// While it waits it notes its descriptor with the loop (`crate::__term_wait_ready`, item 2140), and `__term_block_on`
// waits in poll(2) until it is ready rather than stopping with the defect or spinning. Off unix it notes a wake time in
// the loop's `__TERM_WAKE`, as a timer does: soon at first, backing off to 8 ms while the socket stays quiet. Resolving
// and binding a listener and connecting, which end on their own, are HANDED BACK
// (note/project/term/decision/001-native-work-hands-back-to-the-loop.md) through `crate::__term_hand_back`, as aio.rs
// does for a read. tokio::net sockets needed a tokio reactor, which Term's own loop does not have (item 1151).
mod tcp {
    use std::io::{Read, Write};
    use std::net::{SocketAddr, TcpListener, TcpStream, ToSocketAddrs};
    use std::sync::Arc;

    // the longest a quiet socket waits between two attempts, in microseconds
    #[cfg(not(unix))]
    const QUIET_MOST: u64 = 8000;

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

    // a socket that would block waits until the loop's poll(2) says it is ready
    #[cfg(unix)]
    fn wait(fd: i32, write: bool, _tries: &mut u32) {
        crate::__term_wait_ready(fd, write);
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
    // `failure`, as node's and kotlin's raise their host error (item 1808). It was an expect, a panic no catch takes,
    // which ended the program
    pub async fn connect(host: String, port: i64, _secure: bool) -> Result<Arc<TcpStream>, String> {
        let at = format!("{}:{}", host, port);
        crate::__term_hand_back(move || {
            let open = || -> std::io::Result<TcpStream> {
                let stream = TcpStream::connect(&at)?;
                stream.set_nonblocking(true)?;
                Ok(stream)
            };
            open().map(Arc::new).map_err(|error| format!("connect {}: {}", at, error))
        })
        .await
    }

    pub async fn listen(
        port: i64,
        host: String,
        _secure: bool,
        _certificate: String,
        _key: String,
    ) -> Result<Arc<TcpListener>, String> {
        let at = format!("{}:{}", host, port);
        crate::__term_hand_back(move || {
            listen_at(at.clone()).map(Arc::new).map_err(|error| format!("listen {}: {}", at, error))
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

    pub async fn accept(listener: Arc<TcpListener>) -> Arc<TcpStream> {
        let fd = descriptor(&*listener);
        let (stream, _) = attempt(fd, false, move || listener.accept()).await.expect("tcp accept");
        // linux gives an accepted socket blocking mode whatever its listener's, and the BSDs pass the listener's on
        stream.set_nonblocking(true).expect("tcp accept");
        Arc::new(stream)
    }

    // what one read gives, up to 64 KiB, or the empty text at the end of the stream or on an error
    pub async fn read(stream: Arc<TcpStream>) -> String {
        let mut buffer = vec![0u8; 65536];
        let count = attempt(descriptor(&*stream), false, || (&*stream).read(&mut buffer)).await;
        match count {
            Ok(count) => String::from_utf8_lossy(&buffer[..count]).to_string(),
            Err(_) => String::new(),
        }
    }

    // how many bytes one write took, 0 on an error
    pub async fn write(stream: Arc<TcpStream>, data: String) -> i64 {
        attempt(descriptor(&*stream), true, || (&*stream).write(data.as_bytes()))
            .await
            .map(|count| count as i64)
            .unwrap_or(0)
    }

    // the socket closes when the last Arc to it drops; there is no explicit close.
    pub async fn close(_stream: Arc<TcpStream>) {}

    pub async fn close_server(_listener: Arc<TcpListener>) {}
}
