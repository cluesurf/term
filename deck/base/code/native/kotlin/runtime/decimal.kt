// Base-10 decimal text parsing and formatting helpers over Kotlin.
object decimal {
    fun mantissa(value: String): String =
        value.replace(".", "")

    fun scale(value: String): Long =
        value.substringAfter(".", "").length.toLong()

    fun format(digits: String, scale: Long): String {
        val count = scale.toInt()
        if (count <= 0) {
            return digits
        }
        val negative = digits.startsWith("-")
        val raw = if (negative) digits.substring(1) else digits
        val padded = raw.padStart(count + 1, '0')
        val split = padded.length - count
        val out = padded.substring(0, split) + "." + padded.substring(split)
        return if (negative) "-$out" else out
    }
}
