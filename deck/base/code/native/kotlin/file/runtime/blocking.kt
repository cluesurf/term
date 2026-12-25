// minimal-shim-ok: irreducible java.nio.file blocking and atomic LinkOption.NOFOLLOW_LINKS channel syscall wrappers
// Whole-path file calls for the kotlin target that never block a coroutine's dispatcher, which is to say never
// suspend, over java.nio.file. `statPath` builds the emitted `StatRaw` record directly (the shim is prepended to the
// module that declares it, so the type is in scope), one call. `changed` is seconds times 1000 plus nanoseconds over
// 1e6 in a Double, read from the file time's instant, which keeps the nanoseconds the way node's `mtimeMs` does
// (`toMillis()` would drop the fraction).
//
// `readPath` and `listPath` answer a list of text, the refusal first (refusal.kt: the code name, empty when carried
// out, the step and the host text), then the text, or each entry's name and kind. The public module raises the refusal
// as `failure` worded in Term (term/compiler decision 021 points 2 and 4). Every other call here stays total.
//
// `kotlin.Exception` is spelled out: a program that loads the stdlib's `exception` form emits a class of that name
// (`Exception<P>`) beside this object, and a bare `Exception` then names it.
//
// Reached only through the public file/blocking API, which has already ruled out a missing path.
import java.nio.file.Files
import java.nio.file.LinkOption
import java.nio.file.Paths

object blocking {
  // runtime-include: refusal.kt

  // the channel's opening is the `open` step and the reads the `read` step, as node's readFileSync names them: a
  // folder opens and its read is refused
  fun readPath(path: String): MutableList<String> {
    val channel =
      try {
        Files.newByteChannel(Paths.get(path))
      } catch (error: kotlin.Exception) {
        return refused(error, "open")
      }

    return try {
      channel.use { open ->
        val out = java.io.ByteArrayOutputStream()
        val buffer = java.nio.ByteBuffer.allocate(65536)
        while (true) {
          buffer.clear()
          val count = open.read(buffer)
          if (count < 0) break
          out.write(buffer.array(), 0, count)
        }
        val answer = carried()
        answer.add(String(out.toByteArray(), Charsets.UTF_8))
        answer
      }
    } catch (error: kotlin.Exception) {
      refused(error, "read")
    }
  }

  // a refusal or a carried out read, as the record the public module reads: the code name, step and host text, then
  // the bytes
  private fun bytesRaw(refusal: MutableList<String>, body: ByteArray): BytesRaw =
    BytesRaw(refusal = refusal[0], step = refusal[1], note = refusal[2], body = body)

  // a channel read to its end in 64 KiB reads
  private fun readToEnd(open: java.nio.channels.ReadableByteChannel): ByteArray {
    val out = java.io.ByteArrayOutputStream()
    val buffer = java.nio.ByteBuffer.allocate(65536)
    while (true) {
      buffer.clear()
      val count = open.read(buffer)
      if (count < 0) break
      out.write(buffer.array(), 0, count)
    }
    return out.toByteArray()
  }

  // `readPath` with nothing decoded: the channel's opening is the `open` step and the reads the `read` step
  fun readBytesPath(path: String): BytesRaw {
    val channel =
      try {
        Files.newByteChannel(Paths.get(path))
      } catch (error: kotlin.Exception) {
        return bytesRaw(refused(error, "open"), ByteArray(0))
      }

    return try {
      channel.use { open -> bytesRaw(carried(), readToEnd(open)) }
    } catch (error: kotlin.Exception) {
      bytesRaw(refused(error, "read"), ByteArray(0))
    }
  }

  // all of standard input to its end, the `read` step, as node's readFileSync(0) names it
  fun readInput(): BytesRaw =
    try {
      bytesRaw(carried(), System.`in`.readBytes())
    } catch (error: kotlin.Exception) {
      bytesRaw(refused(error, "read"), ByteArray(0))
    }

  // a symbolic link is followed, so a link to nothing is not there
  fun existsPath(path: String): Boolean =
    try {
      Files.exists(Paths.get(path))
    } catch (error: kotlin.Exception) {
      false
    }

  fun statPath(path: String): StatRaw =
    try {
      val at = Paths.get(path)
      val kind =
        when {
          Files.isDirectory(at) -> "directory"
          Files.isRegularFile(at) -> "file"
          else -> "other"
        }
      val moment = Files.getLastModifiedTime(at).toInstant()

      StatRaw(
        kind,
        Files.size(at),
        moment.epochSecond.toDouble() * 1000.0 + moment.nano.toDouble() / 1e6,
        inodeOf(at),
      )
    } catch (error: kotlin.Exception) {
      StatRaw("other", 0L, 0.0, 0.0)
    }

  // node's `ino`: the unix view's 64-bit number, read unsigned and rounded to the nearest double. Zero where the system
  // has no unix view (Windows)
  private fun inodeOf(at: java.nio.file.Path): Double =
    try {
      (Files.getAttribute(at, "unix:ino") as Long).toULong().toDouble()
    } catch (error: kotlin.Exception) {
      0.0
    }

  // the platform's own order, no `.` or `..`, each kind the entry's own with links not followed. The opening and every
  // read of the folder are the `scandir` step, as node's readdirSync names them, and an entry the stream cannot read
  // comes wrapped in a DirectoryIteratorException, whose cause is the refusal
  fun listPath(path: String): MutableList<String> {
    val out = carried()

    try {
      Files.newDirectoryStream(Paths.get(path)).use { entries ->
        for (entry in entries) {
          val kind =
            when {
              Files.isSymbolicLink(entry) -> "link"
              Files.isDirectory(entry, LinkOption.NOFOLLOW_LINKS) -> "directory"
              Files.isRegularFile(entry, LinkOption.NOFOLLOW_LINKS) -> "file"
              else -> "other"
            }

          out.add(entry.fileName.toString())
          out.add(kind)
        }
      }
    } catch (error: kotlin.Exception) {
      val cause = if (error is java.nio.file.DirectoryIteratorException) error.cause ?: error else error
      return refused(cause, "scandir")
    }

    return out
  }

  fun realPath(path: String): String =
    try {
      Paths.get(path).toRealPath().toString()
    } catch (error: kotlin.Exception) {
      path
    }

  // the path's own kind, links not followed (lstat), or "" when not even a link is there
  fun kindPath(path: String): String =
    try {
      val own =
        Files.readAttributes(
          Paths.get(path),
          java.nio.file.attribute.BasicFileAttributes::class.java,
          LinkOption.NOFOLLOW_LINKS,
        )

      when {
        own.isSymbolicLink -> "link"
        own.isDirectory -> "directory"
        own.isRegularFile -> "file"
        else -> "other"
      }
    } catch (error: kotlin.Exception) {
      ""
    }

  // an atomic move is rename(2) on unix: a file or an empty folder at `to` is replaced, as node's renameSync
  fun renamePath(from: String, to: String): Boolean =
    try {
      Files.move(Paths.get(from), Paths.get(to), java.nio.file.StandardCopyOption.ATOMIC_MOVE)
      true
    } catch (error: kotlin.Exception) {
      false
    }

  // rmdir(2), never recursive: Files.delete would remove a file too, so anything that is not a folder itself is refused
  // first, and a folder that holds anything throws
  fun removeFolderPath(path: String): Boolean =
    try {
      val at = Paths.get(path)

      if (!Files.isDirectory(at, LinkOption.NOFOLLOW_LINKS)) {
        false
      } else {
        Files.delete(at)
        true
      }
    } catch (error: kotlin.Exception) {
      false
    }

  // a symbolic link with the target written as given
  fun linkPath(target: String, at: String): Boolean =
    try {
      Files.createSymbolicLink(Paths.get(at), Paths.get(target))
      true
    } catch (error: kotlin.Exception) {
      false
    }

  // the whole text as UTF-8, the file made or cut, as node's writeFileSync
  fun writePath(path: String, body: String): Boolean =
    try {
      Files.write(Paths.get(path), body.toByteArray(Charsets.UTF_8))
      true
    } catch (error: kotlin.Exception) {
      false
    }

  // readlink(2): the target as written, never resolved, or "" when the path is no link (NotLinkException) or not there
  fun readLinkPath(path: String): String =
    try {
      Files.readSymbolicLink(Paths.get(path)).toString()
    } catch (error: kotlin.Exception) {
      ""
    }

  // Atomic LinkOption.NOFOLLOW_LINKS read returning `[code, step, text, body]` (zero TOCTOU race).
  fun readNoFollowPath(path: String): MutableList<String> {
    val channel =
      try {
        Files.newByteChannel(
          Paths.get(path),
          java.nio.file.StandardOpenOption.READ,
          LinkOption.NOFOLLOW_LINKS,
        )
      } catch (error: kotlin.Exception) {
        return refused(error, "open")
      }

    return try {
      channel.use { open ->
        val answer = carried()
        answer.add(String(readToEnd(open), Charsets.UTF_8))
        answer
      }
    } catch (error: kotlin.Exception) {
      refused(error, "read")
    }
  }

  // Atomic LinkOption.NOFOLLOW_LINKS write returning `[code, step, text]` (zero TOCTOU race).
  fun writeNoFollowPath(path: String, body: String): MutableList<String> {
    val channel =
      try {
        Files.newByteChannel(
          Paths.get(path),
          java.nio.file.StandardOpenOption.WRITE,
          java.nio.file.StandardOpenOption.CREATE,
          java.nio.file.StandardOpenOption.TRUNCATE_EXISTING,
          LinkOption.NOFOLLOW_LINKS,
        )
      } catch (error: kotlin.Exception) {
        return refused(error, "open")
      }

    return try {
      channel.use { open ->
        val buffer = java.nio.ByteBuffer.wrap(body.toByteArray(Charsets.UTF_8))
        while (buffer.hasRemaining()) {
          open.write(buffer)
        }
        carried()
      }
    } catch (error: kotlin.Exception) {
      refused(error, "write")
    }
  }
}
