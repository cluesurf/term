// The code a program ends with once it ends by itself (@term/base process/ending, item 1779): node's process.exitCode.
// The C library's exit runs every atexit handler, whoever called it, so the handler applies the kept code only when it
// runs on the main thread: the main's own end, once it has waited for the entry's thread and printed its answer. An
// exit the program calls, and the exit 1 of a raise nothing caught, run on the entry's own thread and keep their own
// code. The C library's buffers are flushed first, since `_exit` skips them. Spelled through `Darwin` / `Glibc` so no
// name of the emitted program can stand in for it. Reached only through the public process/ending API.
import Foundation
#if canImport(Darwin)
import Darwin
#else
import Glibc
#endif

enum endCode {
    // the code kept, -1 for none
    static var kept: Int32 = -1
    static var hooked = false

    static func keep(_ code: Int) {
        kept = Int32(code & 255)
        if hooked {
            return
        }
        hooked = true
        atexit {
            if endCode.kept < 0 || !Thread.isMainThread {
                return
            }
            // process/current's exit handlers, when any listen, run before the _exit below skips their atexit hook
            // (hooks run last first). Posted by name, so this file needs no other runtime shim beside it
            NotificationCenter.default.post(name: Notification.Name("term-process-ending"), object: nil)
            fflush(nil)
            _exit(endCode.kept)
        }
    }
}
