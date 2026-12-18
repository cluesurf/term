import Foundation

// Crash-safe atomic file write primitives over Swift POSIX open/write/fsync/rename/unlink.
enum systemAtomic {
    static func writeAndSyncFile(_ path: String, _ payload: Data) -> String {
        let descriptor = open(path, O_WRONLY | O_CREAT | O_EXCL, S_IRUSR | S_IWUSR)
        if descriptor < 0 {
            return String(cString: strerror(errno))
        }
        defer { close(descriptor) }
        let ok = payload.withUnsafeBytes { (buffer: UnsafeRawBufferPointer) -> Bool in
            guard let base = buffer.baseAddress else { return true }
            var offset = 0
            while offset < buffer.count {
                let written = write(descriptor, base.advanced(by: offset), buffer.count - offset)
                if written <= 0 { return false }
                offset += written
            }
            return true
        }
        if !ok {
            return String(cString: strerror(errno))
        }
        if fsync(descriptor) != 0 {
            return String(cString: strerror(errno))
        }
        return ""
    }

    static func readFileBytes(_ path: String) -> Data {
        return FileManager.default.contents(atPath: path) ?? Data()
    }

    static func pathExists(_ path: String) -> Bool {
        return FileManager.default.fileExists(atPath: path)
    }

    static func renamePath(_ sourcePath: String, _ targetPath: String) -> String {
        if rename(sourcePath, targetPath) == 0 {
            return ""
        }
        return String(cString: strerror(errno))
    }

    static func fsyncDirectory(_ directoryPath: String) -> Bool {
        let descriptor = open(directoryPath, O_RDONLY)
        if descriptor < 0 {
            return false
        }
        defer { close(descriptor) }
        return fsync(descriptor) == 0
    }

    static func unlinkQuiet(_ path: String) {
        _ = unlink(path)
    }
}
