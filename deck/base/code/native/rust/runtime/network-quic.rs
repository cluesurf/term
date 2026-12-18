// Rust QUIC and HTTP/3 transport runtime. Uses real `quinn` and `h3` when
// compiled with `--features quic`, and returns explicit
// `quic-feature-not-enabled` errors when the optional `quic` crate feature is
// disabled. Reached only through `@term/base/network/quic`.
mod network_quic {
    use std::any::Any;
    use std::cell::RefCell;
    use std::rc::Rc;

    type HeaderMap = Rc<RefCell<crate::TermMap<String, String>>>;

    pub fn make_endpoint(host: String, port: i64) -> Rc<dyn Any> {
        #[cfg(feature = "quic")]
        {
            let addr: std::net::SocketAddr = format!("{}:{}", host, port)
                .parse()
                .unwrap_or_else(|_| std::net::SocketAddr::from(([0, 0, 0, 0], 0)));
            let created: Result<quinn::Endpoint, String> = quinn::Endpoint::client(addr)
                .map_err(|err| format!("quinn endpoint bind failed: {}", err));
            Rc::new(created) as Rc<dyn Any>
        }
        #[cfg(not(feature = "quic"))]
        {
            let _ = (&host, port);
            Rc::new(Err::<(), String>("quic-feature-not-enabled".to_string())) as Rc<dyn Any>
        }
    }

    pub async fn open_connection(
        host: String,
        port: i64,
        protocol: String,
        timeout_milliseconds: i64,
        verify_peer: bool,
    ) -> Rc<dyn Any> {
        #[cfg(feature = "quic")]
        {
            let _ = (verify_peer, &protocol);
            let remote: std::net::SocketAddr = match format!("{}:{}", host, port).parse() {
                Ok(addr) => addr,
                Err(err) => {
                    return Rc::new(Err::<quinn::Connection, String>(format!(
                        "invalid quic remote address: {}",
                        err
                    ))) as Rc<dyn Any>;
                }
            };
            let endpoint =
                match quinn::Endpoint::client(std::net::SocketAddr::from(([0, 0, 0, 0], 0))) {
                    Ok(ep) => ep,
                    Err(err) => {
                        return Rc::new(Err::<quinn::Connection, String>(format!(
                            "quinn client endpoint failed: {}",
                            err
                        ))) as Rc<dyn Any>;
                    }
                };
            let connecting = match endpoint.connect(remote, host.as_str()) {
                Ok(c) => c,
                Err(err) => {
                    return Rc::new(Err::<quinn::Connection, String>(format!(
                        "quinn connect failed: {}",
                        err
                    ))) as Rc<dyn Any>;
                }
            };
            let wait_ms = if timeout_milliseconds < 100 {
                100_u64
            } else {
                timeout_milliseconds as u64
            };
            let opened: Result<quinn::Connection, String> =
                match tokio::time::timeout(std::time::Duration::from_millis(wait_ms), connecting)
                    .await
                {
                    Ok(Ok(conn)) => Ok(conn),
                    Ok(Err(err)) => Err(format!("quinn handshake failed: {}", err)),
                    Err(_) => Err("quinn connection timed out".to_string()),
                };
            Rc::new(opened) as Rc<dyn Any>
        }
        #[cfg(not(feature = "quic"))]
        {
            let _ = (&host, port, &protocol, timeout_milliseconds, verify_peer);
            Rc::new(Err::<(), String>("quic-feature-not-enabled".to_string())) as Rc<dyn Any>
        }
    }

    pub async fn open_stream(connection: Rc<dyn Any>, bidirectional: bool) -> Rc<dyn Any> {
        #[cfg(feature = "quic")]
        {
            if let Some(Ok(conn)) = connection.downcast_ref::<Result<quinn::Connection, String>>() {
                if bidirectional {
                    let opened = conn
                        .open_bi()
                        .await
                        .map_err(|err| format!("quinn open_bi failed: {}", err));
                    Rc::new(opened) as Rc<dyn Any>
                } else {
                    let opened = conn
                        .open_uni()
                        .await
                        .map_err(|err| format!("quinn open_uni failed: {}", err));
                    Rc::new(opened) as Rc<dyn Any>
                }
            } else {
                Rc::new(Err::<(), String>("quic-connection-not-open".to_string())) as Rc<dyn Any>
            }
        }
        #[cfg(not(feature = "quic"))]
        {
            let _ = (&connection, bidirectional);
            Rc::new(Err::<(), String>("quic-feature-not-enabled".to_string())) as Rc<dyn Any>
        }
    }

    pub async fn close_connection(connection: Rc<dyn Any>, error_code: i64, reason: String) {
        #[cfg(feature = "quic")]
        {
            if let Some(Ok(conn)) = connection.downcast_ref::<Result<quinn::Connection, String>>() {
                let code = quinn::VarInt::try_from(error_code.max(0) as u64).unwrap_or_default();
                conn.close(code, reason.as_bytes());
            }
        }
        #[cfg(not(feature = "quic"))]
        {
            let _ = (&connection, error_code, &reason);
        }
    }

    pub async fn http3_send(
        method: String,
        url: String,
        header: HeaderMap,
        body: Vec<u8>,
        timeout_milliseconds: i64,
        verify_peer: bool,
    ) -> Vec<String> {
        #[cfg(feature = "quic")]
        {
            let _ = (&header, &body, verify_peer);
            let uri: http::Uri = match url.parse() {
                Ok(u) => u,
                Err(err) => {
                    return vec!["error".to_string(), format!("invalid http3 url: {}", err)];
                }
            };
            let host = uri.host().unwrap_or("").to_string();
            let port = uri.port_u16().unwrap_or(443);
            let remote: std::net::SocketAddr = match tokio::net::lookup_host((host.as_str(), port))
                .await
                .and_then(|mut it| {
                    it.next().ok_or_else(|| {
                        std::io::Error::new(std::io::ErrorKind::NotFound, "no address resolved")
                    })
                }) {
                Ok(addr) => addr,
                Err(err) => {
                    return vec![
                        "error".to_string(),
                        format!("http3 dns resolution failed: {}", err),
                    ];
                }
            };
            let endpoint =
                match quinn::Endpoint::client(std::net::SocketAddr::from(([0, 0, 0, 0], 0))) {
                    Ok(ep) => ep,
                    Err(err) => {
                        return vec![
                            "error".to_string(),
                            format!("quinn endpoint failed: {}", err),
                        ];
                    }
                };
            let connecting = match endpoint.connect(remote, host.as_str()) {
                Ok(c) => c,
                Err(err) => {
                    return vec![
                        "error".to_string(),
                        format!("quinn connect failed: {}", err),
                    ];
                }
            };
            let wait_ms = if timeout_milliseconds < 100 {
                100_u64
            } else {
                timeout_milliseconds as u64
            };
            let conn =
                match tokio::time::timeout(std::time::Duration::from_millis(wait_ms), connecting)
                    .await
                {
                    Ok(Ok(c)) => c,
                    Ok(Err(err)) => {
                        return vec![
                            "error".to_string(),
                            format!("quinn handshake failed: {}", err),
                        ];
                    }
                    Err(_) => {
                        return vec![
                            "error".to_string(),
                            "http3 connection timed out".to_string(),
                        ];
                    }
                };
            let h3_conn = h3_quinn::Connection::new(conn);
            let (mut driver, mut send_request) = match h3::client::new(h3_conn).await {
                Ok(pair) => pair,
                Err(err) => {
                    return vec![
                        "error".to_string(),
                        format!("h3 client init failed: {}", err),
                    ];
                }
            };
            tokio::spawn(async move {
                let _ = std::future::poll_fn(|cx| driver.poll_close(cx)).await;
            });
            let req = match http::Request::builder()
                .method(method.as_str())
                .uri(uri)
                .body(())
            {
                Ok(r) => r,
                Err(err) => {
                    return vec![
                        "error".to_string(),
                        format!("h3 request build failed: {}", err),
                    ];
                }
            };
            let mut stream = match send_request.send_request(req).await {
                Ok(s) => s,
                Err(err) => {
                    return vec![
                        "error".to_string(),
                        format!("h3 send_request failed: {}", err),
                    ];
                }
            };
            let _ = stream.finish().await;
            let resp = match stream.recv_response().await {
                Ok(r) => r,
                Err(err) => {
                    return vec![
                        "error".to_string(),
                        format!("h3 recv_response failed: {}", err),
                    ];
                }
            };
            let mut body_bytes: Vec<u8> = Vec::new();
            while let Ok(Some(chunk)) = stream.recv_data().await {
                body_bytes.extend_from_slice(bytes::Buf::chunk(&chunk));
            }
            const BASE64: &[u8; 64] =
                b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
            let mut encoded = String::with_capacity((body_bytes.len() + 2) / 3 * 4);
            for chunk in body_bytes.chunks(3) {
                let b0 = chunk[0] as usize;
                let b1 = if chunk.len() > 1 { chunk[1] as usize } else { 0 };
                let b2 = if chunk.len() > 2 { chunk[2] as usize } else { 0 };
                encoded.push(BASE64[b0 >> 2] as char);
                encoded.push(BASE64[((b0 & 3) << 4) | (b1 >> 4)] as char);
                encoded.push(if chunk.len() > 1 {
                    BASE64[((b1 & 15) << 2) | (b2 >> 6)] as char
                } else {
                    '='
                });
                encoded.push(if chunk.len() > 2 {
                    BASE64[b2 & 63] as char
                } else {
                    '='
                });
            }
            let mut out: Vec<String> = vec![
                "ok".to_string(),
                resp.status().as_u16().to_string(),
                "h3".to_string(),
                encoded,
            ];
            for (k, v) in resp.headers().iter() {
                out.push(k.as_str().to_ascii_lowercase());
                out.push(v.to_str().unwrap_or("").to_string());
            }
            out
        }
        #[cfg(not(feature = "quic"))]
        {
            let _ = (
                &method,
                &url,
                &header,
                &body,
                timeout_milliseconds,
                verify_peer,
            );
            vec![
                "error".to_string(),
                "quic-feature-not-enabled".to_string(),
            ]
        }
    }
}
