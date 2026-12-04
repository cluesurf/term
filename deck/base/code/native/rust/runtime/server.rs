// HTTP server runtime: a blocking std::net accept loop, no async runtime. Each connection reads one
// HTTP/1.1 request (request line, bounded headers up to 64 KiB, bounded Content-Length body up to 64 MiB), hands the
// normalized `Request` record to the seed handler, and writes the handler's `Response` back with Connection: close.
// The `Request` and `Response` forms come from the emitted program this shim is prepended to (`use super::*`).
mod runtime {
    use super::*;
    use std::io::{BufRead, BufReader, Read, Write};
    use std::time::Duration;

    const MAX_HEADER_BYTES: usize = 64 * 1024;
    const MAX_HEADERS: usize = 256;
    const MAX_BODY_BYTES: usize = 64 * 1024 * 1024;
    const IO_TIMEOUT: Duration = Duration::from_secs(30);

    pub fn serve(
        port: i64,
        host: String,
        handler: std::rc::Rc<dyn Fn(Request) -> Response>,
    ) {
        if port < 0 || port > 65535 {
            eprintln!("server: invalid port {}", port);
            return;
        }
        let listener = match std::net::TcpListener::bind((host.as_str(), port as u16)) {
            Ok(listener) => listener,
            Err(error) => {
                eprintln!("server: bind {}:{} failed: {}", host, port, error);
                return;
            }
        };

        for stream in listener.incoming() {
            let stream = match stream {
                Ok(s) => s,
                Err(_) => continue,
            };

            handle(stream, handler.clone());
        }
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
        handler: std::rc::Rc<dyn Fn(Request) -> Response>,
    ) {
        let _ = stream.set_read_timeout(Some(IO_TIMEOUT));
        let _ = stream.set_write_timeout(Some(IO_TIMEOUT));

        let mut reader = BufReader::new(match stream.try_clone() {
            Ok(s) => s,
            Err(_) => return,
        });

        let mut header_bytes: usize = 0;
        let line = match read_line_bounded(&mut reader, MAX_HEADER_BYTES) {
            Ok(Some(line)) => {
                header_bytes += line.len();
                line
            }
            Ok(None) => return,
            Err(true) => {
                write_error(&mut stream, 431, "Request Header Fields Too Large");
                return;
            }
            Err(false) => return,
        };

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
            let remaining = MAX_HEADER_BYTES.saturating_sub(header_bytes);
            if remaining == 0 || header_count >= MAX_HEADERS {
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
                Err(false) => return,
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
                    if parsed > MAX_BODY_BYTES {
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

        let request = Request {
            method,
            url,
            path,
            query,
            headers,
            body: String::from_utf8_lossy(&body).to_string(),
            dock: std::rc::Rc::new(()),
        };
        let response = handler(request);
        let mut text = format!(
            "HTTP/1.1 {} \r\nConnection: close\r\n",
            response.status,
        );

        for header in response.headers.borrow().iter() {
            text.push_str(&format!("{}: {}\r\n", header.name, header.value));
        }

        text.push_str(&format!(
            "Content-Length: {}\r\n\r\n{}",
            response.body.len(),
            response.body,
        ));
        let _ = stream.write_all(text.as_bytes());
    }
}
