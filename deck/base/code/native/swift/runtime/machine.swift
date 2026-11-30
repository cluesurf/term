// Machine facts for swift. The platform and architecture are named as node's `os.platform()` and `os.arch()` name
// them, so a program branches on one set of names. Reached only through the public machine API.
import Foundation

enum machine {
    static func cores() -> Int {
        max(1, Foundation.ProcessInfo.processInfo.activeProcessorCount)
    }

    static func platform() -> String {
        #if os(macOS) || os(iOS) || os(tvOS) || os(watchOS)
        return "darwin"
        #elseif os(Windows)
        return "win32"
        #else
        return "linux"
        #endif
    }

    static func architecture() -> String {
        #if arch(arm64)
        return "arm64"
        #elseif arch(x86_64)
        return "x64"
        #elseif arch(i386)
        return "ia32"
        #else
        return "arm"
        #endif
    }

    // the runtime running the program: a compiled binary carries no runtime version of its own to name
    static func runtime() -> String {
        "swift"
    }

    // the host name as node's `os.hostname()` answers it: gethostname(2), never ProcessInfo's hostName, which may
    // answer a name looked up in DNS. Windows names it in COMPUTERNAME, as libuv reads it there
    static func hostname() -> String {
        #if os(Windows)
        return Foundation.ProcessInfo.processInfo.environment["COMPUTERNAME"] ?? ""
        #else
        // 256 holds any host name: POSIX caps it at HOST_NAME_MAX, 255 on macOS and 64 on Linux
        var buffer = [CChar](repeating: 0, count: 256)
        guard gethostname(&buffer, buffer.count) == 0 else { return "" }
        return String(cString: buffer)
        #endif
    }
}
