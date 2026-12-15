import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URI

// Android-safe HTTP primitive over java.net.HttpURLConnection (zero java.net.http.HttpClient references,
// avoiding NoClassDefFoundError on Android at every API level). Answers a flat list of text: `ok`, the status,
// the body, then each response header as a lower-case name and its value; or `timeout` / `outage` and the host's
// message. Runs on the bounded runtime worker pool via `termLoop.handBack` so the coroutine loop never blocks.
object http {
    suspend fun request(method: String, url: String, body: String, header: Map<String, String>, timeout: Long): MutableList<String> {
        return termLoop.handBack {
            try {
                sendSync(method, url, body, header, timeout)
            } catch (error: SocketTimeoutException) {
                kotlin.collections.mutableListOf("timeout", error.toString())
            } catch (error: Throwable) {
                kotlin.collections.mutableListOf("outage", error.toString())
            }
        }
    }

    private fun sendSync(method: String, url: String, body: String, header: Map<String, String>, timeout: Long): MutableList<String> {
        val waitMs = kotlin.comparisons.maxOf(1L, timeout).coerceAtMost(Int.MAX_VALUE.toLong()).toInt()
        val connection = URI.create(url).toURL().openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = waitMs
            connection.readTimeout = waitMs
            connection.instanceFollowRedirects = false
            val upper = method.uppercase()
            try {
                connection.requestMethod = upper
            } catch (_: java.net.ProtocolException) {
                // Standard JDK HttpURLConnection rejects PATCH; fall back to POST with override header
                connection.requestMethod = "POST"
                connection.setRequestProperty("X-HTTP-Method-Override", upper)
            }
            for ((name, value) in header) {
                connection.setRequestProperty(name, value)
            }
            if (body.isNotEmpty()) {
                val payload = body.toByteArray(Charsets.UTF_8)
                connection.doOutput = true
                connection.outputStream.use { stream ->
                    stream.write(payload)
                    stream.flush()
                }
            }
            val status = connection.responseCode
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
}
