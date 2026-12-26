// Kotlin standard input as bytes handed back to the runtime worker pool via
// `fateLoop.handBack`. Returns what arrived up to 64 KiB, or empty bytes on
// EOF or error. Reached only through `@fate/base/process/input`.
object processInput {
    suspend fun readChunk(): ByteArray =
        fateLoop.handBack {
            try {
                val bytes = ByteArray(65536)
                val count = System.`in`.read(bytes)
                if (count > 0) bytes.copyOf(count) else ByteArray(0)
            } catch (_: java.io.IOException) {
                ByteArray(0)
            }
        }
}
