import java.net.StandardProtocolFamily
import java.net.UnixDomainSocketAddress
import java.nio.ByteBuffer
import java.nio.channels.ServerSocketChannel
import java.nio.channels.SocketChannel
import java.nio.file.Files
import java.nio.file.Paths
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.max

// Kotlin/JVM local IPC Unix domain socket runtime shim over
// `java.net.StandardProtocolFamily.UNIX` and NIO channels.
// Reached only through `@fate/base/system/ipc`.
object systemIpc {
    private val nextId = AtomicLong(1L)
    private val servers = ConcurrentHashMap<Long, Pair<ServerSocketChannel, String>>()
    private val connections = ConcurrentHashMap<Long, SocketChannel>()

    suspend fun listen(path: String): Long = fateLoop.handBack {
        try {
            val target = Paths.get(path)
            try {
                Files.deleteIfExists(target)
            } catch (_: Exception) {
                // ignore stale path absence
            }
            val server = ServerSocketChannel.open(StandardProtocolFamily.UNIX)
            server.bind(UnixDomainSocketAddress.of(target))
            val id = nextId.getAndIncrement()
            servers[id] = Pair(server, path)
            id
        } catch (_: Exception) {
            0L
        }
    }

    suspend fun accept(serverId: Long, timeoutMilliseconds: Long): Long = fateLoop.handBack {
        try {
            val server = servers[serverId]?.first ?: return@handBack 0L
            server.configureBlocking(false)
            val deadline = System.currentTimeMillis() + max(1L, timeoutMilliseconds)
            var accepted: SocketChannel? = null
            while (accepted == null && System.currentTimeMillis() < deadline) {
                accepted = server.accept()
                if (accepted == null) {
                    Thread.sleep(5L)
                }
            }
            if (accepted == null) {
                return@handBack 0L
            }
            accepted.configureBlocking(true)
            val id = nextId.getAndIncrement()
            connections[id] = accepted
            id
        } catch (_: Exception) {
            0L
        }
    }

    suspend fun connect(path: String, @Suppress("UNUSED_PARAMETER") timeoutMilliseconds: Long): Long =
        fateLoop.handBack {
            try {
                val channel = SocketChannel.open(StandardProtocolFamily.UNIX)
                channel.connect(UnixDomainSocketAddress.of(Paths.get(path)))
                val id = nextId.getAndIncrement()
                connections[id] = channel
                id
            } catch (_: Exception) {
                0L
            }
        }

    suspend fun write(connectionId: Long, payload: ByteArray): Long = fateLoop.handBack {
        try {
            val channel = connections[connectionId] ?: return@handBack -1L
            val buffer = ByteBuffer.wrap(payload)
            var written = 0L
            while (buffer.hasRemaining()) {
                written += channel.write(buffer).toLong()
            }
            written
        } catch (_: Exception) {
            -1L
        }
    }

    suspend fun read(
        connectionId: Long,
        maximumBytes: Long,
        timeoutMilliseconds: Long,
    ): ByteArray = fateLoop.handBack {
        try {
            val channel = connections[connectionId] ?: return@handBack ByteArray(0)
            channel.configureBlocking(false)
            val buffer = ByteBuffer.allocate(maximumBytes.toInt())
            val deadline = System.currentTimeMillis() + max(1L, timeoutMilliseconds)
            var count = 0
            while (count == 0 && System.currentTimeMillis() < deadline) {
                count = channel.read(buffer)
                if (count == 0) {
                    Thread.sleep(5L)
                }
            }
            if (count <= 0) ByteArray(0) else buffer.array().copyOf(count)
        } catch (_: Exception) {
            ByteArray(0)
        }
    }

    suspend fun closeConnection(connectionId: Long): Boolean = fateLoop.handBack {
        val channel = connections.remove(connectionId) ?: return@handBack false
        try {
            channel.close()
        } catch (_: Exception) {
            // ignore close failure
        }
        true
    }

    suspend fun closeServer(serverId: Long): Boolean = fateLoop.handBack {
        val entry = servers.remove(serverId) ?: return@handBack false
        try {
            entry.first.close()
        } catch (_: Exception) {
            // ignore close failure
        }
        try {
            Files.deleteIfExists(Paths.get(entry.second))
        } catch (_: Exception) {
            // ignore unlink failure
        }
        true
    }
}
