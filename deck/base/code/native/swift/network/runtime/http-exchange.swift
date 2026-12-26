import Foundation
#if canImport(Darwin)
import Darwin
#elseif canImport(Glibc)
import Glibc
#endif

private enum HttpExchangePinGuard {
  static let maxBodyBytes = 16 * 1024 * 1024

  static func isBlockedIpv4(_ a: UInt8, _ b: UInt8, _ c: UInt8, _ allowLoopback: Bool) -> Bool {
    if a == 127 { return !allowLoopback }
    if a == 0 || a == 10 || a >= 224 { return true }
    if a == 100 && b >= 64 && b <= 127 { return true }
    if a == 169 && b == 254 { return true }
    if a == 172 && b >= 16 && b <= 31 { return true }
    if a == 192 && (b == 168 || (b == 0 && c == 0)) { return true }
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
    if s[0] == 0x2001 && (s[1] == 0 || s[1] == 0x0db8) { return true }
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

  static func isIpLiteral(_ host: String) -> Bool {
    var v4 = in_addr(); var v6 = in6_addr()
    return inet_pton(AF_INET, host, &v4) == 1 || inet_pton(AF_INET6, host, &v6) == 1
  }

  static func isExplicitLoopback(_ raw: String) -> Bool {
    let host = normalizeHost(raw)
    if host.isEmpty { return false }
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
    let rc = getaddrinfo(host, nil, &hints, &resultPtr)
    guard rc == 0, let head = resultPtr else { return .failure("SSRF blocked: DNS resolution failed for \(host)") }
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
        if pinnedIp == nil, inet_ntop(AF_INET, &sin.sin_addr, &buf, socklen_t(INET6_ADDRSTRLEN)) != nil {
          pinnedIp = String(cString: buf)
        }
      } else if cur.pointee.ai_family == AF_INET6, let sa = cur.pointee.ai_addr {
        var sin6 = sa.withMemoryRebound(to: sockaddr_in6.self, capacity: 1) { $0.pointee }
        let bytes = withUnsafeBytes(of: &sin6.sin6_addr) { Array($0) }
        if isBlockedIpv6Bytes(bytes, allowLoopback) {
          return .failure("SSRF blocked: \(host) resolved to disallowed IPv6 address")
        }
        if pinnedIp == nil, inet_ntop(AF_INET6, &sin6.sin6_addr, &buf, socklen_t(INET6_ADDRSTRLEN)) != nil {
          pinnedIp = String(cString: buf)
        }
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
    guard var comps = URLComponents(url: address, resolvingAgainstBaseURL: true) else {
      return .failure("SSRF blocked: invalid URL components")
    }
    comps.host = ip.contains(":") ? "[\(ip)]" : ip
    guard let pinnedUrl = comps.url else { return .failure("SSRF blocked: failed to pin resolved IP") }
    return .success((pinnedUrl, hostHeader, scheme, origin))
  }
}

// HTTP over URLSession with DNS-pinned connections, manual safe redirects, monotonic deadlines, and 16 MiB body cap.

// one deadline, armed when made: when it passes it marks itself passed and runs every cancel handed to it (each at
// once when it has already passed). `stop` disarms it once the answer is whole or let go
final class HttpDeadline: @unchecked Sendable {
  let ms: Int
  private let lock = NSLock()
  private var passedNow = false
  private var stopped = false
  private var cancels: [@Sendable () -> Void] = []
  private var item: DispatchWorkItem?

  init(_ ms: Int) {
    self.ms = max(0, ms)
    let item = DispatchWorkItem { [self] in self.pass() }
    self.item = item
    DispatchQueue.global().asyncAfter(deadline: .now() + .milliseconds(self.ms), execute: item)
  }

  var passed: Bool {
    lock.lock()
    defer { lock.unlock() }
    return passedNow
  }

  func onPass(_ cancel: @escaping @Sendable () -> Void) {
    lock.lock()
    if passedNow {
      lock.unlock()
      cancel()
      return
    }
    if !stopped { cancels.append(cancel) }
    lock.unlock()
  }

  private func pass() {
    lock.lock()
    if stopped || passedNow {
      lock.unlock()
      return
    }
    passedNow = true
    let all = cancels
    cancels = []
    lock.unlock()
    for cancel in all { cancel() }
  }

  func stop() {
    lock.lock()
    stopped = true
    cancels = []
    let armed = item
    item = nil
    lock.unlock()
    armed?.cancel()
  }

  var answer: [String] { ["timeout", "timed out after \(ms) ms"] }
  var partAnswer: [String] { ["timeout-part", "timed out after \(ms) ms"] }
}

// what a waiting Task answers, carried out of it whole: URLSession's answers are not all Sendable on every SDK
final class HttpAnswered<Value>: @unchecked Sendable {
  let value: Value
  init(_ value: Value) { self.value = value }
}

// per-exchange chunk ring fed by URLSessionDataDelegate: received Data chunks stay strictly ahead of any terminal
// completion or error so mid-stream drops always answer buffered bytes first. Uses a head index, slice offset,
// geometric compaction above 64 KiB, and unread-byte high/low watermarks for backpressure.
final class HttpExchangeHeld: @unchecked Sendable {
  private static let compactThreshold = 65_536
  private static let highWatermark = 262_144
  private static let lowWatermark = 65_536

  private let lock = NSLock()
  let follow: Bool
  let allowLoopback: Bool
  let deadline: HttpDeadline
  var redirectHops = 0
  var refusalReason: String? = nil
  var task: URLSessionDataTask?
  private var openWaiter: CheckedContinuation<HTTPURLResponse, Error>?
  private var openResponse: HTTPURLResponse?
  private var openError: Error?
  private var chunks: [Data] = []
  private var chunkHead = 0
  private var rest = Data()
  private var restOffset = 0
  private var unreadBytes = 0
  private var suspended = false
  private var cancelled = false
  private var streamEnded = false
  private var streamError: Error?
  private var dataWaiter: CheckedContinuation<Void, Never>?
  var done = false
  var fault = ["", ""]

  init(_ follow: Bool, _ allowLoopback: Bool, _ deadline: HttpDeadline) {
    self.follow = follow
    self.allowLoopback = allowLoopback
    self.deadline = deadline
  }

  private var hasBufferedLocked: Bool {
    restOffset < rest.count || chunkHead < chunks.count
  }

  func awaitResponse() async throws -> HTTPURLResponse {
    try await withCheckedThrowingContinuation { (cont: CheckedContinuation<HTTPURLResponse, Error>) in
      lock.lock()
      if let resp = openResponse {
        lock.unlock()
        cont.resume(returning: resp)
        return
      }
      if let err = openError {
        lock.unlock()
        cont.resume(throwing: err)
        return
      }
      openWaiter = cont
      lock.unlock()
    }
  }

  func deliverResponse(_ response: URLResponse) {
    let http = response as? HTTPURLResponse
    lock.lock()
    if let http = http {
      openResponse = http
      let waiter = openWaiter
      openWaiter = nil
      lock.unlock()
      waiter?.resume(returning: http)
    } else {
      let err = URLError(.badServerResponse)
      openError = err
      let waiter = openWaiter
      openWaiter = nil
      lock.unlock()
      waiter?.resume(throwing: err)
    }
  }

  func deliverData(_ data: Data) {
    if data.isEmpty { return }
    lock.lock()
    if cancelled {
      lock.unlock()
      return
    }
    chunks.append(data)
    unreadBytes += data.count
    var taskToSuspend: URLSessionDataTask? = nil
    if !suspended && unreadBytes >= Self.highWatermark {
      suspended = true
      taskToSuspend = task
    }
    let waiter = dataWaiter
    dataWaiter = nil
    lock.unlock()
    taskToSuspend?.suspend()
    waiter?.resume()
  }

  func deliverComplete(_ error: Error?) {
    lock.lock()
    var ow: CheckedContinuation<HTTPURLResponse, Error>? = nil
    var oerr: Error? = nil
    if openResponse == nil && openError == nil {
      let err = error ?? URLError(.unknown)
      openError = err
      oerr = err
      ow = openWaiter
      openWaiter = nil
    }
    streamEnded = true
    suspended = false
    if let error = error {
      streamError = error
    }
    let dw = dataWaiter
    dataWaiter = nil
    lock.unlock()
    if let ow = ow, let oerr = oerr { ow.resume(throwing: oerr) }
    dw?.resume()
  }

  func wakeWaiter() {
    lock.lock()
    let dw = dataWaiter
    dataWaiter = nil
    lock.unlock()
    dw?.resume()
  }

  func cancelBuffer() {
    lock.lock()
    cancelled = true
    chunks.removeAll(keepingCapacity: false)
    chunkHead = 0
    rest = Data()
    restOffset = 0
    unreadBytes = 0
    let wasSuspended = suspended
    suspended = false
    let currentTask = task
    let dw = dataWaiter
    dataWaiter = nil
    lock.unlock()
    if wasSuspended {
      currentTask?.resume()
    }
    currentTask?.cancel()
    dw?.resume()
  }

  func takeBuffered(upTo room: Int) -> Data? {
    if room <= 0 { return nil }
    lock.lock()
    var out: Data? = nil
    if restOffset < rest.count {
      let remaining = rest.count - restOffset
      let n = min(room, remaining)
      let base = rest.startIndex
      out = rest.subdata(in: (base + restOffset)..<(base + restOffset + n))
      unreadBytes = max(0, unreadBytes - n)
      let nextOffset = restOffset + n
      let tailLen = rest.count - nextOffset
      if tailLen <= 0 {
        rest = Data()
        restOffset = 0
      } else if rest.count > Self.compactThreshold && tailLen * 8 <= rest.count {
        rest = rest.subdata(in: (base + nextOffset)..<(base + rest.count))
        restOffset = 0
      } else {
        restOffset = nextOffset
      }
    } else if chunkHead < chunks.count {
      let chunk = chunks[chunkHead]
      chunks[chunkHead] = Data()
      chunkHead += 1
      if chunkHead == chunks.count {
        chunks.removeAll(keepingCapacity: false)
        chunkHead = 0
      } else if chunkHead >= 32 && chunkHead * 2 >= chunks.count {
        chunks.removeFirst(chunkHead)
        chunkHead = 0
      }
      if chunk.count <= room {
        unreadBytes = max(0, unreadBytes - chunk.count)
        out = chunk
      } else {
        let base = chunk.startIndex
        out = chunk.subdata(in: base..<(base + room))
        unreadBytes = max(0, unreadBytes - room)
        let tailLen = chunk.count - room
        if chunk.count > Self.compactThreshold && tailLen * 8 <= chunk.count {
          rest = chunk.subdata(in: (base + room)..<(base + chunk.count))
          restOffset = 0
        } else {
          rest = chunk
          restOffset = room
        }
      }
    }
    var taskToResume: URLSessionDataTask? = nil
    if suspended && !streamEnded && !cancelled && unreadBytes <= Self.lowWatermark {
      suspended = false
      taskToResume = task
    }
    lock.unlock()
    taskToResume?.resume()
    return out
  }

  func nextTerminal() -> (ended: Bool, error: Error?) {
    lock.lock()
    defer { lock.unlock() }
    if hasBufferedLocked {
      return (false, nil)
    }
    return (streamEnded, streamError)
  }

  func waitForEvent(_ pieceDeadline: HttpDeadline?) async {
    await withCheckedContinuation { (cont: CheckedContinuation<Void, Never>) in
      lock.lock()
      if hasBufferedLocked || streamEnded || deadline.passed || (pieceDeadline?.passed ?? false) {
        lock.unlock()
        cont.resume()
        return
      }
      dataWaiter = cont
      lock.unlock()
    }
  }
}

// one shared URLSession routing delegate callbacks by taskIdentifier to each open HttpExchangeHeld
final class HttpExchangeRouter: NSObject, URLSessionDataDelegate, @unchecked Sendable {
  static let shared = HttpExchangeRouter()
  private let lock = NSLock()
  nonisolated(unsafe) private var byTask: [Int: HttpExchangeHeld] = [:]
  private let queue: OperationQueue
  nonisolated(unsafe) private var sessionRef: URLSession?

  override init() {
    let q = OperationQueue()
    q.maxConcurrentOperationCount = 1
    self.queue = q
    super.init()
    let config = URLSessionConfiguration.ephemeral
    config.urlCache = nil
    config.requestCachePolicy = .reloadIgnoringLocalCacheData
    self.sessionRef = URLSession(configuration: config, delegate: self, delegateQueue: q)
  }

  func start(_ request: URLRequest, _ follow: Bool, _ allowLoopback: Bool, _ deadline: HttpDeadline) -> HttpExchangeHeld {
    let one = HttpExchangeHeld(follow, allowLoopback, deadline)
    let task = sessionRef!.dataTask(with: request)
    one.task = task
    lock.lock()
    byTask[task.taskIdentifier] = one
    lock.unlock()
    deadline.onPass {
      task.cancel()
      one.wakeWaiter()
    }
    task.resume()
    return one
  }

  private func lookup(_ task: URLSessionTask) -> HttpExchangeHeld? {
    lock.lock()
    defer { lock.unlock() }
    return byTask[task.taskIdentifier]
  }

  func urlSession(
    _ session: URLSession,
    task: URLSessionTask,
    willPerformHTTPRedirection response: HTTPURLResponse,
    newRequest request: URLRequest
  ) async -> URLRequest? {
    // Redirects are handled manually in openPinned/requestPinned so every hop is DNS-pinned.
    return nil
  }

  func urlSession(
    _ session: URLSession,
    dataTask: URLSessionDataTask,
    didReceive response: URLResponse
  ) async -> URLSession.ResponseDisposition {
    lookup(dataTask)?.deliverResponse(response)
    return .allow
  }

  func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
    lookup(dataTask)?.deliverData(data)
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    lock.lock()
    let one = byTask.removeValue(forKey: task.taskIdentifier)
    lock.unlock()
    one?.deliverComplete(error)
  }
}

enum httpExchange {
  private static let lock = NSLock()
  nonisolated(unsafe) private static var held: [Int: HttpExchangeHeld] = [:]
  nonisolated(unsafe) private static var next = 0

  private static func failed(_ error: Error) -> [String] {
    if let error = error as? URLError, error.code == .timedOut {
      return ["timeout", "\(error)"]
    }
    return ["outage", "\(error)"]
  }

  private static func keep(_ one: HttpExchangeHeld) -> Int {
    lock.lock()
    defer { lock.unlock() }
    next += 1
    held[next] = one
    return next
  }

  private static func find(_ ticket: Int) -> HttpExchangeHeld? {
    lock.lock()
    defer { lock.unlock() }
    return held[ticket]
  }

  private static func letGo(_ ticket: Int) -> HttpExchangeHeld? {
    lock.lock()
    defer { lock.unlock() }
    return held.removeValue(forKey: ticket)
  }

  private static func made(_ method: String, _ address: URL, _ header: SeedMap<String, String>, _ timeout: Int) -> URLRequest {
    var request = URLRequest(url: address)
    request.httpMethod = method
    request.timeoutInterval = Double(max(1, timeout)) / 1000
    for (name, value) in header.data { request.setValue(value, forHTTPHeaderField: name) }
    return request
  }

  static func request(_ method: String, _ url: String, _ body: String, _ header: SeedMap<String, String>, _ timeout: Int) async -> [String] {
    let allowLoopback = URL(string: url)?.host.map(HttpExchangePinGuard.isExplicitLoopback) ?? false
    return await requestPinned(method, url, body, header, timeout, allowLoopback)
  }

  private static func openPinnedAttempt(_ method: String, _ url: String, _ body: Data, _ header: SeedMap<String, String>, _ timeout: Int, _ follow: Bool, _ allowLoopback: Bool) async -> Result<(HTTPURLResponse, HttpExchangeHeld), [String]> {
    let deadline = HttpDeadline(timeout)
    var curUrl = url; var curMethod = method.uppercased(); var curBody = body; var outgoing = header.data
    for hop in 0...10 {
      let pinned = HttpExchangePinGuard.validateAndPin(curUrl, allowLoopback: allowLoopback)
      guard case .success(let (pinnedUrl, hostHdr, prevScheme, prevOrigin)) = pinned else {
        deadline.stop()
        if case .failure(let reason) = pinned { return .failure(["refused", reason]) }
        return .failure(["refused", "SSRF blocked"])
      }
      var req = URLRequest(url: pinnedUrl)
      req.httpMethod = curMethod; req.timeoutInterval = Double(max(1, timeout)) / 1000
      for (name, value) in outgoing { req.setValue(value, forHTTPHeaderField: name) }
      if req.value(forHTTPHeaderField: "Host") == nil { req.setValue(hostHdr, forHTTPHeaderField: "Host") }
      if !curBody.isEmpty { req.httpBody = curBody }
      let one = HttpExchangeRouter.shared.start(req, false, allowLoopback, deadline)
      do {
        let answer = try await one.awaitResponse()
        if deadline.passed { deadline.stop(); one.task?.cancel(); return .failure(deadline.answer) }
        let st = answer.statusCode
        if follow && (st == 301 || st == 302 || st == 303 || st == 307 || st == 308),
           let loc = answer.value(forHTTPHeaderField: "Location"), !loc.isEmpty {
          one.cancelBuffer()
          if hop >= 10 { deadline.stop(); return .failure(["outage", "too many redirects"]) }
          guard let base = URL(string: curUrl), let next = URL(string: loc, relativeTo: base)?.absoluteURL else {
            deadline.stop(); return .failure(["refused", "SSRF blocked: invalid redirect location"])
          }
          let nextScheme = next.scheme?.lowercased() ?? ""
          if prevScheme == "https" && nextScheme != "https" {
            deadline.stop(); return .failure(["refused", "SSRF blocked: redirect downgraded scheme from https"])
          }
          let nextOrigin = "\(nextScheme)://\(HttpExchangePinGuard.normalizeHost(next.host ?? "")):\(next.port ?? (nextScheme == "https" ? 443 : 80))"
          if nextOrigin != prevOrigin {
            for k in outgoing.keys where ["host", "authorization", "proxy-authorization", "cookie", "cookie2"].contains(k.lowercased()) {
              outgoing.removeValue(forKey: k)
            }
          }
          if st == 303 || ((st == 301 || st == 302) && curMethod == "POST") { curMethod = "GET"; curBody = Data() }
          curUrl = next.absoluteString; continue
        }
        return .success((answer, one))
      } catch {
        let late = deadline.passed; deadline.stop(); one.task?.cancel()
        if let reason = one.refusalReason { return .failure(["refused", reason]) }
        return .failure(late ? deadline.answer : failed(error))
      }
    }
    deadline.stop(); return .failure(["outage", "too many redirects"])
  }

  static func requestPinned(_ method: String, _ url: String, _ body: String, _ header: SeedMap<String, String>, _ timeout: Int, _ allowLoopback: Bool) async -> [String] {
    let bodyData = body.isEmpty ? Data() : (body.data(using: .utf8) ?? Data())
    let opened = await openPinnedAttempt(method, url, bodyData, header, timeout, true, allowLoopback)
    guard case .success(let (answer, one)) = opened else {
      if case .failure(let err) = opened { return err }
      return ["outage", "request failed"]
    }
    if answer.expectedContentLength > Int64(HttpExchangePinGuard.maxBodyBytes) {
      one.deadline.stop(); one.cancelBuffer()
      return ["excess", String(answer.expectedContentLength)]
    }
    var data = Data()
    while true {
      if let chunk = one.takeBuffered(upTo: 65536) {
        if data.count + chunk.count > HttpExchangePinGuard.maxBodyBytes {
          one.deadline.stop(); one.cancelBuffer()
          return ["excess", String(data.count + chunk.count)]
        }
        data.append(chunk); continue
      }
      let term = one.nextTerminal()
      if term.ended {
        let late = one.deadline.passed; one.deadline.stop()
        if let reason = one.refusalReason { return ["refused", reason] }
        if late { return one.deadline.answer }
        if let err = term.error { return failed(err) }
        var out = ["ok", String(answer.statusCode), String(decoding: data, as: UTF8.self)]
        for (name, value) in answer.allHeaderFields {
          out.append(String(describing: name).lowercased()); out.append(String(describing: value))
        }
        return out
      }
      if one.deadline.passed { one.deadline.stop(); one.task?.cancel(); return one.deadline.answer }
      await one.waitForEvent(nil)
    }
  }

  static func open(_ method: String, _ url: String, _ body: Data, _ header: SeedMap<String, String>, _ timeout: Int, _ follow: Bool) async -> [String] {
    let allowLoopback = URL(string: url)?.host.map(HttpExchangePinGuard.isExplicitLoopback) ?? false
    return await openPinned(method, url, body, header, timeout, follow, allowLoopback)
  }

  static func openPinned(_ method: String, _ url: String, _ body: Data, _ header: SeedMap<String, String>, _ timeout: Int, _ follow: Bool, _ allowLoopback: Bool) async -> [String] {
    let opened = await openPinnedAttempt(method, url, body, header, timeout, follow, allowLoopback)
    guard case .success(let (answer, one)) = opened else {
      if case .failure(let err) = opened { return err }
      return ["outage", "open failed"]
    }
    let ticket = keep(one)
    var out = ["ok", String(ticket), String(answer.statusCode)]
    for (name, value) in answer.allHeaderFields {
      out.append(String(describing: name).lowercased()); out.append(String(describing: value))
    }
    return out
  }

  static func read(_ ticket: Int, _ room: Int) async -> Data {
    guard let one = find(ticket) else { return Data() }
    // a body already read to its end, asked again: gone, as `fault` then says
    if one.done {
      _ = letGo(ticket)
      return Data()
    }
    one.fault = ["", ""]
    let want = max(0, room)
    if one.deadline.passed {
      one.fault = one.deadline.answer
      one.done = true
      one.task?.cancel()
      return Data()
    }
    var out = Data()
    while out.count < want {
      if let chunk = one.takeBuffered(upTo: want - out.count) {
        out.append(chunk)
        continue
      }
      let term = one.nextTerminal()
      if term.ended {
        one.done = true
        if one.deadline.passed {
          one.fault = one.deadline.answer
          return Data()
        }
        one.deadline.stop()
        if let err = term.error {
          one.fault = failed(err)
        }
        return out
      }
      if one.deadline.passed {
        one.fault = one.deadline.answer
        one.done = true
        one.task?.cancel()
        return Data()
      }
      await one.waitForEvent(nil)
    }
    return out
  }

  static func readPart(_ ticket: Int, _ room: Int, _ pieceTimeout: Int) async -> Data {
    guard let one = find(ticket) else { return Data() }
    if one.done {
      _ = letGo(ticket)
      return Data()
    }
    one.fault = ["", ""]
    let want = max(0, room)
    if want > 0, let got = one.takeBuffered(upTo: want) {
      return got
    }
    let firstTerm = one.nextTerminal()
    if firstTerm.ended {
      one.done = true
      let late = one.deadline.passed
      one.deadline.stop()
      if late {
        one.fault = one.deadline.answer
      } else if let err = firstTerm.error {
        one.fault = failed(err)
      }
      return Data()
    }
    if want == 0 { return Data() }
    if one.deadline.passed {
      one.fault = one.deadline.answer
      one.done = true
      one.task?.cancel()
      return Data()
    }
    let pieceDeadline: HttpDeadline? = pieceTimeout >= 0 ? HttpDeadline(pieceTimeout) : nil
    if let pd = pieceDeadline {
      if pieceTimeout == 0 {
        pd.stop()
        one.fault = pd.partAnswer
        one.done = true
        one.deadline.stop()
        one.task?.cancel()
        return Data()
      }
      pd.onPass {
        one.task?.cancel()
        one.wakeWaiter()
      }
    }
    while true {
      if let got = one.takeBuffered(upTo: want) {
        pieceDeadline?.stop()
        return got
      }
      let term = one.nextTerminal()
      if term.ended {
        let overallLate = one.deadline.passed
        let partLate = pieceDeadline?.passed ?? false
        let partAns = pieceDeadline?.partAnswer
        pieceDeadline?.stop()
        one.done = true
        one.deadline.stop()
        if overallLate {
          one.fault = one.deadline.answer
        } else if partLate, let ans = partAns {
          one.fault = ans
        } else if let err = term.error {
          one.fault = failed(err)
        }
        return Data()
      }
      if one.deadline.passed {
        pieceDeadline?.stop()
        one.fault = one.deadline.answer
        one.done = true
        one.task?.cancel()
        return Data()
      }
      if let pd = pieceDeadline, pd.passed {
        let ans = pd.partAnswer
        pd.stop()
        one.fault = ans
        one.done = true
        one.deadline.stop()
        one.task?.cancel()
        return Data()
      }
      await one.waitForEvent(pieceDeadline)
    }
  }

  static func fault(_ ticket: Int) -> [String] {
    guard let one = find(ticket) else { return ["gone", "no exchange \(ticket) is held"] }
    if one.done { _ = letGo(ticket) }
    return one.fault
  }

  static func cancel(_ ticket: Int) {
    guard let one = letGo(ticket) else { return }
    one.deadline.stop()
    one.cancelBuffer()
  }
}
