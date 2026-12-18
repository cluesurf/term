// Structured-concurrency runtime for swift. A job is a Swift task started at once on the caller's thread
// (`Task.immediate`, SE-0472, where the OS has it): it runs to its first wait, and the rest of it runs while its caller
// waits on something else, so two jobs that each wait wait at the same time, as on node. Its task executor is the
// program's one thread (runtime/loop.swift, term-self-host-001-1881), so it never runs beside another of the
// program's tasks, and a blocking call in one holds the rest, as on every other backend. A raise inside `work` is
// caught and kept, so the job is `failed` and code/task.tree's `wait` raises the same exception (an asynchronous task
// type throws on Swift, compile/swift-emit.tree). A cancelled job's task is cancelled, and it stops at its next wait on
// the clock or on another job: it is never resumed there. Every settle is a wait on the job's own state, woken when it changes, never a
// poll. What the states mean is code/task.tree's. Reached only through the public task API.
//
// A job is counted by the program's loop (runtime/loop.swift) from its start to its end, a wait on a job leaves the
// loop and its settle wakes it, and a wait with a limit is a timer, so a wait on a job nothing can finish stops the
// program as on Rust and Kotlin.
final class SeedJob: @unchecked Sendable {
    private let lock = NSLock()
    private var current = "running"
    private var answer: Any = ()
    private var raised: Error? = nil
    private var nextWatcherId: UInt64 = 0
    private var watchers: [UInt64: () -> Void] = [:]
    fileprivate var task: Task<Void, Never>? = nil

    var state: String { lock.lock(); defer { lock.unlock() }; return current }
    var result: Any { lock.lock(); defer { lock.unlock() }; return answer }
    var error: Error? { lock.lock(); defer { lock.unlock() }; return raised }

    // the job's outcome, once: a cancel that came first keeps the job cancelled
    fileprivate func settle(_ state: String, _ result: Any, _ error: Error?) {
        lock.lock()
        guard current == "running" else { lock.unlock(); return }
        current = state
        answer = result
        raised = error
        let woken = Array(watchers.values)
        watchers.removeAll(keepingCapacity: false)
        lock.unlock()
        woken.forEach { $0() }
    }

    // register `watch` to run once the job is no longer running: now if already settled,
    // otherwise returns a removable watcher token
    @discardableResult
    fileprivate func onSettled(_ watch: @escaping () -> Void) -> UInt64? {
        lock.lock()
        if current != "running" {
            lock.unlock()
            watch()
            return nil
        }
        nextWatcherId &+= 1
        let token = nextWatcherId
        watchers[token] = watch
        lock.unlock()
        return token
    }

    // detach a previously registered watcher token in O(1)
    fileprivate func removeWatcher(_ token: UInt64) {
        lock.lock()
        watchers.removeValue(forKey: token)
        lock.unlock()
    }
}

// one wake for a wait several things may end: the first to fire detaches all registered watchers and resumes it
final class SeedJobOnce: @unchecked Sendable {
    private let lock = NSLock()
    private var waiting: CheckedContinuation<Void, Never>?
    // whether the loop counts the waiter, so the one resume wakes it there: a wait with a timer passes false and
    // releases its timer itself
    private let counted: Bool
    private var fired = false
    private var cleanups: [() -> Void] = []

    init(_ waiting: CheckedContinuation<Void, Never>, counted: Bool) {
        self.waiting = waiting
        self.counted = counted
    }

    func addCleanup(_ cleanup: @escaping () -> Void) {
        lock.lock()
        if fired {
            lock.unlock()
            cleanup()
            return
        }
        cleanups.append(cleanup)
        lock.unlock()
    }

    func fire() {
        lock.lock()
        guard !fired else { lock.unlock(); return }
        fired = true
        let resumed = waiting
        waiting = nil
        let toRun = cleanups
        cleanups = []
        lock.unlock()
        for cleanup in toRun {
            cleanup()
        }
        if let resumed {
            termLoop.wake(counted)
            resumed.resume()
        }
    }
}

// race-free bridge so parent task cancellation detaches registered watchers immediately
final class SeedJobCancelBox: @unchecked Sendable {
    private let lock = NSLock()
    private var cancelled = false
    private var target: SeedJobOnce? = nil

    func bind(_ once: SeedJobOnce) {
        lock.lock()
        if cancelled {
            lock.unlock()
            once.fire()
            return
        }
        target = once
        lock.unlock()
    }

    func cancel() {
        lock.lock()
        cancelled = true
        let once = target
        target = nil
        lock.unlock()
        once?.fire()
    }
}

// coordinates `settleGroup`: fires once all running jobs succeed or as soon as any fails or is cancelled
final class SeedJobGroupGate: @unchecked Sendable {
    private let lock = NSLock()
    private var remaining: Int
    private let once: SeedJobOnce

    init(remaining: Int, once: SeedJobOnce) {
        self.remaining = remaining
        self.once = once
    }

    func onSettled(_ item: SeedJob) {
        lock.lock()
        remaining -= 1
        let done = item.state != "done" || remaining <= 0
        lock.unlock()
        if done {
            once.fire()
        }
    }
}

enum job {
    private static func snapshotUnique(_ jobs: SeedList<SeedJob>) -> [SeedJob] {
        var seen = Set<ObjectIdentifier>()
        var unique: [SeedJob] = []
        unique.reserveCapacity(jobs.data.count)
        for item in jobs.data {
            if seen.insert(ObjectIdentifier(item)).inserted {
                unique.append(item)
            }
        }
        return unique
    }

    static func spawn(_ work: @escaping () async throws -> Any) -> SeedJob {
        let started = SeedJob()
        let counted = termLoop.start()
        let body: () async -> Void = {
            await termLoop.$counted.withValue(counted) {
                do { started.settle("done", try await work(), nil) } catch { started.settle("failed", (), error) }
            }
            termLoop.end(counted)
        }
        // on the program's one thread (runtime/loop.swift): it runs at once to its first wait, and is resumed there
        if #available(macOS 26, iOS 26, tvOS 26, watchOS 26, visionOS 26, *) {
            started.task = Task.immediate(executorPreference: termLoop.thread) { await body() }
        } else if #available(macOS 15, iOS 18, tvOS 18, watchOS 11, visionOS 2, *) {
            started.task = Task(executorPreference: termLoop.thread) { await body() }
        } else {
            started.task = Task { await termLoop.runLegacy(body) }
        }
        return started
    }

    // a cancelled job's task stops at its wait: it is never resumed, so nothing after the wait runs
    private static func stopIfCancelled() async {
        if Task.isCancelled {
            termLoop.end(termLoop.counted)
            await withUnsafeContinuation { (_: UnsafeContinuation<Void, Never>) in }
        }
    }

    static func settle(_ job: SeedJob) async {
        if job.state == "running" {
            let cancelBox = SeedJobCancelBox()
            await withTaskCancellationHandler {
                await withCheckedContinuation { (waiting: CheckedContinuation<Void, Never>) in
                    let once = SeedJobOnce(waiting, counted: termLoop.counted)
                    cancelBox.bind(once)
                    if let token = job.onSettled({ once.fire() }) {
                        once.addCleanup { job.removeWatcher(token) }
                    }
                    _ = termLoop.leave()
                }
            } onCancel: {
                cancelBox.cancel()
            }
        }
        await stopIfCancelled()
    }

    // true when the job stopped running before `milliseconds` passed
    static func settleWithin(_ job: SeedJob, _ milliseconds: Int) async -> Bool {
        if job.state != "running" {
            await stopIfCancelled()
            return true
        }
        let held = termLoop.hold()
        let cancelBox = SeedJobCancelBox()
        await withTaskCancellationHandler {
            await withCheckedContinuation { (waiting: CheckedContinuation<Void, Never>) in
                let once = SeedJobOnce(waiting, counted: false)
                cancelBox.bind(once)
                if let token = job.onSettled({ once.fire() }) {
                    once.addCleanup { job.removeWatcher(token) }
                }
                let timerTask = Task {
                    try? await Task.sleep(nanoseconds: UInt64(max(milliseconds, 0)) * 1_000_000)
                    once.fire()
                }
                once.addCleanup { timerTask.cancel() }
            }
        } onCancel: {
            cancelBox.cancel()
        }
        termLoop.release(held)
        await stopIfCancelled()
        return job.state != "running"
    }

    // every job stopped, or the first one failed or was cancelled
    static func settleGroup(_ jobs: SeedList<SeedJob>) async {
        let unique = snapshotUnique(jobs)
        if unique.isEmpty || unique.contains(where: { $0.state == "failed" || $0.state == "cancelled" }) {
            await stopIfCancelled()
            return
        }
        let running = unique.filter { $0.state == "running" }
        if running.isEmpty {
            await stopIfCancelled()
            return
        }
        let cancelBox = SeedJobCancelBox()
        await withTaskCancellationHandler {
            await withCheckedContinuation { (waiting: CheckedContinuation<Void, Never>) in
                let once = SeedJobOnce(waiting, counted: termLoop.counted)
                let gate = SeedJobGroupGate(remaining: running.count, once: once)
                cancelBox.bind(once)
                for item in running {
                    if let token = item.onSettled({ gate.onSettled(item) }) {
                        once.addCleanup { item.removeWatcher(token) }
                    }
                }
                _ = termLoop.leave()
            }
        } onCancel: {
            cancelBox.cancel()
        }
        await stopIfCancelled()
    }

    // any one job stopped, for any reason
    static func settleAny(_ jobs: SeedList<SeedJob>) async {
        let unique = snapshotUnique(jobs)
        if unique.isEmpty || unique.contains(where: { $0.state != "running" }) {
            await stopIfCancelled()
            return
        }
        let cancelBox = SeedJobCancelBox()
        await withTaskCancellationHandler {
            await withCheckedContinuation { (waiting: CheckedContinuation<Void, Never>) in
                let once = SeedJobOnce(waiting, counted: termLoop.counted)
                cancelBox.bind(once)
                for item in unique {
                    if let token = item.onSettled({ once.fire() }) {
                        once.addCleanup { item.removeWatcher(token) }
                    }
                }
                _ = termLoop.leave()
            }
        } onCancel: {
            cancelBox.cancel()
        }
        await stopIfCancelled()
    }

    static func state(_ job: SeedJob) -> String { job.state }
    static func result(_ job: SeedJob) -> Any { job.result }

    // what a failed job raised, unchanged, so a typed exception reaches its waiter as itself
    static func rethrow(_ job: SeedJob) throws -> Any {
        if let raised = job.error { throw raised }
        return job.result
    }

    static func hasRaised(_ job: SeedJob) -> Bool {
        job.error != nil
    }

    static func raised(_ job: SeedJob) -> TermException {
        if let err = job.error {
            return termException(err)
        }
        return termException("a job that did not fail was asked for its raise")
    }

    static func cancel(_ job: SeedJob) {
        job.task?.cancel()
        job.settle("cancelled", (), nil)
    }

    static func alive(_ job: SeedJob) -> Bool { job.state == "running" }
}
