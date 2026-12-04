import Foundation
import Dispatch

// Current-process runtime: ProcessInfo reads, exit, a DispatchSource signal listener whose handlers run on a queue
// of their own, and the handlers of the process's normal end, run from the C library's exit.
enum current {
    // each handler listening for a signal, by the number `listen` answered for it, in the order they began, and the
    // last number given
    static var listening: [(id: Int, number: Int32, handler: () -> Void)] = []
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

    // the queue every signal's source delivers on, a thread of its own (item 2180), as Kotlin's handlers run on the
    // JVM's signal thread. It was the main queue, which runs only while the main thread drains it: an asynchronous
    // entry's main does, but a synchronous entry's main waits on a semaphore for the entry's thread, so there a
    // listened TERM or INT was swallowed and no handler ran. Serial, so a signal's handlers never run beside each other.
    // One source per signal, its handlers called from `listening` in the order they began: with a source per
    // `listen`, Dispatch handed the signal to the sources in no set order (child-send's INT read `a b a`, not `a a b`)
    static let heardOn = DispatchQueue(label: "term-signal")
    // guards `listening` and `sources`: `listen` and `unlisten` run on the program's thread, `heard` on `heardOn`
    static let table = NSLock()

    // the one source of each signal listened for, made by its first `listen`, cancelled when its last handler ends
    static var sources: [Int32: DispatchSourceSignal] = [:]

    // every handler of the signal numbered `number`, in the order they began, called after the table is let go, so a
    // handler may listen or unlisten
    static func heard(_ number: Int32) {
        table.lock()
        let called = listening.filter { $0.number == number }.map { $0.handler }
        table.unlock()
        for handler in called {
            handler()
        }
    }

    // the answer is the number `unlisten` takes. Every handler of a signal hears it, in the order they began
    static func listen(_ signalId: Int, _ handler: @escaping () -> Void) -> Int {
        let number = Int32(signalId)
        table.lock()
        defer { table.unlock() }
        if sources[number] == nil {
            signal(number, SIG_IGN)
            let source = DispatchSource.makeSignalSource(signal: number, queue: heardOn)
            source.setEventHandler {
                current.heard(number)
            }
            source.resume()
            sources[number] = source
        }
        last += 1
        listening.append((last, number, handler))
        return last
    }

    // end the handler `listen` answered `id` for. Once no handler listens for its signal, its source ends and its
    // default comes back (SIG_DFL), so it ends the process as before anything listened
    static func unlisten(_ id: Int) {
        if let at = exits.firstIndex(where: { $0.id == id }) {
            exits.remove(at: at)
            return
        }
        table.lock()
        defer { table.unlock() }
        guard let at = listening.firstIndex(where: { $0.id == id }) else { return }

        let number = listening.remove(at: at).number
        if !listening.contains(where: { $0.number == number }) {
            sources.removeValue(forKey: number)?.cancel()
            signal(number, SIG_DFL)
        }
    }

    // how many handlers listen for the signal numbered `signalId` now
    static func listeningCount(_ signalId: Int) -> Int {
        table.lock()
        defer { table.unlock() }
        return listening.filter { $0.number == Int32(signalId) }.count
    }
}
