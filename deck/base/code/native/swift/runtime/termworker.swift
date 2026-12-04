// Worker runtime for swift (ruling 1747): a worker is a Thread of its own, started for an entry the program marked
// `worker` and found by name through the compiler's `__termWorkerEntry` (compile/worker-dispatch.tree), whose closure
// is built and called on the worker thread and nowhere else. Its inbox and its outbox are lock-guarded queues of text
// (one NSCondition each side), so the two sides share no Term value, and the entry is synchronous and never touches
// the program's loop, which stays the starter's.
//
// A starter's `receive` and `join` wait, so each waits on a global queue's thread and is pending on the program's loop
// while it lasts (`termLoop.hold` / `release`, runtime/loop.swift, as `aio.handBack` is), so the loop never reads a
// worker it waits on as a stall. Ending a worker puts a marker after every message sent before it. The worker is
// `ended` once its entry has returned, after its last message, so the starter reads every message before it reads the
// end. A raise is read for its form (the carrier's `form`, by reflection, since a program that raises nothing has no
// carrier), and anything else is a `defect`. A thread shares its process's heap, so a worker has no memory limit
// of its own. Reached only through the public worker API.
import Foundation

final class SeedWorker: @unchecked Sendable {
  let entry: String
  // guards `inbox` and `inboxClosed`
  let inboxLock = NSCondition()
  var inbox: [String] = []
  var inboxHead = 0
  var inboxClosed = false
  // guards `outbox`, `ended` and `form`
  let outboxLock = NSCondition()
  var outbox: [String] = []
  var outboxHead = 0
  var ended = false
  var form = ""
  // the starter's side only
  var taken = ""
  // the worker thread's side only
  var ownTaken = ""
  var ownClosed = false

  init(_ entry: String) {
    self.entry = entry
  }

  // the next message of the outbox, or none once the worker ended with none left: `nil` while neither
  func poll() -> String?? {
    outboxLock.lock()
    defer { outboxLock.unlock() }
    if outboxHead < outbox.count {
      let next = outbox[outboxHead]
      outboxHead += 1
      return .some(next)
    }
    return ended ? .some(nil) : nil
  }

  func waitTake() -> String? {
    outboxLock.lock()
    defer { outboxLock.unlock() }
    while outboxHead >= outbox.count && !ended {
      outboxLock.wait()
    }
    if outboxHead < outbox.count {
      let next = outbox[outboxHead]
      outboxHead += 1
      return next
    }
    return nil
  }

  func waitEnded() -> String {
    outboxLock.lock()
    defer { outboxLock.unlock() }
    while !ended {
      outboxLock.wait()
    }
    return form
  }

  func send(_ message: String) {
    outboxLock.lock()
    outbox.append(message)
    outboxLock.broadcast()
    outboxLock.unlock()
  }

  func finish(_ raised: String) {
    outboxLock.lock()
    ended = true
    form = raised
    outboxLock.broadcast()
    outboxLock.unlock()
  }
}

// a module binding each worker holds its own value of (ruling 1782, compile/worker-dispatch.tree
// swift-thread-local-let): a global `let` of this box and a computed global over its `value`. On a worker's thread
// (`term.worker` in its dictionary, set by `start`) the value lives in the thread's dictionary under this box's own
// key, made from `initial` the first time that worker reads it. Anywhere else it is the program's one value, as a
// plain global was: the program's asynchronous tasks move between Swift's pool threads, and they share it
final class TermThreadLocalBox<T>: @unchecked Sendable {
  private let key = "term.module." + UUID().uuidString
  private let initial: () -> T
  private var main: TermThreadLocalHeld<T>? = nil

  init(_ initial: @escaping () -> T) {
    self.initial = initial
  }

  var value: T {
    get {
      let thread = Thread.current.threadDictionary
      if thread["term.worker"] == nil {
        if let held = main { return held.value }
        let made = TermThreadLocalHeld(initial())
        main = made
        return made.value
      }
      if let held = thread[key] as? TermThreadLocalHeld<T> { return held.value }
      let made = TermThreadLocalHeld(initial())
      thread[key] = made
      return made.value
    }
    set {
      let thread = Thread.current.threadDictionary
      if thread["term.worker"] == nil {
        if let held = main { held.value = newValue } else { main = TermThreadLocalHeld(newValue) }
        return
      }
      if let held = thread[key] as? TermThreadLocalHeld<T> {
        held.value = newValue
      } else {
        thread[key] = TermThreadLocalHeld(newValue)
      }
    }
  }
}

// one thread's value of a module binding
final class TermThreadLocalHeld<T> {
  var value: T

  init(_ value: T) {
    self.value = value
  }
}

enum termworker {
  private static let key = "term.worker"

  private static func formOf(_ raised: Error) -> String {
    for child in Mirror(reflecting: raised).children where child.label == "form" {
      if let form = child.value as? String { return form }
    }
    return "defect"
  }

  private static func mine() -> SeedWorker? {
    Thread.current.threadDictionary[key] as? SeedWorker
  }

  static func start(_ entry: String) -> SeedWorker {
    let worker = SeedWorker(entry)
    let thread = Thread {
      Thread.current.threadDictionary[key] = worker
      var raised = ""
      if let run = __termWorkerEntry(entry) {
        do { try run() } catch { raised = formOf(error) }
      } else {
        raised = "absence"
      }
      Thread.current.threadDictionary.removeObject(forKey: key)
      worker.finish(raised)
    }
    thread.name = "term-worker \(entry)"
    thread.stackSize = 1 << 30
    thread.start()
    return worker
  }

  static func post(_ target: SeedWorker, _ message: String) {
    target.inboxLock.lock()
    target.inbox.append(message)
    target.inboxLock.broadcast()
    target.inboxLock.unlock()
  }

  static func close(_ target: SeedWorker) {
    target.inboxLock.lock()
    target.inboxClosed = true
    target.inboxLock.broadcast()
    target.inboxLock.unlock()
  }

  // true once the worker sent a message, false once it ended with none left
  static func take(_ source: SeedWorker) async -> Bool {
    if let ready = source.poll() {
      guard let message = ready else { return false }
      source.taken = message
      return true
    }
    let held = termLoop.hold()
    let got = await withCheckedContinuation { (waiting: CheckedContinuation<String?, Never>) in
      DispatchQueue.global().async { waiting.resume(returning: source.waitTake()) }
    }
    termLoop.release(held)
    guard let message = got else { return false }
    source.taken = message
    return true
  }

  static func taken(_ source: SeedWorker) -> String { source.taken }

  // the worker's outcome once its entry has returned: empty, or the form of what it raised
  static func join(_ source: SeedWorker) async -> String {
    let held = termLoop.hold()
    let form = await withCheckedContinuation { (waiting: CheckedContinuation<String, Never>) in
      DispatchQueue.global().async { waiting.resume(returning: source.waitEnded()) }
    }
    termLoop.release(held)
    return form
  }

  // inside a worker: wait for the next message, true when there is one, false once the inbox closed or outside one.
  // Messages sent before the close are read first
  static func ownTake() -> Bool {
    guard let worker = mine() else { return false }
    if worker.ownClosed { return false }
    worker.inboxLock.lock()
    defer { worker.inboxLock.unlock() }
    while worker.inboxHead >= worker.inbox.count && !worker.inboxClosed {
      worker.inboxLock.wait()
    }
    if worker.inboxHead < worker.inbox.count {
      worker.ownTaken = worker.inbox[worker.inboxHead]
      worker.inboxHead += 1
      return true
    }
    worker.ownClosed = true
    return false
  }

  static func ownTaken() -> String { mine()?.ownTaken ?? "" }

  static func ownPost(_ message: String) {
    mine()?.send(message)
  }
}
