import Foundation
#if canImport(Glibc)
import Glibc
#else
import Darwin
#endif

// Swift advisory file lock runtime shim over POSIX `flock(2)` and Foundation
// file descriptors. Returns `fd + 1` as the handle id so `0` remains reserved
// for `busy` and `-1` for OS errors. Reached only through
// `@term/base/system/lock`.
enum systemLock {
    static func tryAcquireLock(
        _ path: String,
        _ exclusive: Bool,
        _ ownerMetadata: String
    ) -> Int {
        let descriptor = open(path, O_RDWR | O_CREAT, S_IRUSR | S_IWUSR)
        if descriptor < 0 {
            return -1
        }
        let operation = exclusive ? (LOCK_EX | LOCK_NB) : (LOCK_SH | LOCK_NB)
        if flock(descriptor, operation) != 0 {
            close(descriptor)
            return 0
        }
        if exclusive && !ownerMetadata.isEmpty {
            ftruncate(descriptor, 0)
            lseek(descriptor, 0, SEEK_SET)
            let bytes = Array(ownerMetadata.utf8)
            _ = bytes.withUnsafeBytes { buffer in
                guard let base = buffer.baseAddress else {
                    return 0
                }
                return write(descriptor, base, buffer.count)
            }
            fsync(descriptor)
        }
        return Int(descriptor) + 1
    }

    static func releaseLock(_ handleId: Int) -> Bool {
        if handleId <= 0 {
            return false
        }
        let descriptor = Int32(handleId - 1)
        _ = flock(descriptor, LOCK_UN)
        return close(descriptor) == 0
    }

    static func currentProcessId() -> Int {
        return Int(getpid())
    }

    static func isProcessAlive(_ processId: Int) -> Bool {
        let pid = pid_t(processId)
        if pid <= 0 {
            return false
        }
        let result = kill(pid, 0)
        return result == 0 || errno == EPERM
    }

    static func readLockMetadata(_ path: String) -> String {
        return (try? String(contentsOfFile: path, encoding: .utf8)) ?? ""
    }

    static func removeStaleLockFile(_ path: String) -> Bool {
        return unlink(path) == 0
    }
}
