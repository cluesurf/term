// minimal-shim-ok: irreducible POSIX open(O_NOFOLLOW) and Foundation blocking file syscall wrappers
// Whole-path file calls for the swift target that never await, over Foundation and the C library (NIOFileSystem,
// which the asynchronous side uses, is async only). `statPath` builds the emitted `StatRaw` record directly (the shim
// is prepended to the module that declares it, so the type is in scope), one call. `changed` is seconds times 1000
// plus nanoseconds over 1e6 in a Double, the arithmetic node's `mtimeMs` is.
//
// `readPath` and `listPath` answer a list of text, the refusal first (refusal.swift: the code name, empty when carried
// out, the step and the host text), then the text, or each entry's name and kind. The public module raises the refusal
// as `failure` worded in Term (term/compiler decision 021 points 2 and 4). Every other call here stays total.
//
// The C calls are spelled through `Darwin` / `Glibc` and named `lstat` and `realpath`, never `stat`: the emitted
// public module has a task called `stat`, which would shadow the C function of that name in this file.
//
// Reached only through the public file/blocking API, which has already ruled out a missing path.
import Foundation
#if canImport(Darwin)
import Darwin
#else
import Glibc
#endif

enum blocking {
  // runtime-include: refusal.swift

  // open(2) is the `open` step and the reads the `read` step, as node's readFileSync names them: a folder opens and
  // its read is refused. errno is read before the descriptor is closed
  static func readPath(_ path: String) -> [String] {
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

  // a refusal or a carried out read, as the record the public module reads: the code name, step and host text, then
  // the bytes
  private static func bytesRaw(_ refusal: [String], _ body: [UInt8]) -> BytesRaw {
    BytesRaw(refusal: refusal[0], step: refusal[1], note: refusal[2], body: Data(body))
  }

  // a descriptor read to its end in 64 KiB reads, the `read` step: the bytes, or the errno of the read refused
  private static func readToEnd(_ descriptor: Int32) -> ([UInt8], Int32) {
    var out: [UInt8] = []
    var chunk = [UInt8](repeating: 0, count: 65536)

    while true {
      let count = chunk.withUnsafeMutableBytes { Foundation.read(descriptor, $0.baseAddress, 65536) }
      if count < 0 {
        if errno == EINTR { continue }
        return ([], errno)
      }
      if count == 0 { break }
      out.append(contentsOf: chunk[0..<count])
    }

    return (out, 0)
  }

  // `readPath` with nothing decoded: the `open` step, then the `read` step. errno is read before the descriptor is
  // closed
  static func readBytesPath(_ path: String) -> BytesRaw {
    let descriptor = Foundation.open(path, O_RDONLY)
    guard descriptor >= 0 else { return bytesRaw(refused(errno, "open"), []) }
    defer { Foundation.close(descriptor) }

    let (out, number) = readToEnd(descriptor)
    if number != 0 { return bytesRaw(refused(number, "read"), []) }

    return bytesRaw(carried(), out)
  }

  // all of standard input to its end, the `read` step, as node's readFileSync(0) names it
  static func readInput() -> BytesRaw {
    let (out, number) = readToEnd(0)
    if number != 0 { return bytesRaw(refused(number, "read"), []) }

    return bytesRaw(carried(), out)
  }

  // a symbolic link is followed, so a link to nothing is not there
  static func existsPath(_ path: String) -> Bool {
    FileManager.default.fileExists(atPath: path)
  }

  // with every link followed, which is what `stat` describes: the link-free path, then `lstat` of that
  static func realPath(_ path: String) -> String {
    guard let resolved = realpath(path, nil) else { return path }
    defer { free(resolved) }

    return String(cString: resolved)
  }

  private static func entryKind(_ mode: mode_t) -> String {
    let type = mode & mode_t(S_IFMT)

    if type == mode_t(S_IFDIR) { return "directory" }
    if type == mode_t(S_IFLNK) { return "link" }
    if type == mode_t(S_IFREG) { return "file" }

    return "other"
  }

  static func statPath(_ path: String) -> StatRaw {
    #if canImport(Darwin)
    var info = Darwin.stat()
    #else
    var info = Glibc.stat()
    #endif

    guard lstat(realPath(path), &info) == 0 else {
      return StatRaw(kind: "other", size: 0, changed: 0.0, inode: 0.0)
    }

    #if canImport(Darwin)
    let seconds = info.st_mtimespec.tv_sec
    let nanoseconds = info.st_mtimespec.tv_nsec
    #else
    let seconds = info.st_mtim.tv_sec
    let nanoseconds = info.st_mtim.tv_nsec
    #endif

    return StatRaw(
      kind: entryKind(info.st_mode),
      size: Int(info.st_size),
      changed: Double(seconds) * 1000.0 + Double(nanoseconds) / 1e6,
      // node's `ino`: the 64-bit number rounded to the nearest double
      inode: Double(info.st_ino)
    )
  }

  // the platform's own order, no `.` or `..`, each kind the entry's own with links not followed. opendir(3) is the
  // `scandir` step node's readdirSync names: a folder it refuses is answered with its errno
  static func listPath(_ path: String) -> [String] {
    guard let folder = opendir(path) else { return refused(errno, "scandir") }
    closedir(folder)

    // a folder that changed between the two is refused with the errno FileManager's own opendir left
    guard let names = try? FileManager.default.contentsOfDirectory(atPath: path) else {
      return refused(errno, "scandir")
    }

    let base = path.hasSuffix("/") ? path : path + "/"
    var out: [String] = carried()

    for name in names {
      #if canImport(Darwin)
      var info = Darwin.stat()
      #else
      var info = Glibc.stat()
      #endif

      let kind = lstat(base + name, &info) == 0 ? entryKind(info.st_mode) : "other"
      out.append(name)
      out.append(kind)
    }

    return out
  }

  // the path's own kind, links not followed (lstat), or "" when not even a link is there
  static func kindPath(_ path: String) -> String {
    #if canImport(Darwin)
    var info = Darwin.stat()
    #else
    var info = Glibc.stat()
    #endif

    guard lstat(path, &info) == 0 else { return "" }

    return entryKind(info.st_mode)
  }

  // the C calls, spelled through their module so no task of the emitted program can shadow them: rename(2) replaces
  // a file or an empty folder at `to` as node's renameSync, rmdir(2) is never recursive, symlink(2) writes the target
  // as given
  static func renamePath(_ from: String, _ to: String) -> Bool {
    #if canImport(Darwin)
    return Darwin.rename(from, to) == 0
    #else
    return Glibc.rename(from, to) == 0
    #endif
  }

  static func removeFolderPath(_ path: String) -> Bool {
    #if canImport(Darwin)
    return Darwin.rmdir(path) == 0
    #else
    return Glibc.rmdir(path) == 0
    #endif
  }

  static func linkPath(_ target: String, _ at: String) -> Bool {
    #if canImport(Darwin)
    return Darwin.symlink(target, at) == 0
    #else
    return Glibc.symlink(target, at) == 0
    #endif
  }

  // the whole text as UTF-8, the file made or cut, as node's writeFileSync (not atomic: no temporary file beside it)
  static func writePath(_ path: String, _ body: String) -> Bool {
    do {
      try body.write(toFile: path, atomically: false, encoding: .utf8)
      return true
    } catch {
      return false
    }
  }

  // readlink(2): the target as written, never resolved, or "" when the path is no link (EINVAL) or not there. The
  // buffer grows until the target fits, since readlink cuts a longer one without saying so
  static func readLinkPath(_ path: String) -> String {
    var size = 1024

    while true {
      var buffer = [CChar](repeating: 0, count: size)
      #if canImport(Darwin)
      let count = Darwin.readlink(path, &buffer, size)
      #else
      let count = Glibc.readlink(path, &buffer, size)
      #endif
      if count < 0 { return "" }
      if count < size {
        let bytes = buffer[0..<count].map { UInt8(bitPattern: $0) }
        return String(decoding: bytes, as: UTF8.self)
      }
      size *= 2
    }
  }

  // Atomic O_NOFOLLOW read returning `[code, step, text, body]` without swallowing errors.
  static func readNoFollowPath(_ path: String) -> [String] {
    let descriptor = Foundation.open(path, O_RDONLY | O_NOFOLLOW)
    guard descriptor >= 0 else { return refused(errno, "open") }
    defer { Foundation.close(descriptor) }

    let (out, number) = readToEnd(descriptor)
    if number != 0 { return refused(number, "read") }

    return carried() + [String(decoding: out, as: UTF8.self)]
  }

  // Atomic O_NOFOLLOW write returning `[code, step, text]` without swallowing errors.
  static func writeNoFollowPath(_ path: String, _ body: String) -> [String] {
    let descriptor = Foundation.open(path, O_WRONLY | O_CREAT | O_TRUNC | O_NOFOLLOW, 0o644)
    guard descriptor >= 0 else { return refused(errno, "open") }
    defer { Foundation.close(descriptor) }

    let bytes = Array(body.utf8)
    var done = 0
    while done < bytes.count {
      let count = bytes[done...].withUnsafeBytes { chunk -> Int in
        Foundation.write(descriptor, chunk.baseAddress, chunk.count)
      }
      if count < 0 {
        if errno == EINTR { continue }
        return refused(errno, "write")
      }
      if count == 0 { return refused(EIO, "write") }
      done += count
    }

    return carried()
  }
}
