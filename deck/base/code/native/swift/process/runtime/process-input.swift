// Swift standard input as bytes read on a detached thread while held on the
// program loop (`termLoop.hold` / `termLoop.release`). Retries on `EINTR` and
// returns empty `Data` on EOF or error. Reached only through
// `@fate/base/process/input`.
import Foundation
#if canImport(Glibc)
import Glibc
#else
import Darwin
#endif

enum processInput {
    static func readChunk() async -> Data {
        let held = termLoop.hold()
        let readBytes = await withCheckedContinuation { (waiting: CheckedContinuation<Data, Never>) in
            Thread.detachNewThread {
                var bytes = [UInt8](repeating: 0, count: 65536)
                var count = 0
                repeat {
                    count = read(0, &bytes, 65536)
                } while count < 0 && errno == EINTR
                let result = count > 0 ? Data(bytes[0..<count]) : Data()
                waiting.resume(returning: result)
            }
        }
        termLoop.release(held)
        return readBytes
    }
}
