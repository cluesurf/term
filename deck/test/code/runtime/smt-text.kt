// Persistent incremental Z3 bridge on Kotlin (`@term/test/native/kotlin/smt-text`).
//
// Maintains one warm `z3 -in -memory:<MB>` child process synchronized across callers,
// framing each script inside `(push 1)` / `(pop 1)` + `(echo "__TERM_SMT_FRAME_END__")`
// with bounded timeout and memory, automatic restart on crash/timeout/error, and clean
// `"unavailable"` refusal when `z3` is absent or `TERM_Z3_DISABLED=1`.
import java.io.BufferedReader
import java.io.BufferedWriter
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

object smtText {
    private const val FRAME_SENTINEL = "__TERM_SMT_FRAME_END__"
    private const val DEFAULT_TIMEOUT_MS = 5000L
    private const val DEFAULT_MEMORY_MB = 512L

    private class Z3Session(
        val process: Process,
        val writer: BufferedWriter,
        val reader: BufferedReader
    ) {
        fun terminate() {
            try {
                writer.close()
            } catch (_: Exception) {
            }
            try {
                process.destroyForcibly()
            } catch (_: Exception) {
            }
        }
    }

    private val lock = Any()
    private val readExecutor = Executors.newCachedThreadPool { runnable ->
        val thread = Thread(runnable, "term-z3-reader")
        thread.isDaemon = true
        thread
    }
    private var binaryMissing = false
    private var activeSession: Z3Session? = null

    init {
        Runtime.getRuntime().addShutdownHook(Thread {
            synchronized(lock) {
                activeSession?.terminate()
                activeSession = null
            }
        })
    }

    private fun configuredTimeoutMs(): Long {
        val raw = System.getenv("TERM_Z3_TIMEOUT_MS") ?: return DEFAULT_TIMEOUT_MS
        val parsed = raw.toLongOrNull() ?: return DEFAULT_TIMEOUT_MS
        return if (parsed > 0L) parsed else DEFAULT_TIMEOUT_MS
    }

    private fun configuredMemoryMb(): Long {
        val raw = System.getenv("TERM_Z3_MEMORY_MB") ?: return DEFAULT_MEMORY_MB
        val parsed = raw.toLongOrNull() ?: return DEFAULT_MEMORY_MB
        return if (parsed >= 64L) parsed else DEFAULT_MEMORY_MB
    }

    private fun isDisabled(): Boolean {
        return System.getenv("TERM_Z3_DISABLED") == "1"
    }

    private fun spawnSession(): Z3Session? {
        if (binaryMissing) return null
        val binary = System.getenv("TERM_Z3") ?: "z3"
        val memoryFlag = "-memory:${configuredMemoryMb()}"
        val process = try {
            ProcessBuilder(binary, "-in", memoryFlag)
                .redirectError(ProcessBuilder.Redirect.DISCARD)
                .start()
        } catch (_: Exception) {
            binaryMissing = true
            return null
        }
        return Z3Session(
            process = process,
            writer = BufferedWriter(OutputStreamWriter(process.outputStream, Charsets.UTF_8)),
            reader = BufferedReader(InputStreamReader(process.inputStream, Charsets.UTF_8))
        )
    }

    private fun frameIncrementalScript(script: String, timeoutMs: Long): String {
        val rawLines = script.split("\n")
        var startIndex = 0
        while (startIndex < rawLines.size && rawLines[startIndex].trim().isEmpty()) {
            startIndex += 1
        }
        if (startIndex < rawLines.size && rawLines[startIndex].trim() == "(reset)") {
            startIndex += 1
        }
        val bodyLines = rawLines.subList(startIndex, rawLines.size)
        val hasInnerReset = bodyLines.any { it.trim() == "(reset)" }
        val body = bodyLines.joinToString("\n")
        return if (hasInnerReset) {
            "(set-option :timeout $timeoutMs)\n$body\n(reset)\n(echo \"$FRAME_SENTINEL\")\n"
        } else {
            val hoistedOptions = ArrayList<String>()
            var firstNonOption = 0
            while (firstNonOption < bodyLines.size) {
                val trimmed = bodyLines[firstNonOption].trim()
                if (trimmed.isEmpty() || trimmed.startsWith("(set-option ")) {
                    if (trimmed.startsWith("(set-option ")) {
                        hoistedOptions.add(trimmed)
                    }
                    firstNonOption += 1
                } else {
                    break
                }
            }
            val innerBody = bodyLines.subList(firstNonOption, bodyLines.size).joinToString("\n")
            val optionsPrefix = if (hoistedOptions.isEmpty()) "" else hoistedOptions.joinToString("\n") + "\n"
            "(set-option :timeout $timeoutMs)\n$optionsPrefix(push 1)\n$innerBody\n(pop 1)\n(echo \"$FRAME_SENTINEL\")\n"
        }
    }

    private fun runOnSession(session: Z3Session, payload: String, timeoutMs: Long): String? {
        try {
            session.writer.write(payload)
            session.writer.flush()
        } catch (_: Exception) {
            return null
        }

        val future = readExecutor.submit(Callable<String?> {
            val collected = ArrayList<String>()
            while (true) {
                val line = session.reader.readLine() ?: return@Callable null
                val trimmed = line.trim()
                if (trimmed == FRAME_SENTINEL || trimmed == "\"$FRAME_SENTINEL\"") {
                    return@Callable collected.joinToString("\n")
                }
                collected.add(line)
            }
            @Suppress("UNREACHABLE_CODE")
            null
        })

        return try {
            future.get(timeoutMs + 500L, TimeUnit.MILLISECONDS)
        } catch (_: Exception) {
            future.cancel(true)
            null
        }
    }

    fun evaluate(text: String): String {
        if (isDisabled()) return "unavailable"
        val timeoutMs = configuredTimeoutMs()
        val payload = frameIncrementalScript(text, timeoutMs)

        synchronized(lock) {
            for (attempt in 0..1) {
                val existing = activeSession
                if (existing == null || !existing.process.isAlive) {
                    existing?.terminate()
                    activeSession = spawnSession()
                    if (activeSession == null) {
                        return "unavailable"
                    }
                }
                val session = activeSession ?: return "unavailable"
                val answer = runOnSession(session, payload, timeoutMs)
                if (answer != null) {
                    if (!answer.trimStart().startsWith("(error") || attempt == 1) {
                        return answer
                    }
                    session.terminate()
                    activeSession = null
                } else {
                    session.terminate()
                    activeSession = null
                    if (attempt == 1) {
                        return "unknown"
                    }
                }
            }
            return "unknown"
        }
    }
}
