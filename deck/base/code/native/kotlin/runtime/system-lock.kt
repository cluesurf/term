import java.nio.ByteBuffer
import java.nio.channels.FileChannel
import java.nio.channels.FileLock
import java.nio.channels.OverlappingFileLockException
import java.nio.file.Files
import java.nio.file.Paths
import java.nio.file.StandardOpenOption
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicLong

// Kotlin/JVM advisory file lock runtime shim over
// `java.nio.channels.FileChannel.tryLock` and `ProcessHandle`.
// Reached only through `@term/base/system/lock`.
object systemLock {
    private val nextId = AtomicLong(1L)
    private val handles = ConcurrentHashMap<Long, Triple<FileChannel, FileLock, String>>()

    fun tryAcquireLock(
        path: String,
        exclusive: Boolean,
        ownerMetadata: String,
    ): Long {
        return try {
            val target = Paths.get(path)
            val channel = FileChannel.open(
                target,
                StandardOpenOption.CREATE,
                StandardOpenOption.READ,
                StandardOpenOption.WRITE,
            )
            val lock = try {
                channel.tryLock(0L, Long.MAX_VALUE, !exclusive)
            } catch (_: OverlappingFileLockException) {
                null
            }
            if (lock == null) {
                channel.close()
                0L
            } else {
                if (exclusive && ownerMetadata.isNotEmpty()) {
                    channel.truncate(0L)
                    channel.position(0L)
                    channel.write(ByteBuffer.wrap(ownerMetadata.toByteArray(Charsets.UTF_8)))
                    channel.force(true)
                }
                val id = nextId.getAndIncrement()
                handles[id] = Triple(channel, lock, path)
                id
            }
        } catch (_: Exception) {
            -1L
        }
    }

    fun releaseLock(handleId: Long): Boolean {
        val entry = handles.remove(handleId) ?: return false
        try {
            entry.second.release()
        } catch (_: Exception) {
            // ignore release failure
        }
        try {
            entry.first.close()
        } catch (_: Exception) {
            // ignore close failure
        }
        return true
    }

    fun currentProcessId(): Long = ProcessHandle.current().pid()

    fun isProcessAlive(processId: Long): Boolean =
        if (processId <= 0L) {
            false
        } else {
            ProcessHandle.of(processId).map { it.isAlive }.orElse(false)
        }

    fun readLockMetadata(path: String): String =
        try {
            Files.readString(Paths.get(path))
        } catch (_: Exception) {
            ""
        }

    fun removeStaleLockFile(path: String): Boolean =
        try {
            Files.deleteIfExists(Paths.get(path))
        } catch (_: Exception) {
            false
        }
}
