import java.nio.ByteBuffer

// IEEE 754 64-bit and 32-bit big-endian float byte codecs and single-precision exactness check over Kotlin.
object float64 {
    fun toBytes(value: Double): ByteArray =
        ByteBuffer.allocate(8).putDouble(value).array()

    fun fromBytes(value: ByteArray): Double =
        ByteBuffer.wrap(value, 0, 8).getDouble()

    fun toSingleBytes(value: Double): ByteArray =
        ByteBuffer.allocate(4).putFloat(value.toFloat()).array()

    fun fromSingleBytes(value: ByteArray): Double =
        ByteBuffer.wrap(value, 0, 4).getFloat().toDouble()

    fun fitsSingle(value: Double): Boolean =
        value.toFloat().toDouble() == value
}
