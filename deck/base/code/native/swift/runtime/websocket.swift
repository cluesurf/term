// WebSocket client runtime over URLSessionWebSocketTask. The opaque handle a seed socket holds is SeedWebSocketHandle,
// wrapping an optional URLSessionWebSocketTask so malformed URLs never force-unwrap crash and instead yield a clean
// closed handle. receive returns the seed `message` form. Reached only through the public WebSocket API.
import Foundation

final class SeedWebSocketHandle: @unchecked Sendable {
    let task: URLSessionWebSocketTask?
    init(_ task: URLSessionWebSocketTask?) {
        self.task = task
    }
}

enum websocket {
    static func connect(_ url: String) async -> SeedWebSocketHandle {
        guard let parsed = URL(string: url),
              let scheme = parsed.scheme?.lowercased(),
              scheme == "ws" || scheme == "wss" else {
            return SeedWebSocketHandle(nil)
        }
        let task = URLSession.shared.webSocketTask(with: parsed)
        task.resume()
        return SeedWebSocketHandle(task)
    }

    static func send(_ handle: SeedWebSocketHandle, _ data: String) async {
        guard let task = handle.task else { return }
        try? await task.send(.string(data))
    }

    static func receive(_ handle: SeedWebSocketHandle) async -> Message {
        guard let task = handle.task else {
            return Message(kind: "close", data: "")
        }
        do {
            let message = try await task.receive()
            switch message {
            case .string(let text):
                return Message(kind: "text", data: text)
            case .data:
                return Message(kind: "text", data: "")
            @unknown default:
                return Message(kind: "close", data: "")
            }
        } catch {
            return Message(kind: "close", data: "")
        }
    }

    static func close(_ handle: SeedWebSocketHandle) async {
        handle.task?.cancel(with: .normalClosure, reason: nil)
    }
}
