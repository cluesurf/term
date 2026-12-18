import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction

class TermByteBuilder(initialCapacity: Int = 256) {
    private var buffer = ByteArray(if (initialCapacity < 256) 256 else initialCapacity)
    var count: Int = 0

    fun reserve(additional: Int) {
        if (additional <= 0) {
            return
        }
        val needed = count + additional
        if (needed <= buffer.size) {
            return
        }
        var capacity = if (buffer.size < 256) 256 else buffer.size
        while (capacity < needed) {
            capacity *= 2
        }
        buffer = buffer.copyOf(capacity)
    }

    fun append(chunk: ByteArray) {
        reserve(chunk.size)
        System.arraycopy(chunk, 0, buffer, count, chunk.size)
        count += chunk.size
    }

    fun appendByte(byte: Long) {
        reserve(1)
        buffer[count] = (byte and 0xffL).toByte()
        count += 1
    }

    fun setByte(offset: Int, byte: Long) {
        if (offset >= 0 && offset < count) {
            buffer[offset] = (byte and 0xffL).toByte()
        }
    }

    fun appendText(text: String) {
        if (text.isEmpty()) {
            return
        }
        val encoded = text.toByteArray(Charsets.UTF_8)
        append(encoded)
    }

    fun clear() {
        count = 0
    }

    fun finish(): ByteArray = buffer.copyOf(count)
}

// Raw byte buffers over kotlin. The currency value is ByteArray.
object octets {
    private val digits = "0123456789abcdef".toCharArray()
    private val base64Table = IntArray(128) { -1 }.also { table ->
        val alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
        for (i in alphabet.indices) {
            table[alphabet[i].code] = i
        }
    }

    private fun hexNibble(ch: Char): Int {
        val code = ch.code
        return when {
            code in 48..57 -> code - 48
            code in 65..70 -> code - 55
            code in 97..102 -> code - 87
            else -> -1
        }
    }

    fun fromText(text: String): ByteArray = text.toByteArray(Charsets.UTF_8)

    fun toText(value: ByteArray): String = String(value, Charsets.UTF_8)

    fun isValidText(value: ByteArray): Boolean = tryDecodeUtf8(value) != null

    fun tryDecodeUtf8(value: ByteArray): String? {
        val decoder = Charsets.UTF_8.newDecoder()
            .onMalformedInput(CodingErrorAction.REPORT)
            .onUnmappableCharacter(CodingErrorAction.REPORT)
        return try {
            decoder.decode(ByteBuffer.wrap(value)).toString()
        } catch (e: Throwable) {
            null
        }
    }

    fun toHex(value: ByteArray): String {
        val out = CharArray(value.size * 2)
        for (i in value.indices) {
            val b = value[i].toInt() and 0xff
            out[i * 2] = digits[b ushr 4]
            out[i * 2 + 1] = digits[b and 0xf]
        }
        return String(out)
    }

    fun isValidHex(text: String): Boolean {
        val len = text.length
        if ((len and 1) != 0) {
            return false
        }
        for (i in 0 until len) {
            if (hexNibble(text[i]) < 0) {
                return false
            }
        }
        return true
    }

    fun tryFromHex(text: String): ByteArray? {
        val len = text.length
        if (len == 0) {
            return ByteArray(0)
        }
        if (!isValidHex(text)) {
            return null
        }
        val out = ByteArray(len / 2)
        for (i in out.indices) {
            val hi = hexNibble(text[i * 2])
            val lo = hexNibble(text[i * 2 + 1])
            out[i] = ((hi shl 4) or lo).toByte()
        }
        return out
    }

    fun fromHex(text: String): ByteArray = tryFromHex(text) ?: ByteArray(0)

    private const val base64Alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"

    fun toBase64(value: ByteArray): String {
        val len = value.size
        if (len == 0) return ""
        val out = CharArray(((len + 2) / 3) * 4)
        var i = 0
        var o = 0
        while (i < len) {
            val b0 = value[i++].toInt() and 0xff
            val b1 = if (i < len) value[i++].toInt() and 0xff else -1
            val b2 = if (i < len) value[i++].toInt() and 0xff else -1
            out[o++] = base64Alphabet[b0 ushr 2]
            out[o++] = base64Alphabet[((b0 and 0x03) shl 4) or (if (b1 >= 0) b1 ushr 4 else 0)]
            out[o++] = if (b1 >= 0) base64Alphabet[((b1 and 0x0f) shl 2) or (if (b2 >= 0) b2 ushr 6 else 0)] else '='
            out[o++] = if (b2 >= 0) base64Alphabet[b2 and 0x3f] else '='
        }
        return String(out)
    }

    fun isValidBase64(text: String): Boolean {
        val len = text.length
        if (len == 0) {
            return true
        }
        if ((len and 3) != 0) {
            return false
        }
        val pad = if (text[len - 1] == '=') {
            if (text[len - 2] == '=') 2 else 1
        } else {
            0
        }
        val dataEnd = len - pad
        for (i in 0 until dataEnd) {
            val code = text[i].code
            if (code >= 128 || base64Table[code] < 0) {
                return false
            }
        }
        if (pad == 2) {
            val v1 = base64Table[text[len - 3].code]
            if ((v1 and 0x0f) != 0) {
                return false
            }
        } else if (pad == 1) {
            val v2 = base64Table[text[len - 2].code]
            if ((v2 and 0x03) != 0) {
                return false
            }
        }
        return true
    }

    fun tryFromBase64(text: String): ByteArray? {
        if (text.isEmpty()) {
            return ByteArray(0)
        }
        if (!isValidBase64(text)) {
            return null
        }
        val len = text.length
        val pad = if (text[len - 1] == '=') (if (text[len - 2] == '=') 2 else 1) else 0
        val out = ByteArray((len / 4) * 3 - pad)
        var i = 0
        var o = 0
        while (i < len) {
            val v0 = base64Table[text[i++].code]
            val v1 = base64Table[text[i++].code]
            val c2 = text[i++]
            val c3 = text[i++]
            val v2 = if (c2 == '=') 0 else base64Table[c2.code]
            val v3 = if (c3 == '=') 0 else base64Table[c3.code]
            val triple = (v0 shl 18) or (v1 shl 12) or (v2 shl 6) or v3
            if (o < out.size) out[o++] = ((triple ushr 16) and 0xff).toByte()
            if (o < out.size) out[o++] = ((triple ushr 8) and 0xff).toByte()
            if (o < out.size) out[o++] = (triple and 0xff).toByte()
        }
        return out
    }

    fun fromBase64(text: String): ByteArray = tryFromBase64(text) ?: ByteArray(0)

    fun length(value: ByteArray): Long = value.size.toLong()

    fun concat(left: ByteArray, right: ByteArray): ByteArray = left + right

    fun join(chunks: MutableList<ByteArray>): ByteArray {
        var total = 0
        for (chunk in chunks) {
            total += chunk.size
        }
        val out = ByteArray(total)
        var offset = 0
        for (chunk in chunks) {
            System.arraycopy(chunk, 0, out, offset, chunk.size)
            offset += chunk.size
        }
        return out
    }

    fun slice(value: ByteArray, start: Long, end: Long): ByteArray {
        val len = value.size
        val lo = start.coerceIn(0L, len.toLong()).toInt()
        val hi = end.coerceIn(lo.toLong(), len.toLong()).toInt()
        if (lo >= hi) {
            return ByteArray(0)
        }
        return value.copyOfRange(lo, hi)
    }

    fun builderMake(): TermByteBuilder = TermByteBuilder(256)

    fun builderReserve(handle: TermByteBuilder, additional: Long) {
        if (additional > 0L) {
            handle.reserve(additional.coerceAtMost(Int.MAX_VALUE.toLong()).toInt())
        }
    }

    fun builderAppend(handle: TermByteBuilder, chunk: ByteArray) {
        handle.append(chunk)
    }

    fun builderAppendByte(handle: TermByteBuilder, byte: Long) {
        handle.appendByte(byte)
    }

    fun builderSetByte(handle: TermByteBuilder, offset: Long, byte: Long) {
        handle.setByte(offset.toInt(), byte)
    }

    fun builderAppendText(handle: TermByteBuilder, text: String) {
        handle.appendText(text)
    }

    fun builderLength(handle: TermByteBuilder): Long = handle.count.toLong()

    fun builderClear(handle: TermByteBuilder) {
        handle.clear()
    }

    fun builderFinish(handle: TermByteBuilder): ByteArray = handle.finish()

    fun tryDecodeTextBox(value: ByteArray): Any =
        tryDecodeUtf8(value) ?: (Unit as Any)

    fun tryFromHexBox(text: String): Any =
        tryFromHex(text) ?: (Unit as Any)

    fun tryFromBase64Box(text: String): Any =
        tryFromBase64(text) ?: (Unit as Any)

    fun tryIsPresent(value: Any?): Boolean =
        value != Unit && value != null

    fun tryAsText(value: Any?): String =
        (value as? String) ?: ""

    fun tryAsBytes(value: Any?): ByteArray =
        (value as? ByteArray) ?: ByteArray(0)

    fun allocate(count: Long): ByteArray =
        ByteArray(if (count <= 0L) 0 else count.toInt())

    fun byteAt(value: ByteArray, index: Long): Long {
        val at = index.toInt()
        return if (index < 0L || at >= value.size) -1L else (value[at].toInt() and 255).toLong()
    }

    fun toByteList(value: ByteArray): MutableList<Long> =
        value.map { item -> (item.toInt() and 255).toLong() }.toMutableList()

    fun fromByteList(values: List<Long>): ByteArray =
        ByteArray(values.size) { index -> (values[index] and 255L).toByte() }

    fun utf8ByteLength(value: String): Long {
        val units = value.length
        var bytes = 0L
        var index = 0
        while (index < units) {
            val code = value[index].code
            if (code < 0x80) {
                bytes += 1L
            } else if (code < 0x800) {
                bytes += 2L
            } else if (code in 0xD800..0xDBFF && index + 1 < units && value[index + 1].code in 0xDC00..0xDFFF) {
                bytes += 4L
                index += 1
            } else {
                bytes += 3L
            }
            index += 1
        }
        return bytes
    }
}
