// Asynchronous filesystem runtime for the swift target: Foundation's FileManager and POSIX calls, each HANDED BACK
// (note/project/term/decision/001-native-work-hands-back-to-the-loop.md). `handBack` runs the blocking call on the
// runtime's pool of 4 worker threads and resumes the waiting task with its answer, so a read that blocks (a FIFO, a
// slow disk) stalls no other job. No swift-nio: a program that reads a file builds with plain `swiftc`, and
// NIOFileSystem was a blocking pool too (it runs its syscalls on NIOThreadPool).
//
// TOTAL, LIKE THE REST OF THE NATIVE SURFACE, BUT FOR `fileWrite`: a failure reads as the empty / false / zero answer,
// and `fileWrite` answers its refusal instead, as a list of text (refusal.swift: the code name, empty when carried
// out, the step and the host text), which the binding raises as `failure` worded in Term (term/compiler decision 021
// point 4a). A handle open is the other exception: a missing file there cannot be papered over.
//
// `handBack` is the swift runtime's one hand-back: the stat and walk shims call it too, and their modules dock this
// one so it is in the program. Reached only through the public file API. See
// note/project/term/stdlib/native-async-file-and-server.md.
import Foundation

enum aio {
  // the runtime pool: 4 workers, libuv's default, so the pool is the same size on every backend. An
  // OperationQueue starts no thread until the first operation is added
  private static let pool: OperationQueue = {
    let queue = OperationQueue()
    queue.name = "term.hand-back"
    queue.maxConcurrentOperationCount = 4
    return queue
  }()

  // a blocking call run on the pool, its answer handed back to the task waiting on it. The work is pending on the
  // program's loop (runtime/loop.swift) until the task runs again
  static func handBack<T>(_ work: @escaping () -> T) async -> T {
    let held = termLoop.hold()
    let answer = await withCheckedContinuation { (waiting: CheckedContinuation<T, Never>) in
      pool.addOperation { waiting.resume(returning: work()) }
    }
    termLoop.release(held)
    return answer
  }

  // An open file: its descriptor, cursor, append mode, streaming UTF-8 tail, and last OS refusal guarded by NSLock.
  // `descriptor` is cleared to -1 before closing so double-close can never close an unrelated reused OS fd.
  final class Handle: @unchecked Sendable {
    let lock = NSLock()
    var descriptor: Int32
    var at: Int64
    let append: Bool
    var tail: [UInt8] = []
    var refusal: [String]
    init(descriptor: Int32, at: Int64, append: Bool, refusal: [String]) {
      self.descriptor = descriptor
      self.at = at
      self.append = append
      self.refusal = refusal
    }
  }

  // A read stream: the open file, where it is, and how much of the window is left (nil for "to the end").
  // `tail` holds the bytes of a character a chunk boundary split, until the next chunk completes it (decision 067
  // section 3, term-self-host-001-0380)
  final class Reader: @unchecked Sendable {
    let lock = NSLock()
    var descriptor: Int32
    var at: Int64
    var left: Int64?
    var tail: [UInt8] = []
    init(descriptor: Int32, at: Int64, left: Int64?) {
      self.descriptor = descriptor
      self.at = at
      self.left = left
    }
  }

  final class Writer: @unchecked Sendable {
    let lock = NSLock()
    var descriptor: Int32
    var at: Int64
    init(descriptor: Int32, at: Int64) {
      self.descriptor = descriptor
      self.at = at
    }
  }

  // ---- whole file ----

  // the refusal first (refusal.swift), then the text. open(2) is the `open` step and the reads the `read` step, as
  // node's readFile names them: a folder opens and its read is refused. errno is read before the descriptor is closed
  static func fileRead(_ path: String) async -> [String] {
    await handBack { readWholeText(path) }
  }

  private static func readWholeText(_ path: String) -> [String] {
    let descriptor = Foundation.open(path, O_RDONLY)
    guard descriptor >= 0 else { return refused(errno, "open") }
    defer { Foundation.close(descriptor) }

    var out: [UInt8] = []
    var chunk = [UInt8](repeating: 0, count: 65536)

    while true {
      let count = chunk.withUnsafeMutableBytes { Foundation.read(descriptor, $0.baseAddress, 65536) }
      if count < 0 { return refused(errno, "read") }
      if count == 0 { break }
      out.append(contentsOf: chunk[0..<count])
    }

    return carried() + [String(decoding: out, as: UTF8.self)]
  }

  static func fileReadBytes(_ path: String) async -> Data {
    await handBack { Data(readWhole(path)) }
  }

  // every byte up to the end, read until `read` answers 0, so a pipe or a FIFO is read to its writer's close rather
  // than to the size `stat` gave when it was opened
  private static func readWhole(_ path: String) -> [UInt8] {
    let descriptor = Foundation.open(path, O_RDONLY)
    guard descriptor >= 0 else { return [] }
    defer { Foundation.close(descriptor) }

    var out: [UInt8] = []
    var chunk = [UInt8](repeating: 0, count: 65536)

    while true {
      let count = chunk.withUnsafeMutableBytes { Foundation.read(descriptor, $0.baseAddress, 65536) }
      if count <= 0 { break }
      out.append(contentsOf: chunk[0..<count])
    }

    return out
  }

  // runtime-include: refusal.swift

  static func fileWrite(_ path: String, _ data: String) async -> [String] {
    await handBack { writeWhole(path, Array(data.utf8)) }
  }

  // the file made or cut, then every byte written, as node's writeFile: open(2) is the `open` step, the writes the
  // `write` step. errno is read before the descriptor is closed
  private static func writeWhole(_ path: String, _ bytes: [UInt8]) -> [String] {
    let descriptor = Foundation.open(path, O_WRONLY | O_CREAT | O_TRUNC, 0o644)
    guard descriptor >= 0 else { return refused(errno, "open") }
    defer { Foundation.close(descriptor) }

    var done = 0
    while done < bytes.count {
      let count = bytes[done...].withUnsafeBytes { chunk -> Int in
        Foundation.write(descriptor, chunk.baseAddress, chunk.count)
      }
      if count < 0 { return refused(errno, "write") }
      if count == 0 { break }
      done += count
    }

    return carried()
  }

  static func fileWriteBytes(_ path: String, _ data: Data) async {
    await handBack { writeBytes(path, Array(data), append: false) }
  }

  static func fileAppend(_ path: String, _ data: String) async {
    await handBack { writeBytes(path, Array(data.utf8), append: true) }
  }

  // the whole of `bytes` written through one descriptor, replacing the file or added at its end
  private static func writeBytes(_ path: String, _ bytes: [UInt8], append: Bool) {
    let flags = O_WRONLY | O_CREAT | (append ? O_APPEND : O_TRUNC)
    let descriptor = Foundation.open(path, flags, 0o644)
    guard descriptor >= 0 else { return }
    defer { Foundation.close(descriptor) }
    _ = writeAll(descriptor, bytes, at: nil)
  }

  // every byte written, at `at` (pwrite) or at the descriptor's own offset; the count written
  private static func writeAll(_ descriptor: Int32, _ bytes: [UInt8], at: Int64?) -> Int {
    var done = 0
    while done < bytes.count {
      let count = bytes[done...].withUnsafeBytes { chunk -> Int in
        if let at {
          return Foundation.pwrite(descriptor, chunk.baseAddress, chunk.count, off_t(at + Int64(done)))
        }
        return Foundation.write(descriptor, chunk.baseAddress, chunk.count)
      }
      if count <= 0 { break }
      done += count
    }
    return done
  }

  // up to `size` bytes at `at`; the bytes read, fewer at the end of the file
  private static func readAt(_ descriptor: Int32, _ size: Int, at: Int64) -> [UInt8] {
    guard size > 0 else { return [] }
    var buffer = [UInt8](repeating: 0, count: size)
    let count = buffer.withUnsafeMutableBytes { chunk in
      Foundation.pread(descriptor, chunk.baseAddress, size, off_t(at))
    }
    return count > 0 ? Array(buffer[0..<count]) : []
  }

  static func fileCopy(_ from: String, _ to: String, _ deep: Bool) async {
    // FileManager's copyItem is already recursive for a directory, so `deep` only decides whether a directory is
    // allowed through at all: without it this is the single-file copy node's copyFile means.
    await handBack {
      var directory: ObjCBool = false
      guard FileManager.default.fileExists(atPath: from, isDirectory: &directory) else { return }
      if directory.boolValue && !deep { return }
      try? FileManager.default.copyItem(atPath: from, toPath: to)
    }
  }

  static func fileMove(_ from: String, _ to: String) async {
    await handBack { try? FileManager.default.moveItem(atPath: from, toPath: to) }
  }

  // `deep` removes a directory tree. Without it a directory is still removed when empty, so `remove` means the
  // same thing on a file and on a directory, the way node's `rm` does.
  static func fileRemove(_ path: String, _ deep: Bool) async {
    await handBack {
      if deep {
        try? FileManager.default.removeItem(atPath: path)
      } else {
        _ = Foundation.remove(path)
      }
    }
  }

  // an empty `kind` asks only whether the path exists; "file", "directory" and "link" ask what it is
  static func fileTest(_ path: String, _ kind: String) async -> Bool {
    await handBack {
      var info = Foundation.stat()

      if kind == "link" {
        guard Foundation.fstatat(AT_FDCWD, path, &info, AT_SYMLINK_NOFOLLOW) == 0 else { return false }
        return (info.st_mode & S_IFMT) == S_IFLNK
      }

      guard Foundation.fstatat(AT_FDCWD, path, &info, 0) == 0 else { return false }

      switch kind {
      case "": return true
      case "file": return (info.st_mode & S_IFMT) == S_IFREG
      case "directory": return (info.st_mode & S_IFMT) == S_IFDIR
      default: return true
      }
    }
  }

  // ---- link ----

  static func linkMake(_ from: String, _ to: String, _ hard: Bool) async {
    await handBack {
      if hard {
        _ = Foundation.link(from, to)
      } else {
        _ = Foundation.symlink(from, to)
      }
    }
  }

  static func linkRead(_ path: String) async -> String {
    await handBack { (try? FileManager.default.destinationOfSymbolicLink(atPath: path)) ?? "" }
  }

  // ---- permission and owner ----

  static func permissionRead(_ path: String) async -> Int {
    await handBack {
      var info = Foundation.stat()
      guard Foundation.fstatat(AT_FDCWD, path, &info, 0) == 0 else { return 0 }
      return Int(info.st_mode & 0o7777)
    }
  }

  static func permissionWrite(_ path: String, _ mode: Int) async {
    await handBack { _ = Foundation.chmod(path, mode_t(mode)) }
  }

  static func ownerUser(_ path: String) async -> Int {
    await handBack {
      var info = Foundation.stat()
      guard Foundation.fstatat(AT_FDCWD, path, &info, 0) == 0 else { return 0 }
      return Int(info.st_uid)
    }
  }

  static func ownerGroup(_ path: String) async -> Int {
    await handBack {
      var info = Foundation.stat()
      guard Foundation.fstatat(AT_FDCWD, path, &info, 0) == 0 else { return 0 }
      return Int(info.st_gid)
    }
  }

  static func ownerWrite(_ path: String, _ user: Int, _ group: Int) async {
    await handBack { _ = Foundation.chown(path, uid_t(user), gid_t(group)) }
  }

  // ---- temporary ----

  // A unique name under the system temporary directory. The name is a uuid, so there is no retry loop and no
  // mkdtemp template: a collision cannot happen.
  static func temporaryMake(_ kind: String, _ prefix: String, _ suffix: String) async -> String {
    let name = "\(prefix)\(UUID().uuidString.lowercased())\(suffix)"
    let at = (NSTemporaryDirectory() as NSString).appendingPathComponent(name)

    return await handBack {
      if kind == "directory" {
        try? FileManager.default.createDirectory(atPath: at, withIntermediateDirectories: true)
      } else {
        writeBytes(at, [], append: false)
      }

      return at
    }
  }

  // ---- handle ----

  private static func closedRefusal(_ step: String) -> [String] {
    ["EBADF", step, "file handle is closed"]
  }

  private static func invalidOpenRefusal(_ message: String) -> [String] {
    ["EINVAL", "open", message]
  }

  static func handleOpen(
    _ path: String,
    _ read: Bool,
    _ write: Bool,
    _ create: Bool,
    _ append: Bool,
    _ clear: Bool
  ) async -> Handle {
    await handBack {
      if !read && !write {
        return Handle(descriptor: -1, at: 0, append: false, refusal: invalidOpenRefusal("read or write must be true"))
      }
      if !write && (create || clear || append) {
        return Handle(descriptor: -1, at: 0, append: false, refusal: invalidOpenRefusal("write must be true when create, clear, or append is true"))
      }
      if append && clear {
        return Handle(descriptor: -1, at: 0, append: false, refusal: invalidOpenRefusal("append and clear cannot both be true"))
      }

      var flags: Int32 = (read && write) ? O_RDWR : (write ? O_WRONLY : O_RDONLY)
      if create { flags |= O_CREAT }
      if clear { flags |= O_TRUNC }
      if append { flags |= O_APPEND }

      let descriptor = Foundation.open(path, flags, 0o644)
      if descriptor < 0 {
        return Handle(descriptor: -1, at: 0, append: append, refusal: refused(errno, "open"))
      }

      // appending starts at the end, everything else at the start
      var start: Int64 = 0
      if append {
        let end = Foundation.lseek(descriptor, 0, SEEK_END)
        start = end >= 0 ? Int64(end) : 0
      }

      return Handle(descriptor: descriptor, at: start, append: append, refusal: carried())
    }
  }

  static func handleRefusal(_ file: Handle) -> [String] {
    file.lock.lock()
    let current = file.refusal
    file.lock.unlock()
    return current
  }

  // Idempotent close: clears descriptor to -1 under lock before calling Foundation.close so a second close can never
  // close an unrelated reused OS file descriptor.
  static func handleClose(_ file: Handle) async {
    await handBack {
      file.lock.lock()
      file.refusal = carried()
      file.tail = []
      let fd = file.descriptor
      file.descriptor = -1
      file.lock.unlock()

      if fd >= 0 {
        if Foundation.close(fd) < 0 {
          let err = errno
          file.lock.lock()
          file.refusal = refused(err, "close")
          file.lock.unlock()
        }
      }
    }
  }

  static func handleRead(_ file: Handle, _ size: Int) async -> String {
    await handBack {
      file.lock.lock()
      defer { file.lock.unlock() }
      file.refusal = carried()

      let fd = file.descriptor
      guard fd >= 0 else {
        file.refusal = closedRefusal("read")
        return ""
      }

      guard size > 0 else { return "" }

      while true {
        var buffer = [UInt8](repeating: 0, count: size)
        let count = buffer.withUnsafeMutableBytes { chunk in
          Foundation.pread(fd, chunk.baseAddress, size, off_t(file.at))
        }
        if count < 0 {
          file.refusal = refused(errno, "read")
          return ""
        }
        if count == 0 {
          let rest = file.tail
          file.tail = []
          return String(decoding: rest, as: UTF8.self)
        }
        file.at += Int64(count)
        let bytes = file.tail + Array(buffer[0..<count])
        let keep = bytes.count - incompleteTail(bytes)
        file.tail = Array(bytes[keep...])
        if keep > 0 {
          return String(decoding: bytes[..<keep], as: UTF8.self)
        }
      }
    }
  }

  static func handleReadBytes(_ file: Handle, _ size: Int) async -> Data {
    await handBack {
      file.lock.lock()
      defer { file.lock.unlock() }
      file.refusal = carried()

      let fd = file.descriptor
      guard fd >= 0 else {
        file.refusal = closedRefusal("read")
        return Data()
      }

      guard size > 0 else { return Data() }

      var buffer = [UInt8](repeating: 0, count: size)
      let count = buffer.withUnsafeMutableBytes { chunk in
        Foundation.pread(fd, chunk.baseAddress, size, off_t(file.at))
      }
      if count < 0 {
        file.refusal = refused(errno, "read")
        return Data()
      }
      if count == 0 {
        return Data()
      }
      file.at += Int64(count)
      return Data(buffer[0..<count])
    }
  }

  static func handleWrite(_ file: Handle, _ data: String) async -> Int {
    await handBack {
      file.lock.lock()
      defer { file.lock.unlock() }
      file.refusal = carried()

      let fd = file.descriptor
      guard fd >= 0 else {
        file.refusal = closedRefusal("write")
        return 0
      }

      let bytes = Array(data.utf8)
      var done = 0
      while done < bytes.count {
        let count = bytes[done...].withUnsafeBytes { chunk -> Int in
          if file.append {
            return Foundation.write(fd, chunk.baseAddress, chunk.count)
          }
          return Foundation.pwrite(fd, chunk.baseAddress, chunk.count, off_t(file.at + Int64(done)))
        }
        if count < 0 {
          file.refusal = refused(errno, "write")
          return 0
        }
        if count == 0 {
          file.refusal = ["EIO", "write", "short write"]
          return 0
        }
        done += count
      }

      if file.append {
        var info = Foundation.stat()
        if Foundation.fstat(fd, &info) == 0 {
          file.at = Int64(info.st_size)
        } else {
          file.at += Int64(done)
        }
      } else {
        file.at += Int64(done)
      }
      return done
    }
  }

  // `frame` is "start" (absolute), "relative" (from the cursor) or "end" (back from the end)
  static func handleSeek(_ file: Handle, _ offset: Int, _ frame: String) async {
    await handBack {
      file.lock.lock()
      defer { file.lock.unlock() }
      file.refusal = carried()

      let fd = file.descriptor
      guard fd >= 0 else {
        file.refusal = closedRefusal("seek")
        return
      }

      switch frame {
      case "relative":
        file.at = max(0, file.at + Int64(offset))
      case "end":
        var info = Foundation.stat()
        guard Foundation.fstat(fd, &info) == 0 else {
          file.refusal = refused(errno, "seek")
          return
        }
        file.at = max(0, Int64(info.st_size) - Int64(offset))
      default:
        file.at = Int64(max(0, offset))
      }
      file.tail = []
    }
  }

  static func handleFlush(_ file: Handle) async {
    await handBack {
      file.lock.lock()
      defer { file.lock.unlock() }
      file.refusal = carried()

      let fd = file.descriptor
      guard fd >= 0 else {
        file.refusal = closedRefusal("flush")
        return
      }

      if Foundation.fsync(fd) < 0 {
        file.refusal = refused(errno, "flush")
      }
    }
  }

  static func handleClear(_ file: Handle, _ size: Int) async {
    await handBack {
      file.lock.lock()
      defer { file.lock.unlock() }
      file.refusal = carried()

      let fd = file.descriptor
      guard fd >= 0 else {
        file.refusal = closedRefusal("clear")
        return
      }

      let kept = max(0, size)
      if Foundation.ftruncate(fd, off_t(kept)) < 0 {
        file.refusal = refused(errno, "clear")
        return
      }
      file.at = min(file.at, Int64(kept))
      file.tail = []
    }
  }

  // ---- streams ----

  static func readerOpen(_ path: String, _ start: Int, _ size: Int) async -> Reader {
    await handBack {
      let descriptor = Foundation.open(path, O_RDONLY)
      return Reader(descriptor: descriptor, at: Int64(max(0, start)), left: size > 0 ? Int64(size) : nil)
    }
  }

  // how many trailing bytes begin a valid UTF-8 character the bytes do not complete: 0 to 3
  private static func incompleteTail(_ bytes: [UInt8]) -> Int {
    var back = 1
    while back <= min(bytes.count, 3) {
      let byte = bytes[bytes.count - back]
      if byte & 0xC0 != 0x80 {
        let need: Int
        if byte >= 0xF0 && byte <= 0xF4 {
          need = 4
        } else if byte >= 0xE0 && byte <= 0xEF {
          need = 3
        } else if byte >= 0xC2 && byte <= 0xDF {
          need = 2
        } else {
          need = 1
        }
        return need > back ? back : 0
      }
      back += 1
    }
    return 0
  }

  // the next chunk, or the empty text at the end of the stream (or of the window). A chunk ends before an incomplete
  // character, held in `tail` for the next one; at the end the held bytes are flushed (as U+FFFD, being incomplete).
  // A chunk that decoded to nothing while bytes were read reads on, so the empty text only ever means the end
  static func readerNext(_ stream: Reader) async -> String {
    await handBack {
      stream.lock.lock()
      defer { stream.lock.unlock() }
      guard stream.descriptor >= 0 else { return "" }

      while true {
        var want: Int64 = 65536
        if let left = stream.left {
          want = max(0, min(left, 65536))
        }

        let read = readAt(stream.descriptor, Int(want), at: stream.at)

        if read.isEmpty {
          let rest = stream.tail
          stream.tail = []
          return String(decoding: rest, as: UTF8.self)
        }

        stream.at += Int64(read.count)

        if let left = stream.left {
          stream.left = left - Int64(read.count)
        }

        let bytes = stream.tail + read
        let keep = bytes.count - incompleteTail(bytes)
        stream.tail = Array(bytes[keep...])

        if keep > 0 {
          return String(decoding: bytes[..<keep], as: UTF8.self)
        }
      }
    }
  }

  static func readerNextBytes(_ stream: Reader) async -> Data {
    await handBack {
      stream.lock.lock()
      defer { stream.lock.unlock() }
      guard stream.descriptor >= 0 else { return Data() }

      var want: Int64 = 65536
      if let left = stream.left {
        want = max(0, min(left, 65536))
      }
      let read = readAt(stream.descriptor, Int(want), at: stream.at)
      if read.isEmpty {
        return Data()
      }
      stream.at += Int64(read.count)
      if let left = stream.left {
        stream.left = left - Int64(read.count)
      }
      return Data(read)
    }
  }

  static func readerClose(_ stream: Reader) async {
    await handBack {
      stream.lock.lock()
      let fd = stream.descriptor
      stream.descriptor = -1
      stream.tail = []
      stream.lock.unlock()
      if fd >= 0 {
        _ = Foundation.close(fd)
      }
    }
  }

  static func writerOpen(_ path: String, _ append: Bool) async -> Writer {
    await handBack {
      let descriptor = Foundation.open(path, O_WRONLY | O_CREAT | (append ? 0 : O_TRUNC), 0o644)
      let start: Int64 = (descriptor >= 0 && append) ? Int64(max(0, Foundation.lseek(descriptor, 0, SEEK_END))) : 0

      return Writer(descriptor: descriptor, at: start)
    }
  }

  static func writerPush(_ stream: Writer, _ data: String) async {
    await handBack {
      stream.lock.lock()
      defer { stream.lock.unlock() }
      guard stream.descriptor >= 0 else { return }
      let bytes = Array(data.utf8)
      let count = writeAll(stream.descriptor, bytes, at: stream.at)
      stream.at += Int64(count)
    }
  }

  static func writerClose(_ stream: Writer) async {
    await handBack {
      stream.lock.lock()
      let fd = stream.descriptor
      stream.descriptor = -1
      stream.lock.unlock()
      if fd >= 0 {
        _ = Foundation.close(fd)
      }
    }
  }
}
