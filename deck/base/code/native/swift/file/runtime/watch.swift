// Filesystem watching for the swift target, over what each system already runs, not a polling loop and not a
// package: on darwin an FSEvents stream with file events for a directory, and a DispatchSource file-system-object
// source (kqueue) for a plain file; on Linux inotify, one watch per directory, read through a DispatchSource.
//
// The API is PULL, not callback: `watchOpen` starts the watch, `watchNext` awaits the next change, `watchClose`
// stops it. That is the one shape all four backends can hold (node's fs.watch async iterator, notify's channel,
// this, the JVM's WatchService), so the Term API above it is the same everywhere.
//
// The events are the ones rust's `notify` gives on the same system, in its order (term-self-host-001-1878): FSEvents
// and inotify name the file that changed, a deep watch sees the whole tree, and a watch that is not deep sees the
// directory and its own entries only. One batch of flags on a path is one event per flag, created, removed, renamed,
// modified, then the metadata ones, as notify splits them. The kinds are `create`, `remove`, `change` (a rename, a
// write, a metadata change) and `other`.
//
// Reached only through the public file/watch API.
import Dispatch
import Foundation
// FSEvents is macOS's alone: iOS can import CoreServices but has no FSEventStream, so every FSEvents line is gated to
// macOS, never to canImport(CoreServices), and an iOS build of a program that reaches this file typechecks
// (term-self-host-001-2112)
#if os(macOS)
  import CoreServices
#endif

enum watchFile {
  // the running watch: what it holds open (an FSEvents stream, a kqueue descriptor and its source, or an inotify
  // descriptor and its source), plus a queue of changes posted and nobody has taken yet, and whoever is waiting
  final class Watcher: @unchecked Sendable {
    let lock = NSLock()
    var descriptor: Int32 = -1
    var source: DispatchSourceProtocol?
    #if os(macOS)
      var stream: FSEventStreamRef?
    #endif
    // the queue every event of this watch is read on, one at a time, so they are posted in the order they came
    let queue = DispatchQueue(label: "term.watch")
    var ready: [WatchEvent] = []
    var waiting: CheckedContinuation<WatchEvent, Never>?
    var closed = false
    // what the host refused when the watch was opened (refusal.swift), the empty code name when it opened:
    // file/watch raises it (term-self-host-001-1519)
    var refusal: [String] = ["", "", ""]
    let path: String
    var deep = false
    // the watched path as the system names it (darwin reports the canonicalized system path), for the shallow filter
    var real = ""
    // inotify: each watch descriptor's directory
    var folders: [Int32: String] = [:]

    init(path: String) {
      self.path = path
    }

    // hand the change to whoever is waiting, or hold it until someone asks
    func post(_ event: WatchEvent) {
      lock.lock()

      // a change the source posts after `watchClose` is nobody's: the watch has ended
      if closed {
        lock.unlock()

        return
      }

      let waiter = waiting
      waiting = nil

      if waiter == nil {
        ready.append(event)
      }

      lock.unlock()
      waiter?.resume(returning: event)
    }

    // whether a watch that is not deep reports `at`: the watched path itself or one of its own entries
    func reaches(_ at: String) -> Bool {
      if deep || at == real || at == path {
        return true
      }

      let parent = (at as NSString).deletingLastPathComponent

      return parent == real || parent == path
    }
  }

  // runtime-include: refusal.swift

  // A path is refused where node's fs.watch refuses it: node opens the path to read first (libuv's open(2)), so a
  // missing path is ENOENT, one under a file ENOTDIR and one the run may not read EACCES, though FSEvents, O_EVTONLY
  // and inotify would watch the last. The read open is that same check, closed at once
  static func watchOpen(_ path: String, _ deep: Bool) async -> Watcher {
    let watcher = Watcher(path: path)
    watcher.deep = deep
    let reading = open(path, O_RDONLY)

    guard reading >= 0 else {
      watcher.refusal = refused(errno, "watch")
      watcher.closed = true

      return watcher
    }

    close(reading)

    if let real = realpath(path, nil) {
      watcher.real = String(cString: real)
      free(real)
    } else {
      watcher.real = path
    }

    #if os(Linux)
      openInotify(watcher)
    #else
      var facts = stat()

      if stat(path, &facts) == 0 && (facts.st_mode & S_IFMT) == S_IFDIR {
        #if os(macOS)
          openStream(watcher)
        #else
          // iOS, tvOS, watchOS: no FSEvents, so a directory is refused by name rather than watched with other events
          fail(watcher, "a directory watch needs FSEvents, which only macOS has: \(path)")
        #endif
      } else {
        openSource(watcher)
      }
    #endif

    return watcher
  }

  // a refusal the watch call itself raised, by name, when no errno says it
  static func fail(_ watcher: Watcher, _ text: String) {
    watcher.refusal = ["?", "watch", text]
    watcher.closed = true
  }

  #if os(macOS)
    // the kinds one FSEvents batch on a path splits into, in notify's order (its fsevent.rs translate_flags)
    static func streamKinds(_ flags: FSEventStreamEventFlags) -> [String] {
      func has(_ flag: Int) -> Bool {
        flags & FSEventStreamEventFlags(flag) != 0
      }

      var kinds: [String] = []

      if has(kFSEventStreamEventFlagMustScanSubDirs) {
        kinds.append("other")
      }

      if has(kFSEventStreamEventFlagItemCreated) {
        kinds.append("create")
      }

      if has(kFSEventStreamEventFlagItemRemoved) {
        kinds.append("remove")
      }

      for flag in [
        kFSEventStreamEventFlagItemRenamed, kFSEventStreamEventFlagItemModified,
        kFSEventStreamEventFlagItemInodeMetaMod, kFSEventStreamEventFlagItemFinderInfoMod,
        kFSEventStreamEventFlagItemChangeOwner, kFSEventStreamEventFlagItemXattrMod,
      ] where has(flag) {
        kinds.append("change")
      }

      if kinds.isEmpty {
        kinds.append("other")
      }

      return kinds
    }

    // a directory: one FSEvents stream with file events, from now on, read on the watcher's queue. The watcher is
    // retained by the stream's context until the stream is invalidated (watchClose)
    static func openStream(_ watcher: Watcher) {
      let held = Unmanaged.passRetained(watcher)
      var context = FSEventStreamContext(
        version: 0,
        info: held.toOpaque(),
        retain: nil,
        release: nil,
        copyDescription: nil
      )
      let flags = FSEventStreamCreateFlags(
        kFSEventStreamCreateFlagFileEvents | kFSEventStreamCreateFlagNoDefer
          | kFSEventStreamCreateFlagUseCFTypes
      )
      let made = FSEventStreamCreate(
        kCFAllocatorDefault,
        { _, info, count, paths, flags, _ in
          guard let info = info else {
            return
          }

          let watcher = Unmanaged<Watcher>.fromOpaque(info).takeUnretainedValue()
          let list = unsafeBitCast(paths, to: NSArray.self)

          for at in 0..<count {
            guard let path = list[at] as? String, watcher.reaches(path) else {
              continue
            }

            for kind in watchFile.streamKinds(flags[at]) {
              watcher.post(WatchEvent(kind: kind, path: path))
            }
          }
        },
        &context,
        [watcher.real] as CFArray,
        FSEventStreamEventId(kFSEventStreamEventIdSinceNow),
        0,
        flags
      )

      guard let stream = made else {
        held.release()
        fail(watcher, "FSEventStreamCreate refused \(watcher.path)")

        return
      }

      FSEventStreamSetDispatchQueue(stream, watcher.queue)

      guard FSEventStreamStart(stream) else {
        FSEventStreamInvalidate(stream)
        FSEventStreamRelease(stream)
        held.release()
        fail(watcher, "FSEventStreamStart refused \(watcher.path)")

        return
      }

      watcher.stream = stream
    }
  #endif

  #if !os(Linux)
    // a plain file: a kqueue source on the file itself, which reports the file's own path
    static func openSource(_ watcher: Watcher) {
      let path = watcher.path
      let descriptor = open(path, O_EVTONLY)

      guard descriptor >= 0 else {
        watcher.refusal = refused(errno, "watch")
        watcher.closed = true

        return
      }

      let source = DispatchSource.makeFileSystemObjectSource(
        fileDescriptor: descriptor,
        eventMask: [.write, .delete, .rename, .extend, .attrib],
        queue: watcher.queue
      )

      source.setEventHandler {
        let mask = source.data
        let kind: String

        if mask.contains(.delete) {
          kind = "remove"
        } else if mask.contains(.rename) {
          kind = "create"
        } else if mask.contains(.write) || mask.contains(.extend)
          || mask.contains(.attrib)
        {
          kind = "change"
        } else {
          kind = "other"
        }

        watcher.post(WatchEvent(kind: kind, path: path))
      }

      source.setCancelHandler {
        close(descriptor)
      }

      watcher.descriptor = descriptor
      watcher.source = source
      source.resume()
    }
  #endif

  #if os(Linux)
    // what notify asks inotify for (its inotify.rs), so the same changes are reported
    static let inotifyMask: UInt32 =
      UInt32(IN_ATTRIB) | UInt32(IN_CREATE) | UInt32(IN_DELETE) | UInt32(IN_CLOSE_WRITE)
      | UInt32(IN_MODIFY) | UInt32(IN_MOVED_FROM) | UInt32(IN_MOVED_TO) | UInt32(IN_DELETE_SELF)
      | UInt32(IN_MOVE_SELF)

    // the kinds one inotify event splits into, in notify's order (its inotify.rs handle_event)
    static func inotifyKinds(_ mask: UInt32) -> [String] {
      func has(_ flag: Int32) -> Bool {
        mask & UInt32(flag) != 0
      }

      var kinds: [String] = []

      if has(Int32(IN_Q_OVERFLOW)) {
        kinds.append("other")
      }

      if has(Int32(IN_MOVED_FROM)) {
        kinds.append("change")
      }

      if has(Int32(IN_MOVED_TO)) {
        kinds.append("change")
      }

      if has(Int32(IN_MOVE_SELF)) {
        kinds.append("change")
      }

      if has(Int32(IN_CREATE)) {
        kinds.append("create")
      }

      if has(Int32(IN_DELETE_SELF)) {
        kinds.append("remove")
      }

      if has(Int32(IN_DELETE)) {
        kinds.append("remove")
      }

      if has(Int32(IN_MODIFY)) {
        kinds.append("change")
      }

      if has(Int32(IN_CLOSE_WRITE)) {
        kinds.append("other")
      }

      if has(Int32(IN_ATTRIB)) {
        kinds.append("change")
      }

      return kinds
    }

    // one watch on `folder`, and when the watch is deep one on every directory beneath it the run may read. A folder
    // the run may not read is passed over and the rest watched, as node does (term-self-host-001-1519)
    static func addFolder(_ watcher: Watcher, _ folder: String, _ top: Bool) {
      let handle = inotify_add_watch(watcher.descriptor, folder, inotifyMask)

      guard handle >= 0 else {
        if top {
          watcher.refusal = refused(errno, "watch")
          watcher.closed = true
        }

        return
      }

      watcher.folders[handle] = folder

      guard watcher.deep else {
        return
      }

      guard let names = try? FileManager.default.contentsOfDirectory(atPath: folder) else {
        return
      }

      for name in names.sorted() {
        let at = folder + "/" + name
        var facts = stat()

        if lstat(at, &facts) == 0 && (facts.st_mode & S_IFMT) == S_IFDIR {
          addFolder(watcher, at, false)
        }
      }
    }

    // every event the descriptor holds now, each posted with its directory's path joined to its name
    static func readInotify(_ watcher: Watcher) {
      var buffer = [UInt8](repeating: 0, count: 65536)
      let count = buffer.withUnsafeMutableBytes { raw in
        read(watcher.descriptor, raw.baseAddress, raw.count)
      }

      guard count > 0 else {
        return
      }

      var offset = 0

      while offset + 16 <= count {
        let handle = buffer.withUnsafeBytes { raw in
          raw.loadUnaligned(fromByteOffset: offset, as: Int32.self)
        }
        let mask = buffer.withUnsafeBytes { raw in
          raw.loadUnaligned(fromByteOffset: offset + 4, as: UInt32.self)
        }
        let size = Int(
          buffer.withUnsafeBytes { raw in
            raw.loadUnaligned(fromByteOffset: offset + 12, as: UInt32.self)
          })
        let named = buffer[(offset + 16)..<min(offset + 16 + size, count)]
        let name = String(decoding: named.prefix(while: { $0 != 0 }), as: UTF8.self)
        offset += 16 + size

        guard let folder = watcher.folders[handle] else {
          continue
        }

        if mask & UInt32(IN_IGNORED) != 0 {
          watcher.folders[handle] = nil

          continue
        }

        let at = name.isEmpty ? folder : folder + "/" + name

        // a directory made under a deep watch is watched from now on, as notify does
        if watcher.deep && mask & UInt32(IN_CREATE) != 0 && mask & UInt32(IN_ISDIR) != 0 {
          addFolder(watcher, at, false)
        }

        for kind in inotifyKinds(mask) {
          watcher.post(WatchEvent(kind: kind, path: at))
        }
      }
    }

    static func openInotify(_ watcher: Watcher) {
      let descriptor = inotify_init1(Int32(IN_NONBLOCK) | Int32(IN_CLOEXEC))

      guard descriptor >= 0 else {
        watcher.refusal = refused(errno, "watch")
        watcher.closed = true

        return
      }

      watcher.descriptor = descriptor
      addFolder(watcher, watcher.path, true)

      if watcher.closed {
        close(descriptor)
        watcher.descriptor = -1

        return
      }

      let source = DispatchSource.makeReadSource(fileDescriptor: descriptor, queue: watcher.queue)

      source.setEventHandler {
        readInotify(watcher)
      }

      source.setCancelHandler {
        close(descriptor)
      }

      watcher.source = source
      source.resume()
    }
  #endif

  static func watchRefusal(_ watcher: Watcher) -> [String] {
    watcher.refusal
  }

  // the next change. A closed watcher answers with the empty event rather than waiting forever, so a loop over
  // `watchNext` ends after `watchClose`.
  static func watchNext(_ watcher: Watcher) async -> WatchEvent {
    await withCheckedContinuation { (hold: CheckedContinuation<WatchEvent, Never>) in
      watcher.lock.lock()

      if !watcher.ready.isEmpty {
        let event = watcher.ready.removeFirst()
        watcher.lock.unlock()
        hold.resume(returning: event)

        return
      }

      if watcher.closed {
        watcher.lock.unlock()
        hold.resume(returning: WatchEvent(kind: "", path: ""))

        return
      }

      watcher.waiting = hold
      watcher.lock.unlock()
    }
  }

  // a change still held when the watch closes is dropped with it, so `watchNext` after `watchClose` is the empty
  // event at once. One write can post two changes (O_TRUNC, then the bytes, since aio writes in place), and the
  // second, held here, was answered after close
  static func watchClose(_ watcher: Watcher) async {
    watcher.lock.lock()
    watcher.closed = true
    watcher.ready.removeAll()
    let waiter = watcher.waiting
    watcher.waiting = nil
    let source = watcher.source
    watcher.source = nil
    #if os(macOS)
      let stream = watcher.stream
      watcher.stream = nil
    #endif
    watcher.lock.unlock()

    source?.cancel()
    #if os(macOS)
      if let stream = stream {
        FSEventStreamStop(stream)
        FSEventStreamInvalidate(stream)
        FSEventStreamRelease(stream)
        // a batch already on the queue runs before this, so the watcher outlives every callback that reads it
        watcher.queue.async {
          Unmanaged.passUnretained(watcher).release()
        }
      }
    #endif
    waiter?.resume(returning: WatchEvent(kind: "", path: ""))
  }
}
