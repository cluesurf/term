// Channel runtime: an unbounded buffer and a queue of waiting receivers with O(1) head-index queues
// and close semantics. `send` hands a value to the longest-waiting receiver, or buffers it; `receive`
// takes the oldest buffered value, returns closed when drained and closed, or SUSPENDS until a send
// or close arrives.
import Foundation

struct SeedDelivery: @unchecked Sendable {
    let ok: Bool
    let value: Any?
}

final class SeedChannel: @unchecked Sendable {
    private let state = NSLock()
    private var buffer: [Any?] = []
    private var bufferHead = 0
    private var waiting: [(CheckedContinuation<SeedDelivery, Never>, Bool)?] = []
    private var waitHead = 0
    private var closed = false

    private func popBuffer() -> (Bool, Any?) {
        guard bufferHead < buffer.count else {
            return (false, nil)
        }
        let value = buffer[bufferHead]
        buffer[bufferHead] = nil
        bufferHead += 1
        if bufferHead == buffer.count {
            buffer.removeAll(keepingCapacity: false)
            bufferHead = 0
        } else if bufferHead > 32 && bufferHead * 2 > buffer.count {
            buffer.removeFirst(bufferHead)
            bufferHead = 0
        }
        return (true, value)
    }

    private func popWaiter() -> (CheckedContinuation<SeedDelivery, Never>, Bool)? {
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

    func send(_ item: Any) -> Bool {
        state.lock()
        if closed {
            state.unlock()
            return false
        }
        if let (receiver, counted) = popWaiter() {
            state.unlock()
            termLoop.wake(counted)
            receiver.resume(returning: SeedDelivery(ok: true, value: item))
            return true
        }
        buffer.append(item)
        state.unlock()
        return true
    }

    private func take(_ receiver: CheckedContinuation<SeedDelivery, Never>) {
        state.lock()
        let (hasItem, value) = popBuffer()
        if hasItem {
            state.unlock()
            receiver.resume(returning: SeedDelivery(ok: true, value: value))
            return
        }
        if closed {
            state.unlock()
            receiver.resume(returning: SeedDelivery(ok: false, value: nil))
            return
        }
        waiting.append((receiver, termLoop.counted))
        state.unlock()
        _ = termLoop.leave()
    }

    func receive() async -> SeedDelivery {
        await withCheckedContinuation { take($0) }
    }

    func tryReceive() -> SeedDelivery {
        state.lock()
        let (hasItem, value) = popBuffer()
        state.unlock()
        return hasItem ? SeedDelivery(ok: true, value: value) : SeedDelivery(ok: false, value: nil)
    }

    func close() {
        state.lock()
        if closed {
            state.unlock()
            return
        }
        closed = true
        var pending: [(CheckedContinuation<SeedDelivery, Never>, Bool)] = []
        while let entry = popWaiter() {
            pending.append(entry)
        }
        state.unlock()
        let closedDelivery = SeedDelivery(ok: false, value: nil)
        for (receiver, counted) in pending {
            termLoop.wake(counted)
            receiver.resume(returning: closedDelivery)
        }
    }

    func isClosed() -> Bool {
        state.lock()
        let value = closed
        state.unlock()
        return value
    }
}

enum channel {
    static func make() -> SeedChannel { SeedChannel() }
    static func send(_ target: SeedChannel, _ item: Any) async -> Bool { target.send(item) }
    static func sendNow(_ target: SeedChannel, _ item: Any) -> Bool { target.send(item) }
    static func receive(_ source: SeedChannel) async -> SeedDelivery { await source.receive() }
    static func tryReceive(_ source: SeedChannel) -> SeedDelivery { source.tryReceive() }
    static func close(_ target: SeedChannel) async { target.close() }
    static func isClosed(_ target: SeedChannel) -> Bool { target.isClosed() }
    static func deliveryOk(_ delivery: SeedDelivery) -> Bool { delivery.ok }
    static func deliveryItem(_ delivery: SeedDelivery) -> Any { delivery.value! }
}
