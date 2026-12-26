// Android-safe RFC 6455 WebSocket client over java.net.Socket / javax.net.ssl.SSLSocketFactory
// (zero java.net.http.WebSocket references, avoiding NoClassDefFoundError on Android at every API level).
// Every async operation awaits a CompletableFuture or hands blocking I/O to `fateLoop.handBack`.
class SeedWebSocketInbox {
    private val lock = Any()
    private val messages = java.util.ArrayDeque<Message>()
    private val waiters = java.util.ArrayDeque<java.util.concurrent.CompletableFuture<Message>>()
    private var closed = false

    fun push(message: Message, terminal: Boolean = false) {
        var waiter: java.util.concurrent.CompletableFuture<Message>? = null
        var remaining: List<java.util.concurrent.CompletableFuture<Message>> = kotlin.collections.emptyList()
        synchronized(lock) {
            if (closed) return
            if (terminal) closed = true
            val nextWaiter = waiters.pollFirst()
            if (nextWaiter != null) {
                waiter = nextWaiter
            } else {
                messages.addLast(message)
            }
            if (terminal && waiters.isNotEmpty()) {
                remaining = waiters.toList()
                waiters.clear()
            }
        }
        waiter?.complete(message)
        for (pending in remaining) {
            pending.complete(message)
        }
    }

    fun next(): java.util.concurrent.CompletableFuture<Message> {
        synchronized(lock) {
            val nextMessage = messages.pollFirst()
            if (nextMessage != null) {
                return java.util.concurrent.CompletableFuture.completedFuture(nextMessage)
            }
            if (closed) {
                return java.util.concurrent.CompletableFuture.completedFuture(Message("close", ""))
            }
            val future = java.util.concurrent.CompletableFuture<Message>()
            waiters.addLast(future)
            return future
        }
    }
}

class SeedWebSocketHolder(
    val socket: java.net.Socket,
    val output: java.io.OutputStream,
    val writeLock: Any,
    val inbox: SeedWebSocketInbox,
)

object websocket {
    private const val B64_ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
    private val random = java.security.SecureRandom()

    private fun base64Encode(bytes: ByteArray): String {
        val len = bytes.size
        if (len == 0) return ""
        val out = CharArray(((len + 2) / 3) * 4)
        var i = 0
        var o = 0
        while (i < len) {
            val b0 = bytes[i++].toInt() and 0xff
            val b1 = if (i < len) bytes[i++].toInt() and 0xff else -1
            val b2 = if (i < len) bytes[i++].toInt() and 0xff else -1
            out[o++] = B64_ALPHA[b0 ushr 2]
            out[o++] = B64_ALPHA[((b0 and 0x03) shl 4) or (if (b1 >= 0) b1 ushr 4 else 0)]
            out[o++] = if (b1 >= 0) B64_ALPHA[((b1 and 0x0f) shl 2) or (if (b2 >= 0) b2 ushr 6 else 0)] else '='
            out[o++] = if (b2 >= 0) B64_ALPHA[b2 and 0x3f] else '='
        }
        return String(out)
    }

    private fun readExact(input: java.io.InputStream, count: Int): ByteArray? {
        val buf = ByteArray(count)
        var offset = 0
        while (offset < count) {
            val read = input.read(buf, offset, count - offset)
            if (read < 0) return null
            offset += read
        }
        return buf
    }

    private fun writeFrame(output: java.io.OutputStream, writeLock: Any, opcode: Int, payload: ByteArray) {
        val mask = ByteArray(4)
        random.nextBytes(mask)
        val header = java.io.ByteArrayOutputStream()
        header.write(0x80 or (opcode and 0x0f))
        val len = payload.size
        when {
            len < 126 -> header.write(0x80 or len)
            len < 65536 -> {
                header.write(0x80 or 126)
                header.write((len ushr 8) and 0xff)
                header.write(len and 0xff)
            }
            else -> {
                header.write(0x80 or 127)
                val len64 = len.toLong()
                for (shift in 56 downTo 0 step 8) {
                    header.write(((len64 ushr shift) and 0xffL).toInt())
                }
            }
        }
        header.write(mask)
        val masked = ByteArray(len)
        for (i in 0 until len) {
            masked[i] = (payload[i].toInt() xor mask[i and 3].toInt()).toByte()
        }
        synchronized(writeLock) {
            output.write(header.toByteArray())
            output.write(masked)
            output.flush()
        }
    }

    private fun startReader(holder: SeedWebSocketHolder, input: java.io.InputStream) {
        val reader = Thread({
            val fragmented = java.io.ByteArrayOutputStream()
            var inText = false
            try {
                while (true) {
                    val head = readExact(input, 2) ?: break
                    val b0 = head[0].toInt() and 0xff
                    val b1 = head[1].toInt() and 0xff
                    val fin = (b0 and 0x80) != 0
                    val opcode = b0 and 0x0f
                    val masked = (b1 and 0x80) != 0
                    var len = (b1 and 0x7f).toLong()
                    if (len == 126L) {
                        val ext = readExact(input, 2) ?: break
                        len = (((ext[0].toInt() and 0xff) shl 8) or (ext[1].toInt() and 0xff)).toLong()
                    } else if (len == 127L) {
                        val ext = readExact(input, 8) ?: break
                        len = 0L
                        for (i in 0 until 8) {
                            len = (len shl 8) or (ext[i].toInt() and 0xff).toLong()
                        }
                    }
                    val maskKey = if (masked) (readExact(input, 4) ?: break) else null
                    val payload = if (len > 0L) (readExact(input, len.toInt()) ?: break) else ByteArray(0)
                    if (maskKey != null) {
                        for (i in payload.indices) {
                            payload[i] = (payload[i].toInt() xor maskKey[i and 3].toInt()).toByte()
                        }
                    }
                    when (opcode) {
                        0x1 -> {
                            fragmented.reset()
                            fragmented.write(payload)
                            if (fin) {
                                holder.inbox.push(Message("text", String(fragmented.toByteArray(), Charsets.UTF_8)))
                                fragmented.reset()
                                inText = false
                            } else {
                                inText = true
                            }
                        }
                        0x0 -> {
                            if (inText) {
                                fragmented.write(payload)
                                if (fin) {
                                    holder.inbox.push(Message("text", String(fragmented.toByteArray(), Charsets.UTF_8)))
                                    fragmented.reset()
                                    inText = false
                                }
                            }
                        }
                        0x8 -> {
                            try { writeFrame(holder.output, holder.writeLock, 0x8, ByteArray(0)) } catch (_: Throwable) {}
                            break
                        }
                        0x9 -> {
                            try { writeFrame(holder.output, holder.writeLock, 0xA, payload) } catch (_: Throwable) {}
                        }
                    }
                }
            } catch (_: Throwable) {
                // connection dropped
            } finally {
                holder.inbox.push(Message("close", ""), terminal = true)
                try { holder.socket.close() } catch (_: Throwable) {}
            }
        }, "term-ws-reader")
        reader.isDaemon = true
        reader.start()
    }

    suspend fun connect(url: String): SeedWebSocketHolder = fateLoop.handBack {
        val uri = java.net.URI.create(url)
        val secure = uri.scheme.equals("wss", ignoreCase = true) || uri.scheme.equals("https", ignoreCase = true)
        val host = uri.host ?: "localhost"
        val port = if (uri.port > 0) uri.port else if (secure) 443 else 80
        val path = (uri.rawPath?.ifEmpty { "/" } ?: "/") + (if (uri.rawQuery != null) "?" + uri.rawQuery else "")
        val socket = if (secure) {
            javax.net.ssl.SSLSocketFactory.getDefault().createSocket(host, port)
        } else {
            java.net.Socket(host, port)
        }
        val keyBytes = ByteArray(16)
        random.nextBytes(keyBytes)
        val key = base64Encode(keyBytes)
        val expectedAccept = base64Encode(
            java.security.MessageDigest.getInstance("SHA-1")
                .digest((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").toByteArray(Charsets.US_ASCII))
        )
        val output = java.io.BufferedOutputStream(socket.getOutputStream())
        val hostHeader = if ((secure && port == 443) || (!secure && port == 80)) host else "$host:$port"
        val handshake = "GET $path HTTP/1.1\r\n" +
            "Host: $hostHeader\r\n" +
            "Upgrade: websocket\r\n" +
            "Connection: Upgrade\r\n" +
            "Sec-WebSocket-Key: $key\r\n" +
            "Sec-WebSocket-Version: 13\r\n\r\n"
        output.write(handshake.toByteArray(Charsets.US_ASCII))
        output.flush()
        val input = java.io.BufferedInputStream(socket.getInputStream())
        val responseHeaders = java.io.ByteArrayOutputStream()
        var state = 0
        while (state < 4) {
            val b = input.read()
            if (b < 0) {
                socket.close()
                throw java.io.IOException("WebSocket handshake closed before completion")
            }
            responseHeaders.write(b)
            state = when (state) {
                0 -> if (b == 13) 1 else 0
                1 -> if (b == 10) 2 else if (b == 13) 1 else 0
                2 -> if (b == 13) 3 else 0
                3 -> if (b == 10) 4 else if (b == 13) 1 else 0
                else -> 0
            }
        }
        val headerText = String(responseHeaders.toByteArray(), Charsets.US_ASCII)
        val firstLine = headerText.lineSequence().firstOrNull() ?: ""
        if (!firstLine.contains(" 101 ") || !headerText.contains(expectedAccept)) {
            socket.close()
            throw java.io.IOException("WebSocket upgrade rejected: $firstLine")
        }
        val inbox = SeedWebSocketInbox()
        val holder = SeedWebSocketHolder(socket, output, Any(), inbox)
        startReader(holder, input)
        holder
    }

    suspend fun send(holder: SeedWebSocketHolder, data: String) {
        fateLoop.handBack {
            writeFrame(holder.output, holder.writeLock, 0x1, data.toByteArray(Charsets.UTF_8))
        }
    }

    suspend fun receive(holder: SeedWebSocketHolder): Message =
        fateLoop.await(holder.inbox.next())

    suspend fun close(holder: SeedWebSocketHolder) {
        fateLoop.handBack {
            try {
                writeFrame(holder.output, holder.writeLock, 0x8, ByteArray(0))
            } catch (_: Throwable) {
                // socket already closed or disconnected
            }
            try {
                holder.socket.close()
            } catch (_: Throwable) {
                // ignore close errors
            }
        }
        holder.inbox.push(Message("close", ""), terminal = true)
    }
}
