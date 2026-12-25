// minimal-shim-ok: irreducible OS pipe byte-chunk read with wall-clock deadline
// Child processes over posix_spawnp and waitpid of the C library, held by number, as the rust shim
// (child-process.rs) holds them and with its rules. `start` spawns the command with all three streams piped, or with
// `attached` all three passed through to this process's own (nothing to read, so both streams have ended at once), or
// with `keepInput` the input passed through and the other two piped (nothing to write to), and answers the child's number, `refusal` then holding why it could not start in node's words (`Error: spawn <command>
// <code>`, the code the errno's name as libuv gives it, ruling 1705 3A), the empty text when it started. Each output
// stream is read to its end on a thread of its own into a buffer that `line`, `anyLine` and `rest` take from, and
// every line a reader completes takes the next number of the child's count, its mark, so `anyLine` answers the lines
// of both streams in the order they arrived. A last line with no newline arrives when its stream ends. Every wait here
// is a poll beside `Task.sleep`, so the program's other tasks run while one waits on a child. `limit` (milliseconds, 0
// or below none) ends the child with TERM, then KILL 2000 ms later, from a thread that sleeps until then, and `group`
// makes the child lead a new session and process group (POSIX_SPAWN_SETSID, as node's `detached`), so the limit and
// `stop` signal the whole group. A group child not yet reaped is sent KILL, its whole group, from an atexit(3) hook,
// which runs at the end of the program, at `exit` and at a raise nothing caught (each leaves through exit(3)). `wait`
// answers once the child has exited and both streams ended, or under a limit 500 ms after the exit (a grandchild may
// hold a pipe): its code, 128 plus the signal's number for a signal death, -2 when its limit ended it, -1 when it never
// started. The child starts with every signal at its default and none blocked (a listener here ignores the signal it
// hears, which a child would otherwise inherit), and every pipe end is close-on-exec, so no child holds another's
// stdin open. Foundation.Process is not used: it can start no process group. Names a Term program may declare
// (`read`, `write`, `close`, `kill`, `Thread`, `Data`) are spelled through their module. Reached only through the public
// process/child API.
import Foundation
#if canImport(Darwin)
import Darwin
#else
import Glibc
#endif

enum childProcess {
    // what a stream has written that nobody took yet, the mark of each line in it (one per newline, and one more for a
    // last line with no newline once the stream ended), and whether it has ended
    final class Stream {
        var bytes: [UInt8] = []
        var marks: [UInt64] = []
        var ended = false
    }

    // one child. Its lock guards everything here, the reader threads' streams and the limit's thread included
    final class Held: @unchecked Sendable {
        let lock = Foundation.NSLock()
        var started = false
        var refusal = ""
        var pid: pid_t = 0
        var group = false
        var limit = 0
        var stdin: Int32 = -1
        let out = Stream()
        let err = Stream()
        var count: UInt64 = 0
        // reaped: the pid is free for another process, so nothing may signal it. fired: the limit ended the child
        var reaped = false
        var fired = false
        var code = -1
        var signal = 0
        var exitedAt: Double? = nil
    }

    private static let tableLock = Foundation.NSLock()
    nonisolated(unsafe) private static var held: [Int: Held] = [:]
    nonisolated(unsafe) private static var next = 0

    // the pids of the group children not yet reaped, each the id of its group, taken down when this process exits
    private static let groupsLock = Foundation.NSLock()
    nonisolated(unsafe) private static var groups: [pid_t] = []
    nonisolated(unsafe) private static var hooked = false

    // the C library's calls a Term program could shadow, spelled through their module
    #if canImport(Darwin)
    private static func sysRead(_ fd: Int32, _ to: UnsafeMutableRawPointer, _ size: Int) -> Int { Darwin.read(fd, to, size) }
    private static func sysWrite(_ fd: Int32, _ from: UnsafeRawPointer, _ size: Int) -> Int { Darwin.write(fd, from, size) }
    private static func sysClose(_ fd: Int32) { _ = Darwin.close(fd) }
    private static func sysPipe(_ fds: UnsafeMutablePointer<Int32>) -> Int32 { Darwin.pipe(fds) }
    private static func sysKill(_ pid: pid_t, _ signum: Int32) { _ = Darwin.kill(pid, signum) }
    private static func sysWait(_ pid: pid_t, _ status: UnsafeMutablePointer<Int32>) -> pid_t { Darwin.waitpid(pid, status, WNOHANG) }
    private static func sysCloseOnExec(_ fd: Int32) { _ = Darwin.fcntl(fd, F_SETFD, FD_CLOEXEC) }
    // a child that exits without reading closes the pipe: the write then fails with EPIPE on this descriptor alone,
    // where SIGPIPE would end this program
    private static func sysNoSigpipe(_ fd: Int32) { _ = Darwin.fcntl(fd, F_SETNOSIGPIPE, 1) }
    private static let setsid: Int16 = 0x0400
    #else
    private static func sysRead(_ fd: Int32, _ to: UnsafeMutableRawPointer, _ size: Int) -> Int { Glibc.read(fd, to, size) }
    private static func sysWrite(_ fd: Int32, _ from: UnsafeRawPointer, _ size: Int) -> Int { Glibc.write(fd, from, size) }
    private static func sysClose(_ fd: Int32) { _ = Glibc.close(fd) }
    private static func sysPipe(_ fds: UnsafeMutablePointer<Int32>) -> Int32 { Glibc.pipe(fds) }
    private static func sysKill(_ pid: pid_t, _ signum: Int32) { _ = Glibc.kill(pid, signum) }
    private static func sysWait(_ pid: pid_t, _ status: UnsafeMutablePointer<Int32>) -> pid_t { Glibc.waitpid(pid, status, WNOHANG) }
    private static func sysCloseOnExec(_ fd: Int32) { _ = Glibc.fcntl(fd, F_SETFD, FD_CLOEXEC) }
    private static func sysNoSigpipe(_ fd: Int32) { _ = Glibc.signal(SIGPIPE, SIG_IGN) }
    private static let setsid: Int16 = 0x80
    #endif

    private static func now() -> Double {
        return Foundation.ProcessInfo.processInfo.systemUptime
    }

    private static func pause(_ milliseconds: UInt64) async {
        try? await Task.sleep(nanoseconds: milliseconds * 1_000_000)
    }

    private static func send(_ pid: pid_t, _ group: Bool, _ signum: Int32) {
        sysKill(group ? -pid : pid, signum)
    }

    // a signal to a child not yet reaped. The lock is held while it is sent, so the child cannot be reaped between the
    // test and the signal
    private static func signalUnreaped(_ one: Held, _ signum: Int32) {
        one.lock.lock()
        if one.started && !one.reaped {
            send(one.pid, one.group, signum)
        }
        one.lock.unlock()
    }

    // the atexit hook: KILL to every group still held. A lock some other thread holds while the process exits is
    // never waited on
    private static func stopGroups() {
        if groupsLock.try() {
            for pid in groups {
                sysKill(-pid, 9)
            }
            groupsLock.unlock()
        }
    }

    // hold a group child's pid for the exit hook, installing the hook the first time
    private static func guardGroup(_ pid: pid_t) {
        groupsLock.lock()
        if !hooked {
            hooked = true
            atexit { childProcess.stopGroups() }
        }
        groups.append(pid)
        groupsLock.unlock()
    }

    private static func unguard(_ pid: pid_t) {
        groupsLock.lock()
        groups.removeAll { $0 == pid }
        groupsLock.unlock()
    }

    // the errno name libuv gives a refused start, so the words are node's on every backend. A number with no name here
    // reads UNKNOWN
    static func errnoName(_ number: Int32) -> String {
        switch number {
        case EPERM: return "EPERM"
        case ENOENT: return "ENOENT"
        case E2BIG: return "E2BIG"
        case ENOEXEC: return "ENOEXEC"
        case ENOMEM: return "ENOMEM"
        case EACCES: return "EACCES"
        case ENOTDIR: return "ENOTDIR"
        case EISDIR: return "EISDIR"
        case EMFILE: return "EMFILE"
        case ETXTBSY: return "ETXTBSY"
        case EAGAIN: return "EAGAIN"
        case ELOOP: return "ELOOP"
        case ENAMETOOLONG: return "ENAMETOOLONG"
        default: return "UNKNOWN"
        }
    }

    // read a stream to its end on a thread of its own, marking each line it completes from the child's count
    private static func reading(_ fd: Int32, _ one: Held, _ error: Bool) {
        Foundation.Thread.detachNewThread {
            let stream = error ? one.err : one.out
            var chunk = [UInt8](repeating: 0, count: 8192)
            while true {
                let size = chunk.withUnsafeMutableBytes { sysRead(fd, $0.baseAddress!, 8192) }
                if size < 0 && errno == EINTR {
                    continue
                }
                if size <= 0 {
                    break
                }
                one.lock.lock()
                for byte in chunk[0..<size] {
                    stream.bytes.append(byte)
                    if byte == 10 {
                        stream.marks.append(one.count)
                        one.count += 1
                    }
                }
                one.lock.unlock()
            }
            sysClose(fd)
            one.lock.lock()
            if let last = stream.bytes.last, last != 10 {
                stream.marks.append(one.count)
                one.count += 1
            }
            stream.ended = true
            one.lock.unlock()
        }
    }

    // reap the child if it has exited, noting its code and when. Called with the lock held
    private static func poll(_ one: Held) {
        if !one.started || one.exitedAt != nil {
            return
        }
        var status: Int32 = 0
        if sysWait(one.pid, &status) == one.pid {
            one.reaped = true
            let signal = Int(status & 0x7f)
            if signal == 0 {
                one.code = Int((status >> 8) & 0xff)
                one.signal = 0
            } else {
                one.code = 128 + signal
                one.signal = signal
            }
            one.exitedAt = now()
            if one.group {
                unguard(one.pid)
            }
        }
    }

    // whether the child is over: never started, or exited with both streams ended, or exited under a limit 500 ms ago.
    // Called with the lock held
    private static func over(_ one: Held) -> Bool {
        if !one.started {
            return true
        }
        guard let at = one.exitedAt else {
            return false
        }
        return (one.out.ended && one.err.ended) || (one.limit > 0 && now() - at >= 0.5)
    }

    private static func find(_ handle: Int) -> Held? {
        tableLock.lock()
        defer { tableLock.unlock() }
        return held[handle]
    }

    // the stream's next line with its newline, or once it has ended (or the child is over) what is left, the empty
    // text when nothing is. Nil while neither is there yet
    private static func takeLine(_ stream: Stream, _ done: Bool) -> String? {
        if let at = stream.bytes.firstIndex(of: 10) {
            let line = Array(stream.bytes[0...at])
            stream.bytes.removeSubrange(0...at)
            if !stream.marks.isEmpty {
                stream.marks.removeFirst()
            }
            return String(decoding: line, as: UTF8.self)
        }
        if stream.ended || done {
            let rest = stream.bytes
            stream.bytes = []
            stream.marks = []
            return String(decoding: rest, as: UTF8.self)
        }
        return nil
    }

    // up to `maxBytes` (or all buffered bytes when <= 0) from the stream, keeping line marks aligned
    private static func takeChunk(_ stream: Stream, _ done: Bool, _ maxBytes: Int) -> Foundation.Data? {
        if !stream.bytes.isEmpty {
            let count = maxBytes > 0 ? min(maxBytes, stream.bytes.count) : stream.bytes.count
            let taken = Array(stream.bytes[0..<count])
            stream.bytes.removeSubrange(0..<count)
            let newlines = taken.reduce(0) { $0 + ($1 == 10 ? 1 : 0) }
            if newlines > 0 {
                let dropCount = min(newlines, stream.marks.count)
                stream.marks.removeSubrange(0..<dropCount)
            }
            if stream.bytes.isEmpty && (stream.ended || done) {
                stream.marks = []
            }
            return Foundation.Data(taken)
        }
        if stream.ended || done {
            return Foundation.Data()
        }
        return nil
    }

    // the three pipes' ends, all close-on-exec (dup2 onto 0, 1 and 2 in the child clears it there)
    private static func pipes() -> [[Int32]]? {
        var made: [[Int32]] = []
        for _ in 0..<3 {
            var fds: [Int32] = [-1, -1]
            if fds.withUnsafeMutableBufferPointer({ sysPipe($0.baseAddress!) }) != 0 {
                for pair in made {
                    sysClose(pair[0])
                    sysClose(pair[1])
                }
                return nil
            }
            sysCloseOnExec(fds[0])
            sysCloseOnExec(fds[1])
            made.append(fds)
        }
        return made
    }

    // posix_spawnp the command: the errno it answered (0 when it started) and the pid
    private static func spawn(_ command: String, _ words: [String], _ directory: String, _ environment: [String: String], _ group: Bool, _ wired: [[Int32]]?, _ keepInput: Bool) -> (Int32, pid_t) {
        #if canImport(Darwin)
        var actions: posix_spawn_file_actions_t? = nil
        var attributes: posix_spawnattr_t? = nil
        #else
        var actions = posix_spawn_file_actions_t()
        var attributes = posix_spawnattr_t()
        #endif
        posix_spawn_file_actions_init(&actions)
        posix_spawnattr_init(&attributes)
        defer {
            posix_spawn_file_actions_destroy(&actions)
            posix_spawnattr_destroy(&attributes)
        }
        if !directory.isEmpty {
            #if canImport(Darwin)
            if #available(macOS 10.15, *) {
                _ = posix_spawn_file_actions_addchdir_np(&actions, directory)
            } else {
                return (ENOSYS, 0)
            }
            #else
            _ = posix_spawn_file_actions_addchdir_np(&actions, directory)
            #endif
        }
        if let pipes = wired {
            // with keepInput the child keeps this process's fd 0, the input pipe's ends being close-on-exec
            if !keepInput {
                posix_spawn_file_actions_adddup2(&actions, pipes[0][0], 0)
            }
            posix_spawn_file_actions_adddup2(&actions, pipes[1][1], 1)
            posix_spawn_file_actions_adddup2(&actions, pipes[2][1], 2)
        }
        var defaults = sigset_t()
        sigfillset(&defaults)
        posix_spawnattr_setsigdefault(&attributes, &defaults)
        var mask = sigset_t()
        sigemptyset(&mask)
        posix_spawnattr_setsigmask(&attributes, &mask)
        var flags = Int16(POSIX_SPAWN_SETSIGDEF | POSIX_SPAWN_SETSIGMASK)
        if group {
            flags |= setsid
        }
        posix_spawnattr_setflags(&attributes, flags)
        var argv: [UnsafeMutablePointer<CChar>?] = words.map { strdup($0) }
        argv.append(nil)
        var envp: [UnsafeMutablePointer<CChar>?] = environment.map { strdup("\($0.key)=\($0.value)") }
        envp.append(nil)
        defer {
            for word in argv {
                free(word)
            }
            for entry in envp {
                free(entry)
            }
        }
        var pid: pid_t = 0
        let answer = posix_spawnp(&pid, command, &actions, &attributes, argv, envp)
        return (answer, pid)
    }

    static func start(_ command: String, _ argumentList: SeedList<String>, _ directory: String, _ environment: SeedMap<String, String>, _ limit: Int, _ group: Bool, _ attached: Bool, _ without: SeedList<String>, _ keepInput: Bool) async -> Int {
        let one = Held()
        one.group = group
        one.limit = limit
        tableLock.lock()
        next += 1
        let handle = next
        held[handle] = one
        tableLock.unlock()
        // a folder that is not there refuses the start as node's does, before anything is made
        if !directory.isEmpty {
            var isDirectory: ObjCBool = false
            if !(FileManager.default.fileExists(atPath: directory, isDirectory: &isDirectory) && isDirectory.boolValue) {
                one.refusal = "Error: spawn \(command) ENOENT"
                return handle
            }
        }
        // the inherited names left out first, so a name `environment` also gives is set
        var shaped = Foundation.ProcessInfo.processInfo.environment
        for name in without.data {
            shaped.removeValue(forKey: name)
        }
        for (name, value) in environment.data {
            shaped[name] = value
        }
        let words = [command] + argumentList.data
        if attached {
            fflush(nil)
            let (answer, pid) = spawn(command, words, directory, shaped, group, nil, false)
            if answer != 0 {
                one.refusal = "Error: spawn \(command) \(errnoName(answer))"
                return handle
            }
            one.pid = pid
            one.out.ended = true
            one.err.ended = true
        } else {
            guard let wired = pipes() else {
                one.refusal = "Error: spawn \(command) EMFILE"
                return handle
            }
            let (answer, pid) = spawn(command, words, directory, shaped, group, wired, keepInput)
            // the child's ends are its own now
            sysClose(wired[0][0])
            sysClose(wired[1][1])
            sysClose(wired[2][1])
            // with keepInput the child reads this process's input, so the input pipe reaches nothing: write and close
            // find no fd
            if keepInput {
                sysClose(wired[0][1])
            }
            if answer != 0 {
                if !keepInput {
                    sysClose(wired[0][1])
                }
                sysClose(wired[1][0])
                sysClose(wired[2][0])
                one.refusal = "Error: spawn \(command) \(errnoName(answer))"
                return handle
            }
            one.pid = pid
            if !keepInput {
                one.stdin = wired[0][1]
                sysNoSigpipe(one.stdin)
            }
            reading(wired[1][0], one, false)
            reading(wired[2][0], one, true)
        }
        one.started = true
        if group {
            guardGroup(one.pid)
        }
        if limit > 0 {
            Foundation.Thread.detachNewThread {
                Foundation.Thread.sleep(forTimeInterval: Double(limit) / 1000.0)
                one.lock.lock()
                poll(one)
                if one.reaped {
                    one.lock.unlock()
                    return
                }
                one.fired = true
                send(one.pid, one.group, 15)
                one.lock.unlock()
                Foundation.Thread.sleep(forTimeInterval: 2.0)
                signalUnreaped(one, 9)
            }
        }
        return handle
    }

    static func refusal(_ handle: Int) -> String {
        guard let one = find(handle) else {
            return "no such child"
        }
        return one.refusal
    }

    // the next line with its newline, or at the end of the stream what is left (the empty text when nothing is)
    static func line(_ handle: Int, _ error: Bool) async -> String {
        guard let one = find(handle) else {
            return ""
        }
        while true {
            one.lock.lock()
            poll(one)
            let got = takeLine(error ? one.err : one.out, over(one))
            one.lock.unlock()
            if let line = got {
                return line
            }
            await pause(2)
        }
    }

    // the next line of either stream, the one whose mark came first, after its stream's letter (`o` or `e`). Once both
    // have ended (or the child is over) and neither holds a line, what is left of the output, then of the error
    // stream, and at last the empty text
    static func anyLine(_ handle: Int) async -> String {
        guard let one = find(handle) else {
            return ""
        }
        while true {
            one.lock.lock()
            poll(one)
            let done = over(one)
            var answer: String? = nil
            var first: Bool? = nil
            switch (one.out.marks.first, one.err.marks.first) {
            case (nil, nil): first = nil
            case (.some, nil): first = false
            case (nil, .some): first = true
            case let (.some(o), .some(e)): first = e < o
            }
            if let error = first {
                let stream = error ? one.err : one.out
                answer = (error ? "e" : "o") + (takeLine(stream, done) ?? "")
            } else if (one.out.ended || done) && (one.err.ended || done) {
                answer = ""
                for (letter, stream) in [("o", one.out), ("e", one.err)] where !stream.bytes.isEmpty {
                    let rest = stream.bytes
                    stream.bytes = []
                    stream.marks = []
                    answer = letter + String(decoding: rest, as: UTF8.self)
                    break
                }
            }
            one.lock.unlock()
            if let got = answer {
                return got
            }
            await pause(2)
        }
    }

    // everything left on the stream once it has ended (or the child is over)
    static func rest(_ handle: Int, _ error: Bool) async -> String {
        guard let one = find(handle) else {
            return ""
        }
        while true {
            one.lock.lock()
            poll(one)
            let stream = error ? one.err : one.out
            var got: String? = nil
            if stream.ended || over(one) {
                got = String(decoding: stream.bytes, as: UTF8.self)
                stream.bytes = []
                stream.marks = []
            }
            one.lock.unlock()
            if let text = got {
                return text
            }
            await pause(2)
        }
    }

    static func readChunk(_ handle: Int, _ error: Bool, _ maximumBytes: Int, _ timeoutMilliseconds: Int) async -> Foundation.Data {
        guard let one = find(handle) else {
            return Foundation.Data()
        }
        let deadline: Double? = timeoutMilliseconds > 0 ? (now() + Double(timeoutMilliseconds) / 1000.0) : nil
        while true {
            one.lock.lock()
            poll(one)
            let got = takeChunk(error ? one.err : one.out, over(one), maximumBytes)
            one.lock.unlock()
            if let chunk = got {
                return chunk
            }
            if let limit = deadline, now() >= limit {
                return Foundation.Data()
            }
            await pause(2)
        }
    }

    static func streamEnded(_ handle: Int, _ error: Bool) -> Bool {
        guard let one = find(handle) else {
            return true
        }
        one.lock.lock()
        defer { one.lock.unlock() }
        poll(one)
        let stream = error ? one.err : one.out
        return stream.bytes.isEmpty && (stream.ended || over(one))
    }

    static func write(_ handle: Int, _ data: String) async {
        guard let one = find(handle) else {
            return
        }
        one.lock.lock()
        let fd = one.stdin
        one.lock.unlock()
        if fd < 0 {
            return
        }
        let bytes = Array(data.utf8)
        var offset = 0
        while offset < bytes.count {
            let count = bytes.withUnsafeBytes { sysWrite(fd, $0.baseAddress! + offset, bytes.count - offset) }
            if count < 0 && errno == EINTR {
                continue
            }
            if count <= 0 {
                break
            }
            offset += count
        }
    }

    static func close(_ handle: Int) {
        guard let one = find(handle) else {
            return
        }
        one.lock.lock()
        let fd = one.stdin
        one.stdin = -1
        one.lock.unlock()
        if fd >= 0 {
            sysClose(fd)
        }
    }

    // the signal `number` (2 INT, 15 TERM, 9 KILL...), to the whole group when the child leads one. A child already
    // ended is left as it is
    static func sendSignal(_ handle: Int, _ number: Int) {
        guard let one = find(handle) else {
            return
        }
        one.lock.lock()
        poll(one)
        if one.started && one.exitedAt == nil {
            send(one.pid, one.group, Int32(number))
        }
        one.lock.unlock()
    }

    static func wait(_ handle: Int) async -> Int {
        guard let one = find(handle) else {
            return -1
        }
        while true {
            one.lock.lock()
            if !one.started {
                one.lock.unlock()
                return -1
            }
            poll(one)
            if over(one) {
                let fd = one.stdin
                one.stdin = -1
                let code = one.fired ? -2 : one.code
                one.lock.unlock()
                if fd >= 0 {
                    sysClose(fd)
                }
                return code
            }
            one.lock.unlock()
            await pause(5)
        }
    }

    static func signal(_ handle: Int) -> Int {
        guard let one = find(handle) else {
            return 0
        }
        one.lock.lock()
        defer { one.lock.unlock() }
        return one.fired ? 0 : one.signal
    }

    // whether the child has exited, never waiting: one poll, which reaps it when it has. One that never started has
    // ended
    static func ended(_ handle: Int) -> Bool {
        guard let one = find(handle) else {
            return true
        }
        one.lock.lock()
        defer { one.lock.unlock() }
        if !one.started {
            return true
        }
        poll(one)
        return one.exitedAt != nil
    }

    // the code of an exited child, 128 plus the signal's number for a signal death, -1 for one that never started
    static func code(_ handle: Int) -> Int {
        guard let one = find(handle) else {
            return -1
        }
        one.lock.lock()
        defer { one.lock.unlock() }
        return one.code
    }

    // the signal that ended the child, 0 for none, a limit's TERM or KILL included
    static func endedSignal(_ handle: Int) -> Int {
        guard let one = find(handle) else {
            return 0
        }
        one.lock.lock()
        defer { one.lock.unlock() }
        return one.signal
    }
}
