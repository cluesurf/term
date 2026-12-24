import Foundation
#if canImport(Glibc)
import Glibc
#else
import Darwin
#endif

// Swift local IPC Unix domain socket runtime shim over POSIX `AF_UNIX`
// `SOCK_STREAM` descriptors. Returns `fd + 1` as handle ids so `0` means
// failure or timeout. Reached only through `@fate/base/system/ipc`.
enum systemIpc {
    private static func posixUnlink(_ path: String) -> Int32 {
        #if canImport(Glibc)
        return Glibc.unlink(path)
        #else
        return Darwin.unlink(path)
        #endif
    }

    private static func posixClose(_ descriptor: Int32) -> Int32 {
        #if canImport(Glibc)
        return Glibc.close(descriptor)
        #else
        return Darwin.close(descriptor)
        #endif
    }

    private static func posixSocket(_ domain: Int32, _ type: Int32, _ proto: Int32) -> Int32 {
        #if canImport(Glibc)
        return Glibc.socket(domain, type, proto)
        #else
        return Darwin.socket(domain, type, proto)
        #endif
    }

    private static func posixBind(
        _ descriptor: Int32,
        _ address: UnsafePointer<sockaddr>,
        _ length: socklen_t
    ) -> Int32 {
        #if canImport(Glibc)
        return Glibc.bind(descriptor, address, length)
        #else
        return Darwin.bind(descriptor, address, length)
        #endif
    }

    private static func posixListen(_ descriptor: Int32, _ backlog: Int32) -> Int32 {
        #if canImport(Glibc)
        return Glibc.listen(descriptor, backlog)
        #else
        return Darwin.listen(descriptor, backlog)
        #endif
    }

    private static func posixAccept(_ descriptor: Int32) -> Int32 {
        #if canImport(Glibc)
        return Glibc.accept(descriptor, nil, nil)
        #else
        return Darwin.accept(descriptor, nil, nil)
        #endif
    }

    private static func posixConnect(
        _ descriptor: Int32,
        _ address: UnsafePointer<sockaddr>,
        _ length: socklen_t
    ) -> Int32 {
        #if canImport(Glibc)
        return Glibc.connect(descriptor, address, length)
        #else
        return Darwin.connect(descriptor, address, length)
        #endif
    }

    private static func posixPoll(_ entry: UnsafeMutablePointer<pollfd>, _ timeoutMs: Int32) -> Int32 {
        #if canImport(Glibc)
        return Glibc.poll(entry, 1, timeoutMs)
        #else
        return Darwin.poll(entry, 1, timeoutMs)
        #endif
    }

    private static func posixSend(
        _ descriptor: Int32,
        _ buffer: UnsafeRawPointer,
        _ length: Int
    ) -> Int {
        #if canImport(Glibc)
        return Glibc.send(descriptor, buffer, length, 0)
        #else
        return Darwin.send(descriptor, buffer, length, 0)
        #endif
    }

    private static func posixRecv(
        _ descriptor: Int32,
        _ buffer: UnsafeMutableRawPointer,
        _ length: Int
    ) -> Int {
        #if canImport(Glibc)
        return Glibc.recv(descriptor, buffer, length, 0)
        #else
        return Darwin.recv(descriptor, buffer, length, 0)
        #endif
    }

    private static func makeUnixAddress(_ path: String) -> sockaddr_un? {
        var address = sockaddr_un()
        address.sun_family = sa_family_t(AF_UNIX)
        let utf8 = Array(path.utf8)
        if utf8.count >= MemoryLayout.size(ofValue: address.sun_path) {
            return nil
        }
        withUnsafeMutableBytes(of: &address.sun_path) { destination in
            for (index, byte) in utf8.enumerated() {
                destination[index] = byte
            }
            destination[utf8.count] = 0
        }
        return address
    }

    static func listen(_ path: String) async -> Int {
        _ = posixUnlink(path)
        let descriptor = posixSocket(AF_UNIX, Int32(SOCK_STREAM), 0)
        if descriptor < 0 {
            return 0
        }
        guard var address = makeUnixAddress(path) else {
            _ = posixClose(descriptor)
            return 0
        }
        let bindResult = withUnsafePointer(to: &address) { pointer in
            pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) { sockAddr in
                posixBind(descriptor, sockAddr, socklen_t(MemoryLayout<sockaddr_un>.size))
            }
        }
        if bindResult != 0 || posixListen(descriptor, 16) != 0 {
            _ = posixClose(descriptor)
            return 0
        }
        return Int(descriptor) + 1
    }

    static func accept(_ serverId: Int, _ timeoutMilliseconds: Int) async -> Int {
        if serverId <= 0 {
            return 0
        }
        let descriptor = Int32(serverId - 1)
        var pollEntry = pollfd(fd: descriptor, events: Int16(POLLIN), revents: 0)
        if posixPoll(&pollEntry, Int32(timeoutMilliseconds)) <= 0 {
            return 0
        }
        let client = posixAccept(descriptor)
        return client < 0 ? 0 : Int(client) + 1
    }

    static func connect(_ path: String, _ timeoutMilliseconds: Int) async -> Int {
        _ = timeoutMilliseconds
        let descriptor = posixSocket(AF_UNIX, Int32(SOCK_STREAM), 0)
        if descriptor < 0 {
            return 0
        }
        guard var address = makeUnixAddress(path) else {
            _ = posixClose(descriptor)
            return 0
        }
        let connectResult = withUnsafePointer(to: &address) { pointer in
            pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) { sockAddr in
                posixConnect(descriptor, sockAddr, socklen_t(MemoryLayout<sockaddr_un>.size))
            }
        }
        if connectResult != 0 {
            _ = posixClose(descriptor)
            return 0
        }
        return Int(descriptor) + 1
    }

    static func write(_ connectionId: Int, _ payload: Data) async -> Int {
        if connectionId <= 0 {
            return -1
        }
        let descriptor = Int32(connectionId - 1)
        return payload.withUnsafeBytes { buffer in
            guard let base = buffer.baseAddress else {
                return 0
            }
            var offset = 0
            while offset < buffer.count {
                let sent = posixSend(
                    descriptor,
                    base.advanced(by: offset),
                    buffer.count - offset
                )
                if sent <= 0 {
                    return -1
                }
                offset += sent
            }
            return offset
        }
    }

    static func read(
        _ connectionId: Int,
        _ maximumBytes: Int,
        _ timeoutMilliseconds: Int
    ) async -> Data {
        if connectionId <= 0 || maximumBytes <= 0 {
            return Data()
        }
        let descriptor = Int32(connectionId - 1)
        var pollEntry = pollfd(fd: descriptor, events: Int16(POLLIN), revents: 0)
        if posixPoll(&pollEntry, Int32(timeoutMilliseconds)) <= 0 {
            return Data()
        }
        var bytes = [UInt8](repeating: 0, count: maximumBytes)
        let count = posixRecv(descriptor, &bytes, maximumBytes)
        return count > 0 ? Data(bytes[0..<count]) : Data()
    }

    static func closeConnection(_ connectionId: Int) async -> Bool {
        if connectionId <= 0 {
            return false
        }
        return posixClose(Int32(connectionId - 1)) == 0
    }

    static func closeServer(_ serverId: Int) async -> Bool {
        if serverId <= 0 {
            return false
        }
        return posixClose(Int32(serverId - 1)) == 0
    }
}
