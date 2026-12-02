import Foundation
import Dispatch

// Current-process runtime: ProcessInfo reads, exit, and a DispatchSource signal listener, each source retained until
// it is unlistened.
enum current {
    // each source listening, by the number `listen` answered for it, and the last number given. A source is held here
    // until it is unlistened (a released source stops delivering)
    static var listening: [(id: Int, number: Int32, source: DispatchSourceSignal)] = []
    static var last = 0

    static func processId() -> Int {
        Int(Foundation.ProcessInfo.processInfo.processIdentifier)
    }

    static func arguments() -> SeedList<String> {
        // the program's own arguments, as on every backend: the first is the program
        SeedList(Array(Foundation.ProcessInfo.processInfo.arguments.dropFirst()))
    }

    static func directory() -> String {
        FileManager.default.currentDirectoryPath
    }

    static func executable() -> String {
        Foundation.ProcessInfo.processInfo.arguments.first ?? ""
    }

    // the executable with every link followed, the empty text when it cannot be read. The path is Foundation's
    // (_NSGetExecutablePath on Darwin, /proc/self/exe on Linux), not `executable`'s first argument, which is a bare
    // name when the program was found on PATH, and realpath would read that against the working directory
    static func programFile() -> String {
        guard let path = Bundle.main.executablePath, let resolved = realpath(path, nil) else { return "" }
        defer { free(resolved) }

        return String(cString: resolved)
    }

    static func exit(_ code: Int) {
        Foundation.exit(Int32(code))
    }

    // the answer is the number `unlisten` takes. Every source of a signal hears it, in the order they began
    static func listen(_ signalId: Int, _ handler: @escaping () -> Void) -> Int {
        signal(Int32(signalId), SIG_IGN)
        let source = DispatchSource.makeSignalSource(signal: Int32(signalId), queue: .main)
        source.setEventHandler(handler: handler)
        source.resume()
        last += 1
        listening.append((last, Int32(signalId), source))
        return last
    }

    // end the source `listen` answered `id` for. Once no source listens for its signal, its default comes back
    // (SIG_DFL), so it ends the process as before anything listened
    static func unlisten(_ id: Int) {
        guard let at = listening.firstIndex(where: { $0.id == id }) else { return }

        let gone = listening.remove(at: at)
        gone.source.cancel()
        let number = gone.number
        if !listening.contains(where: { $0.number == number }) {
            signal(number, SIG_DFL)
        }
    }

    // how many sources listen for the signal numbered `signalId` now
    static func listeningCount(_ signalId: Int) -> Int {
        return listening.filter { $0.number == Int32(signalId) }.count
    }
}
