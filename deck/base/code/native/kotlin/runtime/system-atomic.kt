import java.nio.ByteBuffer
import java.nio.channels.FileChannel
import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.Files
import java.nio.file.Paths
import java.nio.file.StandardCopyOption
import java.nio.file.StandardOpenOption

// Crash-safe atomic file write primitives over Kotlin `java.nio.file` and `FileChannel`.
object systemAtomic {
    fun writeAndSyncFile(path: String, payload: ByteArray): String {
        return try {
            val targetPath = Paths.get(path)
            FileChannel.open(
                targetPath,
                StandardOpenOption.CREATE_NEW,
                StandardOpenOption.WRITE,
            ).use { channel ->
                val buffer = ByteBuffer.wrap(payload)
                while (buffer.hasRemaining()) {
                    channel.write(buffer)
                }
                channel.force(true)
            }
            ""
        } catch (error: Exception) {
            error.message ?: error.toString()
        }
    }

    fun readFileBytes(path: String): ByteArray {
        return try {
            Files.readAllBytes(Paths.get(path))
        } catch (_: Exception) {
            ByteArray(0)
        }
    }

    fun pathExists(path: String): Boolean =
        Files.exists(Paths.get(path))

    fun renamePath(sourcePath: String, targetPath: String): String {
        return try {
            Files.move(
                Paths.get(sourcePath),
                Paths.get(targetPath),
                StandardCopyOption.REPLACE_EXISTING,
                StandardCopyOption.ATOMIC_MOVE,
            )
            ""
        } catch (_: AtomicMoveNotSupportedException) {
            try {
                Files.move(
                    Paths.get(sourcePath),
                    Paths.get(targetPath),
                    StandardCopyOption.REPLACE_EXISTING,
                )
                ""
            } catch (error: Exception) {
                error.message ?: error.toString()
            }
        } catch (error: Exception) {
            error.message ?: error.toString()
        }
    }

    fun fsyncDirectory(directoryPath: String): Boolean {
        return try {
            FileChannel.open(
                Paths.get(directoryPath),
                StandardOpenOption.READ,
            ).use { channel ->
                channel.force(true)
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    fun unlinkQuiet(path: String) {
        try {
            Files.deleteIfExists(Paths.get(path))
        } catch (_: Exception) {
            // best effort
        }
    }
}
