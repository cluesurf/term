import Foundation
import Dispatch

// Current-process runtime: ProcessInfo reads, exit, a DispatchSource signal listener, each source retained until it
// is unlistened, and the handlers of the process's normal end, run from the C library's exit.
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

    // the C library's exit runs the exit handlers (the atexit hook `listenExit` registers). Called from one of them, the
    // process ends at once with this code, the handlers after it not run (node's `process.exit` inside an `exit`
    // listener), through _exit, since a second exit(3) from inside the first one's atexit handlers is undefined
    static func exit(_ code: Int) {
        if ending {
            fflush(nil)
            _exit(Int32(code))
        }
        Foundation.exit(Int32(code))
    }

    // the handlers of the process's normal end (`listen` of "exit"), by the number `listenExit` answered, in the order
    // they began; whether they have run (once) and are running now; and whether the hooks that run them are set
    static var exits: [(id: Int, handler: () -> Void)] = []
    static var ended = false
    static var ending = false
    static var endHooked = false

    // every exit handler, in the order they began, once. Swift's module values are globals, so the thread does not
    // matter: the entry's own on an exit it calls or a raise nothing caught, the main's after the entry returned
    static func runExits() {
        if ended {
            return
        }
        ended = true
        ending = true
        let called = exits.map { $0.handler }
        for handler in called {
            handler()
        }
        ending = false
    }

    // the answer is the number `unlisten` takes, from the signals' count. The handlers run from the C library's exit
    // (an atexit hook), which every normal end reaches: the main's end, an exit the program calls and the exit 1 of a
    // raise nothing caught. A signal's default end reaches none. process/ending's own atexit hook ends the process with
    // its kept code by _exit, and atexit hooks run last first, so that hook posts `term-process-ending` before its
    // _exit and the handlers run then, whichever hook was set first
    static func listenExit(_ handler: @escaping () -> Void) -> Int {
        last += 1
        exits.append((last, handler))
        if !endHooked {
            endHooked = true
            atexit {
                current.runExits()
            }
            let posted = Notification.Name("term-process-ending")
            _ = NotificationCenter.default.addObserver(forName: posted, object: nil, queue: nil) { _ in
                current.runExits()
            }
        }
        return last
    }

    // how many exit handlers listen now
    static func exitCount() -> Int {
        return exits.count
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
        if let at = exits.firstIndex(where: { $0.id == id }) {
            exits.remove(at: at)
            return
        }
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
