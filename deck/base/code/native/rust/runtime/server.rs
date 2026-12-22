// HTTP server runtime: a blocking std::net accept loop, no async runtime. Each connection reads one
// HTTP/1.1 request (request line, bounded headers up to 64 KiB by default, bounded Content-Length body up to 10 MiB
// by default, configurable via ServerLimits or TERM_SERVER_* env vars, with read/write/idle timeouts), hands the
// normalized request fields to the plain seed handler, and writes the handler's response back with Connection: close.
// Bind/port failures return a typed `TermException` via `serve_checked` instead of panicking.
// Self-contained with zero user-type imports so this shim compiles inside `term_shims`.
mod runtime {
    use std::cell::RefCell;
    use std::io::{BufRead, BufReader, Read, Write};
    use std::rc::Rc;
    use std::time::Duration;

    type Texts = Rc<RefCell<Vec<String>>>;
    type Headers = Rc<RefCell<crate::TermMap<String, String>>>;
    pub type Handler =
        Rc<dyn Fn(String, String, String, String, Headers, String, Rc<dyn std::any::Any>) -> Texts>;

    pub const DEFAULT_MAX_HEADER_BYTES: usize = 64 * 1024;
    pub const DEFAULT_MAX_HEADERS: usize = 256;
    pub const DEFAULT_MAX_BODY_BYTES: usize = 10 * 1024 * 1024;
    pub const DEFAULT_READ_TIMEOUT_MS: u64 = 30_000;
    pub const DEFAULT_WRITE_TIMEOUT_MS: u64 = 30_000;
    pub const DEFAULT_IDLE_TIMEOUT_MS: u64 = 60_000;

    #[derive(Clone, Copy, Debug)]
    pub struct ServerLimits {
        pub max_header_bytes: usize,
        pub max_headers: usize,
        pub max_body_bytes: usize,
        pub read_timeout: Duration,
        pub write_timeout: Duration,
        pub idle_timeout: Duration,
    }

    impl Default for ServerLimits {
        fn default() -> Self {
            Self {
                max_header_bytes: DEFAULT_MAX_HEADER_BYTES,
                max_headers: DEFAULT_MAX_HEADERS,
                max_body_bytes: DEFAULT_MAX_BODY_BYTES,
                read_timeout: Duration::from_millis(DEFAULT_READ_TIMEOUT_MS),
                write_timeout: Duration::from_millis(DEFAULT_WRITE_TIMEOUT_MS),
                idle_timeout: Duration::from_millis(DEFAULT_IDLE_TIMEOUT_MS),
            }
        }
    }

    impl ServerLimits {
        pub fn from_env() -> Self {
            let env_usize = |name: &str, fallback: usize| -> usize {
                std::env::var(name)
                    .ok()
                    .and_then(|v| v.trim().parse::<usize>().ok())
                    .filter(|&v| v > 0)
                    .unwrap_or(fallback)
            };
            let env_ms = |name: &str, fallback: u64| -> Duration {
                let ms = std::env::var(name)
                    .ok()
                    .and_then(|v| v.trim().parse::<u64>().ok())
                    .filter(|&v| v > 0)
                    .unwrap_or(fallback);
                Duration::from_millis(ms)
            };
            Self {
                max_header_bytes: env_usize("TERM_SERVER_MAX_HEADER_BYTES", DEFAULT_MAX_HEADER_BYTES),
                max_headers: env_usize("TERM_SERVER_MAX_HEADERS", DEFAULT_MAX_HEADERS),
                max_body_bytes: env_usize("TERM_SERVER_MAX_BODY_BYTES", DEFAULT_MAX_BODY_BYTES),
                read_timeout: env_ms("TERM_SERVER_READ_TIMEOUT_MS", DEFAULT_READ_TIMEOUT_MS),
                write_timeout: env_ms("TERM_SERVER_WRITE_TIMEOUT_MS", DEFAULT_WRITE_TIMEOUT_MS),
                idle_timeout: env_ms("TERM_SERVER_IDLE_TIMEOUT_MS", DEFAULT_IDLE_TIMEOUT_MS),
            }
        }
    }

    pub fn serve(
        port: i64,
        host: String,
        handler: Handler,
    ) {
        if let Err(error) = serve_checked(port, host, handler, ServerLimits::from_env()) {
            eprintln!("server: {}", error);
        }
    }

    pub fn serve_checked(
        port: i64,
        host: String,
        handler: Handler,
        limits: ServerLimits,
    ) -> Result<(), crate::TermException> {
        if port < 0 || port > 65535 {
            return Err(crate::term_fail(format!("server: invalid port {}", port)));
        }
        let listener = std::net::TcpListener::bind((host.as_str(), port as u16))
            .map_err(|error| crate::term_fail(format!("server: bind {}:{} failed: {}", host, port, error)))?;

        for stream in listener.incoming() {
            let stream = match stream {
                Ok(s) => s,
                Err(_) => continue,
            };

            handle(stream, handler.clone(), limits);
        }
        Ok(())
    }

    fn write_error(out: &mut std::net::TcpStream, status: u16, reason: &str) {
        let reply = format!(
            "HTTP/1.1 {} {}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n",
            status, reason,
        );
        let _ = out.write_all(reply.as_bytes());
    }

    // read at most `limit` bytes of one line so an unterminated line cannot exhaust memory
    fn read_line_bounded<R: BufRead>(reader: &mut R, limit: usize) -> Result<Option<String>, bool> {
        let mut raw = Vec::new();
        let read = match reader.take((limit + 1) as u64).read_until(b'\n', &mut raw) {
            Ok(n) => n,
            Err(_) => return Err(false),
        };
        if read == 0 {
            return Ok(None);
        }
        if raw.len() > limit {
            return Err(true);
        }
        Ok(Some(String::from_utf8_lossy(&raw).to_string()))
    }

    fn handle(
        mut stream: std::net::TcpStream,
        handler: Handler,
        limits: ServerLimits,
    ) {
        let initial_read = limits.read_timeout.min(limits.idle_timeout);
        let _ = stream.set_read_timeout(Some(initial_read));
        let _ = stream.set_write_timeout(Some(limits.write_timeout));

        let mut reader = BufReader::new(match stream.try_clone() {
            Ok(s) => s,
            Err(_) => return,
        });

        let mut header_bytes: usize = 0;
        let line = match read_line_bounded(&mut reader, limits.max_header_bytes) {
            Ok(Some(line)) => {
                header_bytes += line.len();
                line
            }
            Ok(None) => return,
            Err(true) => {
                write_error(&mut stream, 431, "Request Header Fields Too Large");
                return;
            }
            Err(false) => {
                write_error(&mut stream, 408, "Request Timeout");
                return;
            }
        };

        let _ = stream.set_read_timeout(Some(limits.read_timeout));

        let mut parts = line.split_whitespace();
        let method = parts.next().unwrap_or("GET").to_string();
        let url = parts.next().unwrap_or("/").to_string();
        let (path, query) = match url.split_once('?') {
            Some((p, q)) => (p.to_string(), q.to_string()),
            None => (url.clone(), String::new()),
        };

        let headers: std::rc::Rc<
            std::cell::RefCell<crate::TermMap<String, String>>,
        > = std::rc::Rc::new(std::cell::RefCell::new(
            crate::TermMap::new(),
        ));
        let mut length: usize = 0;
        let mut header_count: usize = 0;

        loop {
            let remaining = limits.max_header_bytes.saturating_sub(header_bytes);
            if remaining == 0 || header_count >= limits.max_headers {
                write_error(&mut stream, 431, "Request Header Fields Too Large");
                return;
            }
            let header = match read_line_bounded(&mut reader, remaining) {
                Ok(Some(header)) => {
                    header_bytes += header.len();
                    header
                }
                Ok(None) => break,
                Err(true) => {
                    write_error(&mut stream, 431, "Request Header Fields Too Large");
                    return;
                }
                Err(false) => {
                    write_error(&mut stream, 408, "Request Timeout");
                    return;
                }
            };

            let trimmed = header.trim_end();

            if trimmed.is_empty() {
                break;
            }

            header_count += 1;

            if let Some((name, value)) = trimmed.split_once(':') {
                let name = name.trim().to_lowercase();
                let value = value.trim().to_string();

                if name == "content-length" {
                    let parsed = match value.parse::<usize>() {
                        Ok(n) => n,
                        Err(_) => {
                            write_error(&mut stream, 400, "Bad Request");
                            return;
                        }
                    };
                    if parsed > limits.max_body_bytes {
                        write_error(&mut stream, 413, "Payload Too Large");
                        return;
                    }
                    length = parsed;
                }

                headers.borrow_mut().insert(name, value);
            }
        }

        // allocate incrementally via take() instead of pre-allocating `vec![0u8; length]` before bytes arrive
        let mut body = Vec::with_capacity(length.min(65536));
        if length > 0 {
            if reader.take(length as u64).read_to_end(&mut body).is_err() || body.len() != length {
                return;
            }
        }

        let answered = handler(
            method,
            url,
            path,
            query,
            headers,
            String::from_utf8_lossy(&body).to_string(),
            Rc::new(()),
        );
        let parts = answered.borrow();
        let status = parts.get(0).map(|s| s.as_str()).unwrap_or("200");
        let resp_body = parts.get(1).map(|s| s.as_str()).unwrap_or("");
        let mut text = format!("HTTP/1.1 {} \r\nConnection: close\r\n", status);

        let mut at = 4;
        while at + 1 < parts.len() {
            text.push_str(&format!("{}: {}\r\n", parts[at], parts[at + 1]));
            at += 2;
        }

        text.push_str(&format!(
            "Content-Length: {}\r\n\r\n{}",
            resp_body.len(),
            resp_body,
        ));
        let _ = stream.write_all(text.as_bytes());
    }
}
