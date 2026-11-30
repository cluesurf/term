// The copy of one file's bytes of @term/base/file/copy for the swift target, over the C library, never awaiting. It
// answers a list of text, the refusal (refusal.swift: the code name of its errno, empty when carried out, the step and
// the host text), which the public module raises as `failure` worded in Term (term/compiler decision 021 points 2, 4
// and 1b).
//
// The steps are libuv's uv_fs_copyfile, which node's copyFileSync runs: the source opened (links followed) and its
// fstat read, a target that is the source itself (same device and inode, by an fstat of the target opened for
// reading) left as it is, the target opened for
// writing, made with the source's mode and cut to nothing, the bytes copied by read and write, and the source's mode
// set on it by fchmod. Every refusal is the one step node names, `copyfile`.
//
// The C calls are spelled through `Darwin` / `Glibc`: the emitted program may hold a task called `read`, `write`,
// `open` or `close`, which would shadow the C function of that name in this file. errno is read before any other call.
//
// Reached only through the public file/copy API.
import Foundation
#if canImport(Darwin)
import Darwin
#else
import Glibc
#endif

enum byteCopy {
  // runtime-include: refusal.swift

  // the C library's stat record, named through its module as every call here is
  #if canImport(Darwin)
  private typealias FileStat = Darwin.stat
  #else
  private typealias FileStat = Glibc.stat
  #endif

  private static func openPath(_ path: String, _ flags: Int32, _ mode: mode_t) -> Int32 {
    #if canImport(Darwin)
    return Darwin.open(path, flags, mode)
    #else
    return Glibc.open(path, flags, mode)
    #endif
  }

  private static func closeOne(_ descriptor: Int32) {
    #if canImport(Darwin)
    _ = Darwin.close(descriptor)
    #else
    _ = Glibc.close(descriptor)
    #endif
  }

  private static func readSome(_ descriptor: Int32, _ into: UnsafeMutableRawPointer, _ count: Int) -> Int {
    #if canImport(Darwin)
    return Darwin.read(descriptor, into, count)
    #else
    return Glibc.read(descriptor, into, count)
    #endif
  }

  private static func writeSome(_ descriptor: Int32, _ from: UnsafeRawPointer, _ count: Int) -> Int {
    #if canImport(Darwin)
    return Darwin.write(descriptor, from, count)
    #else
    return Glibc.write(descriptor, from, count)
    #endif
  }

  private static func statOf(_ descriptor: Int32, _ into: inout FileStat) -> Int32 {
    #if canImport(Darwin)
    return Darwin.fstat(descriptor, &into)
    #else
    return Glibc.fstat(descriptor, &into)
    #endif
  }

  // whether `path` is the file `found` describes (same device and inode), read by an fstat of the path opened for
  // reading, links followed as stat(2) follows them: a bare `stat(path, &into)` call reads as the record's own
  // initializer in Swift, so the path's own stat is never named. A path that does not open is not the source
  private static func isSameFile(_ path: String, _ found: FileStat) -> Bool {
    let probe = openPath(path, O_RDONLY, 0)
    guard probe >= 0 else { return false }
    defer { closeOne(probe) }
    var there = FileStat()
    guard statOf(probe, &there) == 0 else { return false }
    return there.st_dev == found.st_dev && there.st_ino == found.st_ino
  }

  private static func modeOn(_ descriptor: Int32, _ mode: mode_t) -> Int32 {
    #if canImport(Darwin)
    return Darwin.fchmod(descriptor, mode)
    #else
    return Glibc.fchmod(descriptor, mode)
    #endif
  }

  static func copyFileBytes(_ from: String, _ to: String) -> [String] {
    let source = openPath(from, O_RDONLY, 0)
    guard source >= 0 else { return refused(errno, "copyfile") }
    defer { closeOne(source) }

    var found = FileStat()
    guard statOf(source, &found) == 0 else { return refused(errno, "copyfile") }

    if isSameFile(to, found) {
      return carried()
    }

    let mode = found.st_mode & 0o7777
    let target = openPath(to, O_WRONLY | O_CREAT | O_TRUNC, mode)
    guard target >= 0 else { return refused(errno, "copyfile") }
    defer { closeOne(target) }

    var chunk = [UInt8](repeating: 0, count: 65536)
    while true {
      let got = chunk.withUnsafeMutableBytes { buffer in readSome(source, buffer.baseAddress!, buffer.count) }
      if got < 0 { return refused(errno, "copyfile") }
      if got == 0 { break }
      var at = 0
      while at < got {
        let wrote = chunk.withUnsafeBytes { buffer in writeSome(target, buffer.baseAddress! + at, got - at) }
        if wrote < 0 { return refused(errno, "copyfile") }
        at += wrote
      }
    }

    guard modeOn(target, mode) == 0 else { return refused(errno, "copyfile") }
    return carried()
  }
}
