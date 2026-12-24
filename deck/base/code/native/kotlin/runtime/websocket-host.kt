// Runtime WebSocket client bridge for Kotlin over java.net.http.WebSocket.
// Reached only through `@fate/base/websocket`.
object websocketHost {
    fun connect(url: String, headers: Map<String, String>, protocols: List<String>): Any {
        val state = java.util.concurrent.ConcurrentHashMap<String, Any>()
        val onText = java.util.concurrent.CopyOnWriteArrayList<(String) -> Unit>()
        val onBinary = java.util.concurrent.CopyOnWriteArrayList<(ByteArray) -> Unit>()
        val onClose = java.util.concurrent.CopyOnWriteArrayList<(Long, String) -> Unit>()
        val onError = java.util.concurrent.CopyOnWriteArrayList<(String) -> Unit>()
        val closedFlag = java.util.concurrent.atomic.AtomicBoolean(false)
        state["onText"] = onText
        state["onBinary"] = onBinary
        state["onClose"] = onClose
        state["onError"] = onError
        state["closed"] = closedFlag
        val listener = object : java.net.http.WebSocket.Listener {
            private val textBuffer = StringBuilder()
            private val binaryBuffer = java.io.ByteArrayOutputStream()
            override fun onOpen(webSocket: java.net.http.WebSocket) {
                webSocket.request(1)
            }
            override fun onText(
                webSocket: java.net.http.WebSocket,
                data: CharSequence,
                last: Boolean,
            ): java.util.concurrent.CompletionStage<*>? {
                textBuffer.append(data)
                if (last) {
                    val payload = textBuffer.toString()
                    textBuffer.setLength(0)
                    for (callback in onText) {
                        callback(payload)
                    }
                }
                webSocket.request(1)
                return null
            }
            override fun onBinary(
                webSocket: java.net.http.WebSocket,
                data: java.nio.ByteBuffer,
                last: Boolean,
            ): java.util.concurrent.CompletionStage<*>? {
                val chunk = ByteArray(data.remaining())
                data.get(chunk)
                binaryBuffer.write(chunk)
                if (last) {
                    val payload = binaryBuffer.toByteArray()
                    binaryBuffer.reset()
                    for (callback in onBinary) {
                        callback(payload)
                    }
                }
                webSocket.request(1)
                return null
            }
            override fun onClose(
                webSocket: java.net.http.WebSocket,
                statusCode: Int,
                reason: String,
            ): java.util.concurrent.CompletionStage<*>? {
                if (closedFlag.compareAndSet(false, true)) {
                    for (callback in onClose) {
                        callback(statusCode.toLong(), reason)
                    }
                }
                return null
            }
            override fun onError(webSocket: java.net.http.WebSocket, error: Throwable) {
                val message = error.message ?: error.javaClass.simpleName
                for (callback in onError) {
                    callback(message)
                }
            }
        }
        val future = runCatching {
            val builder = java.net.http.HttpClient.newHttpClient().newWebSocketBuilder()
            for ((k, v) in headers) {
                builder.header(k, v)
            }
            if (protocols.isNotEmpty()) {
                val first = protocols[0]
                val rest = protocols.drop(1).toTypedArray()
                builder.subprotocols(first, *rest)
            }
            builder.buildAsync(java.net.URI.create(url), listener)
        }.getOrElse { error ->
            val message = error.message ?: error.javaClass.simpleName
            for (callback in onError) {
                callback(message)
            }
            java.util.concurrent.CompletableFuture.failedFuture(error)
        }
        state["future"] = future
        return state
    }

    fun sendText(dock: Any, payload: String) {
        val state = dock as? java.util.concurrent.ConcurrentHashMap<*, *>
        val future = (state?.get("future") as? java.util.concurrent.CompletableFuture<*>)
            ?: (dock as? java.util.concurrent.CompletableFuture<*>)
        future?.thenCompose { ws ->
            (ws as? java.net.http.WebSocket)?.sendText(payload, true)
                ?: java.util.concurrent.CompletableFuture.completedFuture(null)
        }?.exceptionally { error ->
            val onError = state?.get("onError") as? java.util.concurrent.CopyOnWriteArrayList<*>
            val message = error.message ?: error.javaClass.simpleName
            if (onError != null) {
                for (cb in onError) {
                    @Suppress("UNCHECKED_CAST")
                    (cb as? (String) -> Unit)?.invoke(message)
                }
            }
            null
        }
    }

    fun sendBytes(dock: Any, payload: ByteArray) {
        val state = dock as? java.util.concurrent.ConcurrentHashMap<*, *>
        val future = (state?.get("future") as? java.util.concurrent.CompletableFuture<*>)
            ?: (dock as? java.util.concurrent.CompletableFuture<*>)
        future?.thenCompose { ws ->
            (ws as? java.net.http.WebSocket)?.sendBinary(java.nio.ByteBuffer.wrap(payload), true)
                ?: java.util.concurrent.CompletableFuture.completedFuture(null)
        }?.exceptionally { error ->
            val onError = state?.get("onError") as? java.util.concurrent.CopyOnWriteArrayList<*>
            val message = error.message ?: error.javaClass.simpleName
            if (onError != null) {
                for (cb in onError) {
                    @Suppress("UNCHECKED_CAST")
                    (cb as? (String) -> Unit)?.invoke(message)
                }
            }
            null
        }
    }

    fun onMessage(dock: Any, onText: (String) -> Unit, onBinary: (ByteArray) -> Unit) {
        val state = dock as? java.util.concurrent.ConcurrentHashMap<*, *>
        @Suppress("UNCHECKED_CAST")
        (state?.get("onText") as? java.util.concurrent.CopyOnWriteArrayList<(String) -> Unit>)?.add(onText)
        @Suppress("UNCHECKED_CAST")
        (state?.get("onBinary") as? java.util.concurrent.CopyOnWriteArrayList<(ByteArray) -> Unit>)?.add(onBinary)
    }

    fun onClose(dock: Any, handler: (Long, String) -> Unit) {
        val state = dock as? java.util.concurrent.ConcurrentHashMap<*, *>
        @Suppress("UNCHECKED_CAST")
        (state?.get("onClose") as? java.util.concurrent.CopyOnWriteArrayList<(Long, String) -> Unit>)?.add(handler)
    }

    fun onError(dock: Any, handler: (String) -> Unit) {
        val state = dock as? java.util.concurrent.ConcurrentHashMap<*, *>
        @Suppress("UNCHECKED_CAST")
        (state?.get("onError") as? java.util.concurrent.CopyOnWriteArrayList<(String) -> Unit>)?.add(handler)
    }

    fun close(dock: Any, code: Long, reason: String) {
        val state = dock as? java.util.concurrent.ConcurrentHashMap<*, *>
        val future = (state?.get("future") as? java.util.concurrent.CompletableFuture<*>)
            ?: (dock as? java.util.concurrent.CompletableFuture<*>)
        future?.thenCompose { ws ->
            (ws as? java.net.http.WebSocket)?.sendClose(code.toInt(), reason)
                ?: java.util.concurrent.CompletableFuture.completedFuture(null)
        }
        val closedFlag = state?.get("closed") as? java.util.concurrent.atomic.AtomicBoolean
        if (closedFlag != null && closedFlag.compareAndSet(false, true)) {
            val onClose = state.get("onClose") as? java.util.concurrent.CopyOnWriteArrayList<*>
            if (onClose != null) {
                for (cb in onClose) {
                    @Suppress("UNCHECKED_CAST")
                    (cb as? (Long, String) -> Unit)?.invoke(code, reason)
                }
            }
        }
    }

    fun isOpen(dock: Any): Boolean {
        val state = dock as? java.util.concurrent.ConcurrentHashMap<*, *>
        val closedFlag = state?.get("closed") as? java.util.concurrent.atomic.AtomicBoolean
        if (closedFlag?.get() == true) {
            return false
        }
        val future = (state?.get("future") as? java.util.concurrent.CompletableFuture<*>)
            ?: (dock as? java.util.concurrent.CompletableFuture<*>)
        return (future?.let { fut ->
            fut.isDone && !fut.isCompletedExceptionally &&
                ((fut.getNow(null) as? java.net.http.WebSocket)?.isOutputClosed == false)
        }) ?: false
    }

    suspend fun listen(port: Long, onRawConnection: (Any, String) -> Unit): Any {
        return Any()
    }

    fun serverPort(dock: Any, fallback: Long): Long = fallback

    fun broadcast(dock: Any, payload: String) {}

    suspend fun closeServer(dock: Any) {}
}
