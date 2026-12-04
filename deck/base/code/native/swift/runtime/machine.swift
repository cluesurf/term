// Machine facts for swift. The platform and architecture are named as node's `os.platform()` and `os.arch()` name
// them, so a program branches on one set of names. The processor, memory and kernel facts are read where libuv reads
// them for node (sysctl on macOS, /proc on Linux), so every backend answers node's values. Reached only through the
// public machine API.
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

    // the one-minute load average as node's `os.loadavg()[0]` answers it: getloadavg(3), which libuv reads too. 0
    // where the system keeps none (Windows) or will not answer
    static func loadAverage() -> Double {
        #if os(Windows)
        return 0
        #else
        var loads = [Double](repeating: 0, count: 3)
        guard getloadavg(&loads, 3) >= 1 else { return 0 }
        return loads[0]
        #endif
    }

    // the first processor's model as node's `os.cpus()[0].model` answers it: libuv reads sysctl
    // machdep.cpu.brand_string on macOS and the first `model name` line of /proc/cpuinfo on Linux. `unknown` when the
    // system names none
    static func processorModel() -> String {
        #if canImport(Darwin)
        let model = sysctlText("machdep.cpu.brand_string")
        #elseif os(Linux)
        let model = procField("/proc/cpuinfo", "model name")
        #else
        let model: String? = nil
        #endif
        guard let text = model, !text.isEmpty else { return "unknown" }
        return text
    }

    // the physical memory in bytes as node's `os.totalmem()` answers it: libuv reads sysctl hw.memsize on macOS and
    // /proc/meminfo's MemTotal (kibibytes) on Linux, never ProcessInfo's physicalMemory, which counts pages on Linux.
    // 0 when the system will not answer
    static func totalMemory() -> Int {
        #if canImport(Darwin)
        var bytes: UInt64 = 0
        var length = MemoryLayout<UInt64>.size
        guard sysctlbyname("hw.memsize", &bytes, &length, nil, 0) == 0 else { return 0 }
        return Int(bytes)
        #elseif os(Linux)
        guard let field = procField("/proc/meminfo", "MemTotal"),
              let number = field.split(separator: " ").first,
              let kibibytes = Int(number) else { return 0 }
        return kibibytes * 1024
        #else
        return 0
        #endif
    }

    // the kernel's name as node's `os.type()` answers it: uname(2)'s sysname (`Darwin`, `Linux`), `Windows_NT` on
    // Windows, as libuv names it
    static func kernelName() -> String {
        #if os(Windows)
        return "Windows_NT"
        #else
        var names = utsname()
        guard uname(&names) == 0 else { return "" }
        let field = names.sysname
        return withUnsafeBytes(of: field) { String(decoding: $0.prefix(while: { $0 != 0 }), as: UTF8.self) }
        #endif
    }

    // the kernel's release as node's `os.release()` answers it: uname(2)'s release (`25.4.0`)
    static func kernelRelease() -> String {
        #if os(Windows)
        return ""
        #else
        var names = utsname()
        guard uname(&names) == 0 else { return "" }
        let field = names.release
        return withUnsafeBytes(of: field) { String(decoding: $0.prefix(while: { $0 != 0 }), as: UTF8.self) }
        #endif
    }

    #if canImport(Darwin)
    // a sysctl text: the length first, then the value, its closing NUL dropped
    static func sysctlText(_ name: String) -> String? {
        var length = 0
        guard sysctlbyname(name, nil, &length, nil, 0) == 0, length > 0 else { return nil }
        var buffer = [CChar](repeating: 0, count: length)
        guard sysctlbyname(name, &buffer, &length, nil, 0) == 0 else { return nil }
        return String(cString: buffer).trimmingCharacters(in: .whitespacesAndNewlines)
    }
    #endif

    #if os(Linux)
    // the value of the first `<key> : <value>` line of a /proc file whose key is `key`
    static func procField(_ path: String, _ key: String) -> String? {
        guard let text = try? String(contentsOfFile: path, encoding: .utf8) else { return nil }
        for line in text.split(separator: "\n") {
            guard let colon = line.firstIndex(of: ":") else { continue }
            if line[..<colon].trimmingCharacters(in: .whitespaces) == key {
                return line[line.index(after: colon)...].trimmingCharacters(in: .whitespaces)
            }
        }
        return nil
    }
    #endif
}
