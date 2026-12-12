// Mutex runtime. The opaque handle a seed mutex holds is a SeedMutex. Reached only through the public mutex API.
//
// A waiter SUSPENDS, it never blocks a thread. The lock this replaced was an NSLock held from `lock` to `unlock`: a
// task holding it across an `await` left every waiter blocking a thread of Swift's cooperative pool, which has one per
// core, so enough waiters deadlocked the program; and the unlock could run on another thread than the lock, which
// NSLock does not allow (codegen-performance-0004). Here `held` and the queue of waiting continuations are guarded by
// a small lock taken only inside synchronous methods, never across a suspension, and `unlock` hands the mutex straight
// to the next waiter in arrival order.
//
// A waiter leaves the program's loop (runtime/loop.swift) and the unlock that hands it the mutex wakes it, so a lock
// nothing will ever unlock stops the program, as on Rust and Kotlin.
import Foundation

final class SeedMutex: @unchecked Sendable {
    private let state = NSLock()
    private var held = false
    // each waiter, and whether the loop counts it; O(1) head-index queue
    private var waiting: [(CheckedContinuation<Void, Never>, Bool)?] = []
    private var waitHead = 0

    private func popWaiter() -> (CheckedContinuation<Void, Never>, Bool)? {
        guard waitHead < waiting.count else {
            return nil
        }
        let entry = waiting[waitHead]
        waiting[waitHead] = nil
        waitHead += 1
        if waitHead == waiting.count {
            waiting.removeAll(keepingCapacity: false)
            waitHead = 0
        } else if waitHead > 32 && waitHead * 2 > waiting.count {
            waiting.removeFirst(waitHead)
            waitHead = 0
        }
        return entry
    }

    // takes the mutex and resumes at once, or queues the waiter for the unlock that hands it over
    private func acquire(_ waiter: CheckedContinuation<Void, Never>) {
        state.lock()

        if !held {
            held = true
            state.unlock()
            waiter.resume()
        } else {
            waiting.append((waiter, termLoop.counted))
            state.unlock()
            _ = termLoop.leave()
        }
    }

    func lock() async {
        await withCheckedContinuation { acquire($0) }
    }

    func unlock() {
        state.lock()

        if let (next, counted) = popWaiter() {
            // the mutex stays held: it passes to the next waiter
            state.unlock()
            termLoop.wake(counted)
            next.resume()
        } else {
            held = false
            state.unlock()
        }
    }
}

enum mutex {
    static func make() -> SeedMutex { SeedMutex() }
    static func lock(_ handle: SeedMutex) async { await handle.lock() }
    static func unlock(_ handle: SeedMutex) async { handle.unlock() }
}
