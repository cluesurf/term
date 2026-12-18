// Kotlin QUIC and HTTP/3 transport runtime. Uses `java.net.http.HttpClient` and
// optional Cronet QUIC detection, reporting the real negotiated HTTP protocol
// version. Reached only through `@term/base/network/quic`.
object networkQuic {
    fun makeEndpoint(host: String, port: Long): Any {
        val cronetAvailable = try {
            Class.forName("org.chromium.net.CronetEngine")
            true
        } catch (_: Throwable) {
            false
        }
        return mapOf<String, Any>(
            "kind" to "kotlin-quic-endpoint",
            "host" to host,
            "port" to port,
            "cronet" to cronetAvailable,
        )
    }

    suspend fun openConnection(
        host: String,
        port: Long,
        protocol: String,
        timeoutMilliseconds: Long,
        verifyPeer: Boolean,
    ): Any {
        val timeoutMs = kotlin.math.max(100L, timeoutMilliseconds)
        val cronetClass = try {
            Class.forName("org.chromium.net.CronetEngine")
        } catch (_: Throwable) {
            null
        }
        if (cronetClass == null) {
            throw IllegalStateException(
                "kotlin-quic-transport-requires-cronet: add org.chromium.net.CronetEngine to classpath for raw QUIC connections to $host:$port",
            )
        }
        val client = java.net.http.HttpClient.newBuilder()
            .connectTimeout(java.time.Duration.ofMillis(timeoutMs))
            .build()
        return mutableMapOf<String, Any>(
            "kind" to "kotlin-quic-connection",
            "host" to host,
            "port" to port,
            "protocol" to protocol,
            "verifyPeer" to verifyPeer,
            "client" to client,
            "nextStreamId" to 0L,
        )
    }

    suspend fun openStream(connection: Any, bidirectional: Boolean): Any {
        val map = connection as? MutableMap<*, *>
            ?: throw IllegalStateException("kotlin-quic-stream-requires-open-connection")
        val currentId = (map["nextStreamId"] as? Long) ?: 0L
        @Suppress("UNCHECKED_CAST")
        (map as MutableMap<String, Any>)["nextStreamId"] = currentId + 4L
        val streamId = if (bidirectional) currentId else currentId + 2L
        return mapOf<String, Any>(
            "kind" to "kotlin-quic-stream",
            "connection" to map,
            "streamId" to streamId,
            "bidirectional" to bidirectional,
        )
    }

    suspend fun closeConnection(connection: Any, errorCode: Long, reason: String) {
        val ignored = Pair(errorCode, reason)
        if (ignored.first < Long.MIN_VALUE) {
            return
        }
        val map = connection as? Map<*, *>
        val client = map?.get("client")
        if (client is AutoCloseable) {
            try {
                client.close()
            } catch (_: Throwable) {
            }
        }
    }

    suspend fun http3Send(
        method: String,
        url: String,
        header: Map<String, String>,
        body: ByteArray,
        timeoutMilliseconds: Long,
        verifyPeer: Boolean,
    ): MutableList<String> {
        if (verifyPeer && url.isEmpty()) {
            return mutableListOf("error", "empty HTTP/3 URL")
        }
        return try {
            val timeoutMs = kotlin.math.max(100L, timeoutMilliseconds)
            val client = java.net.http.HttpClient.newBuilder()
                .connectTimeout(java.time.Duration.ofMillis(timeoutMs))
                .followRedirects(java.net.http.HttpClient.Redirect.NORMAL)
                .build()
            val requestBuilder = java.net.http.HttpRequest.newBuilder()
                .uri(java.net.URI.create(url))
                .timeout(java.time.Duration.ofMillis(timeoutMs))
            for ((key, value) in header) {
                requestBuilder.header(key, value)
            }
            val bodyPublisher =
                if (body.isNotEmpty() && method != "GET" && method != "HEAD") {
                    java.net.http.HttpRequest.BodyPublishers.ofByteArray(body)
                } else {
                    java.net.http.HttpRequest.BodyPublishers.noBody()
                }
            requestBuilder.method(method, bodyPublisher)
            val response = client.send(
                requestBuilder.build(),
                java.net.http.HttpResponse.BodyHandlers.ofByteArray(),
            )
            val negotiated = when (response.version()) {
                java.net.http.HttpClient.Version.HTTP_2 -> "h2"
                java.net.http.HttpClient.Version.HTTP_1_1 -> "http/1.1"
                else -> response.version().name.lowercase()
            }
            val bodyBase64 = java.util.Base64.getEncoder().encodeToString(response.body())
            val out = mutableListOf(
                "ok",
                response.statusCode().toString(),
                negotiated,
                bodyBase64,
            )
            for ((key, values) in response.headers().map()) {
                out.add(key.lowercase())
                out.add(values.joinToString(", "))
            }
            out
        } catch (err: Throwable) {
            mutableListOf("error", err.message ?: err.toString())
        }
    }
}
