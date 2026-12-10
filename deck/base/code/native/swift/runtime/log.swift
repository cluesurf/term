import Foundation

enum log {
    private static let contextKey = "__termLogContextStack"

    private static func writeToStderr(_ message: String) {
        if let data = (message + "\n").data(using: .utf8) {
            FileHandle.standardError.write(data)
        }
    }

    private static func writeToStdout(_ message: String) {
        if let data = (message + "\n").data(using: .utf8) {
            FileHandle.standardOutput.write(data)
        }
    }

    static func writeInfo(_ message: String) { writeToStderr(message) }
    static func writeWarn(_ message: String) { writeToStderr(message) }
    static func writeError(_ message: String) { writeToStderr(message) }
    static func writeDebug(_ message: String) { writeToStderr(message) }

    static func writeLine(_ stream: String, _ message: String) {
        if stream == "stdout" {
            writeToStdout(message)
        } else {
            writeToStderr(message)
        }
    }

    static func flushStream() {}

    static func isBrowserEnvironment() -> Bool { false }

    static func defaultLogMode() -> String { "pretty" }

    static func writeBrowserEvent(_ eventJson: String) { writeToStderr(eventJson) }

    static func contextSlot() -> Int {
        let stack = Thread.current.threadDictionary[contextKey] as? [Int] ?? []
        return stack.last ?? 0
    }

    static func contextPush(_ slot: Int) -> Int {
        var stack = Thread.current.threadDictionary[contextKey] as? [Int] ?? []
        let previous = stack.last ?? 0
        stack.append(slot)
        Thread.current.threadDictionary[contextKey] = stack
        return previous
    }

    static func contextPop(_ previous: Int) {
        var stack = Thread.current.threadDictionary[contextKey] as? [Int] ?? []
        if !stack.isEmpty {
            stack.removeLast()
        }
        Thread.current.threadDictionary[contextKey] = stack
    }
}
