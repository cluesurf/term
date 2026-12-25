// minimal-shim-ok: URLSession HTTP client with canonical URL/SSRF validation and POSIX getaddrinfo post-DNS IP checks
import Foundation
#if canImport(Darwin)
import Darwin
#elseif canImport(Glibc)
import Glibc
#endif

// The one HTTP primitive over URLSession with canonical SSRF + post-DNS IP validation and safe redirect handling.
private final class HttpSafeRedirectDelegate: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
    let allowLoopback: Bool
    private let lock = NSLock()
    private var hops = 0
    var refusalReason: String? = nil

    init(_ allowLoopback: Bool) {
        self.allowLoopback = allowLoopback
    }

    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest
    ) async -> URLRequest? {
        lock.lock()
        hops += 1
        let count = hops
        lock.unlock()
        if count > 10 {
            return nil
        }
        guard let nextUrl = request.url else { return nil }
        if let reason = http.validateAndResolve(nextUrl.absoluteString, allowLoopback: allowLoopback) {
            lock.lock()
            refusalReason = reason
            lock.unlock()
            task.cancel()
            return nil
        }
        var adjusted = request
        if let prevUrl = response.url,
           prevUrl.scheme?.lowercased() != nextUrl.scheme?.lowercased()
            || prevUrl.host?.lowercased() != nextUrl.host?.lowercased()
            || prevUrl.port != nextUrl.port {
            adjusted.setValue(nil, forHTTPHeaderField: "Authorization")
            adjusted.setValue(nil, forHTTPHeaderField: "Proxy-Authorization")
            adjusted.setValue(nil, forHTTPHeaderField: "Cookie")
            adjusted.setValue(nil, forHTTPHeaderField: "Cookie2")
        }
        return adjusted
    }
}

enum http {
    static func isBlockedIpv4(_ a: UInt8, _ b: UInt8, _ c: UInt8, _ allowLoopback: Bool) -> Bool {
        if a == 127 { return !allowLoopback }
        if a == 0 || a == 10 || a >= 224 { return true }
        if a == 100 && b >= 64 && b <= 127 { return true }
        if a == 169 && b == 254 { return true }
        if a == 172 && b >= 16 && b <= 31 { return true }
        if a == 192 && (b == 168 || (b == 0 && c == 0)) { return true }
        if a == 198 && (b == 18 || b == 19) { return true }
        return false
    }

    static func isBlockedIpv6Bytes(_ bytes: [UInt8], _ allowLoopback: Bool) -> Bool {
        guard bytes.count == 16 else { return true }
        let s: [UInt16] = (0..<8).map { (UInt16(bytes[$0 * 2]) << 8) | UInt16(bytes[$0 * 2 + 1]) }
        let firstFiveZero = s[0] == 0 && s[1] == 0 && s[2] == 0 && s[3] == 0 && s[4] == 0
        if firstFiveZero && s[5] == 0 && s[6] == 0 && s[7] == 0 { return true }
        if firstFiveZero && s[5] == 0 && s[6] == 0 && s[7] == 1 { return !allowLoopback }
        if firstFiveZero && s[5] == 0 { return true }
        if firstFiveZero && s[5] == 0xffff {
            return isBlockedIpv4(bytes[12], bytes[13], bytes[14], false)
        }
        if s[0] == 0x0064 && s[1] == 0xff9b && s[2] == 0x0001 { return true }
        if s[0] == 0x0064 && s[1] == 0xff9b && s[2] == 0 && s[3] == 0 && s[4] == 0 && s[5] == 0 {
            return isBlockedIpv4(bytes[12], bytes[13], bytes[14], false)
        }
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

    static func isExplicitLoopback(_ raw: String) -> Bool {
        let host = normalizeHost(raw)
        if host.isEmpty { return false }
        if host == "localhost" || host.hasSuffix(".localhost") || host == "localhost.localdomain"
            || host == "ip6-localhost" || host == "ip6-loopback" || host == "::1" {
            return true
        }
        let parts = host.split(separator: ".", omittingEmptySubsequences: false)
        if parts.count == 4, parts.allSatisfy({ !$0.isEmpty && !($0.count > 1 && $0.hasPrefix("0")) }),
           let a = UInt8(parts[0]), UInt8(parts[1]) != nil, UInt8(parts[2]) != nil, UInt8(parts[3]) != nil {
            return a == 127
        }
        return false
    }

    static func validateAndResolve(_ rawUrl: String, allowLoopback: Bool) -> String? {
        let cleaned = rawUrl.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleaned.isEmpty, !cleaned.utf8.contains(where: { $0 < 32 || $0 == 127 }) else {
            return "SSRF blocked: URL is empty or contains control characters"
        }
        if let range = cleaned.range(of: "://") {
            let after = cleaned[range.upperBound...]
            let end = after.firstIndex(where: { $0 == "/" || $0 == "?" || $0 == "#" }) ?? after.endIndex
            let authority = String(after[..<end])
            if authority.contains("@") { return "SSRF blocked: URL credentials are disallowed" }
        }
        guard let address = URL(string: cleaned),
              let scheme = address.scheme?.lowercased(),
              scheme == "http" || scheme == "https",
              let rawHost = address.host, !rawHost.isEmpty else {
            return "SSRF blocked: invalid or disallowed HTTP URL"
        }
        if address.user != nil || address.password != nil {
            return "SSRF blocked: URL credentials are disallowed"
        }
        let host = normalizeHost(rawHost)
        if host.isEmpty || host.hasPrefix("-") || host == "metadata.google.internal"
            || host == "metadata.goog" || host == "metadata" || host == "instance-data"
            || host.hasSuffix(".local") || host.hasSuffix(".internal") {
            return "SSRF blocked: host \(rawHost) is disallowed"
        }
        if (host == "localhost" || host.hasSuffix(".localhost") || host == "localhost.localdomain"
            || host == "ip6-localhost" || host == "ip6-loopback") && !allowLoopback {
            return "SSRF blocked: loopback host \(rawHost) is disallowed"
        }
        var hints = addrinfo()
        hints.ai_socktype = SOCK_STREAM
        hints.ai_family = AF_UNSPEC
        var resultPtr: UnsafeMutablePointer<addrinfo>? = nil
        let rc = getaddrinfo(host, nil, &hints, &resultPtr)
        guard rc == 0, let head = resultPtr else { return nil }
        defer { freeaddrinfo(head) }
        var cursor: UnsafeMutablePointer<addrinfo>? = head
        while let current = cursor {
            if current.pointee.ai_family == AF_INET, let sa = current.pointee.ai_addr {
                let sin = sa.withMemoryRebound(to: sockaddr_in.self, capacity: 1) { $0.pointee }
                let ip = UInt32(bigEndian: sin.sin_addr.s_addr)
                if isBlockedIpv4(UInt8((ip >> 24) & 0xff), UInt8((ip >> 16) & 0xff), UInt8((ip >> 8) & 0xff), allowLoopback) {
                    return "SSRF blocked: \(host) resolved to disallowed IPv4 address"
                }
            } else if current.pointee.ai_family == AF_INET6, let sa = current.pointee.ai_addr {
                let sin6 = sa.withMemoryRebound(to: sockaddr_in6.self, capacity: 1) { $0.pointee }
                var addrCopy = sin6.sin6_addr
                let bytes = withUnsafeBytes(of: &addrCopy) { Array($0) }
                if isBlockedIpv6Bytes(bytes, allowLoopback) {
                    return "SSRF blocked: \(host) resolved to disallowed IPv6 address"
                }
            }
            cursor = current.pointee.ai_next
        }
        return nil
    }

    static func request(_ method: String, _ url: String, _ body: String, _ header: SeedMap<String, String>, _ timeout: Int) async -> [String] {
        let allowLoopback = URL(string: url)?.host.map(isExplicitLoopback) ?? false
        return await requestPinned(method, url, body, header, timeout, allowLoopback)
    }

    static func requestPinned(_ method: String, _ url: String, _ body: String, _ header: SeedMap<String, String>, _ timeout: Int, _ allowLoopback: Bool) async -> [String] {
        if let reason = validateAndResolve(url, allowLoopback: allowLoopback) {
            return ["refused", reason]
        }
        guard let address = URL(string: url) else { return ["outage", "not a url: \(url)"] }
        var request = URLRequest(url: address)
        request.httpMethod = method
        request.timeoutInterval = Double(max(0, timeout)) / 1000
        for (name, value) in header.data { request.setValue(value, forHTTPHeaderField: name) }
        if !body.isEmpty { request.httpBody = body.data(using: .utf8) }
        let delegate = HttpSafeRedirectDelegate(allowLoopback)
        let config = URLSessionConfiguration.ephemeral
        let session = URLSession(configuration: config, delegate: delegate, delegateQueue: nil)
        defer { session.finishTasksAndInvalidate() }
        do {
            let (data, response) = try await session.data(for: request)
            if let reason = delegate.refusalReason {
                return ["refused", reason]
            }
            let answer = response as? HTTPURLResponse
            var out = ["ok", String(answer?.statusCode ?? 0), String(decoding: data, as: UTF8.self)]
            for (name, value) in answer?.allHeaderFields ?? [:] {
                out.append(String(describing: name).lowercased())
                out.append(String(describing: value))
            }
            return out
        } catch let error as URLError where error.code == .timedOut {
            return ["timeout", "\(error)"]
        } catch {
            if let reason = delegate.refusalReason {
                return ["refused", reason]
            }
            return ["outage", "\(error)"]
        }
    }
}
