// minimal-shim-ok: HttpURLConnection HTTP client with canonical SSRF and InetAddress post-DNS IP validation
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.SocketTimeoutException
import java.net.URI

// Android-safe HTTP primitive over java.net.HttpURLConnection (zero java.net.http.HttpClient references,
// avoiding NoClassDefFoundError on Android at every API level). Answers a flat list of text: `ok`, the status,
// the body, then each response header as a lower-case name and its value; or `refused` / `timeout` / `outage`
// and the host's message. Runs on the bounded runtime worker pool via `termLoop.handBack`.
object http {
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
            val host = normalizeHost(URI.create(rawUrl.trim()).host ?: return false)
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
        val uri = try { URI.create(cleaned) } catch (_: Throwable) {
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
        val resolved = try { InetAddress.getAllByName(host) } catch (_: Throwable) { return null }
        for (addr in resolved) {
            if (isBlockedAddressBytes(addr.address, allowLoopback)) {
                return "SSRF blocked: $host resolved to disallowed IP ${addr.hostAddress}"
            }
        }
        return null
    }

    private fun originOf(uri: URI): String {
        val scheme = uri.scheme?.lowercase() ?: ""
        val host = normalizeHost(uri.host ?: "")
        val port = if (uri.port > 0) uri.port else if (scheme == "https") 443 else 80
        return "$scheme://$host:$port"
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
        return termLoop.handBack {
            try {
                sendSync(method, url, body, header, timeout, allowLoopback)
            } catch (error: SocketTimeoutException) {
                kotlin.collections.mutableListOf("timeout", error.toString())
            } catch (error: Throwable) {
                kotlin.collections.mutableListOf("outage", error.toString())
            }
        }
    }

    private fun sendSync(
        method: String,
        url: String,
        body: String,
        header: Map<String, String>,
        timeout: Long,
        allowLoopback: Boolean,
    ): MutableList<String> {
        val waitMs = kotlin.comparisons.maxOf(1L, timeout).coerceAtMost(Int.MAX_VALUE.toLong()).toInt()
        var currentUrl = url
        var currentMethod = method.uppercase()
        var currentBody = body
        val outgoing = header.toMutableMap()
        for (hop in 0..10) {
            val refusal = validateAndResolve(currentUrl, allowLoopback)
            if (refusal != null) {
                return kotlin.collections.mutableListOf("refused", refusal)
            }
            val currentUri = URI.create(currentUrl)
            val prevOrigin = originOf(currentUri)
            val connection = currentUri.toURL().openConnection() as HttpURLConnection
            try {
                connection.connectTimeout = waitMs
                connection.readTimeout = waitMs
                connection.instanceFollowRedirects = false
                try {
                    connection.requestMethod = currentMethod
                } catch (_: java.net.ProtocolException) {
                    connection.requestMethod = "POST"
                    connection.setRequestProperty("X-HTTP-Method-Override", currentMethod)
                }
                for ((name, value) in outgoing) {
                    connection.setRequestProperty(name, value)
                }
                if (currentBody.isNotEmpty()) {
                    val payload = currentBody.toByteArray(Charsets.UTF_8)
                    connection.doOutput = true
                    connection.outputStream.use { stream ->
                        stream.write(payload)
                        stream.flush()
                    }
                }
                val status = connection.responseCode
                val location = connection.getHeaderField("Location")
                if ((status == 301 || status == 302 || status == 303 || status == 307 || status == 308) && !location.isNullOrBlank()) {
                    if (hop >= 10) {
                        return kotlin.collections.mutableListOf("outage", "too many redirects")
                    }
                    val nextUri = currentUri.resolve(location)
                    if (originOf(nextUri) != prevOrigin) {
                        outgoing.keys.removeIf { k ->
                            val low = k.lowercase()
                            low == "authorization" || low == "proxy-authorization" || low == "cookie" || low == "cookie2"
                        }
                    }
                    if (status == 303 || ((status == 301 || status == 302) && currentMethod == "POST")) {
                        currentMethod = "GET"
                        currentBody = ""
                    }
                    currentUrl = nextUri.toString()
                    continue
                }
                val stream = try {
                    if (status >= 400) connection.errorStream ?: connection.inputStream else connection.inputStream
                } catch (_: Throwable) {
                    connection.errorStream
                }
                val responseBody = if (stream != null) {
                    stream.use { input -> String(input.readBytes(), Charsets.UTF_8) }
                } else {
                    ""
                }
                val out = kotlin.collections.mutableListOf("ok", status.toString(), responseBody)
                for ((name, values) in connection.headerFields) {
                    if (name != null && values != null) {
                        out.add(name.lowercase())
                        out.add(values.joinToString(", "))
                    }
                }
                return out
            } finally {
                connection.disconnect()
            }
        }
        return kotlin.collections.mutableListOf("outage", "too many redirects")
    }
}
