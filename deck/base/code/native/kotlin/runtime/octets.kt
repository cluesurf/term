import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction

// Minimal raw byte buffer and host UTF-8 primitives over Kotlin.
object octets {
    fun fromText(text: String): ByteArray = text.toByteArray(Charsets.UTF_8)

    fun toText(value: ByteArray): String = String(value, Charsets.UTF_8)

    fun tryDecodeTextBox(value: ByteArray): Any {
        val decoder = Charsets.UTF_8.newDecoder()
            .onMalformedInput(CodingErrorAction.REPORT)
            .onUnmappableCharacter(CodingErrorAction.REPORT)
        return try {
            decoder.decode(ByteBuffer.wrap(value)).toString()
        } catch (e: Throwable) {
            Unit
        }
    }

    fun tryIsPresent(value: Any?): Boolean =
        value != Unit && value != null

    fun tryAsText(value: Any?): String =
        (value as? String) ?: ""

    fun length(value: ByteArray): Long = value.size.toLong()

    fun allocate(count: Long): ByteArray =
        ByteArray(if (count <= 0L) 0 else count.toInt())

    fun byteAt(value: ByteArray, index: Long): Long {
        val at = index.toInt()
        return if (index < 0L || at >= value.size) -1L else (value[at].toInt() and 255).toLong()
    }

    fun fromByteList(values: List<Long>): ByteArray =
        ByteArray(values.size) { index -> (values[index] and 255L).toByte() }

    fun utf8ByteLength(value: String): Long =
        value.toByteArray(Charsets.UTF_8).size.toLong()
}
