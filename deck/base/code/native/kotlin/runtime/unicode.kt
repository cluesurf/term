// Unicode scalar counting, UTF-8 byte counting, normalization, and scalar conversion over Kotlin.
object unicode {
    fun runeCount(value: String): Long =
        value.codePointCount(0, value.length).toLong()

    fun byteCount(value: String): Long {
        var bytes = 0L
        var index = 0
        val units = value.length
        while (index < units) {
            val codePoint = value.codePointAt(index)
            bytes += when {
                codePoint <= 0x7F -> 1L
                codePoint <= 0x7FF -> 2L
                codePoint <= 0xFFFF -> 3L
                else -> 4L
            }
            index += Character.charCount(codePoint)
        }
        return bytes
    }

    fun toNfc(value: String): String =
        java.text.Normalizer.normalize(value, java.text.Normalizer.Form.NFC)

    fun toNfd(value: String): String =
        java.text.Normalizer.normalize(value, java.text.Normalizer.Form.NFD)

    fun toNfkc(value: String): String =
        java.text.Normalizer.normalize(value, java.text.Normalizer.Form.NFKC)

    fun toNfkd(value: String): String =
        java.text.Normalizer.normalize(value, java.text.Normalizer.Form.NFKD)

    fun toRunes(value: String): MutableList<Long> =
        value.codePoints().toArray().map { it.toLong() }.toMutableList()

    fun runeToText(code: Long): String {
        if (code < 0L || code > 0x10FFFFL) {
            return ""
        }
        val point = code.toInt()
        if (point in 0xD800..0xDFFF) {
            return "\uFFFD"
        }
        return if (Character.isValidCodePoint(point)) {
            String(Character.toChars(point))
        } else {
            ""
        }
    }
}
