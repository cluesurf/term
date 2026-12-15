// The program's one loop on swift (note/project/term/decision/001-native-work-hands-back-to-the-loop.md,
// term-stdlib-parity-0014, term-self-host-001-1881).
//
// ONE THREAD. Every task of the program runs on one thread of its own, `TermLoopThread`, as on Rust, Kotlin and node:
// the entry runs with it as its task executor (`withTaskExecutorPreference`) and every job starts with it as its own
// (runtime/job.swift), so a nonisolated async function, an `async let` and a resume after a wait all come back to it. A
// call that blocks (a read of standard input, a long loop) holds every other task of the program until it returns, and
// a job's timer that fell due meanwhile runs after it, in order. Until 1881 the tasks ran on Swift's cooperative pool,
// one thread a core: a blocking call there left a spawned job running on another thread beside it (1861's probe: the
// tick at 214 ms while the entry's read blocked to 307 ms), so two of the program's tasks could run at once on swift
// and on no other backend. An unstructured `Task {}` does not take the preference, so a shim's own helper task (a
// timer that only fires a wake, a server's run) still runs on the pool and never holds the loop.
//
// THE STOP. Swift has no executor loop that knows when nothing is left: a wait that nothing will ever end just hangs
// there. Rust's
// `__term_block_on` and Kotlin's `termLoop.block` stop instead, with "the program waits on work that nothing can
// finish", when nothing is ready to run, no timer is set and nothing is handed out. This counts the same three things
// so Swift stops the same way:
//
//   running   the program's tasks that are running or woken: the entry, and every job or tick it started
//   pending   the timers set (a delay, a wait with a limit) and the work handed out (`aio.handBack`)
//
// A task waits through `leave` (a channel receive, a wait on a job, a mutex) and is woken through `wake`, by WHOEVER
// resumes it and before it resumes, so no wait can see the count fall to zero while a wake is on its way. A timer or
// a hand-back is `hold` and `release` around the wait: it is pending while it lasts. The stop is checked where the
// count falls.
//
// Only the program's own tasks are counted (the task-local `counted`, set by `entry` and passed to every job and tick
// they start). A wait in a task the program did not start (a server's handler, a native callback) moves nothing, and
// a wait in a counted task that does not come through here (an HTTP request, a watch) leaves it running: either way
// the loop can only fail to see a stall, never see one that is not. Nothing is counted at all until `entry` runs, so a
// program whose entry is not asynchronous never stops here.
//
// Docked as `<global:loop>, name term-loop` by every swift module whose shim waits through it (channel, job, clock,
// mutex, and the file modules that dock `aio`): the alias is the namespace's name, and a program's own `loop` task
// would redeclare a bare `loop`. Reached only through those shims and the main (compile/main-entry.tree, which wraps
// an asynchronous entry in `termLoop.entry` when the program defines `__termLoopEntry`).
import Foundation

// the program's one thread: the jobs enqueued on it run there one at a time, in the order they were enqueued, and it
// sleeps while none is. It is started on first use and never ends: the program ends when its entry does
@available(macOS 15, iOS 18, tvOS 18, watchOS 11, visionOS 2, *)
final class TermLoopThread: TaskExecutor, @unchecked Sendable {
  private let ready = NSCondition()
  // guarded by `ready`
  private var queue: [UnownedJob?] = []
  private var head = 0
  private var waiting = false

  init() {
    let thread = Thread { [unowned self] in self.drain() }
    thread.name = "term-loop"
    thread.start()
  }

  private func drain() {
    while true {
      ready.lock()
      while head >= queue.count {
        waiting = true
        ready.wait()
        waiting = false
      }
      // The live suffix is nonempty under `ready`. Clear the slot before releasing the lock.
      let slot = queue[head]
      queue[head] = nil
      head += 1
      if head == queue.count {
        queue.removeAll(keepingCapacity: queue.count <= 4096)
        head = 0
      } else if head >= 1024 && head >= queue.count - head {
        queue.removeFirst(head)
        head = 0
      }
      ready.unlock()
      if let next = slot {
        next.runSynchronously(on: asUnownedTaskExecutor())
      }
    }
  }

  func enqueue(_ job: UnownedJob) {
    ready.lock()
    queue.append(job)
    if waiting {
      ready.signal()
    }
    ready.unlock()
  }
}

// Serial actor fallback for macOS 14 / iOS 17 where TaskExecutor is unavailable,
// keeping Term's single-threaded non-Sendable data structures race-free across tasks.
@globalActor
actor TermLegacyLoopActor {
  static let shared = TermLegacyLoopActor()

  private final class CallBox<T>: @unchecked Sendable {
    let run: () async throws -> T
    init(_ run: @escaping () async throws -> T) { self.run = run }
  }

  private final class ResultBox<T>: @unchecked Sendable {
    let outcome: Result<T, Error>
    init(_ outcome: Result<T, Error>) { self.outcome = outcome }
  }

  static func runThrowing<T>(_ body: () async throws -> T) async throws -> T {
    let box = withoutActuallyEscaping(body) { escaping in
      CallBox(escaping)
    }
    let result = await runBoxed(box)
    return try result.outcome.get()
  }

  static func runNonThrowing<T>(_ body: () async -> T) async -> T {
    let box = withoutActuallyEscaping(body) { escaping in
      CallBox<T>(escaping)
    }
    let result = await runBoxed(box)
    switch result.outcome {
    case .success(let value): return value
    case .failure: preconditionFailure("non-throwing task threw unexpectedly")
    }
  }

  @TermLegacyLoopActor
  private static func runBoxed<T>(_ box: CallBox<T>) async -> ResultBox<T> {
    do {
      return ResultBox(.success(try await box.run()))
    } catch {
      return ResultBox(.failure(error))
    }
  }
}

enum termLoop {
  @TaskLocal static var counted = false

  private static let lock = NSLock()
  // guarded by `lock`
  nonisolated(unsafe) private static var on = false
  nonisolated(unsafe) private static var running = 0
  nonisolated(unsafe) private static var pending = 0

  // held as (any AnyObject & Sendable)?, since a stored property cannot carry the executor's availability. Made on first use
  private static let made: (any AnyObject & Sendable)? = {
    if #available(macOS 15, iOS 18, tvOS 18, watchOS 11, visionOS 2, *) { return TermLoopThread() }
    return nil
  }()

  // the one thread every task of the program runs on (runtime/job.swift starts each job on it)
  @available(macOS 15, iOS 18, tvOS 18, watchOS 11, visionOS 2, *)
  static var thread: TermLoopThread {
    if let existing = made as? TermLoopThread { return existing }
    return TermLoopThread()
  }

  // the asynchronous entry, counted as the first running task, run on the program's one thread
  static func entry<T>(_ body: () async throws -> T) async throws -> T {
    begin()
    if #available(macOS 15, iOS 18, tvOS 18, watchOS 11, visionOS 2, *) {
      return try await withTaskExecutorPreference(thread) { try await $counted.withValue(true) { try await body() } }
    }
    return try await TermLegacyLoopActor.runThrowing { try await $counted.withValue(true) { try await body() } }
  }

  // non-throwing overload so callers without `try` stay source-compatible
  static func entry<T>(_ body: () async -> T) async -> T {
    begin()
    if #available(macOS 15, iOS 18, tvOS 18, watchOS 11, visionOS 2, *) {
      return await withTaskExecutorPreference(thread) { await $counted.withValue(true) { await body() } }
    }
    return await TermLegacyLoopActor.runNonThrowing { await $counted.withValue(true) { await body() } }
  }

  // run a spawned task on the legacy serial actor when TaskExecutor is unavailable
  static func runLegacy(_ body: @escaping () async -> Void) async {
    await TermLegacyLoopActor.runNonThrowing { await body() }
  }

  // an NSLock is not taken in an asynchronous function itself
  private static func begin() {
    lock.lock()
    on = true
    running += 1
    lock.unlock()
  }

  // a counted task starts another: counted from before it exists, so no wait can miss it. Answers whether it was
  static func start() -> Bool {
    guard counted else { return false }
    lock.lock()
    running += 1
    lock.unlock()
    return true
  }

  // a counted task ends: its body returned, or a cancelled one stopped for good at a wait
  static func end(_ was: Bool) {
    guard was else { return }
    lock.lock()
    running -= 1
    let stalled = isStalledLocked()
    lock.unlock()
    if stalled { exitStalled() }
  }

  // the current task waits on another task. Answers whether it was counted, which its waker passes to `wake`
  static func leave() -> Bool {
    guard counted else { return false }
    lock.lock()
    running -= 1
    let stalled = isStalledLocked()
    lock.unlock()
    if stalled { exitStalled() }
    return true
  }

  // a waiting task is resumed: called by its waker before the resume
  static func wake(_ was: Bool) {
    guard was else { return }
    lock.lock()
    running += 1
    lock.unlock()
  }

  // the current task waits on a timer or on handed-out work, which is pending while it lasts
  static func hold() -> Bool {
    guard counted else { return false }
    lock.lock()
    running -= 1
    pending += 1
    lock.unlock()
    return true
  }

  // that wait ended and the task runs again
  static func release(_ was: Bool) {
    guard was else { return }
    lock.lock()
    pending -= 1
    running += 1
    lock.unlock()
  }

  // A LISTENING SERVER KEEPS THE LOOP OPEN, as it keeps node's (item term-self-host-001-1810): pending from its start
  // to its stop, so a task waiting on what a handler will send (a channel receive) is not a stall. The handler's tasks
  // are not the program's own, so nothing else counts them. Answers whether it was counted, which `close` passes back
  static func open() -> Bool {
    guard counted else { return false }
    lock.lock()
    pending += 1
    lock.unlock()
    return true
  }

  // the server stopped: its hold is let go
  static func close(_ was: Bool) {
    guard was else { return }
    lock.lock()
    pending -= 1
    let stalled = isStalledLocked()
    lock.unlock()
    if stalled { exitStalled() }
  }

  // nothing running, no timer, nothing handed out: nothing can ever wake the program.
  // Check while holding `lock`, then release `lock` before exiting.
  private static func isStalledLocked() -> Bool {
    on && running <= 0 && pending == 0
  }

  private static func exitStalled() -> Never {
    FileHandle.standardError.write(Data("defect: the program waits on work that nothing can finish\n".utf8))
    exit(1)
  }
}
