// Blocking subprocess runner over Foundation.Process: the command run to its end with `waitUntilExit`, its two output
// pipes read at the same time on threads of their own (so a child filling one never waits on the other) and `input`
// written on a third, then closed, all as raw octets. A bare name is found on PATH here, as node and rust find it. A
// child a signal ended answers code 128 plus the signal's number and `signal` that number (`terminationReason` is
// `.uncaughtSignal` and `terminationStatus` the number); one that exited by itself answers its code and signal 0. A
// start refused (a command or a directory that is not there) answers code -1 with node's words for it in `error`,
// `spawn <command> <code>` (ruling 1705 3A). Reached only through the public process/run-wait API.
import Foundation

enum waitRunner {
    // the octets one reader thread gathers, and a semaphore it signals at the pipe's end
    final class Gathered {
        var bytes = Data()
        let done = DispatchSemaphore(value: 0)
    }

    // a pipe read to its end on a thread of its own
    static func gathering(_ pipe: Pipe) -> Gathered {
        let gathered = Gathered()
        let handle = pipe.fileHandleForReading
        Thread.detachNewThread {
            while true {
                let chunk = handle.availableData
                if chunk.isEmpty {
                    break
                }
                gathered.bytes.append(chunk)
            }
            gathered.done.signal()
        }
        return gathered
    }

    // the executable a command names and why it cannot start: a path as written, or the first directory on PATH
    // that holds it. EACCES for a file there that does not run, ENOENT for nothing there
    static func locate(_ command: String) -> (URL?, String) {
        let files = FileManager.default
        if command.contains("/") {
            if files.isExecutableFile(atPath: command) {
                return (URL(fileURLWithPath: command), "")
            }
            return (nil, files.fileExists(atPath: command) ? "EACCES" : "ENOENT")
        }
        // spelled through Foundation: a program that also holds process/current declares its own `ProcessInfo`
        let path = Foundation.ProcessInfo.processInfo.environment["PATH"] ?? "/usr/bin:/bin"
        for directory in path.split(separator: ":") {
            let candidate = "\(directory)/\(command)"
            if files.isExecutableFile(atPath: candidate) {
                return (URL(fileURLWithPath: candidate), "")
            }
        }
        return (nil, "ENOENT")
    }

    static func refused(_ command: String, _ code: String) -> WaitResult {
        return WaitResult(code: -1, output: Data(), error: Data("spawn \(command) \(code)".utf8), signal: 0)
    }

    static func run(_ command: String, _ argumentList: SeedList<String>, _ input: String, _ directory: String, _ environment: SeedMap<String, String>) -> WaitResult {
        if !directory.isEmpty {
            var isDirectory: ObjCBool = false
            if !(FileManager.default.fileExists(atPath: directory, isDirectory: &isDirectory) && isDirectory.boolValue) {
                return refused(command, "ENOENT")
            }
        }
        let (found, why) = locate(command)
        guard let executable = found else {
            return refused(command, why)
        }
        let process = Process()
        process.executableURL = executable
        process.arguments = argumentList.data
        if !directory.isEmpty {
            process.currentDirectoryURL = URL(fileURLWithPath: directory)
        }
        if !environment.data.isEmpty {
            var merged = Foundation.ProcessInfo.processInfo.environment
            for (name, value) in environment.data {
                merged[name] = value
            }
            process.environment = merged
        }
        let inPipe = Pipe()
        let outPipe = Pipe()
        let errPipe = Pipe()
        process.standardInput = inPipe
        process.standardOutput = outPipe
        process.standardError = errPipe
        do {
            try process.run()
        } catch {
            return refused(command, "UNKNOWN")
        }
        let output = gathering(outPipe)
        let error = gathering(errPipe)
        let fed = DispatchSemaphore(value: 0)
        let writer = inPipe.fileHandleForWriting
        let bytes = Data(input.utf8)
        // a child that exits without reading closes the pipe: the write then fails with EPIPE on this descriptor
        // alone, where SIGPIPE would end this program
        #if canImport(Darwin)
        _ = fcntl(writer.fileDescriptor, F_SETNOSIGPIPE, 1)
        #endif
        Thread.detachNewThread {
            if !bytes.isEmpty {
                try? writer.write(contentsOf: bytes)
            }
            try? writer.close()
            fed.signal()
        }
        process.waitUntilExit()
        output.done.wait()
        error.done.wait()
        fed.wait()
        let status = Int(process.terminationStatus)
        if process.terminationReason == .uncaughtSignal {
            return WaitResult(code: 128 + status, output: output.bytes, error: error.bytes, signal: status)
        }
        return WaitResult(code: status, output: output.bytes, error: error.bytes, signal: 0)
    }
}
