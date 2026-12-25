// minimal-shim-ok: java.net.http.HttpClient exchange with InetAddress post-DNS SSRF validation and manual safe redirect loop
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
    private val sensitiveHeaders = setOf("authorization", "proxy-authorization", "cookie", "cookie2")

    private val plainNoFollowClient: java.net.http.HttpClient by kotlin.lazy {
        java.net.http.HttpClient.newBuilder()
            .followRedirects(java.net.http.HttpClient.Redirect.NEVER)
            .version(java.net.http.HttpClient.Version.HTTP_1_1)
            .build()
    }
    private val secureNoFollowClient: java.net.http.HttpClient by kotlin.lazy {
        java.net.http.HttpClient.newBuilder()
            .followRedirects(java.net.http.HttpClient.Redirect.NEVER)
            .build()
    }

    private fun isBlockedIpv4(a: Int, b: Int, c: Int, allowLoopback: Boolean): Boolean {
        if (a == 127) return !allowLoopback
        if (a == 0 || a == 10 || a >= 224) return true
        if (a == 100 && b in 64..127) return true
        if (a == 169 && b == 254) return true
        if (a == 172 && b in 16..31) return true
        if (a == 192 && (b == 168 || (b == 0 && c == 0))) return true
        if (a == 198 && (b == 18 || b == 19)) return true
        return false
    }

    private fun isBlockedAddressBytes(bytes: ByteArray, allowLoopback: Boolean): Boolean {
        if (bytes.size == 4) {
            return isBlockedIpv4(bytes[0].toInt() and 0xff, bytes[1].toInt() and 0xff, bytes[2].toInt() and 0xff, allowLoopback)
        }
        if (bytes.size != 16) return true
        val s = IntArray(8) { i -> ((bytes[i * 2].toInt() and 0xff) shl 8) or (bytes[i * 2 + 1].toInt() and 0xff) }
        val firstFiveZero = s[0] == 0 && s[1] == 0 && s[2] == 0 && s[3] == 0 && s[4] == 0
        if (firstFiveZero && s[5] == 0 && s[6] == 0 && s[7] == 0) return true
        if (firstFiveZero && s[5] == 0 && s[6] == 0 && s[7] == 1) return !allowLoopback
        if (firstFiveZero && s[5] == 0) return true
        if (firstFiveZero && s[5] == 0xffff) {
            return isBlockedIpv4(bytes[12].toInt() and 0xff, bytes[13].toInt() and 0xff, bytes[14].toInt() and 0xff, false)
        }
        if (s[0] == 0x0064 && s[1] == 0xff9b && s[2] == 0x0001) return true
        if (s[0] == 0x0064 && s[1] == 0xff9b && s[2] == 0 && s[3] == 0 && s[4] == 0 && s[5] == 0) {
            return isBlockedIpv4(bytes[12].toInt() and 0xff, bytes[13].toInt() and 0xff, bytes[14].toInt() and 0xff, false)
        }
        if (s[0] == 0x2002) {
            return isBlockedIpv4(bytes[2].toInt() and 0xff, bytes[3].toInt() and 0xff, bytes[4].toInt() and 0xff, false)
        }
        if (s[0] == 0x0100 && s[1] == 0 && s[2] == 0 && s[3] == 0) return true
        return s[0] >= 0xfc00
    }

    private fun normalizeHost(raw: String): String {
        var host = raw.trim().lowercase()
        if (host.startsWith("[")) {
            if (!host.endsWith("]")) return ""
            host = host.substring(1, host.length - 1)
        }
        val pct = host.indexOf('%')
        if (pct >= 0) host = host.substring(0, pct)
        while (host.endsWith(".")) host = host.dropLast(1)
        return host
    }

    private fun isExplicitLoopback(rawUrl: String): Boolean {
        return try {
            val host = normalizeHost(java.net.URI.create(rawUrl.trim()).host ?: return false)
            if (host == "localhost" || host.endsWith(".localhost") || host == "localhost.localdomain"
                || host == "ip6-localhost" || host == "ip6-loopback" || host == "::1") {
                return true
            }
            val parts = host.split('.')
            parts.size == 4 && parts.all { it.isNotEmpty() && !(it.length > 1 && it.startsWith("0")) && it.toIntOrNull() in 0..255 }
                && parts[0].toInt() == 127
        } catch (_: Throwable) {
            false
        }
    }

    private fun validateAndResolve(rawUrl: String, allowLoopback: Boolean): String? {
        val cleaned = rawUrl.trim()
        if (cleaned.isEmpty() || cleaned.any { it.code < 32 || it.code == 127 }) {
            return "SSRF blocked: URL is empty or contains control characters"
        }
        val uri = try { java.net.URI.create(cleaned) } catch (_: Throwable) {
            return "SSRF blocked: invalid URL"
        }
        val scheme = uri.scheme?.lowercase() ?: ""
        if (scheme != "http" && scheme != "https") {
            return "SSRF blocked: disallowed scheme $scheme"
        }
        if (uri.rawUserInfo != null || uri.userInfo != null) {
            return "SSRF blocked: URL credentials are disallowed"
        }
        val rawHost = uri.host ?: return "SSRF blocked: URL has no host"
        val host = normalizeHost(rawHost)
        if (host.isEmpty() || host.startsWith("-") || host == "metadata.google.internal"
            || host == "metadata.goog" || host == "metadata" || host == "instance-data"
            || host.endsWith(".local") || host.endsWith(".internal")) {
            return "SSRF blocked: host $rawHost is disallowed"
        }
        if ((host == "localhost" || host.endsWith(".localhost") || host == "localhost.localdomain"
            || host == "ip6-localhost" || host == "ip6-loopback") && !allowLoopback) {
            return "SSRF blocked: loopback host $rawHost is disallowed"
        }
        if (host.contains(":ffff:") || host.startsWith("0x") || host.toLongOrNull() != null) {
            return "SSRF blocked: IPv4-mapped or obfuscated IP host $rawHost is disallowed"
        }
        val dotParts = host.split('.')
        if (dotParts.size in 2..4 && dotParts.all { it.isNotEmpty() && (it.startsWith("0x") || it.all(Char::isDigit)) }) {
            val isStrictCanonical = dotParts.size == 4 && dotParts.all { !(it.length > 1 && it.startsWith("0")) && it.toIntOrNull() in 0..255 }
            if (!isStrictCanonical) {
                return "SSRF blocked: obfuscated IPv4 host $rawHost is disallowed"
            }
        }
        val resolved = try { java.net.InetAddress.getAllByName(host) } catch (_: Throwable) { return null }
        for (addr in resolved) {
            if (isBlockedAddressBytes(addr.address, allowLoopback)) {
                return "SSRF blocked: $host resolved to disallowed IP ${addr.hostAddress}"
            }
        }
        return null
    }

    private fun originOf(uri: java.net.URI): String {
        val scheme = uri.scheme?.lowercase() ?: ""
        val host = normalizeHost(uri.host ?: "")
        val port = if (uri.port > 0) uri.port else if (scheme == "https") 443 else 80
        return "$scheme://$host:$port"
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

    private fun made(method: String, url: String, publisher: java.net.http.HttpRequest.BodyPublisher, header: Map<String, String>, wait: java.time.Duration): java.net.http.HttpRequest {
        val builder = java.net.http.HttpRequest.newBuilder().uri(java.net.URI.create(url)).timeout(wait)
        for ((name, value) in header) builder.header(name, value)
        builder.method(method, publisher)
        return builder.build()
    }

    private fun client(url: String): java.net.http.HttpClient {
        val plain = url.startsWith("http://", ignoreCase = true)
        return if (plain) plainNoFollowClient else secureNoFollowClient
    }

    private suspend fun <T> within(future: java.util.concurrent.CompletableFuture<T>, limit: Long): T {
        return try {
            termLoop.await(future.orTimeout(limit, java.util.concurrent.TimeUnit.MILLISECONDS))
        } catch (error: Throwable) {
            future.cancel(true)
            throw error
        }
    }

    suspend fun request(method: String, url: String, body: String, header: Map<String, String>, timeout: Long): MutableList<String> {
        val allowLoopback = isExplicitLoopback(url)
        return requestPinned(method, url, body, header, timeout, allowLoopback)
    }

    suspend fun requestPinned(
        method: String,
        url: String,
        body: String,
        header: Map<String, String>,
        timeout: Long,
        allowLoopback: Boolean,
    ): MutableList<String> {
        return try {
            val refusal = termLoop.handBack { validateAndResolve(url, allowLoopback) }
            if (refusal != null) return kotlin.collections.mutableListOf("refused", refusal)
            val limit = kotlin.comparisons.maxOf(1L, timeout)
            val wait = java.time.Duration.ofMillis(limit)
            val publisher =
                if (body.isEmpty()) java.net.http.HttpRequest.BodyPublishers.noBody()
                else java.net.http.HttpRequest.BodyPublishers.ofString(body)
            val asked = client(url).sendAsync(made(method, url, publisher, header, wait), java.net.http.HttpResponse.BodyHandlers.ofString())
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
        val allowLoopback = isExplicitLoopback(url)
        return openPinned(method, url, body, header, timeout, follow, allowLoopback)
    }

    suspend fun openPinned(
        method: String,
        url: String,
        body: ByteArray,
        header: Map<String, String>,
        timeout: Long,
        follow: Boolean,
        allowLoopback: Boolean,
    ): MutableList<String> {
        return try {
            send(method, url, body, header, timeout, follow, allowLoopback)
        } catch (error: Throwable) {
            failed(error)
        }
    }

    private suspend fun send(
        method: String,
        url: String,
        body: ByteArray,
        header: Map<String, String>,
        timeout: Long,
        follow: Boolean,
        allowLoopback: Boolean,
    ): MutableList<String> {
        val limit = kotlin.comparisons.maxOf(1L, timeout)
        val deadline = System.nanoTime() + limit * 1_000_000L
        var currentUrl = url
        var currentMethod = method.uppercase()
        var currentBody = body
        val outgoing = kotlin.collections.LinkedHashMap<String, String>(header)

        for (hop in 0..10) {
            val refusal = termLoop.handBack { validateAndResolve(currentUrl, allowLoopback) }
            if (refusal != null) return kotlin.collections.mutableListOf("refused", refusal)
            val leftMs = (deadline - System.nanoTime()) / 1_000_000L
            if (leftMs <= 0L) return late(limit)
            val wait = java.time.Duration.ofMillis(leftMs)
            val publisher =
                if (currentBody.isEmpty()) java.net.http.HttpRequest.BodyPublishers.noBody()
                else java.net.http.HttpRequest.BodyPublishers.ofByteArray(currentBody)
            val asked = client(currentUrl).sendAsync(
                made(currentMethod, currentUrl, publisher, outgoing, wait),
                java.net.http.HttpResponse.BodyHandler { HttpExchangeBody() }
            )
            val response = within(asked, leftMs)
            val status = response.statusCode()
            val location = response.headers().firstValue("location").orElse("")
            val isRedirect = status == 301 || status == 302 || status == 303 || status == 307 || status == 308
            if (follow && isRedirect && location.isNotEmpty()) {
                response.body().cancel()
                if (hop >= 10) return kotlin.collections.mutableListOf("outage", "too many redirects")
                val prevUri = java.net.URI.create(currentUrl)
                val nextUri = prevUri.resolve(location)
                if (originOf(nextUri) != originOf(prevUri)) {
                    val toStrip = outgoing.keys.filter { sensitiveHeaders.contains(it.lowercase()) }
                    for (k in toStrip) outgoing.remove(k)
                }
                if (status == 303 || ((status == 301 || status == 302) && currentMethod == "POST")) {
                    currentMethod = "GET"
                    currentBody = ByteArray(0)
                }
                currentUrl = nextUri.toString()
                continue
            }
            val ticket = next.incrementAndGet()
            held[ticket] = HttpExchangeHeld(response.body(), deadline, limit)
            val out = kotlin.collections.mutableListOf("ok", ticket.toString(), status.toString())
            for ((name, values) in response.headers().map()) {
                out.add(name.lowercase())
                out.add(values.joinToString(", "))
            }
            return out
        }
        return kotlin.collections.mutableListOf("outage", "too many redirects")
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
