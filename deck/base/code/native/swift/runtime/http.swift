import Foundation
#if canImport(Darwin)
import Darwin
#elseif canImport(Glibc)
import Glibc
#endif

private final class HttpNoAutoRedirectDelegate: NSObject, URLSessionDataDelegate, @unchecked Sendable {
    private let lock = NSLock()
    private let maxBytes: Int
    private var response: HTTPURLResponse?
    private var body = Data()
    private var excessBytes = 0
    private var cont: CheckedContinuation<(HTTPURLResponse?, Data, Int, Error?), Never>?
    init(_ maxBytes: Int) { self.maxBytes = maxBytes }
    func awaitOutcome(_ task: URLSessionDataTask) async -> (HTTPURLResponse?, Data, Int, Error?) {
        await withCheckedContinuation { c in lock.lock(); cont = c; lock.unlock(); task.resume() }
    }
    func urlSession(_ s: URLSession, task: URLSessionTask, willPerformHTTPRedirection r: HTTPURLResponse, newRequest: URLRequest) async -> URLRequest? { nil }
    func urlSession(_ s: URLSession, dataTask: URLSessionDataTask, didReceive r: URLResponse) async -> URLSession.ResponseDisposition {
        lock.lock(); response = r as? HTTPURLResponse
        let over = r.expectedContentLength > Int64(maxBytes)
        if over { excessBytes = Int(r.expectedContentLength) }
        lock.unlock()
        return over ? .cancel : .allow
    }
    func urlSession(_ s: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        lock.lock()
        let next = body.count + data.count
        if next > maxBytes { excessBytes = next; lock.unlock(); dataTask.cancel(); return }
        body.append(data); lock.unlock()
    }
    func urlSession(_ s: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        lock.lock(); let r = response; let d = body; let ex = excessBytes; let c = cont; cont = nil; lock.unlock()
        c?.resume(returning: (r, d, ex, error))
    }
}

enum http {
    private static let maxBodyBytes = 16 * 1024 * 1024
    private static let sensitiveHeaders: Set<String> = ["host", "authorization", "proxy-authorization", "cookie", "cookie2"]

    static func isBlockedIpv4(_ a: UInt8, _ b: UInt8, _ c: UInt8, _ allowLoopback: Bool) -> Bool {
        if a == 127 { return !allowLoopback }
        if a == 0 || a == 10 || a >= 224 || (a == 100 && b >= 64 && b <= 127) || (a == 169 && b == 254) { return true }
        if (a == 172 && b >= 16 && b <= 31) || (a == 192 && (b == 168 || (b == 0 && c == 0))) { return true }
        return a == 198 && (b == 18 || b == 19)
    }

    static func isBlockedIpv6Bytes(_ bytes: [UInt8], _ allowLoopback: Bool) -> Bool {
        guard bytes.count == 16 else { return true }
        let s: [UInt16] = (0..<8).map { (UInt16(bytes[$0 * 2]) << 8) | UInt16(bytes[$0 * 2 + 1]) }
        let z5 = s[0] == 0 && s[1] == 0 && s[2] == 0 && s[3] == 0 && s[4] == 0
        if z5 && s[5] == 0 && s[6] == 0 && s[7] == 0 { return true }
        if z5 && s[5] == 0 && s[6] == 0 && s[7] == 1 { return !allowLoopback }
        if z5 && s[5] == 0 { return true }
        if s[0] == 0 && s[1] == 0 && s[2] == 0 && s[3] == 0 && s[4] == 0xffff && s[5] == 0 { return true }
        if z5 && s[5] == 0xffff { return isBlockedIpv4(bytes[12], bytes[13], bytes[14], false) }
        if (s[0] == 0x2001 && (s[1] == 0 || s[1] == 0x0db8)) || (s[0] == 0x0064 && s[1] == 0xff9b && s[2] == 0x0001) { return true }
        if s[0] == 0x0064 && s[1] == 0xff9b && s[2] == 0 && s[3] == 0 && s[4] == 0 && s[5] == 0 { return isBlockedIpv4(bytes[12], bytes[13], bytes[14], false) }
        if s[0] == 0x2002 { return isBlockedIpv4(bytes[2], bytes[3], bytes[4], false) }
        if s[0] == 0x0100 && s[1] == 0 && s[2] == 0 && s[3] == 0 { return true }
        return s[0] >= 0xfc00
    }

    static func normalizeHost(_ raw: String) -> String {
        var host = raw.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if host.hasPrefix("[") {
            guard host.hasSuffix("]") else { return "" }
            host = String(host.dropFirst().dropLast())
        }
        if let pct = host.firstIndex(of: "%") { host = String(host[..<pct]) }
        while host.hasSuffix(".") { host.removeLast() }
        return host
    }

    static func isIpLiteral(_ host: String) -> Bool {
        var v4 = in_addr(); var v6 = in6_addr()
        return inet_pton(AF_INET, host, &v4) == 1 || inet_pton(AF_INET6, host, &v6) == 1
    }

    static func isExplicitLoopback(_ raw: String) -> Bool {
        let host = normalizeHost(raw)
        if host == "localhost" || host.hasSuffix(".localhost") || host == "localhost.localdomain"
            || host == "ip6-localhost" || host == "ip6-loopback" || host == "::1" { return true }
        let p = host.split(separator: ".", omittingEmptySubsequences: false)
        return p.count == 4 && p.allSatisfy({ !$0.isEmpty && !($0.count > 1 && $0.hasPrefix("0")) && UInt8($0) != nil }) && UInt8(p[0]) == 127
    }

    static func validateAndPin(_ rawUrl: String, allowLoopback: Bool) -> Result<(URL, String, String, String), String> {
        let cleaned = rawUrl.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleaned.isEmpty, !cleaned.utf8.contains(where: { $0 < 32 || $0 == 127 }) else {
            return .failure("SSRF blocked: URL is empty or contains control characters")
        }
        if let r = cleaned.range(of: "://") {
            let after = cleaned[r.upperBound...]
            let end = after.firstIndex(where: { $0 == "/" || $0 == "?" || $0 == "#" }) ?? after.endIndex
            if after[..<end].contains("@") { return .failure("SSRF blocked: URL credentials are disallowed") }
        }
        guard let address = URL(string: cleaned), let scheme = address.scheme?.lowercased(),
              scheme == "http" || scheme == "https", let rawHost = address.host, !rawHost.isEmpty else {
            return .failure("SSRF blocked: invalid or disallowed HTTP URL")
        }
        if address.user != nil || address.password != nil { return .failure("SSRF blocked: URL credentials are disallowed") }
        let host = normalizeHost(rawHost)
        if host.isEmpty || host.hasPrefix("-") || host == "metadata.google.internal" || host == "metadata.goog"
            || host == "metadata" || host == "instance-data" || host.hasSuffix(".local") || host.hasSuffix(".internal") {
            return .failure("SSRF blocked: host \(rawHost) is disallowed")
        }
        if (host == "localhost" || host.hasSuffix(".localhost") || host == "localhost.localdomain"
            || host == "ip6-localhost" || host == "ip6-loopback") && !allowLoopback {
            return .failure("SSRF blocked: loopback host \(rawHost) is disallowed")
        }
        var hints = addrinfo(); hints.ai_socktype = SOCK_STREAM; hints.ai_family = AF_UNSPEC
        var resultPtr: UnsafeMutablePointer<addrinfo>? = nil
        guard getaddrinfo(host, nil, &hints, &resultPtr) == 0, let head = resultPtr else {
            return .failure("SSRF blocked: DNS resolution failed for \(host)")
        }
        defer { freeaddrinfo(head) }
        var pinnedIp: String? = nil
        var cursor: UnsafeMutablePointer<addrinfo>? = head
        while let cur = cursor {
            var buf = [CChar](repeating: 0, count: Int(INET6_ADDRSTRLEN))
            if cur.pointee.ai_family == AF_INET, let sa = cur.pointee.ai_addr {
                var sin = sa.withMemoryRebound(to: sockaddr_in.self, capacity: 1) { $0.pointee }
                let ip = UInt32(bigEndian: sin.sin_addr.s_addr)
                if isBlockedIpv4(UInt8((ip >> 24) & 0xff), UInt8((ip >> 16) & 0xff), UInt8((ip >> 8) & 0xff), allowLoopback) {
                    return .failure("SSRF blocked: \(host) resolved to disallowed IPv4 address")
                }
                if pinnedIp == nil, inet_ntop(AF_INET, &sin.sin_addr, &buf, socklen_t(INET6_ADDRSTRLEN)) != nil { pinnedIp = String(cString: buf) }
            } else if cur.pointee.ai_family == AF_INET6, let sa = cur.pointee.ai_addr {
                var sin6 = sa.withMemoryRebound(to: sockaddr_in6.self, capacity: 1) { $0.pointee }
                if isBlockedIpv6Bytes(withUnsafeBytes(of: &sin6.sin6_addr) { Array($0) }, allowLoopback) {
                    return .failure("SSRF blocked: \(host) resolved to disallowed IPv6 address")
                }
                if pinnedIp == nil, inet_ntop(AF_INET6, &sin6.sin6_addr, &buf, socklen_t(INET6_ADDRSTRLEN)) != nil { pinnedIp = String(cString: buf) }
            }
            cursor = cur.pointee.ai_next
        }
        guard let ip = pinnedIp else { return .failure("SSRF blocked: DNS resolution returned no addresses for \(host)") }
        let port = address.port ?? (scheme == "https" ? 443 : 80)
        let origin = "\(scheme)://\(host):\(port)"
        let hostHeader = address.port != nil ? "\(rawHost):\(port)" : rawHost
        if scheme == "https" && !isIpLiteral(host) {
            return .failure("SSRF blocked: Swift URLSession cannot pin resolved IP for HTTPS hostname \(host)")
        }
        guard var comps = URLComponents(url: address, resolvingAgainstBaseURL: true) else { return .failure("SSRF blocked: invalid URL components") }
        comps.host = ip.contains(":") ? "[\(ip)]" : ip
        guard let pinnedUrl = comps.url else { return .failure("SSRF blocked: failed to pin resolved IP") }
        return .success((pinnedUrl, hostHeader, scheme, origin))
    }

    static func request(_ method: String, _ url: String, _ body: String, _ header: SeedMap<String, String>, _ timeout: Int) async -> [String] {
        return await requestPinned(method, url, body, header, timeout, URL(string: url)?.host.map(isExplicitLoopback) ?? false)
    }

    static func requestPinned(_ method: String, _ url: String, _ body: String, _ header: SeedMap<String, String>, _ timeout: Int, _ allowLoopback: Bool) async -> [String] {
        var curUrl = url; var curMethod = method.uppercased(); var curBody = body; var outgoing = header.data
        for hop in 0...10 {
            let pinned = validateAndPin(curUrl, allowLoopback: allowLoopback)
            guard case .success(let (pinnedUrl, hostHdr, prevScheme, prevOrigin)) = pinned else {
                if case .failure(let reason) = pinned { return ["refused", reason] }
                return ["refused", "SSRF blocked"]
            }
            var req = URLRequest(url: pinnedUrl)
            req.httpMethod = curMethod; req.timeoutInterval = Double(max(0, timeout)) / 1000
            for (name, value) in outgoing { req.setValue(value, forHTTPHeaderField: name) }
            if req.value(forHTTPHeaderField: "Host") == nil { req.setValue(hostHdr, forHTTPHeaderField: "Host") }
            if !curBody.isEmpty { req.httpBody = curBody.data(using: .utf8) }
            let delegate = HttpNoAutoRedirectDelegate(maxBodyBytes)
            let session = URLSession(configuration: .ephemeral, delegate: delegate, delegateQueue: nil)
            let (answer, data, excess, err) = await delegate.awaitOutcome(session.dataTask(with: req))
            session.finishTasksAndInvalidate()
            if excess > 0 { return ["excess", String(excess)] }
            if let err = err { return [((err as? URLError)?.code == .timedOut ? "timeout" : "outage"), "\(err)"] }
            let status = answer?.statusCode ?? 0
            if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308),
               let loc = answer?.value(forHTTPHeaderField: "Location"), !loc.isEmpty {
                if hop >= 10 { return ["outage", "too many redirects"] }
                guard let base = URL(string: curUrl), let next = URL(string: loc, relativeTo: base)?.absoluteURL else {
                    return ["refused", "SSRF blocked: invalid redirect location"]
                }
                let nextScheme = next.scheme?.lowercased() ?? ""
                if prevScheme == "https" && nextScheme != "https" { return ["refused", "SSRF blocked: redirect downgraded scheme from https"] }
                let nextOrigin = "\(nextScheme)://\(normalizeHost(next.host ?? "")):\(next.port ?? (nextScheme == "https" ? 443 : 80))"
                if nextOrigin != prevOrigin {
                    for k in outgoing.keys where sensitiveHeaders.contains(k.lowercased()) { outgoing.removeValue(forKey: k) }
                }
                if status == 303 || ((status == 301 || status == 302) && curMethod == "POST") { curMethod = "GET"; curBody = "" }
                curUrl = next.absoluteString; continue
            }
            var out = ["ok", String(status), String(decoding: data, as: UTF8.self)]
            for (name, value) in answer?.allHeaderFields ?? [:] { out.append(String(describing: name).lowercased()); out.append(String(describing: value)) }
            return out
        }
        return ["outage", "too many redirects"]
    }
}
