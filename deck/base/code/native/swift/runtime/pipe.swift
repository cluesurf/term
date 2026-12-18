// Pipe runtime for Swift: wires a Foundation Pipe between one child process's standard output and another
// child process's standard input. A handle of the wrong shape is a no-op. Reached only through the public
// process API.
import Foundation

enum pipeRuntime {
    static func connect(_ from: Any, _ to: Any) async {
        guard let source = from as? Process, let target = to as? Process else {
            return
        }
        let pipe = Pipe()
        source.standardOutput = pipe
        target.standardInput = pipe
    }
}
