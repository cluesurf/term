// Whether another process is there (@term/base process/probe, item 1780): kill(2) with signal 0 of the C library,
// spelled through `Darwin` / `Glibc` so no name of the emitted program can stand in for it. A refusal with EPERM is a
// process this one may not signal, which is there. Reached only through the public process/probe API, which hands
// only an id from 1 to the Int32 range.
import Foundation
#if canImport(Darwin)
import Darwin
#else
import Glibc
#endif

enum processProbe {
    static func alive(_ id: Int) -> Bool {
        #if canImport(Darwin)
        let answer = Darwin.kill(pid_t(id), 0)
        #else
        let answer = Glibc.kill(pid_t(id), 0)
        #endif
        return answer == 0 || errno == EPERM
    }
}
