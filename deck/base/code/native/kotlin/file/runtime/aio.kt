// Asynchronous filesystem runtime for the kotlin target: java.nio.file and java.nio.channels, each call HANDED BACK
// (note/project/term/decision/001-native-work-hands-back-to-the-loop.md). `termLoop.handBack` runs the blocking call
// on the runtime's pool of 4 daemon threads and resumes the waiting coroutine ON THE LOOP THREAD with its answer, so
// a read that blocks (a FIFO, a slow disk) stalls no other job, and no two jobs ever run at once. No kotlinx:
// `Dispatchers.IO` resumed the coroutine on the IO thread, off the loop.
//
// So `suspend` here means the caller's coroutine is not blocked, which is the promise the Term API makes. No
// portable runtime has the kernel wait for a regular file (tokio::fs, NIOFileSystem and libuv are pools too), and
// AsynchronousFileChannel covers plain files only, so the pool is the same answer on every backend.
//
// TOTAL, LIKE THE REST OF THE NATIVE SURFACE: a failure reads as the empty / false / zero answer, except a handle
// open, where a missing file cannot be papered over, and `fileWrite`, which answers its refusal as a list of text
// (refusal.kt: the code name, empty when carried out, the step and the host text) for the binding to raise as
// `failure` worded in Term (term/compiler decision 021 point 4a).
//
// Reached only through the public file API.
import java.nio.channels.FileChannel
import java.nio.file.Files
import java.nio.file.LinkOption
import java.nio.file.Path
import java.nio.file.Paths
import java.nio.file.StandardCopyOption
import java.nio.file.StandardOpenOption

object aio {
  // An open file: the channel, cursor, append mode, streaming UTF-8 tail, and last OS refusal.
  // `channel` is nulled under synchronized(file) before closing so double-close is idempotent and aliases observe closed.
  class Handle(
    var channel: FileChannel?,
    var at: Long,
    val append: Boolean,
    var tail: ByteArray = ByteArray(0),
    var refusal: MutableList<String> = kotlin.collections.mutableListOf("", "", ""),
  )

  // A read stream: the channel, where it is, and how much of the window is left (null for "to the end").
  // `tail` holds the bytes of a character a chunk boundary split, until the next chunk completes it (decision 067
  // section 3, term-self-host-001-0380)
  class Reader(var channel: FileChannel?, var at: Long, var left: Long?, var tail: ByteArray = ByteArray(0))

  // how many trailing bytes begin a valid UTF-8 character the bytes do not complete: 0 to 3
  private fun incompleteTail(bytes: ByteArray, size: Int): Int {
    var back = 1
    while (back <= kotlin.comparisons.minOf(size, 3)) {
      val byte = bytes[size - back].toInt() and 0xFF
      if (byte and 0xC0 != 0x80) {
        val need = when {
          byte in 0xF0..0xF4 -> 4
          byte in 0xE0..0xEF -> 3
          byte in 0xC2..0xDF -> 2
          else -> 1
        }
        return if (need > back) back else 0
      }
      back += 1
    }
    return 0
  }

  class Writer(val channel: FileChannel, var at: Long)

  private fun at(path: String): Path = Paths.get(path)

  // ---- whole file ----

  // the refusal first (refusal.kt), then the text, decoded as node's readFile decodes: a byte that is not UTF-8 is
  // U+FFFD. The channel's opening is the `open` step and the reads the `read` step, as node names them: a folder
  // opens and its read is refused
  suspend fun fileRead(path: String): MutableList<String> = termLoop.handBack {
    readWholeText(path)
  }

  private fun readWholeText(path: String): MutableList<String> {
    val channel =
      try {
        Files.newByteChannel(at(path))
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

  suspend fun fileReadBytes(path: String): ByteArray = termLoop.handBack {
    try {
      Files.readAllBytes(at(path))
    } catch (error: kotlin.Exception) {
      ByteArray(0)
    }
  }

  // runtime-include: refusal.kt

  suspend fun fileWrite(path: String, data: String): MutableList<String> = termLoop.handBack {
    writeWhole(path, data.toByteArray(Charsets.UTF_8))
  }

  // the file made or cut, then every byte written, as node's writeFile: the channel's opening is the `open` step, the
  // writes the `write` step
  private fun writeWhole(path: String, data: ByteArray): MutableList<String> {
    val channel =
      try {
        Files.newByteChannel(
          at(path),
          StandardOpenOption.CREATE,
          StandardOpenOption.TRUNCATE_EXISTING,
          StandardOpenOption.WRITE,
        )
      } catch (error: kotlin.Exception) {
        return refused(error, "open")
      }

    return try {
      channel.use { open ->
        val buffer = java.nio.ByteBuffer.wrap(data)
        while (buffer.hasRemaining()) {
          open.write(buffer)
        }
        carried()
      }
    } catch (error: kotlin.Exception) {
      refused(error, "write")
    }
  }

  suspend fun fileWriteBytes(path: String, data: ByteArray) {
    termLoop.handBack {
      try {
        Files.write(at(path), data)
      } catch (error: kotlin.Exception) {
        null
      }
    }
  }

  suspend fun fileAppend(path: String, data: String) {
    termLoop.handBack {
      try {
        Files.write(
          at(path),
          data.toByteArray(Charsets.UTF_8),
          StandardOpenOption.CREATE,
          StandardOpenOption.APPEND,
        )
      } catch (error: kotlin.Exception) {
        null
      }
    }
  }

  // `deep` copies a directory tree; without it this is the single-file copy node's copyFile means
  suspend fun fileCopy(from: String, to: String, deep: Boolean) {
    termLoop.handBack {
      try {
        if (deep) {
          copyTree(at(from), at(to))
        } else {
          Files.copy(at(from), at(to), StandardCopyOption.REPLACE_EXISTING)
        }
      } catch (error: kotlin.Exception) {
        null
      }
    }
  }

  private fun copyTree(from: Path, to: Path) {
    if (!Files.isDirectory(from)) {
      Files.copy(from, to, StandardCopyOption.REPLACE_EXISTING)

      return
    }

    Files.createDirectories(to)
    Files.newDirectoryStream(from).use { entries ->
      for (entry in entries) {
        copyTree(entry, to.resolve(entry.fileName))
      }
    }
  }

  suspend fun fileMove(from: String, to: String) {
    termLoop.handBack {
      try {
        Files.move(at(from), at(to), StandardCopyOption.REPLACE_EXISTING)
      } catch (error: kotlin.Exception) {
        null
      }
    }
  }

  // `deep` removes a directory tree. Without it a directory is still removed when empty, so `remove` means the
  // same thing on a file and on a directory, the way node's `rm` does.
  suspend fun fileRemove(path: String, deep: Boolean) {
    termLoop.handBack {
      try {
        if (deep) {
          removeTree(at(path))
        } else {
          Files.deleteIfExists(at(path))
        }
      } catch (error: kotlin.Exception) {
        null
      }
    }
  }

  private fun removeTree(path: Path) {
    if (Files.isDirectory(path, LinkOption.NOFOLLOW_LINKS)) {
      Files.newDirectoryStream(path).use { entries ->
        for (entry in entries) {
          removeTree(entry)
        }
      }
    }

    Files.deleteIfExists(path)
  }

  // an empty `kind` asks only whether the path exists; "file", "directory" and "link" ask what it is
  suspend fun fileTest(path: String, kind: String): Boolean = termLoop.handBack {
    try {
      when (kind) {
        "" -> Files.exists(at(path))
        "file" -> Files.isRegularFile(at(path))
        "directory" -> Files.isDirectory(at(path))
        "link" -> Files.isSymbolicLink(at(path))
        else -> Files.exists(at(path))
      }
    } catch (error: kotlin.Exception) {
      false
    }
  }

  // ---- link ----

  suspend fun linkMake(from: String, to: String, hard: Boolean) {
    termLoop.handBack {
      try {
        if (hard) {
          Files.createLink(at(to), at(from))
        } else {
          Files.createSymbolicLink(at(to), at(from))
        }
      } catch (error: kotlin.Exception) {
        null
      }
    }
  }

  suspend fun linkRead(path: String): String = termLoop.handBack {
    try {
      Files.readSymbolicLink(at(path)).toString()
    } catch (error: kotlin.Exception) {
      ""
    }
  }

  // ---- permission and owner ----

  // the raw unix mode, falling back cleanly to java.io.File permission flags on Windows NTFS / Android storage
  suspend fun permissionRead(path: String): Long = termLoop.handBack {
    try {
      var mode = 0L

      for (one in Files.getPosixFilePermissions(at(path))) {
        mode = mode or
          when (one) {
            java.nio.file.attribute.PosixFilePermission.OWNER_READ -> 0x100L
            java.nio.file.attribute.PosixFilePermission.OWNER_WRITE -> 0x80L
            java.nio.file.attribute.PosixFilePermission.OWNER_EXECUTE -> 0x40L
            java.nio.file.attribute.PosixFilePermission.GROUP_READ -> 0x20L
            java.nio.file.attribute.PosixFilePermission.GROUP_WRITE -> 0x10L
            java.nio.file.attribute.PosixFilePermission.GROUP_EXECUTE -> 0x8L
            java.nio.file.attribute.PosixFilePermission.OTHERS_READ -> 0x4L
            java.nio.file.attribute.PosixFilePermission.OTHERS_WRITE -> 0x2L
            java.nio.file.attribute.PosixFilePermission.OTHERS_EXECUTE -> 0x1L
          }
      }

      mode
    } catch (_: Throwable) {
      val file = java.io.File(path)
      if (!file.exists()) {
        0L
      } else {
        (if (file.canRead()) 0x100L else 0L) or
          (if (file.canWrite()) 0x80L else 0L) or
          (if (file.canExecute()) 0x40L else 0L)
      }
    }
  }

  suspend fun permissionWrite(path: String, mode: Long) {
    termLoop.handBack {
      try {
        // the low nine bits as the octal string PosixFilePermissions parses
        val octal = java.lang.Long.toOctalString(mode and 0x1ffL).padStart(3, '0')
        Files.setPosixFilePermissions(
          at(path),
          java.nio.file.attribute.PosixFilePermissions.fromString(octalToText(octal)),
        )
      } catch (_: Throwable) {
        val file = java.io.File(path)
        if (file.exists()) {
          file.setReadable((mode and 0x100L) != 0L, (mode and 0x24L) == 0L)
          file.setWritable((mode and 0x80L) != 0L, (mode and 0x12L) == 0L)
          file.setExecutable((mode and 0x40L) != 0L, (mode and 0x9L) == 0L)
        }
      }
    }
  }

  private fun octalToText(octal: String): String {
    val bits = kotlin.arrayOf("---", "--x", "-w-", "-wx", "r--", "r-x", "rw-", "rwx")
    val out = StringBuilder()

    for (digit in octal) {
      out.append(bits[digit - '0'])
    }

    return out.toString()
  }

  suspend fun ownerUser(path: String): Long = termLoop.handBack {
    try {
      (Files.getAttribute(at(path), "unix:uid") as Number).toLong()
    } catch (_: Throwable) {
      0L
    }
  }

  suspend fun ownerGroup(path: String): Long = termLoop.handBack {
    try {
      (Files.getAttribute(at(path), "unix:gid") as Number).toLong()
    } catch (_: Throwable) {
      0L
    }
  }

  suspend fun ownerWrite(path: String, user: Long, group: Long) {
    termLoop.handBack {
      try {
        Files.setAttribute(at(path), "unix:uid", user.toInt())
        Files.setAttribute(at(path), "unix:gid", group.toInt())
      } catch (_: Throwable) {
        null
      }
    }
  }

  // ---- temporary ----

  suspend fun temporaryMake(kind: String, prefix: String, suffix: String): String =
    termLoop.handBack {
      try {
        if (kind == "directory") {
          Files.createTempDirectory(prefix).toString()
        } else {
          Files.createTempFile(prefix, suffix).toString()
        }
      } catch (error: kotlin.Exception) {
        ""
      }
    }

  // ---- handle ----

  private fun closedRefusal(step: String): MutableList<String> =
    kotlin.collections.mutableListOf("EBADF", step, "file handle is closed")

  private fun invalidOpenRefusal(message: String): MutableList<String> =
    kotlin.collections.mutableListOf("EINVAL", "open", message)

  suspend fun handleOpen(
    path: String,
    read: Boolean,
    write: Boolean,
    create: Boolean,
    append: Boolean,
    clear: Boolean,
  ): Handle = termLoop.handBack {
    if (!read && !write) {
      return@handBack Handle(null, 0L, false, refusal = invalidOpenRefusal("read or write must be true"))
    }
    if (!write && (create || clear || append)) {
      return@handBack Handle(null, 0L, false, refusal = invalidOpenRefusal("write must be true when create, clear, or append is true"))
    }
    if (append && clear) {
      return@handBack Handle(null, 0L, false, refusal = invalidOpenRefusal("append and clear cannot both be true"))
    }

    val options = kotlin.collections.mutableSetOf<StandardOpenOption>()

    if (read) options.add(StandardOpenOption.READ)
    if (write) options.add(StandardOpenOption.WRITE)
    if (create) options.add(StandardOpenOption.CREATE)
    if (clear) options.add(StandardOpenOption.TRUNCATE_EXISTING)

    try {
      val channel = FileChannel.open(at(path), options)
      Handle(channel, if (append) channel.size() else 0L, append, refusal = carried())
    } catch (error: Throwable) {
      Handle(null, 0L, append, refusal = refused(error, "open"))
    }
  }

  fun handleRefusal(file: Handle): MutableList<String> = synchronized(file) {
    file.refusal.toMutableList()
  }

  suspend fun handleClose(file: Handle) {
    termLoop.handBack {
      val channel: FileChannel?
      synchronized(file) {
        file.refusal = carried()
        file.tail = ByteArray(0)
        channel = file.channel
        file.channel = null
      }
      if (channel != null) {
        try {
          channel.close()
        } catch (error: Throwable) {
          synchronized(file) {
            file.refusal = refused(error, "close")
          }
        }
      }
    }
  }

  suspend fun handleRead(file: Handle, size: Long): String = termLoop.handBack {
    synchronized(file) {
      file.refusal = carried()
      val channel = file.channel
      if (channel == null) {
        file.refusal = closedRefusal("read")
        return@handBack ""
      }
      if (size <= 0L) return@handBack ""

      try {
        while (true) {
          val buffer = java.nio.ByteBuffer.allocate(size.toInt())
          val count = channel.read(buffer, file.at)

          if (count <= 0) {
            val rest = file.tail
            file.tail = ByteArray(0)
            return@handBack String(rest, Charsets.UTF_8)
          }

          file.at += count.toLong()
          val bytes = file.tail + buffer.array().copyOfRange(0, count)
          val keep = bytes.size - incompleteTail(bytes, bytes.size)
          file.tail = bytes.copyOfRange(keep, bytes.size)

          if (keep > 0) {
            return@handBack String(bytes, 0, keep, Charsets.UTF_8)
          }
        }
        ""
      } catch (error: Throwable) {
        file.refusal = refused(error, "read")
        ""
      }
    }
  }

  suspend fun handleReadBytes(file: Handle, size: Long): ByteArray = termLoop.handBack {
    synchronized(file) {
      file.refusal = carried()
      val channel = file.channel
      if (channel == null) {
        file.refusal = closedRefusal("read")
        return@handBack ByteArray(0)
      }
      if (size <= 0L) return@handBack ByteArray(0)

      try {
        val buffer = java.nio.ByteBuffer.allocate(size.toInt())
        val count = channel.read(buffer, file.at)
        if (count <= 0) return@handBack ByteArray(0)
        file.at += count.toLong()
        buffer.array().copyOfRange(0, count)
      } catch (error: Throwable) {
        file.refusal = refused(error, "read")
        ByteArray(0)
      }
    }
  }

  suspend fun handleWrite(file: Handle, data: String): Long = termLoop.handBack {
    synchronized(file) {
      file.refusal = carried()
      val channel = file.channel
      if (channel == null) {
        file.refusal = closedRefusal("write")
        return@handBack 0L
      }

      try {
        val bytes = data.toByteArray(Charsets.UTF_8)
        val buffer = java.nio.ByteBuffer.wrap(bytes)
        var position = if (file.append) channel.size() else file.at
        var total = 0L
        while (buffer.hasRemaining()) {
          val written = channel.write(buffer, position)
          if (written <= 0) break
          position += written.toLong()
          total += written.toLong()
        }
        file.at = position
        total
      } catch (error: Throwable) {
        file.refusal = refused(error, "write")
        0L
      }
    }
  }

  // `frame` is "start" (absolute), "relative" (from the cursor) or "end" (back from the end)
  suspend fun handleSeek(file: Handle, offset: Long, frame: String) {
    termLoop.handBack {
      synchronized(file) {
        file.refusal = carried()
        val channel = file.channel
        if (channel == null) {
          file.refusal = closedRefusal("seek")
          return@handBack
        }
        try {
          file.at =
            when (frame) {
              "relative" -> kotlin.comparisons.maxOf(0L, file.at + offset)
              "end" -> kotlin.comparisons.maxOf(0L, channel.size() - offset)
              else -> kotlin.comparisons.maxOf(0L, offset)
            }
          file.tail = ByteArray(0)
        } catch (error: Throwable) {
          file.refusal = refused(error, "seek")
        }
      }
    }
  }

  suspend fun handleFlush(file: Handle) {
    termLoop.handBack {
      synchronized(file) {
        file.refusal = carried()
        val channel = file.channel
        if (channel == null) {
          file.refusal = closedRefusal("flush")
          return@handBack
        }
        try {
          channel.force(false)
        } catch (error: Throwable) {
          file.refusal = refused(error, "flush")
        }
      }
    }
  }

  suspend fun handleClear(file: Handle, size: Long) {
    termLoop.handBack {
      synchronized(file) {
        file.refusal = carried()
        val channel = file.channel
        if (channel == null) {
          file.refusal = closedRefusal("clear")
          return@handBack
        }
        try {
          val kept = kotlin.comparisons.maxOf(0L, size)
          channel.truncate(kept)
          file.at = kotlin.comparisons.minOf(file.at, kept)
          file.tail = ByteArray(0)
        } catch (error: Throwable) {
          file.refusal = refused(error, "clear")
        }
      }
    }
  }

  // ---- streams ----

  suspend fun readerOpen(path: String, start: Long, size: Long): Reader =
    termLoop.handBack {
      val channel = try {
        FileChannel.open(at(path), kotlin.collections.setOf(StandardOpenOption.READ))
      } catch (error: Throwable) {
        null
      }
      Reader(channel, kotlin.comparisons.maxOf(0L, start), if (size > 0L) size else null)
    }

  // the next chunk, or the empty text at the end of the stream (or of the window). A chunk ends before an incomplete
  // character, held in `tail` for the next one; at the end the held bytes are flushed (as U+FFFD, being incomplete).
  // A chunk that decoded to nothing while bytes were read reads on, so the empty text only ever means the end
  suspend fun readerNext(stream: Reader): String = termLoop.handBack {
    synchronized(stream) {
      val channel = stream.channel ?: return@handBack ""
      try {
        while (true) {
          val left = stream.left
          val want = if (left != null) kotlin.comparisons.maxOf(0L, kotlin.comparisons.minOf(left, 65536L)) else 65536L
          val buffer = java.nio.ByteBuffer.allocate(want.toInt())
          val count = if (want > 0L) channel.read(buffer, stream.at) else 0

          if (count <= 0) {
            val rest = stream.tail
            stream.tail = ByteArray(0)
            return@handBack String(rest, Charsets.UTF_8)
          }

          stream.at += count.toLong()

          if (left != null) {
            stream.left = left - count.toLong()
          }

          val bytes = stream.tail + buffer.array().copyOfRange(0, count)
          val keep = bytes.size - incompleteTail(bytes, bytes.size)
          stream.tail = bytes.copyOfRange(keep, bytes.size)

          if (keep > 0) {
            return@handBack String(bytes, 0, keep, Charsets.UTF_8)
          }
        }
        ""
      } catch (error: kotlin.Exception) {
        ""
      }
    }
  }

  suspend fun readerNextBytes(stream: Reader): ByteArray = termLoop.handBack {
    synchronized(stream) {
      val channel = stream.channel ?: return@handBack ByteArray(0)
      try {
        val left = stream.left
        val want = if (left != null) kotlin.comparisons.maxOf(0L, kotlin.comparisons.minOf(left, 65536L)) else 65536L
        if (want <= 0L) return@handBack ByteArray(0)
        val buffer = java.nio.ByteBuffer.allocate(want.toInt())
        val count = channel.read(buffer, stream.at)
        if (count <= 0) return@handBack ByteArray(0)
        stream.at += count.toLong()
        if (left != null) {
          stream.left = left - count.toLong()
        }
        buffer.array().copyOfRange(0, count)
      } catch (error: kotlin.Exception) {
        ByteArray(0)
      }
    }
  }

  suspend fun readerClose(stream: Reader) {
    termLoop.handBack {
      val channel: FileChannel?
      synchronized(stream) {
        channel = stream.channel
        stream.channel = null
        stream.tail = ByteArray(0)
      }
      if (channel != null) {
        try {
          channel.close()
        } catch (error: kotlin.Exception) {
          null
        }
      }
    }
  }

  suspend fun writerOpen(path: String, append: Boolean): Writer = termLoop.handBack {
    val options = kotlin.collections.mutableSetOf(StandardOpenOption.WRITE, StandardOpenOption.CREATE)

    if (!append) options.add(StandardOpenOption.TRUNCATE_EXISTING)

    val channel = FileChannel.open(at(path), options)
    Writer(channel, if (append) channel.size() else 0L)
  }

  suspend fun writerPush(stream: Writer, data: String) {
    termLoop.handBack {
      try {
        val bytes = data.toByteArray(Charsets.UTF_8)
        val count = stream.channel.write(java.nio.ByteBuffer.wrap(bytes), stream.at)
        stream.at += count.toLong()
      } catch (error: kotlin.Exception) {
        null
      }
    }
  }

  suspend fun writerClose(stream: Writer) {
    termLoop.handBack {
      try {
        stream.channel.close()
      } catch (error: kotlin.Exception) {
        null
      }
    }
  }
}
