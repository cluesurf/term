import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.SocketTimeoutException
import java.net.URI

// Android-safe HttpURLConnection primitive with fail-closed DNS SSRF pinning,
// manual redirect downgrade/credential guards, and a 16 MiB default body cap.
object http {
    private const val MAX_BODY_BYTES = 16 * 1024 * 1024
    private val sensitiveHeaders = setOf("host", "authorization", "proxy-authorization", "cookie", "cookie2")

    private fun isBlockedIpv4(a: Int, b: Int, c: Int, allowLoopback: Boolean): Boolean {
        if (a == 127) return !allowLoopback
        if (a == 0 || a == 10 || a >= 224 || (a == 100 && b in 64..127) || (a == 169 && b == 254)) return true
        if ((a == 172 && b in 16..31) || (a == 192 && (b == 168 || (b == 0 && c == 0)))) return true
        return a == 198 && (b == 18 || b == 19)
    }

    private fun isBlockedAddressBytes(bytes: ByteArray, allowLoopback: Boolean): Boolean {
        if (bytes.size == 4) return isBlockedIpv4(bytes[0].toInt() and 0xff, bytes[1].toInt() and 0xff, bytes[2].toInt() and 0xff, allowLoopback)
        if (bytes.size != 16) return true
        val s = IntArray(8) { i -> ((bytes[i * 2].toInt() and 0xff) shl 8) or (bytes[i * 2 + 1].toInt() and 0xff) }
        val z5 = s[0] == 0 && s[1] == 0 && s[2] == 0 && s[3] == 0 && s[4] == 0
        if (z5 && s[5] == 0 && s[6] == 0 && s[7] == 0) return true
        if (z5 && s[5] == 0 && s[6] == 0 && s[7] == 1) return !allowLoopback
        if (z5 && s[5] == 0) return true
        if (s[0] == 0 && s[1] == 0 && s[2] == 0 && s[3] == 0 && s[4] == 0xffff && s[5] == 0) return true
        if (z5 && s[5] == 0xffff) return isBlockedIpv4(bytes[12].toInt() and 0xff, bytes[13].toInt() and 0xff, bytes[14].toInt() and 0xff, false)
        if ((s[0] == 0x2001 && (s[1] == 0 || s[1] == 0x0db8)) || (s[0] == 0x0064 && s[1] == 0xff9b && s[2] == 0x0001)) return true
        if (s[0] == 0x0064 && s[1] == 0xff9b && s[2] == 0 && s[3] == 0 && s[4] == 0 && s[5] == 0) {
            return isBlockedIpv4(bytes[12].toInt() and 0xff, bytes[13].toInt() and 0xff, bytes[14].toInt() and 0xff, false)
        }
        if (s[0] == 0x2002) return isBlockedIpv4(bytes[2].toInt() and 0xff, bytes[3].toInt() and 0xff, bytes[4].toInt() and 0xff, false)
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

    private fun isIpLiteral(host: String): Boolean {
        if (host.contains(':')) return true
        val p = host.split('.')
        return p.size == 4 && p.all { it.isNotEmpty() && !(it.length > 1 && it.startsWith("0")) && it.toIntOrNull() in 0..255 }
    }

    private fun isExplicitLoopback(rawUrl: String): Boolean = try {
        val host = normalizeHost(URI.create(rawUrl.trim()).host ?: "")
        if (host == "localhost" || host.endsWith(".localhost") || host == "localhost.localdomain"
            || host == "ip6-localhost" || host == "ip6-loopback" || host == "::1") true
        else {
            val p = host.split('.')
            p.size == 4 && p.all { it.isNotEmpty() && !(it.length > 1 && it.startsWith("0")) && it.toIntOrNull() in 0..255 } && p[0].toInt() == 127
        }
    } catch (_: Throwable) { false }

    private fun validateAndPin(rawUrl: String, allowLoopback: Boolean): Triple<URI?, String?, String?> {
        val cleaned = rawUrl.trim()
        if (cleaned.isEmpty() || cleaned.any { it.code < 32 || it.code == 127 }) {
            return Triple(null, null, "SSRF blocked: URL is empty or contains control characters")
        }
        val uri = try { URI.create(cleaned) } catch (_: Throwable) { return Triple(null, null, "SSRF blocked: invalid URL") }
        val scheme = uri.scheme?.lowercase() ?: ""
        if (scheme != "http" && scheme != "https") return Triple(null, null, "SSRF blocked: disallowed scheme $scheme")
        if (uri.rawUserInfo != null || uri.userInfo != null) return Triple(null, null, "SSRF blocked: URL credentials are disallowed")
        val rawHost = uri.host ?: return Triple(null, null, "SSRF blocked: URL has no host")
        val host = normalizeHost(rawHost)
        if (host.isEmpty() || host.startsWith("-") || host == "metadata.google.internal" || host == "metadata.goog"
            || host == "metadata" || host == "instance-data" || host.endsWith(".local") || host.endsWith(".internal")) {
            return Triple(null, null, "SSRF blocked: host $rawHost is disallowed")
        }
        if ((host == "localhost" || host.endsWith(".localhost") || host == "localhost.localdomain"
            || host == "ip6-localhost" || host == "ip6-loopback") && !allowLoopback) {
            return Triple(null, null, "SSRF blocked: loopback host $rawHost is disallowed")
        }
        if (host.contains(":ffff:") || host.startsWith("0x") || host.toLongOrNull() != null) {
            return Triple(null, null, "SSRF blocked: IPv4-mapped or obfuscated IP host $rawHost is disallowed")
        }
        val dotParts = host.split('.')
        if (dotParts.size in 2..4 && dotParts.all { it.isNotEmpty() && (it.startsWith("0x") || it.all(Char::isDigit)) }) {
            val strict = dotParts.size == 4 && dotParts.all { !(it.length > 1 && it.startsWith("0")) && it.toIntOrNull() in 0..255 }
            if (!strict) return Triple(null, null, "SSRF blocked: obfuscated IPv4 host $rawHost is disallowed")
        }
        val resolved = try { InetAddress.getAllByName(host) } catch (_: Throwable) {
            return Triple(null, null, "SSRF blocked: DNS resolution failed for $host")
        }
        if (resolved.isEmpty()) return Triple(null, null, "SSRF blocked: DNS resolution returned no addresses for $host")
        for (addr in resolved) {
            if (isBlockedAddressBytes(addr.address, allowLoopback)) {
                return Triple(null, null, "SSRF blocked: $host resolved to disallowed IP ${addr.hostAddress}")
            }
        }
        val hostHeader = if (uri.port > 0) "$rawHost:${uri.port}" else rawHost
        if (isIpLiteral(host)) return Triple(uri, hostHeader, null)
        if (scheme == "https") return Triple(null, null, "SSRF blocked: HttpURLConnection cannot pin resolved IP for HTTPS hostname $host")
        val ip = resolved[0].hostAddress
        val ipLit = if (ip.contains(':')) "[$ip]" else ip
        val pinned = URI(scheme, null, ipLit, uri.port, uri.rawPath, uri.rawQuery, null)
        return Triple(pinned, hostHeader, null)
    }

    private fun originOf(uri: URI): String {
        val scheme = uri.scheme?.lowercase() ?: ""
        val host = normalizeHost(uri.host ?: "")
        val port = if (uri.port > 0) uri.port else if (scheme == "https") 443 else 80
        return "$scheme://$host:$port"
    }

    suspend fun request(method: String, url: String, body: String, header: Map<String, String>, timeout: Long): MutableList<String> {
        return requestPinned(method, url, body, header, timeout, isExplicitLoopback(url))
    }

    suspend fun requestPinned(
        method: String, url: String, body: String, header: Map<String, String>, timeout: Long, allowLoopback: Boolean,
    ): MutableList<String> = fateLoop.handBack {
        try {
            sendSync(method, url, body, header, timeout, allowLoopback)
        } catch (error: SocketTimeoutException) {
            kotlin.collections.mutableListOf("timeout", error.toString())
        } catch (error: Throwable) {
            kotlin.collections.mutableListOf("outage", error.toString())
        }
    }

    private fun readBounded(stream: java.io.InputStream): Pair<String?, Int> {
        val out = java.io.ByteArrayOutputStream()
        val buf = ByteArray(16384)
        var total = 0
        while (true) {
            val n = stream.read(buf)
            if (n < 0) break
            total += n
            if (total > MAX_BODY_BYTES) return Pair(null, total)
            out.write(buf, 0, n)
        }
        return Pair(String(out.toByteArray(), Charsets.UTF_8), total)
    }

    private fun sendSync(
        method: String, url: String, body: String, header: Map<String, String>, timeout: Long, allowLoopback: Boolean,
    ): MutableList<String> {
        val waitMs = kotlin.comparisons.maxOf(1L, timeout).coerceAtMost(Int.MAX_VALUE.toLong()).toInt()
        var currentUrl = url; var currentMethod = method.uppercase(); var currentBody = body
        val outgoing = header.toMutableMap()
        for (hop in 0..10) {
            val (pinnedUri, hostHeader, refusal) = validateAndPin(currentUrl, allowLoopback)
            if (refusal != null || pinnedUri == null) return kotlin.collections.mutableListOf("refused", refusal ?: "SSRF blocked")
            val currentUri = URI.create(currentUrl)
            val prevScheme = currentUri.scheme?.lowercase() ?: ""
            val prevOrigin = originOf(currentUri)
            val connection = pinnedUri.toURL().openConnection() as HttpURLConnection
            try {
                connection.connectTimeout = waitMs; connection.readTimeout = waitMs; connection.instanceFollowRedirects = false
                try { connection.requestMethod = currentMethod } catch (_: java.net.ProtocolException) {
                    connection.requestMethod = "POST"; connection.setRequestProperty("X-HTTP-Method-Override", currentMethod)
                }
                for ((name, value) in outgoing) connection.setRequestProperty(name, value)
                if (hostHeader != null && outgoing.keys.none { it.equals("host", ignoreCase = true) }) {
                    connection.setRequestProperty("Host", hostHeader)
                }
                if (currentBody.isNotEmpty()) {
                    connection.doOutput = true
                    connection.outputStream.use { it.write(currentBody.toByteArray(Charsets.UTF_8)); it.flush() }
                }
                val status = connection.responseCode
                val location = connection.getHeaderField("Location")
                if ((status == 301 || status == 302 || status == 303 || status == 307 || status == 308) && !location.isNullOrBlank()) {
                    if (hop >= 10) return kotlin.collections.mutableListOf("outage", "too many redirects")
                    val nextUri = currentUri.resolve(location)
                    if (prevScheme == "https" && (nextUri.scheme?.lowercase() ?: "") != "https") {
                        return kotlin.collections.mutableListOf("refused", "SSRF blocked: redirect downgraded scheme from https")
                    }
                    if (originOf(nextUri) != prevOrigin) outgoing.keys.removeIf { sensitiveHeaders.contains(it.lowercase()) }
                    if (status == 303 || ((status == 301 || status == 302) && currentMethod == "POST")) {
                        currentMethod = "GET"; currentBody = ""
                    }
                    currentUrl = nextUri.toString(); continue
                }
                if (connection.contentLengthLong > MAX_BODY_BYTES.toLong()) {
                    return kotlin.collections.mutableListOf("excess", connection.contentLengthLong.toString())
                }
                val stream = try {
                    if (status >= 400) connection.errorStream ?: connection.inputStream else connection.inputStream
                } catch (_: Throwable) { connection.errorStream }
                val responseBody = if (stream != null) {
                    val (text, total) = stream.use { readBounded(it) }
                    if (text == null) return kotlin.collections.mutableListOf("excess", total.toString())
                    text
                } else ""
                val out = kotlin.collections.mutableListOf("ok", status.toString(), responseBody)
                for ((name, values) in connection.headerFields) {
                    if (name != null && values != null) { out.add(name.lowercase()); out.add(values.joinToString(", ")) }
                }
                return out
            } finally { connection.disconnect() }
        }
        return kotlin.collections.mutableListOf("outage", "too many redirects")
    }
}
