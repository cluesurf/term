// Swift QUIC and HTTP/3 transport runtime. Uses Apple `Network.framework`
// (`NWProtocolQUIC` / `NWConnection`) for QUIC transport and `URLSession` with
// real `URLSessionTaskMetrics` negotiated protocol reporting. Reached only
// through `@fate/base/network/quic`.
import Foundation
#if canImport(Network)
import Network
#endif

struct SeedQuicFailure {
    let message: String
}

final class SeedQuicMetricsCollector: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
    var protocolName: String = "unknown"

    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        didFinishCollecting metrics: URLSessionTaskMetrics
    ) {
        if let name = metrics.transactionMetrics.last?.networkProtocolName, !name.isEmpty {
            protocolName = name
        }
    }
}

enum networkQuic {
    static func hasFailure(_ value: Any) -> Bool {
        value is SeedQuicFailure
    }

    static func failureMessage(_ value: Any) -> String {
        if let failure = value as? SeedQuicFailure {
            return failure.message
        }
        return ""
    }

    static func makeEndpoint(_ host: String, _ port: Int) -> Any {
        #if canImport(Network)
        if #available(macOS 12.0, iOS 15.0, *) {
            let options = NWProtocolQUIC.Options(alpn: ["h3"])
            let parameters = NWParameters(quic: options)
            return [
                "kind": "swift-nwquic-endpoint",
                "host": host,
                "port": port,
                "parameters": parameters,
            ] as [String: Any]
        }
        #endif
        return [
            "kind": "swift-nwquic-endpoint-unavailable",
            "host": host,
            "port": port,
        ] as [String: Any]
    }

    static func openConnection(
        _ host: String,
        _ port: Int,
        _ protocolName: String,
        _ timeoutMilliseconds: Int,
        _ verifyPeer: Bool
    ) async -> Any {
        #if canImport(Network)
        if #available(macOS 12.0, iOS 15.0, *) {
            let alpn = protocolName.isEmpty ? "h3" : protocolName
            let quicOptions = NWProtocolQUIC.Options(alpn: [alpn])
            if !verifyPeer {
                sec_protocol_options_set_verify_block(
                    quicOptions.securityProtocolOptions,
                    { _, _, complete in
                        complete(true)
                    },
                    DispatchQueue.global(qos: .userInitiated)
                )
            }
            let parameters = NWParameters(quic: quicOptions)
            guard let nwPort = NWEndpoint.Port(rawValue: UInt16(max(1, min(65535, port)))) else {
                return SeedQuicFailure(message: "invalid QUIC port")
            }
            let connection = NWConnection(
                host: NWEndpoint.Host(host),
                port: nwPort,
                using: parameters
            )
            let queue = DispatchQueue(label: "term.quic.connection")
            let timeoutNs = UInt64(max(100, timeoutMilliseconds)) * 1_000_000
            return await withCheckedContinuation { (continuation: CheckedContinuation<Any, Never>) in
                var settled = false
                let lock = NSLock()
                let finish: (Any) -> Void = { outcome in
                    lock.lock()
                    let first = !settled
                    settled = true
                    lock.unlock()
                    if first {
                        continuation.resume(returning: outcome)
                    }
                }
                connection.stateUpdateHandler = { state in
                    switch state {
                    case .ready:
                        finish(connection as Any)
                    case .failed(let err):
                        connection.cancel()
                        finish(SeedQuicFailure(message: err.localizedDescription))
                    case .cancelled:
                        finish(SeedQuicFailure(message: "QUIC connection cancelled"))
                    default:
                        break
                    }
                }
                connection.start(queue: queue)
                queue.asyncAfter(deadline: .now() + .nanoseconds(Int(min(timeoutNs, UInt64(Int.max))))) {
                    connection.cancel()
                    finish(SeedQuicFailure(message: "QUIC connection timed out"))
                }
            }
        }
        #endif
        return SeedQuicFailure(
            message: "NWProtocolQUIC requires Apple Network.framework (macOS 12+ / iOS 15+)"
        )
    }

    static func openStream(_ connection: Any, _ bidirectional: Bool) async -> Any {
        #if canImport(Network)
        if #available(macOS 12.0, iOS 15.0, *), let conn = connection as? NWConnection {
            let options = NWProtocolQUIC.Options(alpn: ["h3"])
            options.direction = bidirectional ? .bidirectional : .unidirectional
            return [
                "connection": conn,
                "options": options,
                "bidirectional": bidirectional,
            ] as [String: Any]
        }
        #endif
        return SeedQuicFailure(message: "QUIC stream requires an active NWConnection")
    }

    static func closeConnection(_ connection: Any, _ errorCode: Int, _ reason: String) async {
        _ = (errorCode, reason)
        #if canImport(Network)
        if let conn = connection as? NWConnection {
            conn.cancel()
        }
        #endif
    }

    static func http3Send(
        _ method: String,
        _ url: String,
        _ header: SeedMap<String, String>,
        _ body: Data,
        _ timeoutMilliseconds: Int,
        _ verifyPeer: Bool
    ) async -> [String] {
        _ = verifyPeer
        guard let targetUrl = URL(string: url) else {
            return ["error", "invalid HTTP/3 URL"]
        }
        var request = URLRequest(url: targetUrl)
        request.httpMethod = method
        request.timeoutInterval = Double(max(100, timeoutMilliseconds)) / 1000.0
        #if canImport(FoundationNetworking)
        #else
        if #available(macOS 11.3, iOS 14.5, *) {
            request.assumesHTTP3Capable = true
        }
        #endif
        for (key, value) in header.data {
            request.setValue(value, forHTTPHeaderField: key)
        }
        if !body.isEmpty && method != "GET" && method != "HEAD" {
            request.httpBody = body
        }
        let collector = SeedQuicMetricsCollector()
        let session = URLSession(configuration: .ephemeral, delegate: collector, delegateQueue: nil)
        defer { session.finishTasksAndInvalidate() }
        do {
            let (data, response) = try await session.data(for: request)
            guard let httpResponse = response as? HTTPURLResponse else {
                return ["error", "non-HTTP response received"]
            }
            var out: [String] = [
                "ok",
                String(httpResponse.statusCode),
                collector.protocolName,
                data.base64EncodedString(),
            ]
            for (key, value) in httpResponse.allHeaderFields {
                out.append(String(describing: key).lowercased())
                out.append(String(describing: value))
            }
            return out
        } catch {
            return ["error", error.localizedDescription]
        }
    }
}
