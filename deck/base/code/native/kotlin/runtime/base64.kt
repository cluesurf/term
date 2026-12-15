// Pure-Kotlin RFC 4648 Base64 codec (no java.util.Base64, so Android API <26 never hits NoClassDefFoundError).
object base64 {
    private const val ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
    private val DECODE = IntArray(128) { -1 }.also { table ->
        for (i in ALPHABET.indices) table[ALPHABET[i].code] = i
    }

    private fun encodeBytes(bytes: ByteArray): String {
        val len = bytes.size
        if (len == 0) return ""
        val out = CharArray(((len + 2) / 3) * 4)
        var i = 0
        var o = 0
        while (i < len) {
            val b0 = bytes[i++].toInt() and 0xff
            val b1 = if (i < len) bytes[i++].toInt() and 0xff else -1
            val b2 = if (i < len) bytes[i++].toInt() and 0xff else -1
            out[o++] = ALPHABET[b0 ushr 2]
            out[o++] = ALPHABET[((b0 and 0x03) shl 4) or (if (b1 >= 0) b1 ushr 4 else 0)]
            out[o++] = if (b1 >= 0) ALPHABET[((b1 and 0x0f) shl 2) or (if (b2 >= 0) b2 ushr 6 else 0)] else '='
            out[o++] = if (b2 >= 0) ALPHABET[b2 and 0x3f] else '='
        }
        return String(out)
    }

    private fun decodeBytes(input: String): ByteArray {
        val cleaned = StringBuilder(input.length)
        for (c in input) {
            if (!c.isWhitespace()) cleaned.append(c)
        }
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
            val v0 = if (c0 < 128) DECODE[c0] else -1
            val v1 = if (c1 < 128) DECODE[c1] else -1
            val v2 = if (c2 == '='.code) 0 else if (c2 < 128) DECODE[c2] else -1
            val v3 = if (c3 == '='.code) 0 else if (c3 < 128) DECODE[c3] else -1
            if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) throw IllegalArgumentException("Invalid base64 character")
            val triple = (v0 shl 18) or (v1 shl 12) or (v2 shl 6) or v3
            if (o < out.size) out[o++] = ((triple ushr 16) and 0xff).toByte()
            if (o < out.size) out[o++] = ((triple ushr 8) and 0xff).toByte()
            if (o < out.size) out[o++] = (triple and 0xff).toByte()
        }
        return out
    }

    fun encode(input: String): String = encodeBytes(input.toByteArray(Charsets.UTF_8))
    fun decode(input: String): String = String(decodeBytes(input), Charsets.UTF_8)
}
