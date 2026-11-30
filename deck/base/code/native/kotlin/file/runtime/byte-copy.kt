// The copy of one file's bytes of @term/base/file/copy for the kotlin target, over java.nio.file, never suspending. It
// answers a list of text, the refusal (refusal.kt: the code name its exception stands for, empty when carried out, the
// step and the host text), which the public module raises as `failure` worded in Term (term/compiler decision 021
// points 2, 4 and 1b).
//
// The steps are libuv's uv_fs_copyfile, which node's copyFileSync runs: the source opened (links followed), a target
// that is the source itself (Files.isSameFile) left as it is, the target opened for writing, made when it is not there
// and cut to nothing, the bytes copied by the channels, and the source's POSIX mode set on it. Every refusal is the one
// step node names, `copyfile`. The JVM answers an open under a file (the kernel's ENOTDIR) as NoSuchFileException, so
// a missing folder is told apart from a file above the target by its nearest ancestor that is there, as
// file-remove.kt tells them.
//
// `kotlin.Exception` is spelled out: a program that loads the stdlib's `exception` form emits a class of that name
// (`Exception<P>`) beside this object, and a bare `Exception` then names it.
//
// Reached only through the public file/copy API.
object byteCopy {
  // runtime-include: refusal.kt

  // whether the nearest ancestor of a path that is there is anything but a folder
  private fun isUnderFile(path: java.nio.file.Path): Boolean {
    var above = path.toAbsolutePath().parent
    while (above != null) {
      if (java.nio.file.Files.exists(above)) return !java.nio.file.Files.isDirectory(above)
      above = above.parent
    }
    return false
  }

  // a refusal as the kernel words it: an open the JVM calls missing under a file is ENOTDIR
  private fun asKernel(error: Throwable, path: java.nio.file.Path): Throwable =
    if (error is java.nio.file.NoSuchFileException && isUnderFile(path))
      java.nio.file.FileSystemException(path.toString(), null, "Not a directory")
    else error

  fun copyFileBytes(from: String, to: String): MutableList<String> {
    val source =
      try {
        java.nio.file.Paths.get(from)
      } catch (error: kotlin.Exception) {
        return refused(error, "copyfile")
      }
    val target =
      try {
        java.nio.file.Paths.get(to)
      } catch (error: kotlin.Exception) {
        return refused(error, "copyfile")
      }
    val input =
      try {
        java.nio.channels.FileChannel.open(source, java.nio.file.StandardOpenOption.READ)
      } catch (error: kotlin.Exception) {
        return refused(asKernel(error, source), "copyfile")
      }
    return input.use { reading ->
      val same =
        try {
          java.nio.file.Files.exists(target) && java.nio.file.Files.isSameFile(source, target)
        } catch (error: kotlin.Exception) {
          false
        }
      if (same) return@use carried()
      val output =
        try {
          java.nio.channels.FileChannel.open(
            target,
            java.nio.file.StandardOpenOption.WRITE,
            java.nio.file.StandardOpenOption.CREATE,
            java.nio.file.StandardOpenOption.TRUNCATE_EXISTING,
          )
        } catch (error: kotlin.Exception) {
          return@use refused(asKernel(error, target), "copyfile")
        }
      try {
        output.use { writing ->
          val size = reading.size()
          var at = 0L
          while (at < size) {
            val moved = reading.transferTo(at, size - at, writing)
            if (moved <= 0L) break
            at += moved
          }
        }
        try {
          java.nio.file.Files.setPosixFilePermissions(target, java.nio.file.Files.getPosixFilePermissions(source))
        } catch (unsupported: java.lang.UnsupportedOperationException) {
          // a file system with no POSIX modes keeps the JVM's own
        }
        carried()
      } catch (error: kotlin.Exception) {
        refused(error, "copyfile")
      }
    }
  }
}
