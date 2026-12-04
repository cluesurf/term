// HTTP server runtime for the kotlin target, over Ktor's CIO engine -- the kotlin ecosystem's server, and
// coroutine-native, which is the same concurrency model the rest of this target uses.
//
// WHAT com.sun.net.httpserver DID NOT DO. The previous shim used the JDK's built-in server, which is genuinely
// built in and genuinely a toy: a thread per request, no HTTP/2, no coroutine integration (so every `suspend`
// handler had to be bridged by blocking a thread), and a TLS story that is an `HttpsConfigurator` nobody wants to
// write. It also passed an EMPTY header map to the handler, so no Term handler could read a header at all.
//
// Reached only through the public network/server API. See note/project/term/stdlib/native-async-file-and-server.md.
import io.ktor.http.ContentType
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.call
import io.ktor.server.application.install
import io.ktor.server.cio.CIO
import io.ktor.server.cio.CIOApplicationEngine
import io.ktor.server.engine.EmbeddedServer
import io.ktor.server.engine.embeddedServer
import io.ktor.server.engine.connector
import io.ktor.server.engine.sslConnector
import io.ktor.server.request.receiveText
import io.ktor.server.request.uri
import io.ktor.server.response.header
import io.ktor.server.response.respondBytes
import io.ktor.server.response.respondBytesWriter
import io.ktor.server.response.respondText
import io.ktor.server.routing.Routing
import io.ktor.server.routing.route
import io.ktor.server.routing.routing
import io.ktor.utils.io.writeFully

// NO TERM FORM IS NAMED HERE (item term-self-host-001-1218). This file is spliced into the emitted program as source,
// and a form's name there is not its own: loaded beside network/http, the server's `response` is `Response__in0_1`.
// The handler is the native module's `answer-plain` over the program's (network/server/plain): the request goes in
// as its parts (method, url, path, query, headers, body, dock), the response comes back as
// `[status, body, hex, stream, name, value, ...]`, `hex` a bytes body (item 1326), `stream` the number of an event
// stream that is the body, empty for none (item 1048).
typealias ServerHandler =
  (String, String, String, String, MutableMap<String, String>, String, Any) -> MutableList<String>

object runtime {
  // a running server: the engine, so `stop` has something to stop, and the port it bound
  class Running(
    val engine: EmbeddedServer<CIOApplicationEngine, CIOApplicationEngine.Configuration>?,
    val port: Int,
    // the handler its requests are answered by, which owns the event streams they opened (item 1048)
    val owner: Any? = null,
    // completed by `stop`: until then the server holds the program's loop open (item 1810)
    val closed: java.util.concurrent.CompletableFuture<Unit> = java.util.concurrent.CompletableFuture(),
  )

  // A LISTENING SERVER KEEPS THE LOOP OPEN, as a listening server keeps node's (item term-self-host-001-1810): a
  // flow that waits on what a handler will send (a channel receive) is waiting on work the server can still finish.
  // The hold is a wait on `closed` through `termLoop.await`, counted with the timers and the hand-backs, so the loop
  // sleeps until a handler posts to it rather than stopping with "waits on work that nothing can finish"
  private fun hold(closed: java.util.concurrent.CompletableFuture<Unit>) {
    val held: suspend () -> Unit = { termLoop.await(closed) }
    held.startCoroutine(kotlin.coroutines.Continuation<Unit>(kotlin.coroutines.EmptyCoroutineContext) {})
  }

  // THE EVENT STREAMS (network/server `open-stream`, item term-self-host-001-1048). A stream is a channel of chunks:
  // the program's writes send into it from its own thread, and the answer that names it writes them to the peer as
  // they come (respondBytesWriter), until the channel is closed. It is over once it is shut, or once a write to its
  // peer threw (the peer left), which closes it, so a later send fails
  class Flow {
    val chunks = kotlinx.coroutines.channels.Channel<ByteArray>(kotlinx.coroutines.channels.Channel.UNLIMITED)
    @Volatile var over = false
    @Volatile var taken = false
    @Volatile var owner: Any? = null
  }

  private val flows = java.util.concurrent.ConcurrentHashMap<Long, Flow>()
  private val flowNext = java.util.concurrent.atomic.AtomicLong(1L)

  // a new stream's number
  fun flow(): Long {
    val id = flowNext.getAndIncrement()
    flows[id] = Flow()

    return id
  }

  // write a chunk: false once the stream is over
  fun feed(id: Long, chunk: String): Boolean {
    val flow = flows[id] ?: return false
    if (flow.over) {
      return false
    }
    if (!flow.chunks.trySend(chunk.toByteArray(Charsets.UTF_8)).isSuccess) {
      flow.over = true
      flows.remove(id)

      return false
    }

    return true
  }

  // close the stream: its body ends once what came before is written
  fun shut(id: Long) {
    val flow = flows.remove(id) ?: return
    flow.over = true
    flow.chunks.close()
  }

  // whether the stream is over
  fun gone(id: Long): Boolean {
    val flow = flows[id] ?: return true

    return flow.over
  }

  // the stream `id` names, taken once by the answer that is its body
  private fun taken(id: Long, owner: Any): Flow? {
    val flow = flows[id] ?: return null
    kotlin.synchronized(flow) {
      if (flow.over || flow.taken) {
        return null
      }
      flow.taken = true
      flow.owner = owner
    }

    return flow
  }

  // a write to the peer threw: the stream is over
  private fun lost(flow: Flow) {
    flow.over = true
    flows.entries.removeIf { it.value === flow }
    flow.chunks.close()
  }

  // Run the server and block for the life of the process: the entry point of a server binary.
  fun serve(
    port: Long,
    host: String,
    handler: ServerHandler,
    secure: Boolean,
    certificate: String,
    key: String,
  ) {
    build(port, host, handler, secure, certificate, key).start(wait = true)
  }

  // Bind the port and answer, without blocking.
  suspend fun start(
    port: Long,
    host: String,
    handler: ServerHandler,
    secure: Boolean,
    certificate: String,
    key: String,
  ): Running {
    val engine = build(port, host, handler, secure, certificate, key)
    // Ktor's start binds before it returns, so the port is taken when `start` answers
    engine.start(wait = false)
    // the port it is bound to, which is the OS's choice when port 0 was asked (item 1326)
    val bound = engine.engine.resolvedConnectors().firstOrNull()?.port ?: port.toInt()

    val running = Running(engine, bound, handler)
    hold(running.closed)

    return running
  }

  // the port a started server is bound to: the OS's choice when `start` asked for port 0 (item 1326)
  fun port(server: Running): Long {
    return server.port.toLong()
  }

  // An event stream still open on it is shut first, as on every backend: its request never ends on its own
  suspend fun stop(server: Running) {
    val owner = server.owner
    if (owner != null) {
      for ((id, flow) in flows.entries.toList()) {
        if (flow.owner === owner) {
          shut(id)
        }
      }
    }
    server.engine?.stop(1000L, 2000L)
    // the loop's hold is let go once the port is closed (a second stop finds it let go)
    server.closed.complete(Unit)
  }

  private fun build(
    port: Long,
    host: String,
    handler: ServerHandler,
    secure: Boolean,
    certificate: String,
    key: String,
  ): EmbeddedServer<CIOApplicationEngine, CIOApplicationEngine.Configuration> {
    val store = if (secure) keyStore(certificate, key) else null

    return embeddedServer(
      CIO,
      configure = {
        // SO_REUSEADDR, as node's listen, tokio's bind and NIO's server bootstrap set it (item 1206). CIO's default
        // is off, so a server started again on a port whose last server closed its kept-alive connections was
        // refused while those connections waited out TIME_WAIT
        reuseAddress = true
        if (store != null) {
          sslConnector(
            keyStore = store,
            keyAlias = "term",
            keyStorePassword = { PASSWORD.toCharArray() },
            privateKeyPassword = { PASSWORD.toCharArray() },
          ) {
            this.port = port.toInt()
            this.host = host
          }
        } else {
          connector {
            this.port = port.toInt()
            this.host = host
          }
        }
      },
    ) {
      routing {
        // ONE catch-all route. The Term API routes inside the handler (network/server/route, and the `dock`
        // routing DSL that lowers to a dispatcher), so Ktor's router is deliberately not used for dispatch: two
        // routers in one stack is how a request ends up matched twice and answered once.
        route("{...}") {
          handle {
            val body = call.receiveText()
            val headers = kotlin.collections.mutableMapOf<String, String>()

            for (name in call.request.headers.names()) {
              headers[name.lowercase()] = call.request.headers[name] ?: ""
            }

            val target = call.request.uri
            val split = target.indexOf('?')
            val said =
              handler(
                call.request.local.method.value,
                target,
                if (split >= 0) target.substring(0, split) else target,
                if (split >= 0) target.substring(split + 1) else "",
                headers,
                body,
                0L,
              )

            // `[status, body, hex, stream, name, value, ...]`; a status that does not read as one is a 500
            val read = said.getOrNull(0)?.trim()?.toDoubleOrNull()
            val status = if (read != null && read >= 100.0 && read <= 999.0) read.toInt() else 500
            // an event stream's number: its chunks are the body, written as they come until it is shut or its peer
            // leaves (item 1048)
            val flow = said.getOrNull(3)?.trim()?.toDoubleOrNull()?.let { taken(it.toLong(), handler) }
            var type: String? = null

            // appended, not set, so repeats survive: several set-cookie headers is the ordinary case and the
            // reason the Term response holds a LIST of headers rather than a map. A stream's content-type is Ktor's
            // to set, so it goes to respondBytesWriter instead
            var at = 4
            while (at + 1 < said.size) {
              if (flow != null && said[at].equals("content-type", ignoreCase = true)) {
                type = said[at + 1]
              } else {
                call.response.header(said[at], said[at + 1])
              }
              at += 2
            }

            if (flow != null) {
              call.respondBytesWriter(
                contentType = type?.let { ContentType.parse(it) },
                status = HttpStatusCode.fromValue(status),
              ) {
                try {
                  for (chunk in flow.chunks) {
                    writeFully(chunk)
                    flush()
                  }
                } catch (error: Throwable) {
                  lost(flow)
                }
              }

              return@handle
            }

            // a bytes body comes as hex, two digits a byte, and is sent as those bytes; a text body as text
            // (item 1326)
            val hex = said.getOrNull(2) ?: ""
            if (hex.isEmpty()) {
              call.respondText(
                said.getOrNull(1) ?: "",
                status = HttpStatusCode.fromValue(status),
              )
            } else {
              call.respondBytes(
                unhex(hex),
                status = HttpStatusCode.fromValue(status),
              )
            }
          }
        }
      }
    }
  }

  // bytes from their hex, two digits a byte, as network/server/plain writes a bytes body
  private fun unhex(text: String): ByteArray {
    val out = ByteArray(text.length / 2)
    for (at in out.indices) {
      out[at] = ((Character.digit(text[2 * at], 16) shl 4) or Character.digit(text[2 * at + 1], 16)).toByte()
    }

    return out
  }

  // The Term API takes a certificate and a key as PEM text, which is what every other backend's TLS wants. The
  // JVM wants a KeyStore, so this is the conversion, on JDK classes only.
  private const val PASSWORD = "term"

  private fun keyStore(certificate: String, key: String): java.security.KeyStore? {
    return try {
      val chain =
        java.security.cert.CertificateFactory.getInstance("X.509")
          .generateCertificates(
            java.io.ByteArrayInputStream(certificate.toByteArray(Charsets.UTF_8))
          )
          .toTypedArray()
      val body =
        key
          .replace("-----BEGIN PRIVATE KEY-----", "")
          .replace("-----END PRIVATE KEY-----", "")
          .replace("-----BEGIN RSA PRIVATE KEY-----", "")
          .replace("-----END RSA PRIVATE KEY-----", "")
          .replace("-----BEGIN EC PRIVATE KEY-----", "")
          .replace("-----END EC PRIVATE KEY-----", "")
          .replace(Regex("\\s"), "")
      val raw = java.util.Base64.getDecoder().decode(body)
      val spec = java.security.spec.PKCS8EncodedKeySpec(raw)
      // whichever algorithm the key actually is: RSA covers most certificates, EC the rest
      val private =
        try {
          java.security.KeyFactory.getInstance("RSA").generatePrivate(spec)
        } catch (error: kotlin.Exception) {
          java.security.KeyFactory.getInstance("EC").generatePrivate(spec)
        }
      val store = java.security.KeyStore.getInstance("PKCS12")
      store.load(null, PASSWORD.toCharArray())
      store.setKeyEntry("term", private, PASSWORD.toCharArray(), chain)

      store
    } catch (error: kotlin.Exception) {
      System.err.println("server tls: certificate or key did not parse")

      null
    }
  }
}
