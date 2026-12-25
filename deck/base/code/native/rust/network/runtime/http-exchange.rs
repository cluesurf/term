// minimal-shim-ok: reqwest::blocking HTTP exchange with PinnedSafeDnsResolver, safe redirect policy, and monotonic deadlines
// HTTP over reqwest's blocking client: whole requests, and exchanges held by number on the program's one thread.
// `request` sends a text body and answers `ok`, the status, the body as text, then each response header as a
// lower-case name and its value. `open` sends the request, its body as bytes (none when empty), redirects followed
// only under `follow` (else reqwest's `Policy::none`, which answers the redirect as it is), and answers `ok`, the
// exchange's number, the status, then each response header the same way. Either answers `refused` / `timeout` / `outage`
// and the host's message instead. All connections resolve DNS once through `PinnedSafeDnsResolver` and pin directly to
// validated SocketAddrs so DNS rebinding is impossible.
#[allow(dead_code)]
mod http_exchange {
    // runtime-include: ../../runtime/http-dns-pin.rs

    type Header = ::std::rc::Rc<::std::cell::RefCell<crate::TermMap<String, String>>>;

    struct Held {
        response: Option<::reqwest::blocking::Response>,
        done: bool,
        fault: Vec<String>,
        deadline: ::std::time::Instant,
        timeout: i64,
    }

    static CLIENT_STRICT_FOLLOW: ::std::sync::OnceLock<Result<::reqwest::blocking::Client, String>> =
        ::std::sync::OnceLock::new();
    static CLIENT_STRICT_NO_FOLLOW: ::std::sync::OnceLock<Result<::reqwest::blocking::Client, String>> =
        ::std::sync::OnceLock::new();
    static CLIENT_LOOPBACK_FOLLOW: ::std::sync::OnceLock<Result<::reqwest::blocking::Client, String>> =
        ::std::sync::OnceLock::new();
    static CLIENT_LOOPBACK_NO_FOLLOW: ::std::sync::OnceLock<Result<::reqwest::blocking::Client, String>> =
        ::std::sync::OnceLock::new();

    thread_local! {
        static HELD: std::cell::RefCell<std::collections::HashMap<i64, Held>> =
            std::cell::RefCell::new(std::collections::HashMap::new());
        static NEXT: std::cell::Cell<i64> = const { std::cell::Cell::new(0) };
    }

    fn failed(error: &::reqwest::Error) -> Vec<String> {
        if let Some(reason) = is_ssrf_refusal_error(error) {
            return vec!["refused".to_string(), reason];
        }
        vec![if error.is_timeout() { "timeout" } else { "outage" }.to_string(), error.to_string()]
    }

    // a read that broke off: reqwest's own timeout comes wrapped in the io error
    fn broke(error: &std::io::Error) -> Vec<String> {
        let timed = error.kind() == std::io::ErrorKind::TimedOut
            || error.get_ref().and_then(|inner| inner.downcast_ref::<::reqwest::Error>()).is_some_and(|inner| inner.is_timeout());
        vec![if timed { "timeout" } else { "outage" }.to_string(), error.to_string()]
    }

    fn late(timeout: i64) -> Vec<String> {
        vec!["timeout".to_string(), format!("timed out after {} ms", timeout.max(0))]
    }

    fn late_part(timeout: i64) -> Vec<String> {
        vec!["timeout-part".to_string(), format!("timed out after {} ms", timeout.max(0))]
    }

    // the deadline of a call made now with `timeout`
    fn deadline_of(timeout: i64) -> ::std::time::Instant {
        ::std::time::Instant::now() + ::std::time::Duration::from_millis(timeout.max(0) as u64)
    }

    // `work` on a thread of its own, waited until `deadline` at the most: `Err(true)` when the deadline came first (or
    // had passed already), `Err(false)` when the thread died without an answer
    fn within<T: Send + 'static>(
        deadline: ::std::time::Instant,
        work: impl FnOnce() -> T + Send + 'static,
    ) -> Result<T, bool> {
        let left = deadline.saturating_duration_since(::std::time::Instant::now());
        if left.is_zero() {
            return Err(true);
        }
        let (answer, answered) = ::std::sync::mpsc::channel();
        ::std::thread::spawn(move || {
            let _ = answer.send(work());
        });
        match answered.recv_timeout(left) {
            Ok(value) => Ok(value),
            Err(::std::sync::mpsc::RecvTimeoutError::Timeout) => Err(true),
            Err(::std::sync::mpsc::RecvTimeoutError::Disconnected) => Err(false),
        }
    }

    fn shared_client(follow: bool, allow_loopback: bool) -> Result<&'static ::reqwest::blocking::Client, Vec<String>> {
        let slot = match (follow, allow_loopback) {
            (true, false) => &CLIENT_STRICT_FOLLOW,
            (false, false) => &CLIENT_STRICT_NO_FOLLOW,
            (true, true) => &CLIENT_LOOPBACK_FOLLOW,
            (false, true) => &CLIENT_LOOPBACK_NO_FOLLOW,
        };
        slot.get_or_init(|| {
            let policy = if follow {
                safe_redirect_policy(allow_loopback)
            } else {
                ::reqwest::redirect::Policy::none()
            };
            ::reqwest::blocking::Client::builder()
                .dns_resolver(::std::sync::Arc::new(PinnedSafeDnsResolver { allow_loopback }))
                .redirect(policy)
                .no_proxy()
                .build()
                .map_err(|error| error.to_string())
        })
        .as_ref()
        .map_err(|error| vec!["outage".to_string(), error.clone()])
    }

    fn head_of(response: &::reqwest::blocking::Response) -> Vec<String> {
        let mut head = vec![response.status().as_u16().to_string()];
        for (name, value) in response.headers().iter() {
            head.push(name.as_str().to_lowercase());
            head.push(String::from_utf8_lossy(value.as_bytes()).to_string());
        }
        head
    }

    pub async fn request(method: String, url: String, body: String, header: Header, timeout: i64) -> Vec<String> {
        let allow_loopback = default_allow_loopback_for_url(&url);
        request_pinned(method, url, body, header, timeout, allow_loopback).await
    }

    pub async fn request_pinned(
        method: String,
        url: String,
        body: String,
        header: Header,
        timeout: i64,
        allow_loopback: bool,
    ) -> Vec<String> {
        if let Err(reason) = validate_url_target(&url, allow_loopback) {
            return vec!["refused".to_string(), reason];
        }
        let deadline = deadline_of(timeout);
        // the headers read out on this thread: the map is the program's, and never crosses to a worker
        let pairs: Vec<(String, String)> =
            header.borrow().iter().map(|(name, value)| (name.clone(), value.clone())).collect();
        crate::__term_hand_back(move || {
            match within(deadline, move || ask(method, url, body, pairs, timeout, allow_loopback)) {
                Ok(out) => out,
                Err(true) => late(timeout),
                Err(false) => vec!["outage".to_string(), "the request's thread ended without an answer".to_string()],
            }
        })
        .await
    }

    // the whole answer to a text request, its body read as text, pinned through PinnedSafeDnsResolver
    fn ask(
        method: String,
        url: String,
        body: String,
        header: Vec<(String, String)>,
        timeout: i64,
        allow_loopback: bool,
    ) -> Vec<String> {
        let client = match shared_client(true, allow_loopback) {
            Ok(client) => client,
            Err(out) => return out,
        };
        let verb = method.parse::<::reqwest::Method>().unwrap_or(::reqwest::Method::GET);
        let mut builder = client
            .request(verb, &url)
            .timeout(::std::time::Duration::from_millis(timeout.max(0) as u64));
        for (name, value) in header.iter() {
            builder = builder.header(name.as_str(), value.as_str());
        }
        if !body.is_empty() {
            builder = builder.body(body);
        }
        let response = match builder.send() {
            Ok(response) => response,
            Err(error) => return failed(&error),
        };
        let head = head_of(&response);
        match response.text() {
            Ok(text) => {
                let mut out = vec!["ok".to_string(), head[0].clone(), text];
                out.extend(head.into_iter().skip(1));
                out
            }
            Err(error) => failed(&error),
        }
    }

    pub async fn open(method: String, url: String, body: Vec<u8>, header: Header, timeout: i64, follow: bool) -> Vec<String> {
        let allow_loopback = default_allow_loopback_for_url(&url);
        open_pinned(method, url, body, header, timeout, follow, allow_loopback).await
    }

    pub async fn open_pinned(
        method: String,
        url: String,
        body: Vec<u8>,
        header: Header,
        timeout: i64,
        follow: bool,
        allow_loopback: bool,
    ) -> Vec<String> {
        if let Err(reason) = validate_url_target(&url, allow_loopback) {
            return vec!["refused".to_string(), reason];
        }
        let deadline = deadline_of(timeout);
        // the headers read out on this thread: the map is the program's, and never crosses to a worker
        let pairs: Vec<(String, String)> =
            header.borrow().iter().map(|(name, value)| (name.clone(), value.clone())).collect();
        let sent = crate::__term_hand_back(move || {
            match within(deadline, move || send(method, url, body, pairs, timeout, follow, allow_loopback)) {
                Ok(said) => said,
                Err(true) => Err(late(timeout)),
                Err(false) => Err(vec!["outage".to_string(), "the request's thread ended without an answer".to_string()]),
            }
        })
        .await;
        match sent {
            Err(out) => out,
            Ok((head, response)) => {
                let ticket = NEXT.with(|next| {
                    let ticket = next.get() + 1;
                    next.set(ticket);
                    ticket
                });
                HELD.with(|held| {
                    held.borrow_mut().insert(
                        ticket,
                        Held {
                            response: Some(response),
                            done: false,
                            fault: vec![String::new(), String::new()],
                            deadline,
                            timeout,
                        },
                    )
                });
                let mut out = vec!["ok".to_string(), ticket.to_string()];
                out.extend(head);
                out
            }
        }
    }

    fn send(
        method: String,
        url: String,
        body: Vec<u8>,
        header: Vec<(String, String)>,
        timeout: i64,
        follow: bool,
        allow_loopback: bool,
    ) -> Result<(Vec<String>, ::reqwest::blocking::Response), Vec<String>> {
        let client = shared_client(follow, allow_loopback)?;
        let verb = method.parse::<::reqwest::Method>().unwrap_or(::reqwest::Method::GET);
        let mut builder = client
            .request(verb, &url)
            .timeout(::std::time::Duration::from_millis(timeout.max(0) as u64));
        for (name, value) in header.iter() {
            builder = builder.header(name.as_str(), value.as_str());
        }
        if !body.is_empty() {
            builder = builder.body(body);
        }
        let response = builder.send().map_err(|error| failed(&error))?;
        Ok((head_of(&response), response))
    }

    pub async fn read(ticket: i64, room: i64) -> Vec<u8> {
        let taken = HELD.with(|held| {
            let mut table = held.borrow_mut();
            // a body already read to its end, asked again: gone, as `fault` then says
            if table.get(&ticket).is_some_and(|one| one.done) {
                table.remove(&ticket);
                return None;
            }
            table.get_mut(&ticket).map(|one| {
                one.fault = vec![String::new(), String::new()];
                (one.response.take(), one.deadline, one.timeout)
            })
        });
        let (response, deadline, timeout) = match taken {
            None => return Vec::new(),
            Some((None, _, _)) => {
                HELD.with(|held| {
                    if let Some(one) = held.borrow_mut().get_mut(&ticket) {
                        one.done = true;
                    }
                });
                return Vec::new();
            }
            Some((Some(response), deadline, timeout)) => (response, deadline, timeout),
        };
        let room = room.max(0) as u64;
        let (bytes, back, fault) = crate::__term_hand_back(move || {
            let reading = within(deadline, move || {
                let mut response = response;
                let mut bytes = Vec::new();
                let said =
                    std::io::Read::read_to_end(&mut std::io::Read::take(std::io::Read::by_ref(&mut response), room), &mut bytes);
                match said {
                    Err(error) => (bytes, None, Some(broke(&error))),
                    Ok(_) if (bytes.len() as u64) < room => (bytes, None, None),
                    Ok(_) => (bytes, Some(response), None),
                }
            });
            match reading {
                Ok(read) => read,
                // past the deadline: the body is let go, what was read of it with it
                Err(true) => (Vec::new(), None, Some(late(timeout))),
                Err(false) => (Vec::new(), None, Some(vec!["outage".to_string(), "the read's thread ended without an answer".to_string()])),
            }
        })
        .await;
        HELD.with(|held| {
            // let go meanwhile by `cancel`: nothing is put back
            if let Some(one) = held.borrow_mut().get_mut(&ticket) {
                one.done = back.is_none();
                one.response = back;
                if let Some(fault) = fault {
                    one.fault = fault;
                }
            }
        });
        bytes
    }

    pub async fn read_part(ticket: i64, room: i64, piece_timeout: i64) -> Vec<u8> {
        let taken = HELD.with(|held| {
            let mut table = held.borrow_mut();
            if table.get(&ticket).is_some_and(|one| one.done) {
                table.remove(&ticket);
                return None;
            }
            table.get_mut(&ticket).map(|one| {
                one.fault = vec![String::new(), String::new()];
                (one.response.take(), one.deadline, one.timeout)
            })
        });
        let (response, deadline, timeout) = match taken {
            None => return Vec::new(),
            Some((None, _, _)) => {
                HELD.with(|held| {
                    if let Some(one) = held.borrow_mut().get_mut(&ticket) {
                        one.done = true;
                    }
                });
                return Vec::new();
            }
            Some((Some(response), deadline, timeout)) => (response, deadline, timeout),
        };
        let cap = (room.max(0) as usize).min(65536);
        let now = ::std::time::Instant::now();
        let overall_left = deadline.saturating_duration_since(now);
        if overall_left.is_zero() {
            HELD.with(|held| {
                if let Some(one) = held.borrow_mut().get_mut(&ticket) {
                    one.done = true;
                    one.fault = late(timeout);
                }
            });
            drop(response);
            return Vec::new();
        }
        let (eff_deadline, piece_wins, waited_ms) = if piece_timeout >= 0 {
            let piece_dur = ::std::time::Duration::from_millis(piece_timeout as u64);
            if piece_dur < overall_left {
                (now + piece_dur, true, piece_timeout)
            } else {
                (deadline, false, timeout)
            }
        } else {
            (deadline, false, timeout)
        };
        let (bytes, back, fault) = crate::__term_hand_back(move || {
            let reading = within(eff_deadline, move || {
                let mut response = response;
                if cap == 0 {
                    return (Vec::new(), Some(response), None);
                }
                let mut buf = vec![0u8; cap];
                loop {
                    match std::io::Read::read(&mut response, &mut buf) {
                        Ok(0) => return (Vec::new(), None, None),
                        Ok(n) => {
                            buf.truncate(n);
                            return (buf, Some(response), None);
                        }
                        Err(error) if error.kind() == std::io::ErrorKind::Interrupted => continue,
                        Err(error) => return (Vec::new(), None, Some(broke(&error))),
                    }
                }
            });
            match reading {
                Ok(read) => read,
                Err(true) => {
                    let fault = if piece_wins { late_part(waited_ms) } else { late(timeout) };
                    (Vec::new(), None, Some(fault))
                }
                Err(false) => (Vec::new(), None, Some(vec!["outage".to_string(), "the read's thread ended without an answer".to_string()])),
            }
        })
        .await;
        HELD.with(|held| {
            if let Some(one) = held.borrow_mut().get_mut(&ticket) {
                one.done = back.is_none();
                one.response = back;
                if let Some(fault) = fault {
                    one.fault = fault;
                }
            }
        });
        bytes
    }

    pub fn fault(ticket: i64) -> Vec<String> {
        HELD.with(|held| {
            let mut table = held.borrow_mut();
            let (out, done) = match table.get(&ticket) {
                None => return vec!["gone".to_string(), format!("no exchange {} is held", ticket)],
                Some(one) => (one.fault.clone(), one.done),
            };
            if done {
                table.remove(&ticket);
            }
            out
        })
    }

    pub fn cancel(ticket: i64) {
        let gone = HELD.with(|held| held.borrow_mut().remove(&ticket));
        drop(gone);
    }
}
