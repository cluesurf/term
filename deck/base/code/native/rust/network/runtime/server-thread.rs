// The rust HTTP server's thread, written into both server shims (network/runtime/server.rs `mod runtime`, and
// network/runtime/server-serve.rs `mod serving`) by their `// runtime-include:` line, so each module has its own copy
// and a program that loads both builds. Nothing here names the program's executor: `serve` reaches it from a program
// that has none. Item term-self-host-001-1218; the design is in server.rs's header.
    use bytes::Bytes;
    use http_body_util::BodyExt;
    use hyper::server::conn::http1;
    use hyper::service::service_fn;
    use hyper_util::rt::TokioIo;
    use std::cell::RefCell;
    use crate::TermMap;
    use std::rc::Rc;

    type Texts = Rc<RefCell<Vec<String>>>;
    type Headers = Rc<RefCell<TermMap<String, String>>>;

    // network/server/plain `answer-plain` over the program's handler: method, url, path, query, headers, body, dock
    pub type Handler =
        Rc<dyn Fn(String, String, String, String, Headers, String, Rc<dyn std::any::Any>) -> Texts>;

    // one request, handed from the server thread to the program's, and the way its answer goes back
    struct Asked {
        method: String,
        url: String,
        path: String,
        query: String,
        headers: Vec<(String, String)>,
        body: String,
        reply: tokio::sync::oneshot::Sender<Answer>,
    }

    // the body as the bytes that go out: a text body's utf8, or a bytes body as it is (item 1326), or the chunks of an
    // event stream as they come (`flow`, item term-self-host-001-1048, server-stream.rs)
    struct Answer {
        status: u16,
        headers: Vec<(String, String)>,
        body: Vec<u8>,
        flow: Option<tokio::sync::mpsc::UnboundedReceiver<Bytes>>,
    }

    // a response's body: the whole of it at once, or an event stream's chunks until its sender is dropped. hyper polls
    // a stream's body for its next chunk, and the channel wakes it when one is sent from the program's thread
    pub enum Out {
        Whole(Option<Bytes>),
        Flow(tokio::sync::mpsc::UnboundedReceiver<Bytes>),
    }

    impl hyper::body::Body for Out {
        type Data = Bytes;
        type Error = std::convert::Infallible;

        fn poll_frame(
            self: std::pin::Pin<&mut Self>,
            cx: &mut std::task::Context<'_>,
        ) -> std::task::Poll<Option<Result<hyper::body::Frame<Bytes>, Self::Error>>> {
            match self.get_mut() {
                Out::Whole(whole) => {
                    std::task::Poll::Ready(whole.take().map(|bytes| Ok(hyper::body::Frame::data(bytes))))
                }
                Out::Flow(chunks) => match chunks.poll_recv(cx) {
                    std::task::Poll::Ready(Some(bytes)) => {
                        std::task::Poll::Ready(Some(Ok(hyper::body::Frame::data(bytes))))
                    }
                    std::task::Poll::Ready(None) => std::task::Poll::Ready(None),
                    std::task::Poll::Pending => std::task::Poll::Pending,
                },
            }
        }

        fn is_end_stream(&self) -> bool {
            match self {
                Out::Whole(whole) => whole.is_none(),
                Out::Flow(_) => false,
            }
        }

        // a whole body's length is known, so it goes out with content-length as `Full` sent it; a stream's is not,
        // so it goes out chunked
        fn size_hint(&self) -> hyper::body::SizeHint {
            match self {
                Out::Whole(Some(bytes)) => hyper::body::SizeHint::with_exact(bytes.len() as u64),
                Out::Whole(None) => hyper::body::SizeHint::with_exact(0),
                Out::Flow(_) => hyper::body::SizeHint::default(),
            }
        }
    }

    // what the server thread hands back once its port is bound, with the port it is bound to (the OS's choice when
    // port 0 was asked, item 1326)
    struct Bound {
        halt: tokio::sync::oneshot::Sender<()>,
        closed: std::sync::mpsc::Receiver<()>,
        asked: std::sync::mpsc::Receiver<Asked>,
        port: i64,
    }

    // a bytes body from its hex, two digits a byte, as network/server/plain writes it
    fn unhex(text: &str) -> Vec<u8> {
        fn digit(at: u8) -> u8 {
            match at {
                b'0'..=b'9' => at - b'0',
                b'a'..=b'f' => at - b'a' + 10,
                b'A'..=b'F' => at - b'A' + 10,
                _ => 0,
            }
        }

        text.as_bytes()
            .chunks(2)
            .filter(|pair| pair.len() == 2)
            .map(|pair| (digit(pair[0]) << 4) | digit(pair[1]))
            .collect()
    }

    // one request answered by the program's handler, on the program's thread
    fn answer(handler: &Handler, asked: Asked) {
        let mut headers = TermMap::new();

        for (name, value) in asked.headers {
            headers.insert(name, value);
        }

        let said = handler(
            asked.method,
            asked.url,
            asked.path,
            asked.query,
            Rc::new(RefCell::new(headers)),
            asked.body,
            Rc::new(()),
        );
        let said = said.borrow();
        let status = said
            .first()
            .and_then(|status| status.trim().parse::<f64>().ok())
            .filter(|status| *status >= 100.0 && *status <= 999.0)
            .map(|status| status as u16)
            .unwrap_or(500);
        // `[status, body, hex, stream, name, value, ...]`: a bytes body comes as hex, and a text body as its utf8; a
        // stream's number names the event stream that is the body (item 1048)
        let hex = said.get(2).cloned().unwrap_or_default();
        let body = if hex.is_empty() {
            said.get(1).cloned().unwrap_or_default().into_bytes()
        } else {
            unhex(&hex)
        };
        let flow = said
            .get(3)
            .and_then(|id| id.trim().parse::<f64>().ok())
            .and_then(|id| crate::server_stream::take(id as i64));
        let mut pairs = Vec::new();
        let mut at = 4;

        while at + 1 < said.len() {
            pairs.push((said[at].clone(), said[at + 1].clone()));
            at += 2;
        }

        let _ = asked.reply.send(Answer {
            status,
            headers: pairs,
            body,
            flow,
        });
    }

    // the server thread: bound before this answers, so a caller's `start` answers with the port taken. `ring` is called
    // after each request is handed over and once the thread ends (its last sender dropped): server.rs passes the
    // program loop's `crate::__term_ring` (item 2142), so a loop waiting in poll(2) hears it; server-serve.rs, which
    // blocks on the channel itself and names no executor, passes nothing to do
    fn launch(
        port: i64,
        host: String,
        secure: bool,
        certificate: String,
        key: String,
        ring: fn(),
    ) -> Result<Bound, String> {
        let tls = if secure {
            match acceptor(&certificate, &key) {
                Some(acceptor) => Some(acceptor),
                None => return Err("server tls: certificate or key did not parse".to_string()),
            }
        } else {
            None
        };

        let (ready, readied) = std::sync::mpsc::channel::<Result<i64, String>>();
        let (halt, halted) = tokio::sync::oneshot::channel::<()>();
        let (close, closed) = std::sync::mpsc::channel::<()>();
        let (ask, asked) = std::sync::mpsc::channel::<Asked>();

        let spawned = std::thread::Builder::new()
            .name("term-server".to_string())
            .spawn(move || {
                // the runtime and the LocalSet are dropped before `close` is sent: that closes every connection
                // still open, kept-alive ones included, so the port is free when `stop` answers
                {
                    let runtime = match tokio::runtime::Builder::new_current_thread()
                        .enable_all()
                        .build()
                    {
                        Ok(runtime) => runtime,
                        Err(error) => {
                            let _ = ready.send(Err(format!("server runtime: {}", error)));
                            let _ = close.send(());
                            ring();

                            return;
                        }
                    };
                    let local = tokio::task::LocalSet::new();

                    local.block_on(&runtime, async move {
                        // tokio's bind sets SO_REUSEADDR on unix, as node's listen does
                        let listener =
                            match tokio::net::TcpListener::bind(format!("{}:{}", host, port)).await {
                                Ok(listener) => listener,
                                Err(error) => {
                                    let _ = ready
                                        .send(Err(format!("server bind {}:{}: {}", host, port, error)));

                                    return;
                                }
                            };
                        // the port it is bound to, which is the OS's choice when port 0 was asked
                        let bound = listener
                            .local_addr()
                            .map(|address| address.port() as i64)
                            .unwrap_or(port);
                        let _ = ready.send(Ok(bound));

                        accept(listener, tls, ask, halted, ring).await;
                    });

                    drop(local);
                    drop(runtime);
                }

                let _ = close.send(());
                ring();
            });

        if let Err(error) = spawned {
            return Err(format!("server thread: {}", error));
        }

        match readied.recv() {
            Ok(Ok(port)) => Ok(Bound {
                halt,
                closed,
                asked,
                port,
            }),
            Ok(Err(error)) => Err(error),
            Err(_) => Err("server thread ended before it bound".to_string()),
        }
    }

    // the accept loop, until `halt` fires. The listener is dropped as it returns
    async fn accept(
        listener: tokio::net::TcpListener,
        tls: Option<tokio_rustls::TlsAcceptor>,
        ask: std::sync::mpsc::Sender<Asked>,
        halt: tokio::sync::oneshot::Receiver<()>,
        ring: fn(),
    ) {
        tokio::pin!(halt);

        loop {
            let stream = tokio::select! {
                _ = &mut halt => return,
                accepted = listener.accept() => match accepted {
                    Ok((stream, _)) => stream,
                    Err(_) => continue,
                },
            };

            let ask = ask.clone();
            let tls = tls.clone();

            tokio::task::spawn_local(async move {
                match tls {
                    Some(tls) => match tls.accept(stream).await {
                        Ok(stream) => hold(TokioIo::new(stream), ask, ring).await,
                        Err(_) => {}
                    },
                    None => hold(TokioIo::new(stream), ask, ring).await,
                }
            });
        }
    }

    const DEFAULT_MAX_BODY_BYTES: usize = 10 * 1024 * 1024;
    const DEFAULT_MAX_HEADER_BYTES: usize = 64 * 1024;
    const DEFAULT_READ_TIMEOUT_MS: u64 = 30_000;

    #[derive(Clone, Copy)]
    struct ServerLimits {
        max_body_bytes: usize,
        max_header_bytes: usize,
        read_timeout: std::time::Duration,
    }

    impl ServerLimits {
        fn from_env() -> Self {
            let env_usize = |name: &str, fallback: usize| -> usize {
                std::env::var(name)
                    .ok()
                    .and_then(|v| v.trim().parse::<usize>().ok())
                    .filter(|&v| v > 0)
                    .unwrap_or(fallback)
            };
            let env_ms = |name: &str, fallback: u64| -> std::time::Duration {
                let ms = std::env::var(name)
                    .ok()
                    .and_then(|v| v.trim().parse::<u64>().ok())
                    .filter(|&v| v > 0)
                    .unwrap_or(fallback);
                std::time::Duration::from_millis(ms)
            };
            Self {
                max_body_bytes: env_usize("TERM_SERVER_MAX_BODY_BYTES", DEFAULT_MAX_BODY_BYTES),
                max_header_bytes: env_usize("TERM_SERVER_MAX_HEADER_BYTES", DEFAULT_MAX_HEADER_BYTES),
                read_timeout: env_ms("TERM_SERVER_READ_TIMEOUT_MS", DEFAULT_READ_TIMEOUT_MS),
            }
        }
    }

    // one connection, for as many requests as the client keeps it open for
    async fn hold<I>(io: I, ask: std::sync::mpsc::Sender<Asked>, ring: fn())
    where
        I: hyper::rt::Read + hyper::rt::Write + Unpin + 'static,
    {
        let limits = ServerLimits::from_env();
        let service = service_fn(move |request: hyper::Request<hyper::body::Incoming>| {
            let ask = ask.clone();

            async move { reply(request, ask, ring, limits).await }
        });

        // no `with_upgrades`: a websocket upgrade is the websocket module's job, not this one's
        let _ = http1::Builder::new()
            .keep_alive(true)
            .max_buf_size(limits.max_header_bytes.max(8192))
            .header_read_timeout(limits.read_timeout)
            .timer(hyper_util::rt::TokioTimer::new())
            .serve_connection(io, service)
            .await;
    }

    // one request read whole (bounded by max_body_bytes and read_timeout), handed to the program's thread, and its
    // answer written
    async fn reply(
        request: hyper::Request<hyper::body::Incoming>,
        ask: std::sync::mpsc::Sender<Asked>,
        ring: fn(),
        limits: ServerLimits,
    ) -> Result<hyper::Response<Out>, std::convert::Infallible> {
        let method = request.method().to_string();
        let url = request.uri().to_string();
        let path = request.uri().path().to_string();
        let query = request.uri().query().unwrap_or("").to_string();
        if let Some(cl) = request.headers().get(hyper::header::CONTENT_LENGTH) {
            if let Ok(text) = cl.to_str() {
                match text.trim().parse::<usize>() {
                    Ok(n) if n > limits.max_body_bytes => return Ok(bare(413)),
                    Err(_) => return Ok(bare(400)),
                    _ => {}
                }
            }
        }
        let headers = request
            .headers()
            .iter()
            .map(|(name, value)| {
                (
                    name.as_str().to_lowercase(),
                    value.to_str().unwrap_or("").to_string(),
                )
            })
            .collect();

        // the WHOLE body up to max_body_bytes, however many packets it arrived in and whether or not it was chunked.
        let limited = http_body_util::Limited::new(request.into_body(), limits.max_body_bytes);
        let body = match tokio::time::timeout(limits.read_timeout, limited.collect()).await {
            Ok(Ok(collected)) => String::from_utf8_lossy(&collected.to_bytes()).to_string(),
            Ok(Err(error)) => {
                if error.downcast_ref::<http_body_util::LengthLimitError>().is_some() {
                    return Ok(bare(413));
                }
                return Ok(bare(400));
            }
            Err(_) => return Ok(bare(408)),
        };

        let (answered, answer) = tokio::sync::oneshot::channel::<Answer>();
        let sent = ask.send(Asked {
            method,
            url,
            path,
            query,
            headers,
            body,
            reply: answered,
        });
        // the program's loop may be waiting in poll(2): it looks at the channel now
        ring();

        let said = match sent {
            Ok(()) => answer.await.ok(),
            Err(_) => None,
        };

        Ok(match said {
            Some(said) => build(said),
            None => bare(503),
        })
    }

    fn bare(status: u16) -> hyper::Response<Out> {
        let mut out = hyper::Response::new(Out::Whole(None));
        *out.status_mut() = hyper::StatusCode::from_u16(status)
            .unwrap_or(hyper::StatusCode::INTERNAL_SERVER_ERROR);

        out
    }

    fn build(answered: Answer) -> hyper::Response<Out> {
        let mut out = hyper::Response::builder().status(
            hyper::StatusCode::from_u16(answered.status)
                .unwrap_or(hyper::StatusCode::INTERNAL_SERVER_ERROR),
        );

        // appended, not inserted, so repeats survive: several set-cookie headers is the ordinary case and the
        // reason the Term response holds a LIST of headers rather than a map
        for (name, value) in answered.headers.iter() {
            if let (Ok(name), Ok(value)) = (
                hyper::header::HeaderName::from_bytes(name.as_bytes()),
                hyper::header::HeaderValue::from_str(value),
            ) {
                out = out.header(name, value);
            }
        }

        let body = match answered.flow {
            Some(chunks) => Out::Flow(chunks),
            None => Out::Whole(Some(Bytes::from(answered.body))),
        };

        out.body(body).unwrap_or_else(|_| bare(500))
    }

    // a rustls acceptor from PEM text, which is how the Term API takes a certificate and a key
    fn acceptor(
        certificate: &str,
        key: &str,
    ) -> Option<tokio_rustls::TlsAcceptor> {
        let chain = rustls_pemfile::certs(&mut certificate.as_bytes())
            .collect::<Result<Vec<_>, _>>()
            .ok()?;
        let private = rustls_pemfile::private_key(&mut key.as_bytes()).ok()??;
        let config = tokio_rustls::rustls::ServerConfig::builder()
            .with_no_client_auth()
            .with_single_cert(chain, private)
            .ok()?;

        Some(tokio_rustls::TlsAcceptor::from(std::sync::Arc::new(config)))
    }
