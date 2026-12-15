// Persistent incremental Z3 bridge on Swift (`@term/test/native/swift/smt-text`).
//
// Maintains one warm `z3 -in -memory:<MB>` child process guarded by `NSLock`, framing
// each script inside `(push 1)` / `(pop 1)` + `(echo "__TERM_SMT_FRAME_END__")` with
// bounded timeout and memory, automatic restart on crash/timeout/error, and clean
// `"unavailable"` refusal when `z3` is absent or `TERM_Z3_DISABLED=1`.
import Foundation

enum smtText {
    private static let frameSentinel = "__TERM_SMT_FRAME_END__"
    private static let defaultTimeoutMs = 5000
    private static let defaultMemoryMb = 512
    private static let lock = NSLock()
    private static var binaryMissing = false
    private static var activeSession: Z3Session?

    private final class Z3Session {
        let process: Process
        let stdinHandle: FileHandle
        let stdoutHandle: FileHandle
        let lineLock = NSLock()
        let lineSemaphore = DispatchSemaphore(value: 0)
        var pendingLines: [String?] = []
        var alive = true

        init(process: Process, stdinHandle: FileHandle, stdoutHandle: FileHandle) {
            self.process = process
            self.stdinHandle = stdinHandle
            self.stdoutHandle = stdoutHandle
            startReader()
        }

        private func startReader() {
            let handle = self.stdoutHandle
            DispatchQueue.global(qos: .userInitiated).async { [weak self] in
                var buffer = Data()
                while true {
                    let chunk = handle.availableData
                    guard let self = self else { break }
                    if chunk.isEmpty {
                        self.pushLine(nil)
                        break
                    }
                    buffer.append(chunk)
                    while let newlineIndex = buffer.firstIndex(of: 0x0A) {
                        let lineData = buffer.subdata(in: 0..<newlineIndex)
                        buffer.removeSubrange(0...newlineIndex)
                        var text = String(decoding: lineData, as: UTF8.self)
                        if text.hasSuffix("\r") {
                            text.removeLast()
                        }
                        self.pushLine(text)
                    }
                }
            }
        }

        private func pushLine(_ line: String?) {
            lineLock.lock()
            pendingLines.append(line)
            if line == nil {
                alive = false
            }
            lineLock.unlock()
            lineSemaphore.signal()
        }

        func nextLine(deadline: DispatchTime) -> (timedOut: Bool, line: String?) {
            if lineSemaphore.wait(timeout: deadline) == .timedOut {
                return (true, nil)
            }
            lineLock.lock()
            let item = pendingLines.isEmpty ? nil : pendingLines.removeFirst()
            lineLock.unlock()
            return (false, item)
        }

        func terminate() {
            alive = false
            try? stdinHandle.close()
            if process.isRunning {
                process.terminate()
            }
        }
    }

    private static func configuredTimeoutMs() -> Int {
        if let raw = ProcessInfo.processInfo.environment["TERM_Z3_TIMEOUT_MS"],
           let parsed = Int(raw), parsed > 0 {
            return parsed
        }
        return defaultTimeoutMs
    }

    private static func configuredMemoryMb() -> Int {
        if let raw = ProcessInfo.processInfo.environment["TERM_Z3_MEMORY_MB"],
           let parsed = Int(raw), parsed >= 64 {
            return parsed
        }
        return defaultMemoryMb
    }

    private static func isDisabled() -> Bool {
        return ProcessInfo.processInfo.environment["TERM_Z3_DISABLED"] == "1"
    }

    private static func resolveBinary() -> String? {
        let fm = FileManager.default
        if let explicit = ProcessInfo.processInfo.environment["TERM_Z3"], !explicit.isEmpty {
            if explicit.contains("/") {
                return fm.isExecutableFile(atPath: explicit) ? explicit : nil
            }
            return explicit
        }
        let candidates = ["/opt/homebrew/bin/z3", "/usr/local/bin/z3", "/usr/bin/z3"]
        for path in candidates {
            if fm.isExecutableFile(atPath: path) {
                return path
            }
        }
        if let pathEnv = ProcessInfo.processInfo.environment["PATH"] {
            for dir in pathEnv.split(separator: ":") {
                let candidate = String(dir) + "/z3"
                if fm.isExecutableFile(atPath: candidate) {
                    return candidate
                }
            }
        }
        return nil
    }

    private static func spawnSession() -> Z3Session? {
        if binaryMissing {
            return nil
        }
        guard let binary = resolveBinary() else {
            binaryMissing = true
            return nil
        }
        let process = Process()
        let memoryFlag = "-memory:\(configuredMemoryMb())"
        if binary.contains("/") {
            process.executableURL = URL(fileURLWithPath: binary)
            process.arguments = ["-in", memoryFlag]
        } else {
            process.executableURL = URL(fileURLWithPath: "/usr/bin/env")
            process.arguments = [binary, "-in", memoryFlag]
        }
        let inputPipe = Pipe()
        let outputPipe = Pipe()
        process.standardInput = inputPipe
        process.standardOutput = outputPipe
        process.standardError = FileHandle.nullDevice
        do {
            try process.run()
        } catch {
            binaryMissing = true
            return nil
        }
        return Z3Session(
            process: process,
            stdinHandle: inputPipe.fileHandleForWriting,
            stdoutHandle: outputPipe.fileHandleForReading
        )
    }

    private static func frameIncrementalScript(_ script: String, timeoutMs: Int) -> String {
        let rawLines = script.split(separator: "\n", omittingEmptySubsequences: false).map(String.init)
        var startIndex = 0
        while startIndex < rawLines.count && rawLines[startIndex].trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            startIndex += 1
        }
        if startIndex < rawLines.count && rawLines[startIndex].trimmingCharacters(in: .whitespacesAndNewlines) == "(reset)" {
            startIndex += 1
        }
        let bodyLines = Array(rawLines[startIndex...])
        let hasInnerReset = bodyLines.contains { $0.trimmingCharacters(in: .whitespacesAndNewlines) == "(reset)" }
        let body = bodyLines.joined(separator: "\n")
        if hasInnerReset {
            return "(set-option :timeout \(timeoutMs))\n\(body)\n(reset)\n(echo \"\(frameSentinel)\")\n"
        }
        var hoistedOptions: [String] = []
        var firstNonOption = 0
        while firstNonOption < bodyLines.count {
            let trimmed = bodyLines[firstNonOption].trimmingCharacters(in: .whitespacesAndNewlines)
            if trimmed.isEmpty || trimmed.hasPrefix("(set-option ") {
                if trimmed.hasPrefix("(set-option ") {
                    hoistedOptions.append(trimmed)
                }
                firstNonOption += 1
            } else {
                break
            }
        }
        let innerBody = bodyLines[firstNonOption...].joined(separator: "\n")
        let optionsPrefix = hoistedOptions.isEmpty ? "" : hoistedOptions.joined(separator: "\n") + "\n"
        return "(set-option :timeout \(timeoutMs))\n\(optionsPrefix)(push 1)\n\(innerBody)\n(pop 1)\n(echo \"\(frameSentinel)\")\n"
    }

    private static func runOnSession(_ session: Z3Session, payload: String, timeoutMs: Int) -> String? {
        guard let data = payload.data(using: .utf8) else { return nil }
        do {
            try session.stdinHandle.write(contentsOf: data)
        } catch {
            return nil
        }

        let deadline = DispatchTime.now() + .milliseconds(timeoutMs + 500)
        var lines: [String] = []
        while true {
            let next = session.nextLine(deadline: deadline)
            if next.timedOut {
                return nil
            }
            guard let line = next.line else {
                return nil
            }
            let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
            if trimmed == frameSentinel || trimmed == "\"\(frameSentinel)\"" {
                return lines.joined(separator: "\n")
            }
            lines.append(line)
        }
    }

    static func evaluate(_ text: String) -> String {
        if isDisabled() {
            return "unavailable"
        }
        let timeoutMs = configuredTimeoutMs()
        let payload = frameIncrementalScript(text, timeoutMs: timeoutMs)

        lock.lock()
        defer { lock.unlock() }

        for attempt in 0..<2 {
            if activeSession == nil || !(activeSession?.alive ?? false) {
                activeSession?.terminate()
                activeSession = spawnSession()
                if activeSession == nil {
                    return "unavailable"
                }
            }
            guard let session = activeSession else {
                return "unavailable"
            }
            if let answer = runOnSession(session, payload: payload, timeoutMs: timeoutMs) {
                if !answer.trimmingCharacters(in: .whitespacesAndNewlines).hasPrefix("(error") || attempt == 1 {
                    return answer
                }
                session.terminate()
                activeSession = nil
            } else {
                session.terminate()
                activeSession = nil
                if attempt == 1 {
                    return "unknown"
                }
            }
        }
        return "unknown"
    }
}
