import Foundation

// Terminal TTY detection, raw mode, ioctl window size, and raw I/O over Swift.
enum terminal {
    static func isTerminal() -> Bool {
        return isatty(STDOUT_FILENO) != 0
    }

    static func isErrorTerminal() -> Bool {
        return isatty(STDERR_FILENO) != 0
    }

    static func hasEnvironment() -> Bool {
        return true
    }

    static func setRaw(_ on: Bool) -> Bool {
        #if os(macOS) || os(Linux)
        let stty = Process()
        stty.executableURL = URL(fileURLWithPath: "/bin/stty")
        stty.arguments = on ? ["raw", "-echo"] : ["sane"]
        stty.standardInput = FileHandle.standardInput
        stty.standardOutput = FileHandle.nullDevice
        stty.standardError = FileHandle.nullDevice
        do {
            try stty.run()
            stty.waitUntilExit()
            return stty.terminationStatus == 0
        } catch {
            return false
        }
        #else
        return false
        #endif
    }

    static func columns() -> Int {
        var size = winsize()
        if ioctl(STDOUT_FILENO, TIOCGWINSZ, &size) == 0 && size.ws_col > 0 {
            return Int(size.ws_col)
        }
        return 80
    }

    static func rows() -> Int {
        var size = winsize()
        if ioctl(STDOUT_FILENO, TIOCGWINSZ, &size) == 0 && size.ws_row > 0 {
            return Int(size.ws_row)
        }
        return 24
    }

    static func readInput() -> String {
        var bytes = [UInt8](repeating: 0, count: 256)
        let count = read(0, &bytes, 256)
        return count > 0 ? String(decoding: bytes[0..<count], as: UTF8.self) : ""
    }

    static func writeOutput(_ value: String) -> Bool {
        let bytes = Array(value.utf8)
        let wrote = bytes.withUnsafeBufferPointer { buffer in
            write(1, buffer.baseAddress, buffer.count)
        }
        return wrote == bytes.count
    }
}
