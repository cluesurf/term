// Raw byte buffers over kotlin (Android-safe pure-Kotlin Base64, no java.util.Base64). The currency value is ByteArray.
object bytes {
    fun fromText(text: String): ByteArray = text.toByteArray(Charsets.UTF_8)
    fun toText(value: ByteArray): String = String(value, Charsets.UTF_8)
    private val digits = "0123456789abcdef".toCharArray()
    private const val B64_ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
    private val b64Decode = IntArray(128) { -1 }.also { table ->
        for (i in B64_ALPHA.indices) table[B64_ALPHA[i].code] = i
    }
    // two digits per byte from a table into one CharArray: it formatted each byte with String.format, which parses
    // the format string again for every byte
    fun toHex(value: ByteArray): String {
        val out = CharArray(value.size * 2)
        for (i in value.indices) { val b = value[i].toInt() and 0xff; out[i * 2] = digits[b ushr 4]; out[i * 2 + 1] = digits[b and 0xf] }
        return String(out)
    }
    fun fromHex(text: String): ByteArray = ByteArray(text.length / 2) { ((Character.digit(text[it * 2], 16) shl 4) or Character.digit(text[it * 2 + 1], 16)).toByte() }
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
            out[o++] = B64_ALPHA[b0 ushr 2]
            out[o++] = B64_ALPHA[((b0 and 0x03) shl 4) or (if (b1 >= 0) b1 ushr 4 else 0)]
            out[o++] = if (b1 >= 0) B64_ALPHA[((b1 and 0x0f) shl 2) or (if (b2 >= 0) b2 ushr 6 else 0)] else '='
            out[o++] = if (b2 >= 0) B64_ALPHA[b2 and 0x3f] else '='
        }
        return String(out)
    }
    fun fromBase64(text: String): ByteArray {
        val cleaned = StringBuilder(text.length)
        for (c in text) if (!c.isWhitespace()) cleaned.append(c)
        val len = cleaned.length
        if (len == 0) return ByteArray(0)
        if ((len and 3) != 0) throw IllegalArgumentException("Invalid base64 length")
        val pad = if (cleaned[len - 1] == '=') (if (cleaned[len - 2] == '=') 2 else 1) else 0
        val out = ByteArray((len / 4) * 3 - pad)
        var i = 0
        var o = 0
        while (i < len) {
            val c0 = cleaned[i++].code
            val c1 = cleaned[i++].code
            val c2 = cleaned[i++].code
            val c3 = cleaned[i++].code
            val v0 = if (c0 < 128) b64Decode[c0] else -1
            val v1 = if (c1 < 128) b64Decode[c1] else -1
            val v2 = if (c2 == '='.code) 0 else if (c2 < 128) b64Decode[c2] else -1
            val v3 = if (c3 == '='.code) 0 else if (c3 < 128) b64Decode[c3] else -1
            if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) throw IllegalArgumentException("Invalid base64 character")
            val triple = (v0 shl 18) or (v1 shl 12) or (v2 shl 6) or v3
            if (o < out.size) out[o++] = ((triple ushr 16) and 0xff).toByte()
            if (o < out.size) out[o++] = ((triple ushr 8) and 0xff).toByte()
            if (o < out.size) out[o++] = (triple and 0xff).toByte()
        }
        return out
    }
    fun length(value: ByteArray): Long = value.size.toLong()
    fun concat(left: ByteArray, right: ByteArray): ByteArray = left + right
    fun slice(value: ByteArray, start: Long, end: Long): ByteArray = value.copyOfRange(start.toInt(), end.toInt())
}
