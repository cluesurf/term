// minimal-shim-ok: irreducible reqwest::dns::Resolve post-DNS IP pinning and redirect-policy hook
// Included inside `mod http` (`runtime/http.rs`) and `mod http_exchange` (`network/runtime/http-exchange.rs`)
// via `// runtime-include:` so both Rust HTTP clients enforce identical post-DNS canonical IP validation,
// single-lookup resolved-IP connection pinning (zero DNS rebinding TOCTOU), and safe redirect policies.
    fn is_blocked_ipv4_octets(octets: [u8; 4], allow_loopback: bool) -> bool {
        let [a, b, c, _d] = octets;
        if a == 127 {
            return !allow_loopback;
        }
        if a == 0 || a == 10 || a >= 224 {
            return true;
        }
        if a == 100 && (64..=127).contains(&b) {
            return true;
        }
        if a == 169 && b == 254 {
            return true;
        }
        if a == 172 && (16..=31).contains(&b) {
            return true;
        }
        if a == 192 && (b == 168 || (b == 0 && c == 0)) {
            return true;
        }
        if a == 198 && (b == 18 || b == 19) {
            return true;
        }
        false
    }

    fn is_blocked_ip(ip: ::std::net::IpAddr, allow_loopback: bool) -> bool {
        match ip {
            ::std::net::IpAddr::V4(v4) => is_blocked_ipv4_octets(v4.octets(), allow_loopback),
            ::std::net::IpAddr::V6(v6) => {
                if v6.is_unspecified() {
                    return true;
                }
                if v6.is_loopback() {
                    return !allow_loopback;
                }
                let s = v6.segments();
                let first_five_zero = s[0] == 0 && s[1] == 0 && s[2] == 0 && s[3] == 0 && s[4] == 0;
                // IPv4-compatible `::/96`
                if first_five_zero && s[5] == 0 {
                    return true;
                }
                // IPv4-mapped `::ffff:0:0/96` (never bypasses loopback/private checks)
                if first_five_zero && s[5] == 0xffff {
                    let octets = [
                        (s[6] >> 8) as u8,
                        (s[6] & 0xff) as u8,
                        (s[7] >> 8) as u8,
                        (s[7] & 0xff) as u8,
                    ];
                    return is_blocked_ipv4_octets(octets, false);
                }
                // NAT64 local-use `64:ff9b:1::/48`
                if s[0] == 0x0064 && s[1] == 0xff9b && s[2] == 0x0001 {
                    return true;
                }
                // NAT64 well-known `64:ff9b::/96`
                if s[0] == 0x0064 && s[1] == 0xff9b && s[2] == 0 && s[3] == 0 && s[4] == 0 && s[5] == 0 {
                    let octets = [
                        (s[6] >> 8) as u8,
                        (s[6] & 0xff) as u8,
                        (s[7] >> 8) as u8,
                        (s[7] & 0xff) as u8,
                    ];
                    return is_blocked_ipv4_octets(octets, false);
                }
                // 6to4 `2002::/16`
                if s[0] == 0x2002 {
                    let octets = [
                        (s[1] >> 8) as u8,
                        (s[1] & 0xff) as u8,
                        (s[2] >> 8) as u8,
                        (s[2] & 0xff) as u8,
                    ];
                    return is_blocked_ipv4_octets(octets, false);
                }
                // Discard-only `100::/64`
                if s[0] == 0x0100 && s[1] == 0 && s[2] == 0 && s[3] == 0 {
                    return true;
                }
                // ULA `fc00::/7`, link-local `fe80::/10`, site-local `fec0::/10`, multicast `ff00::/8`
                s[0] >= 0xfc00
            }
        }
    }

    fn normalize_pin_host(raw: &str) -> String {
        let mut s = raw.trim().to_ascii_lowercase();
        if s.starts_with('[') {
            if !s.ends_with(']') {
                return String::new();
            }
            s = s[1..s.len() - 1].to_string();
        }
        if let Some(zone) = s.find('%') {
            s.truncate(zone);
        }
        while s.ends_with('.') {
            s.pop();
        }
        s
    }

    fn parse_obfuscated_ipv4(host: &str) -> Option<[u8; 4]> {
        let parts: Vec<&str> = host.split('.').collect();
        if parts.is_empty() || parts.len() > 4 {
            return None;
        }
        let mut nums: Vec<u64> = Vec::with_capacity(parts.len());
        for part in &parts {
            if part.is_empty() {
                return None;
            }
            let val = if let Some(hex) = part.strip_prefix("0x").or_else(|| part.strip_prefix("0X")) {
                if hex.is_empty() { return None; }
                u64::from_str_radix(hex, 16).ok()?
            } else if part.len() > 1 && part.starts_with('0') {
                u64::from_str_radix(&part[1..], 8).ok()?
            } else {
                part.parse::<u64>().ok()?
            };
            if val > 0xffff_ffff {
                return None;
            }
            nums.push(val);
        }
        let packed: u32 = match nums.len() {
            1 => nums[0] as u32,
            2 if nums[0] <= 255 && nums[1] <= 0x00ff_ffff => ((nums[0] << 24) | nums[1]) as u32,
            3 if nums[0] <= 255 && nums[1] <= 255 && nums[2] <= 0xffff => {
                ((nums[0] << 24) | (nums[1] << 16) | nums[2]) as u32
            }
            4 if nums[0] <= 255 && nums[1] <= 255 && nums[2] <= 255 && nums[3] <= 255 => {
                ((nums[0] << 24) | (nums[1] << 16) | (nums[2] << 8) | nums[3]) as u32
            }
            _ => return None,
        };
        Some(packed.to_be_bytes())
    }

    fn is_strict_dotted_ipv4(host: &str) -> Option<::std::net::Ipv4Addr> {
        let parts: Vec<&str> = host.split('.').collect();
        if parts.len() != 4 {
            return None;
        }
        for part in parts {
            if part.is_empty() || (part.len() > 1 && part.starts_with('0')) {
                return None;
            }
        }
        host.parse::<::std::net::Ipv4Addr>().ok()
    }

    fn is_explicit_loopback_host(raw: &str) -> bool {
        let host = normalize_pin_host(raw);
        if host.is_empty() {
            return false;
        }
        if host == "localhost"
            || host.ends_with(".localhost")
            || host == "localhost.localdomain"
            || host == "ip6-localhost"
            || host == "ip6-loopback"
        {
            return true;
        }
        if let Some(v4) = is_strict_dotted_ipv4(&host) {
            return v4.octets()[0] == 127;
        }
        if let Ok(v6) = host.parse::<::std::net::Ipv6Addr>() {
            return v6.is_loopback();
        }
        false
    }

    fn is_blocked_hostname(raw: &str, allow_loopback: bool) -> bool {
        let trimmed = raw.trim();
        if trimmed.is_empty() || trimmed.bytes().any(|b| b < 32 || b == 127) {
            return true;
        }
        if trimmed.contains('*') || trimmed.contains('/') || trimmed.contains('@') || trimmed.contains('\\') {
            return true;
        }
        let host = normalize_pin_host(trimmed);
        if host.is_empty() || host.starts_with('-') || host.contains('[') || host.contains(']') {
            return true;
        }
        if host == "metadata.google.internal"
            || host == "metadata.goog"
            || host == "metadata"
            || host == "instance-data"
            || host.ends_with(".local")
            || host.ends_with(".internal")
        {
            return true;
        }
        if host == "localhost"
            || host.ends_with(".localhost")
            || host == "localhost.localdomain"
            || host == "ip6-localhost"
            || host == "ip6-loopback"
        {
            return !allow_loopback;
        }
        if let Some(v4) = is_strict_dotted_ipv4(&host) {
            return is_blocked_ip(::std::net::IpAddr::V4(v4), allow_loopback);
        }
        if parse_obfuscated_ipv4(&host).is_some() {
            return true;
        }
        if let Ok(v6) = host.parse::<::std::net::Ipv6Addr>() {
            return is_blocked_ip(::std::net::IpAddr::V6(v6), allow_loopback);
        }
        if host.contains(':') {
            return true;
        }
        false
    }

    fn extract_raw_authority_host(raw_url: &str) -> Option<(String, bool)> {
        let sep = raw_url.find("://")?;
        let after = &raw_url[sep + 3..];
        let end = after.find(|ch| ch == '/' || ch == '?' || ch == '#').unwrap_or(after.len());
        let authority = &after[..end];
        let has_at = authority.contains('@');
        let host = if authority.starts_with('[') {
            if let Some(close) = authority.find(']') {
                &authority[..=close]
            } else {
                authority
            }
        } else if let Some(colon) = authority.find(':') {
            &authority[..colon]
        } else {
            authority
        };
        Some((host.to_string(), has_at))
    }

    fn validate_url_target(raw_url: &str, allow_loopback: bool) -> Result<(), String> {
        let cleaned = raw_url.trim();
        if cleaned.is_empty() || cleaned.bytes().any(|b| b < 32 || b == 127) {
            return Err("SSRF blocked: URL is empty or contains control characters".to_string());
        }
        if let Some((raw_host, has_at)) = extract_raw_authority_host(cleaned) {
            if has_at {
                return Err("SSRF blocked: credentials in URL are disallowed".to_string());
            }
            if !raw_host.is_empty() && is_blocked_hostname(&raw_host, allow_loopback) {
                return Err(format!("SSRF blocked: host {} is private, loopback, metadata, or obfuscated", raw_host));
            }
        }
        let parsed = ::reqwest::Url::parse(cleaned)
            .map_err(|err| format!("SSRF blocked: invalid URL ({})", err))?;
        let scheme = parsed.scheme();
        if scheme != "http" && scheme != "https" {
            return Err(format!("SSRF blocked: disallowed scheme {}", scheme));
        }
        if !parsed.username().is_empty() || parsed.password().is_some() {
            return Err("SSRF blocked: credentials in URL are disallowed".to_string());
        }
        let host = parsed
            .host_str()
            .ok_or_else(|| "SSRF blocked: URL has no host".to_string())?;
        if is_blocked_hostname(host, allow_loopback) {
            return Err(format!("SSRF blocked: host {} is private, loopback, or metadata", host));
        }
        Ok(())
    }

    fn default_allow_loopback_for_url(raw_url: &str) -> bool {
        if let Some((raw_host, has_at)) = extract_raw_authority_host(raw_url.trim()) {
            if !has_at && is_explicit_loopback_host(&raw_host) {
                return true;
            }
        }
        false
    }

    fn is_ssrf_refusal_error(error: &::reqwest::Error) -> Option<String> {
        let mut cursor: Option<&(dyn ::std::error::Error + 'static)> = Some(error);
        while let Some(err) = cursor {
            let text = err.to_string();
            if text.contains("SSRF blocked") {
                return Some(text);
            }
            cursor = err.source();
        }
        None
    }

    struct PinnedSafeDnsResolver {
        allow_loopback: bool,
    }

    impl ::reqwest::dns::Resolve for PinnedSafeDnsResolver {
        fn resolve(&self, name: ::reqwest::dns::Name) -> ::reqwest::dns::Resolving {
            let host = name.as_str().to_string();
            let allow_loopback = self.allow_loopback;
            Box::pin(async move {
                if is_blocked_hostname(&host, allow_loopback) {
                    return Err(Box::new(::std::io::Error::new(
                        ::std::io::ErrorKind::PermissionDenied,
                        format!("SSRF blocked: hostname {} is disallowed", host),
                    )) as Box<dyn ::std::error::Error + Send + Sync>);
                }
                let lookup_host = host.clone();
                let resolved = ::tokio::task::spawn_blocking(move || {
                    use ::std::net::ToSocketAddrs;
                    let addrs: Vec<::std::net::SocketAddr> = (lookup_host.as_str(), 0u16)
                        .to_socket_addrs()?
                        .collect();
                    if addrs.is_empty() {
                        return Err(::std::io::Error::new(
                            ::std::io::ErrorKind::NotFound,
                            format!("DNS lookup returned no addresses for {}", lookup_host),
                        ));
                    }
                    for addr in &addrs {
                        if is_blocked_ip(addr.ip(), allow_loopback) {
                            return Err(::std::io::Error::new(
                                ::std::io::ErrorKind::PermissionDenied,
                                format!("SSRF blocked: {} resolved to disallowed IP {}", lookup_host, addr.ip()),
                            ));
                        }
                    }
                    Ok(addrs)
                })
                .await
                .map_err(|err| {
                    Box::new(::std::io::Error::new(
                        ::std::io::ErrorKind::Other,
                        format!("DNS lookup task failed: {}", err),
                    )) as Box<dyn ::std::error::Error + Send + Sync>
                })?;
                match resolved {
                    Ok(addrs) => {
                        let iter: ::reqwest::dns::Addrs = Box::new(addrs.into_iter());
                        Ok(iter)
                    }
                    Err(err) => Err(Box::new(err) as Box<dyn ::std::error::Error + Send + Sync>),
                }
            })
        }
    }

    fn safe_redirect_policy(allow_loopback: bool) -> ::reqwest::redirect::Policy {
        ::reqwest::redirect::Policy::custom(move |attempt| {
            if attempt.previous().len() > 10 {
                return attempt.error("too many redirects");
            }
            if let Err(reason) = validate_url_target(attempt.url().as_str(), allow_loopback) {
                return attempt.error(reason);
            }
            attempt.follow()
        })
    }
