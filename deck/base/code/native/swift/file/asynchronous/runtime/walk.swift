// Minimal single-level asynchronous directory wrapper for Swift over FileManager + POSIX fstatat
// handed back through `aio.handBack`. Recursive traversal and depth limits live once in pure Term
// (`@fate/base/file/asynchronous/walk`).
import Foundation

enum walkFile {
  static func dirMake(_ path: String) async {
    await aio.handBack {
      try? FileManager.default.createDirectory(atPath: path, withIntermediateDirectories: true)
    }
  }

  static func dirEntries(_ path: String) async -> [String] {
    await aio.handBack {
      guard let names = try? FileManager.default.contentsOfDirectory(atPath: path) else { return [] }
      var out: [String] = []
      out.reserveCapacity(names.count * 2)
      for name in names {
        let full = (path as NSString).appendingPathComponent(name)
        var info = Foundation.stat()
        let kind: String
        if Foundation.fstatat(AT_FDCWD, full, &info, AT_SYMLINK_NOFOLLOW) == 0 {
          switch info.st_mode & S_IFMT {
          case S_IFDIR: kind = "directory"
          case S_IFLNK: kind = "link"
          case S_IFREG: kind = "file"
          default: kind = "other"
          }
        } else {
          kind = "other"
        }
        out.append(name)
        out.append(kind)
      }
      return out
    }
  }
}
