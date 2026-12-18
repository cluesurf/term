// TCP runtime over POSIX sockets (Darwin / Glibc). The opaque handle a seed connection / listener holds is the socket
// file descriptor (Int32). Each call is async to match the public TCP API; the underlying syscalls are blocking, which
// is enough for the sequential connect / accept flow (the kernel completes the handshake into the listen backlog).
// Reached only through the public TCP API.
//
// `connect` and `listen` answer the descriptor, or a negative code when the system refused them, which `refusal` reads
// as the host's own words, so the swift tcp.tree raises as node, rust and kotlin do (item 1808): a port another
// listener holds, a port nobody listens on and a host that names no address are refused, never handed back as a
// socket that does nothing. The host goes through getaddrinfo, each address tried in order as rust's std does, so `::`
// binds every interface of both families (dual-stack, as node's listen binds it) and a name such as `localhost`
// resolves, where inet_pton read IPv4 only
import Foundation
#if canImport(Glibc)
import Glibc
#else
import Darwin
#endif

enum tcp {
    // a refusal's code: minus the errno, or below NAMED minus getaddrinfo's own code
    private static let NAMED: Int32 = -100000

    // whether `connect` or `listen` answered a refusal's code rather than a descriptor
    static func refused(_ raw: Int32) -> Bool { return raw < 0 }

    // the host's words for a negative code `connect` or `listen` answered
    static func refusal(_ code: Int32) -> String {
        if code <= NAMED { return String(cString: gai_strerror(NAMED - code)) }
        return String(cString: strerror(-code))
    }

    // the addresses `host` names for a stream socket on `port`, in getaddrinfo's order, each as its family and its
    // bytes; or getaddrinfo's refusal code. `passive` asks for a listener's
    private static func addresses(_ host: String, _ port: Int, _ passive: Bool) -> ([(Int32, [UInt8])], Int32) {
        var hints = addrinfo()
        hints.ai_family = AF_UNSPEC
        hints.ai_socktype = Int32(SOCK_STREAM)
        hints.ai_flags = passive ? AI_PASSIVE : 0
        var result: UnsafeMutablePointer<addrinfo>?
        let said = getaddrinfo(host.isEmpty ? nil : host, String(port), &hints, &result)
        guard said == 0 else { return ([], NAMED - said) }
        defer { freeaddrinfo(result) }
        var found: [(Int32, [UInt8])] = []
        var at = result
        while let entry = at {
            let one = entry.pointee
            if let address = one.ai_addr {
                let bytes = UnsafeRawPointer(address).assumingMemoryBound(to: UInt8.self)
                found.append((one.ai_family, Array(UnsafeBufferPointer(start: bytes, count: Int(one.ai_addrlen)))))
            }
            at = one.ai_next
        }
        return (found, found.isEmpty ? NAMED - EAI_NONAME : 0)
    }

    // the errno the last call left, as a refusal code, the descriptor closed
    private static func refuse(_ descriptor: Int32) -> Int32 {
        let number = errno
        if descriptor >= 0 { _ = Darwin.close(descriptor) }
        return -number
    }

    static func connect(_ host: String, _ port: Int, _ secure: Bool) async -> Int32 {
        let (found, unnamed) = addresses(host, port, false)
        var last = unnamed
        for (family, bytes) in found {
            let descriptor = socket(family, Int32(SOCK_STREAM), 0)
            guard descriptor >= 0 else { last = refuse(descriptor); continue }
            let said = bytes.withUnsafeBytes { raw in
                Darwin.connect(descriptor, raw.baseAddress!.assumingMemoryBound(to: sockaddr.self), socklen_t(raw.count))
            }
            if said == 0 { return descriptor }
            last = refuse(descriptor)
        }
        return last
    }

    static func listen(
        _ port: Int,
        _ host: String,
        _ secure: Bool,
        _ certificate: String,
        _ key: String,
    ) async -> Int32 {
        let (found, unnamed) = addresses(host, port, true)
        var last = unnamed
        for (family, bytes) in found {
            let descriptor = socket(family, Int32(SOCK_STREAM), 0)
            guard descriptor >= 0 else { last = refuse(descriptor); continue }
            var yes: Int32 = 1
            setsockopt(descriptor, SOL_SOCKET, SO_REUSEADDR, &yes, socklen_t(MemoryLayout<Int32>.size))
            if family == AF_INET6 {
                // both families on one socket, as node binds `::`
                var no: Int32 = 0
                setsockopt(descriptor, Int32(IPPROTO_IPV6), IPV6_V6ONLY, &no, socklen_t(MemoryLayout<Int32>.size))
            }
            let bound = bytes.withUnsafeBytes { raw in
                Darwin.bind(descriptor, raw.baseAddress!.assumingMemoryBound(to: sockaddr.self), socklen_t(raw.count))
            }
            guard bound == 0 else { last = refuse(descriptor); continue }
            guard Darwin.listen(descriptor, 50) == 0 else { last = refuse(descriptor); continue }
            return descriptor
        }
        return last
    }

    static func accept(_ server: Int32) async -> Int32 {
        return Darwin.accept(server, nil, nil)
    }

    static func read(_ descriptor: Int32) async -> String {
        var buffer = [UInt8](repeating: 0, count: 65536)
        let count = Darwin.read(descriptor, &buffer, buffer.count)
        if count <= 0 { return "" }
        return String(decoding: buffer[0..<count], as: UTF8.self)
    }

    static func write(_ descriptor: Int32, _ data: String) async -> Int {
        let bytes = Array(data.utf8)
        let count = bytes.withUnsafeBytes { raw in
            Darwin.write(descriptor, raw.baseAddress, raw.count)
        }
        return count
    }

    static func close(_ descriptor: Int32) async { _ = Darwin.close(descriptor) }

    static func closeServer(_ descriptor: Int32) async { _ = Darwin.close(descriptor) }

    static func boundPort(_ descriptor: Int32) -> Int {
        var storage = sockaddr_storage()
        var size = socklen_t(MemoryLayout<sockaddr_storage>.size)
        let said = withUnsafeMutablePointer(to: &storage) { storagePointer in
            storagePointer.withMemoryRebound(to: sockaddr.self, capacity: 1) { addressPointer in
                getsockname(descriptor, addressPointer, &size)
            }
        }
        if said != 0 {
            return 0
        }
        return withUnsafePointer(to: &storage) { storagePointer in
            storagePointer.withMemoryRebound(to: sockaddr_in.self, capacity: 1) { addressPointer in
                Int(UInt16(bigEndian: addressPointer.pointee.sin_port))
            }
        }
    }
}
