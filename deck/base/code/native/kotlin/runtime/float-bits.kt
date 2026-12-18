// IEEE 754 float64 word-level bit extraction and reconstruction over Kotlin.
object floatBits {
    fun highWord(value: Double): Long =
        value.toRawBits() ushr 32

    fun lowWord(value: Double): Long =
        value.toRawBits() and 0xffffffffL

    fun fromWords(high: Long, low: Long): Double =
        Double.fromBits(((high and 0xffffffffL) shl 32) or (low and 0xffffffffL))
}
