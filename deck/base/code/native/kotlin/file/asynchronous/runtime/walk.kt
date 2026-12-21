// Minimal single-level asynchronous directory wrapper for Kotlin over `java.nio.file`
// handed back through `termLoop.handBack`. Recursive traversal and depth limits live
// once in pure Term (`@term/base/file/asynchronous/walk`).
import java.nio.file.Files
import java.nio.file.LinkOption
import java.nio.file.Paths

object walkFile {
  suspend fun dirMake(path: String) {
    termLoop.handBack {
      try {
        Files.createDirectories(Paths.get(path))
      } catch (_: kotlin.Exception) {
        null
      }
    }
  }

  suspend fun dirEntries(path: String): MutableList<String> =
    termLoop.handBack {
      val out = kotlin.collections.mutableListOf<String>()
      try {
        Files.newDirectoryStream(Paths.get(path)).use { entries ->
          for (entry in entries) {
            val kind = when {
              Files.isSymbolicLink(entry) -> "link"
              Files.isDirectory(entry, LinkOption.NOFOLLOW_LINKS) -> "directory"
              Files.isRegularFile(entry, LinkOption.NOFOLLOW_LINKS) -> "file"
              else -> "other"
            }
            out.add(entry.fileName.toString())
            out.add(kind)
          }
        }
      } catch (_: kotlin.Exception) {
        return@handBack out
      }
      out
    }
}
