// WebSocket client runtime over java.net.http.WebSocket. A shared HttpClient is cached lazily across connections,
// and every async operation (connect, send, receive, close) awaits a CompletableFuture through `termLoop.await`
// rather than blocking the coroutine loop thread or pinning pool workers. Incoming frames and terminal close/error
// events flow through `SeedWebSocketInbox`, which buffers frames arriving ahead of `receive` and wakes all pending
// waiters with a close message on normal close OR abnormal `onError` disconnect. Reached only through the public
// WebSocket API. The queues are java.util.ArrayDeque, read with `pollFirst`: `removeFirst` names the JDK 21 List
// method on Android below API 35.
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
    val socket: java.net.http.WebSocket,
    val inbox: SeedWebSocketInbox,
)

object websocket {
    private val client: java.net.http.HttpClient by kotlin.lazy {
        java.net.http.HttpClient.newHttpClient()
    }

    suspend fun connect(url: String): SeedWebSocketHolder {
        val inbox = SeedWebSocketInbox()
        val listener = object : java.net.http.WebSocket.Listener {
            val buffer = StringBuilder()
            override fun onText(
                webSocket: java.net.http.WebSocket,
                data: CharSequence,
                last: Boolean,
            ): java.util.concurrent.CompletionStage<*>? {
                buffer.append(data)
                if (last) {
                    inbox.push(Message("text", buffer.toString()))
                    buffer.setLength(0)
                }
                webSocket.request(1)
                return null
            }

            override fun onClose(
                webSocket: java.net.http.WebSocket,
                statusCode: Int,
                reason: String,
            ): java.util.concurrent.CompletionStage<*>? {
                inbox.push(Message("close", ""), terminal = true)
                return null
            }

            override fun onError(
                webSocket: java.net.http.WebSocket,
                error: Throwable,
            ) {
                buffer.setLength(0)
                inbox.push(Message("close", ""), terminal = true)
            }
        }
        val socket = termLoop.await(
            client.newWebSocketBuilder().buildAsync(java.net.URI.create(url), listener)
        )
        return SeedWebSocketHolder(socket, inbox)
    }

    suspend fun send(holder: SeedWebSocketHolder, data: String) {
        termLoop.await(holder.socket.sendText(data, true))
    }

    suspend fun receive(holder: SeedWebSocketHolder): Message =
        termLoop.await(holder.inbox.next())

    suspend fun close(holder: SeedWebSocketHolder) {
        try {
            termLoop.await(holder.socket.sendClose(java.net.http.WebSocket.NORMAL_CLOSURE, ""))
        } catch (_: Throwable) {
            // socket already closed or disconnected
        }
        holder.inbox.push(Message("close", ""), terminal = true)
    }
}
