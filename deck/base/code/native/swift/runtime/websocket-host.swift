// Runtime WebSocket client bridge for Swift over URLSessionWebSocketTask.
// Reached only through `@term/base/websocket`.
import Foundation

enum websocketHost {
    static func connect(
        _ url: String,
        _ headers: SeedMap<String, String>,
        _ protocols: SeedList<String>
    ) -> Any {
        guard let parsed = URL(string: url) else {
            return NSNull()
        }
        let _ = (headers, protocols)
        let task = URLSession.shared.webSocketTask(with: parsed)
        let state = NSMutableDictionary()
        let lock = NSLock()
        let onText = NSMutableArray()
        let onBinary = NSMutableArray()
        let onClose = NSMutableArray()
        let onError = NSMutableArray()
        state["task"] = task
        state["lock"] = lock
        state["onText"] = onText
        state["onBinary"] = onBinary
        state["onClose"] = onClose
        state["onError"] = onError
        state["pumping"] = NSNumber(value: false)
        state["closed"] = NSNumber(value: false)
        let fireError: (String) -> Void = { message in
            lock.lock()
            let callbacks = onError.copy() as? [Any] ?? []
            lock.unlock()
            for item in callbacks {
                if let callback = item as? (String) -> Void {
                    callback(message)
                }
            }
        }
        let fireClose: (Int, String) -> Void = { code, reason in
            lock.lock()
            let alreadyClosed = (state["closed"] as? Bool) ?? false
            state["closed"] = NSNumber(value: true)
            let callbacks = alreadyClosed ? [] : (onClose.copy() as? [Any] ?? [])
            lock.unlock()
            for item in callbacks {
                if let callback = item as? (Int, String) -> Void {
                    callback(code, reason)
                }
            }
        }
        var pumpNext: (() -> Void)?
        pumpNext = {
            task.receive { result in
                switch result {
                case .success(let message):
                    switch message {
                    case .string(let text):
                        lock.lock()
                        let callbacks = onText.copy() as? [Any] ?? []
                        lock.unlock()
                        for item in callbacks {
                            if let callback = item as? (String) -> Void {
                                callback(text)
                            }
                        }
                    case .data(let data):
                        lock.lock()
                        let callbacks = onBinary.copy() as? [Any] ?? []
                        lock.unlock()
                        for item in callbacks {
                            if let callback = item as? (Data) -> Void {
                                callback(data)
                            }
                        }
                    @unknown default:
                        break
                    }
                    lock.lock()
                    let isClosed = (state["closed"] as? Bool) ?? false
                    lock.unlock()
                    if !isClosed {
                        pumpNext?()
                    }
                case .failure(let error):
                    fireError(error.localizedDescription)
                    let rawCode = task.closeCode.rawValue
                    let code = rawCode == 0 ? 1006 : rawCode
                    let reason = task.closeReason.flatMap { String(data: $0, encoding: .utf8) }
                        ?? error.localizedDescription
                    fireClose(code, reason)
                }
            }
        }
        let startPump: () -> Void = {
            lock.lock()
            let alreadyPumping = (state["pumping"] as? Bool) ?? false
            let isClosed = (state["closed"] as? Bool) ?? false
            if !alreadyPumping && !isClosed {
                state["pumping"] = NSNumber(value: true)
                lock.unlock()
                pumpNext?()
            } else {
                lock.unlock()
            }
        }
        state["fireError"] = fireError
        state["fireClose"] = fireClose
        state["startPump"] = startPump
        task.resume()
        return state
    }

    static func sendText(_ dock: Any, _ payload: String) {
        let state = dock as? NSMutableDictionary
        let task = (state?["task"] as? URLSessionWebSocketTask) ?? (dock as? URLSessionWebSocketTask)
        task?.send(.string(payload)) { error in
            if let error, let fireError = state?["fireError"] as? (String) -> Void {
                fireError(error.localizedDescription)
            }
        }
    }

    static func sendBytes(_ dock: Any, _ payload: Data) {
        let state = dock as? NSMutableDictionary
        let task = (state?["task"] as? URLSessionWebSocketTask) ?? (dock as? URLSessionWebSocketTask)
        task?.send(.data(payload)) { error in
            if let error, let fireError = state?["fireError"] as? (String) -> Void {
                fireError(error.localizedDescription)
            }
        }
    }

    static func onMessage(
        _ dock: Any,
        _ onText: @escaping (String) -> Void,
        _ onBinary: @escaping (Data) -> Void
    ) {
        guard let state = dock as? NSMutableDictionary else { return }
        let lock = state["lock"] as? NSLock
        lock?.lock()
        (state["onText"] as? NSMutableArray)?.add(onText)
        (state["onBinary"] as? NSMutableArray)?.add(onBinary)
        lock?.unlock()
        if let startPump = state["startPump"] as? () -> Void {
            startPump()
        }
    }

    static func onClose(_ dock: Any, _ handler: @escaping (Int, String) -> Void) {
        guard let state = dock as? NSMutableDictionary else { return }
        let lock = state["lock"] as? NSLock
        lock?.lock()
        (state["onClose"] as? NSMutableArray)?.add(handler)
        lock?.unlock()
        if let startPump = state["startPump"] as? () -> Void {
            startPump()
        }
    }

    static func onError(_ dock: Any, _ handler: @escaping (String) -> Void) {
        guard let state = dock as? NSMutableDictionary else { return }
        let lock = state["lock"] as? NSLock
        lock?.lock()
        (state["onError"] as? NSMutableArray)?.add(handler)
        lock?.unlock()
        if let startPump = state["startPump"] as? () -> Void {
            startPump()
        }
    }

    static func close(_ dock: Any, _ code: Int, _ reason: String) {
        let state = dock as? NSMutableDictionary
        let task = (state?["task"] as? URLSessionWebSocketTask) ?? (dock as? URLSessionWebSocketTask)
        task?.cancel(
            with: URLSessionWebSocketTask.CloseCode(rawValue: code) ?? .normalClosure,
            reason: reason.data(using: .utf8)
        )
        if let fireClose = state?["fireClose"] as? (Int, String) -> Void {
            fireClose(code, reason)
        }
    }

    static func isOpen(_ dock: Any) -> Bool {
        let state = dock as? NSMutableDictionary
        let closed = (state?["closed"] as? Bool) ?? false
        let task = (state?["task"] as? URLSessionWebSocketTask) ?? (dock as? URLSessionWebSocketTask)
        return !closed && task?.state == .running
    }

    static func listen(_ port: Int, _ onRawConnection: @escaping (Any, String) -> Void) async -> Any {
        _ = (port, onRawConnection)
        return NSNull()
    }

    static func serverPort(_ dock: Any, _ fallback: Int) -> Int {
        _ = dock
        return fallback
    }

    static func broadcast(_ dock: Any, _ payload: String) {
        _ = (dock, payload)
    }

    static func closeServer(_ dock: Any) async {
        _ = dock
    }
}
