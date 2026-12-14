// HTTP over java.net.http: whole requests, and exchanges held by number. `request` sends a text body and answers `ok`,
// the status, the body as text, then each response header as a lower-case name and its value. `open` sends the
// request, its body as bytes (none when empty), redirects followed only under `follow` (`Redirect.ALWAYS`, as node's
// fetch follows any; else `NEVER`, which answers the redirect as it is), and answers `ok`, the exchange's number, the
// status, then each response header the same way. Either answers `timeout` / `outage` and the host's message instead.
// An exchange's body is backed by a backpressured BodySubscriber whose FIFO chunk queue keeps every received byte
// ahead of any drop error: `read` drains up to `room` bytes of it, `readPart` takes the next available bytes as they
// arrive (at most `room`, waiting at most `pieceTimeout` ms when non-negative), `fault` says after each read whether
// it broke off (and lets go of an exchange whose body ended), `cancel` cancels its subscription unread.
//
// Shared HttpClient singletons (plain/secure x follow/no-follow) are cached lazily so requests reuse their selector
// and worker pools instead of spinning up a fresh HttpClient per call.
//
// The timeout is one deadline over the whole answer, from the call to the body's last byte, as on node and rust
// (decision 179 rule 7, item term-self-host-001-1585). The client's own request timeout holds only until the headers,
// so the deadline is the answer future's `orTimeout` from the call, and each read of an exchange is given only what is
// left of it (or `pieceTimeout` when shorter). All waits go through `termLoop.await` (decision 001). The public http
// module (base/code/network/http.tree) raises from these, so every backend answers alike.
class HttpExchangeBody : java.net.http.HttpResponse.BodySubscriber<HttpExchangeBody> {
    private val lock = Any()
    private var subscription: java.util.concurrent.Flow.Subscription? = null
    private val chunks = java.util.ArrayDeque<ByteArray>()
    private var ended = false
    private var error: Throwable? = null
    private var waiter: java.util.concurrent.CompletableFuture<Boolean>? = null
    private var requested = false
    private var cancelled = false

    override fun getBody(): java.util.concurrent.CompletionStage<HttpExchangeBody> =
        java.util.concurrent.CompletableFuture.completedFuture(this)

    override fun onSubscribe(s: java.util.concurrent.Flow.Subscription) {
        var shouldCancel = false
        var shouldRequest = false
        synchronized(lock) {
            subscription = s
            if (cancelled) {
                shouldCancel = true
            } else {
                requested = true
                shouldRequest = true
            }
        }
        if (shouldCancel) {
            s.cancel()
        } else if (shouldRequest) {
            s.request(1)
        }
    }

    override fun onNext(items: MutableList<java.nio.ByteBuffer>) {
        val fresh = kotlin.collections.mutableListOf<ByteArray>()
        for (buf in items) {
            val rem = buf.remaining()
            if (rem > 0) {
                val arr = ByteArray(rem)
                buf.get(arr)
                fresh.add(arr)
            }
        }
        var wake: java.util.concurrent.CompletableFuture<Boolean>? = null
        var askMore: java.util.concurrent.Flow.Subscription? = null
        synchronized(lock) {
            requested = false
            if (!cancelled) {
                for (arr in fresh) {
                    chunks.addLast(arr)
                }
            }
            if (chunks.isNotEmpty()) {
                wake = waiter
                waiter = null
            } else if (waiter != null && !cancelled && !ended && subscription != null) {
                requested = true
                askMore = subscription
            }
        }
        wake?.complete(true)
        askMore?.request(1)
    }

    override fun onError(throwable: Throwable) {
        var wake: java.util.concurrent.CompletableFuture<Boolean>? = null
        synchronized(lock) {
            if (error == null) error = throwable
            ended = true
            wake = waiter
            waiter = null
        }
        wake?.complete(true)
    }

    override fun onComplete() {
        var wake: java.util.concurrent.CompletableFuture<Boolean>? = null
        synchronized(lock) {
            ended = true
            wake = waiter
            waiter = null
        }
        wake?.complete(true)
    }

    fun takeImmediate(): ByteArray? {
        synchronized(lock) {
            return if (chunks.isNotEmpty()) chunks.removeFirst() else null
        }
    }

    fun terminalError(): Throwable? {
        synchronized(lock) {
            return if (chunks.isEmpty()) error else null
        }
    }

    fun isTerminalEof(): Boolean {
        synchronized(lock) {
            return chunks.isEmpty() && error == null && ended
        }
    }

    suspend fun nextChunk(timeoutMs: Long): ByteArray? {
        val deadlineAt = System.nanoTime() + timeoutMs * 1_000_000L
        while (true) {
            var future: java.util.concurrent.CompletableFuture<Boolean>? = null
            var askMore: java.util.concurrent.Flow.Subscription? = null
            synchronized(lock) {
                if (chunks.isNotEmpty()) {
                    return chunks.removeFirst()
                }
                val err = error
                if (err != null) {
                    throw err
                }
                if (ended) {
                    return null
                }
                val f = java.util.concurrent.CompletableFuture<Boolean>()
                waiter = f
                future = f
                if (!requested && subscription != null) {
                    requested = true
                    askMore = subscription
                }
            }
            askMore?.request(1)
            val leftMs = (deadlineAt - System.nanoTime() + 999_999L) / 1_000_000L
            if (leftMs <= 0L) {
                synchronized(lock) {
                    if (waiter === future) waiter = null
                }
                throw java.util.concurrent.TimeoutException("timed out after $timeoutMs ms")
            }
            try {
                termLoop.await(future!!.orTimeout(leftMs, java.util.concurrent.TimeUnit.MILLISECONDS))
            } catch (err: Throwable) {
                synchronized(lock) {
                    if (waiter === future) waiter = null
                }
                throw err
            }
        }
    }

    fun cancel() {
        var sub: java.util.concurrent.Flow.Subscription? = null
        var wake: java.util.concurrent.CompletableFuture<Boolean>? = null
        synchronized(lock) {
            cancelled = true
            ended = true
            chunks.clear()
            sub = subscription
            subscription = null
            wake = waiter
            waiter = null
        }
        try { sub?.cancel() } catch (ignored: Throwable) {}
        wake?.cancel(true)
    }
}

class HttpExchangeHeld(val body: HttpExchangeBody, val deadline: Long, val timeout: Long) {
    var rest: ByteArray = ByteArray(0)
    var restOffset: Int = 0
    var done = false
    var fault: MutableList<String> = kotlin.collections.mutableListOf("", "")

    val restRemaining: Int
        get() = rest.size - restOffset

    fun clearRest() {
        rest = ByteArray(0)
        restOffset = 0
    }

    fun setRest(data: ByteArray, offset: Int) {
        val remaining = data.size - offset
        if (remaining <= 0) {
            clearRest()
        } else if (data.size > 65536 && remaining * 8 <= data.size) {
            rest = data.copyOfRange(offset, data.size)
            restOffset = 0
        } else {
            rest = data
            restOffset = offset
        }
    }

    fun takeRest(want: Int): ByteArray {
        val remaining = rest.size - restOffset
        val take = kotlin.comparisons.minOf(want, remaining)
        val out = rest.copyOfRange(restOffset, restOffset + take)
        val nextOffset = restOffset + take
        val tailLen = rest.size - nextOffset
        if (tailLen <= 0) {
            clearRest()
        } else if (rest.size > 65536 && tailLen * 8 <= rest.size) {
            rest = rest.copyOfRange(nextOffset, rest.size)
            restOffset = 0
        } else {
            restOffset = nextOffset
        }
        return out
    }
}

object httpExchange {
    private val held = java.util.concurrent.ConcurrentHashMap<Long, HttpExchangeHeld>()
    private val next = java.util.concurrent.atomic.AtomicLong(0)

    private val plainFollowClient: java.net.http.HttpClient by kotlin.lazy {
        java.net.http.HttpClient.newBuilder()
            .followRedirects(java.net.http.HttpClient.Redirect.ALWAYS)
            .version(java.net.http.HttpClient.Version.HTTP_1_1)
            .build()
    }
    private val plainNoFollowClient: java.net.http.HttpClient by kotlin.lazy {
        java.net.http.HttpClient.newBuilder()
            .followRedirects(java.net.http.HttpClient.Redirect.NEVER)
            .version(java.net.http.HttpClient.Version.HTTP_1_1)
            .build()
    }
    private val secureFollowClient: java.net.http.HttpClient by kotlin.lazy {
        java.net.http.HttpClient.newBuilder()
            .followRedirects(java.net.http.HttpClient.Redirect.ALWAYS)
            .build()
    }
    private val secureNoFollowClient: java.net.http.HttpClient by kotlin.lazy {
        java.net.http.HttpClient.newBuilder()
            .followRedirects(java.net.http.HttpClient.Redirect.NEVER)
            .build()
    }

    private fun failed(error: Throwable): MutableList<String> {
        val cause = if (error is java.util.concurrent.CompletionException) error.cause ?: error else error
        val timed = cause is java.net.http.HttpTimeoutException || cause is java.util.concurrent.TimeoutException
        return kotlin.collections.mutableListOf(if (timed) "timeout" else "outage", cause.toString())
    }

    private fun late(timeout: Long): MutableList<String> =
        kotlin.collections.mutableListOf("timeout", "timed out after $timeout ms")

    private fun latePart(timeout: Long): MutableList<String> =
        kotlin.collections.mutableListOf("timeout-part", "timed out after $timeout ms")

    // the request, its body as `publisher`, and the client, HTTP/1.1 on a plain http:// url as runtime/http.kt asks
    // (item term-self-host-001-1218)
    private fun made(method: String, url: String, publisher: java.net.http.HttpRequest.BodyPublisher, header: Map<String, String>, wait: java.time.Duration): java.net.http.HttpRequest {
        val builder = java.net.http.HttpRequest.newBuilder().uri(java.net.URI.create(url)).timeout(wait)
        for ((name, value) in header) builder.header(name, value)
        builder.method(method, publisher)
        return builder.build()
    }

    private fun client(url: String, follow: Boolean): java.net.http.HttpClient {
        val plain = url.startsWith("http://", ignoreCase = true)
        return when {
            plain && follow -> plainFollowClient
            plain -> plainNoFollowClient
            follow -> secureFollowClient
            else -> secureNoFollowClient
        }
    }

    // the answer future awaited within `limit` milliseconds, cancelled when it is not done by then
    private suspend fun <T> within(future: java.util.concurrent.CompletableFuture<T>, limit: Long): T {
        return try {
            termLoop.await(future.orTimeout(limit, java.util.concurrent.TimeUnit.MILLISECONDS))
        } catch (error: Throwable) {
            future.cancel(true)
            throw error
        }
    }

    suspend fun request(method: String, url: String, body: String, header: Map<String, String>, timeout: Long): MutableList<String> {
        return try {
            val limit = kotlin.comparisons.maxOf(1L, timeout)
            val wait = java.time.Duration.ofMillis(limit)
            val publisher =
                if (body.isEmpty()) java.net.http.HttpRequest.BodyPublishers.noBody()
                else java.net.http.HttpRequest.BodyPublishers.ofString(body)
            // a redirect answered as runtime/http.kt's client answered it, by the JDK's default (NEVER)
            val asked = client(url, false).sendAsync(made(method, url, publisher, header, wait), java.net.http.HttpResponse.BodyHandlers.ofString())
            val response = within(asked, limit)
            val out = kotlin.collections.mutableListOf("ok", response.statusCode().toString(), response.body())
            for ((name, values) in response.headers().map()) {
                out.add(name.lowercase())
                out.add(values.joinToString(", "))
            }
            out
        } catch (error: Throwable) {
            failed(error)
        }
    }

    suspend fun open(method: String, url: String, body: ByteArray, header: Map<String, String>, timeout: Long, follow: Boolean): MutableList<String> {
        return try {
            send(method, url, body, header, timeout, follow)
        } catch (error: Throwable) {
            failed(error)
        }
    }

    private suspend fun send(method: String, url: String, body: ByteArray, header: Map<String, String>, timeout: Long, follow: Boolean): MutableList<String> {
        val limit = kotlin.comparisons.maxOf(1L, timeout)
        val deadline = System.nanoTime() + limit * 1_000_000L
        val wait = java.time.Duration.ofMillis(limit)
        val publisher =
            if (body.isEmpty()) java.net.http.HttpRequest.BodyPublishers.noBody()
            else java.net.http.HttpRequest.BodyPublishers.ofByteArray(body)
        val asked = client(url, follow).sendAsync(
            made(method, url, publisher, header, wait),
            java.net.http.HttpResponse.BodyHandler { HttpExchangeBody() }
        )
        val response = within(asked, limit)
        val ticket = next.incrementAndGet()
        held[ticket] = HttpExchangeHeld(response.body(), deadline, limit)
        val out = kotlin.collections.mutableListOf("ok", ticket.toString(), response.statusCode().toString())
        for ((name, values) in response.headers().map()) {
            out.add(name.lowercase())
            out.add(values.joinToString(", "))
        }
        return out
    }

    suspend fun read(ticket: Long, room: Long): ByteArray {
        val one = held[ticket] ?: return ByteArray(0)
        // a body already read to its end, asked again: gone, as `fault` then says
        if (one.done) {
            held.remove(ticket)
            return ByteArray(0)
        }
        one.fault = kotlin.collections.mutableListOf("", "")
        val want = room.coerceIn(0L, (Int.MAX_VALUE - 8).toLong()).toInt()
        val out = java.io.ByteArrayOutputStream()
        if (one.restRemaining > 0 && want > 0) {
            val prefix = one.takeRest(want)
            out.write(prefix)
        }
        try {
            while (out.size() < want) {
                val left = (one.deadline - System.nanoTime()) / 1_000_000L
                if (left <= 0L) {
                    one.fault = late(one.timeout)
                    one.done = true
                    one.clearRest()
                    one.body.cancel()
                    return ByteArray(0)
                }
                val chunk = one.body.nextChunk(left)
                if (chunk == null) {
                    one.done = true
                    one.body.cancel()
                    break
                }
                val need = want - out.size()
                if (chunk.size <= need) {
                    out.write(chunk)
                } else {
                    out.write(chunk, 0, need)
                    one.setRest(chunk, need)
                }
            }
            return out.toByteArray()
        } catch (error: Throwable) {
            one.fault = failed(error)
            one.done = true
            one.clearRest()
            one.body.cancel()
            return ByteArray(0)
        }
    }

    suspend fun readPart(ticket: Long, room: Long, pieceTimeout: Long): ByteArray {
        val one = held[ticket] ?: return ByteArray(0)
        if (one.done) {
            held.remove(ticket)
            return ByteArray(0)
        }
        one.fault = kotlin.collections.mutableListOf("", "")
        val want = room.coerceIn(0L, (Int.MAX_VALUE - 8).toLong()).toInt()
        if (one.restRemaining > 0) {
            if (want == 0) return ByteArray(0)
            return one.takeRest(want)
        }
        if (want > 0) {
            val immediate = one.body.takeImmediate()
            if (immediate != null) {
                if (immediate.size <= want) return immediate
                one.setRest(immediate, want)
                return immediate.copyOfRange(0, want)
            }
        }
        val priorError = one.body.terminalError()
        if (priorError != null) {
            one.fault = failed(priorError)
            one.done = true
            one.clearRest()
            one.body.cancel()
            return ByteArray(0)
        }
        if (one.body.isTerminalEof()) {
            one.done = true
            one.body.cancel()
            return ByteArray(0)
        }
        if (want == 0) return ByteArray(0)
        val overallLeft = (one.deadline - System.nanoTime()) / 1_000_000L
        if (overallLeft <= 0L) {
            one.fault = late(one.timeout)
            one.done = true
            one.clearRest()
            one.body.cancel()
            return ByteArray(0)
        }
        val pieceWins = pieceTimeout >= 0L && pieceTimeout < overallLeft
        val waitMs = if (pieceWins) pieceTimeout else overallLeft
        if (waitMs <= 0L) {
            one.fault = if (pieceWins) latePart(kotlin.comparisons.maxOf(0L, pieceTimeout)) else late(one.timeout)
            one.done = true
            one.clearRest()
            one.body.cancel()
            return ByteArray(0)
        }
        return try {
            val chunk = one.body.nextChunk(waitMs)
            if (chunk == null) {
                one.done = true
                one.body.cancel()
                ByteArray(0)
            } else if (chunk.size <= want) {
                chunk
            } else {
                one.setRest(chunk, want)
                chunk.copyOfRange(0, want)
            }
        } catch (error: Throwable) {
            val cause = if (error is java.util.concurrent.CompletionException) error.cause ?: error else error
            val timed = cause is java.net.http.HttpTimeoutException || cause is java.util.concurrent.TimeoutException
            one.fault = when {
                timed && pieceWins -> latePart(kotlin.comparisons.maxOf(0L, pieceTimeout))
                timed -> late(one.timeout)
                else -> failed(error)
            }
            one.done = true
            one.clearRest()
            one.body.cancel()
            ByteArray(0)
        }
    }

    fun fault(ticket: Long): MutableList<String> {
        val one = held[ticket] ?: return kotlin.collections.mutableListOf("gone", "no exchange $ticket is held")
        if (one.done) held.remove(ticket)
        return one.fault
    }

    fun cancel(ticket: Long) {
        val one = held.remove(ticket) ?: return
        one.clearRest()
        one.body.cancel()
    }
}
