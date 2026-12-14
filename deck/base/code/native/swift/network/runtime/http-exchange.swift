import Foundation

// HTTP over URLSession: whole requests, and exchanges held by number. `request` sends a text body and answers `ok`,
// the status, the body as text, then each response header as a lower-case name and its value. `open` sends the
// request, its body as bytes (none when empty), redirects followed only under `follow` (else declined by the shared
// delegate, so the redirect is answered as it is), and answers `ok`, the exchange's number, the status, then each
// response header the same way. Either answers `timeout` / `outage` and the host's message instead. An exchange's
// body arrives chunk by chunk through URLSessionDataDelegate: `read` drains up to `room` bytes of it, `readPart`
// takes the next available bytes as they arrive (at most `room`, waiting at most `pieceTimeout` ms when non-negative,
// delivering all buffered bytes before any drop fault), `fault` says after each read whether it broke off (and lets
// go of an exchange whose body ended), `cancel` cancels its task unread.
//
// The timeout is one deadline over the whole answer, from the call to the body's last byte, as on node and rust
// (decision 179 rule 7, item term-self-host-001-1585): an `HttpDeadline` armed at the call, which cancels whatever is
// still waiting when it passes, so each read gets only what is left of it. `readPart` additionally arms a per-piece
// `HttpDeadline` when `pieceTimeout` is non-negative. The public http module (base/code/network/http.tree) raises
// from these, so every backend answers alike.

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
  let deadline: HttpDeadline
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

  init(_ follow: Bool, _ deadline: HttpDeadline) {
    self.follow = follow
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

  func start(_ request: URLRequest, _ follow: Bool, _ deadline: HttpDeadline) -> HttpExchangeHeld {
    let one = HttpExchangeHeld(follow, deadline)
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
    guard let one = lookup(task) else { return nil }
    return one.follow ? request : nil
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
    guard let address = URL(string: url) else { return ["outage", "not a url: \(url)"] }
    var request = made(method, address, header, timeout)
    if !body.isEmpty { request.httpBody = body.data(using: .utf8) }
    let asked = request
    let deadline = HttpDeadline(timeout)
    let waiting = Task { HttpAnswered(try await URLSession.shared.data(for: asked)) }
    deadline.onPass { waiting.cancel() }
    do {
      let (data, response) = try await waiting.value.value
      let late = deadline.passed
      deadline.stop()
      if late { return deadline.answer }
      let answer = response as? HTTPURLResponse
      var out = ["ok", String(answer?.statusCode ?? 0), String(decoding: data, as: UTF8.self)]
      for (name, value) in answer?.allHeaderFields ?? [:] {
        out.append(String(describing: name).lowercased())
        out.append(String(describing: value))
      }
      return out
    } catch {
      let late = deadline.passed
      deadline.stop()
      return late ? deadline.answer : failed(error)
    }
  }

  static func open(_ method: String, _ url: String, _ body: Data, _ header: SeedMap<String, String>, _ timeout: Int, _ follow: Bool) async -> [String] {
    guard let address = URL(string: url) else { return ["outage", "not a url: \(url)"] }
    var request = made(method, address, header, timeout)
    if !body.isEmpty { request.httpBody = body }
    let deadline = HttpDeadline(timeout)
    let one = HttpExchangeRouter.shared.start(request, follow, deadline)
    do {
      let answer = try await one.awaitResponse()
      if deadline.passed {
        deadline.stop()
        one.task?.cancel()
        return deadline.answer
      }
      let ticket = keep(one)
      var out = ["ok", String(ticket), String(answer.statusCode)]
      for (name, value) in answer.allHeaderFields {
        out.append(String(describing: name).lowercased())
        out.append(String(describing: value))
      }
      return out
    } catch {
      let late = deadline.passed
      deadline.stop()
      one.task?.cancel()
      return late ? deadline.answer : failed(error)
    }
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
