// minimal-shim-ok: reqwest::blocking HTTP client with PinnedSafeDnsResolver and safe redirect policy
mod http {
    // runtime-include: http-dns-pin.rs

    // The one HTTP primitive over reqwest with post-DNS canonical IP validation and resolved-IP pinning.
    // Answers a flat list of text: `ok`, the status, the body, then each response header as a lower-case name and its
    // value; or `refused` / `timeout` / `outage` and the host's message.
    static CLIENT_STRICT: ::std::sync::OnceLock<Result<::reqwest::blocking::Client, String>> =
        ::std::sync::OnceLock::new();
    static CLIENT_LOOPBACK: ::std::sync::OnceLock<Result<::reqwest::blocking::Client, String>> =
        ::std::sync::OnceLock::new();

    fn shared_client(allow_loopback: bool) -> Result<&'static ::reqwest::blocking::Client, String> {
        let slot = if allow_loopback { &CLIENT_LOOPBACK } else { &CLIENT_STRICT };
        slot.get_or_init(|| {
            ::reqwest::blocking::Client::builder()
                .dns_resolver(::std::sync::Arc::new(PinnedSafeDnsResolver { allow_loopback }))
                .redirect(safe_redirect_policy(allow_loopback))
                .no_proxy()
                .build()
                .map_err(|error| error.to_string())
        })
        .as_ref()
        .map_err(|error| error.clone())
    }

    pub async fn request(
        method: String,
        url: String,
        body: String,
        header: ::std::rc::Rc<::std::cell::RefCell<crate::TermMap<String, String>>>,
        timeout: i64,
    ) -> Vec<String> {
        let allow_loopback = default_allow_loopback_for_url(&url);
        request_pinned(method, url, body, header, timeout, allow_loopback).await
    }

    pub async fn request_pinned(
        method: String,
        url: String,
        body: String,
        header: ::std::rc::Rc<::std::cell::RefCell<crate::TermMap<String, String>>>,
        timeout: i64,
        allow_loopback: bool,
    ) -> Vec<String> {
        // the headers read out on this thread: the map is the program's, and never crosses to a worker
        let pairs: Vec<(String, String)> =
            header.borrow().iter().map(|(name, value)| (name.clone(), value.clone())).collect();

        crate::__term_hand_back(move || send(method, url, body, pairs, timeout, allow_loopback)).await
    }

    fn send(
        method: String,
        url: String,
        body: String,
        header: Vec<(String, String)>,
        timeout: i64,
        allow_loopback: bool,
    ) -> Vec<String> {
        if let Err(reason) = validate_url_target(&url, allow_loopback) {
            return vec!["refused".to_string(), reason];
        }
        let failed = |error: ::reqwest::Error| -> Vec<String> {
            if let Some(reason) = is_ssrf_refusal_error(&error) {
                return vec!["refused".to_string(), reason];
            }
            vec![if error.is_timeout() { "timeout" } else { "outage" }.to_string(), error.to_string()]
        };
        let client = match shared_client(allow_loopback) {
            Ok(client) => client,
            Err(error) => return vec!["outage".to_string(), error],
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
            Err(error) => return failed(error),
        };
        let status = response.status().as_u16().to_string();
        let mut pairs: Vec<String> = Vec::new();
        for (name, value) in response.headers().iter() {
            pairs.push(name.as_str().to_lowercase());
            pairs.push(String::from_utf8_lossy(value.as_bytes()).to_string());
        }
        match response.text() {
            Ok(text) => {
                let mut out = vec!["ok".to_string(), status, text];
                out.extend(pairs);
                out
            }
            Err(error) => failed(error),
        }
    }
}
