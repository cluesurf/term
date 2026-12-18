// Portable 128-bit SIMD runtime over Kotlin/JVM (`FloatArray`, `DoubleArray`, `IntArray`, `ByteArray`).
// Reached only through the public `@term/base/simd` API.
object simd {
    fun f32x4Splat(value: Double): FloatArray {
        val v = value.toFloat()
        return floatArrayOf(v, v, v, v)
    }
    fun f32x4FromLanes(lane0: Double, lane1: Double, lane2: Double, lane3: Double): FloatArray =
        floatArrayOf(lane0.toFloat(), lane1.toFloat(), lane2.toFloat(), lane3.toFloat())
    fun f32x4Lane(vector: FloatArray, index: Long): Double =
        if (index in 0L..3L) vector[index.toInt()].toDouble() else 0.0
    fun f32x4WithLane(vector: FloatArray, index: Long, value: Double): FloatArray {
        val out = vector.copyOf()
        if (index in 0L..3L) out[index.toInt()] = value.toFloat()
        return out
    }
    fun f32x4Add(left: FloatArray, right: FloatArray): FloatArray =
        FloatArray(4) { i -> left[i] + right[i] }
    fun f32x4Subtract(left: FloatArray, right: FloatArray): FloatArray =
        FloatArray(4) { i -> left[i] - right[i] }
    fun f32x4Multiply(left: FloatArray, right: FloatArray): FloatArray =
        FloatArray(4) { i -> left[i] * right[i] }
    fun f32x4Divide(left: FloatArray, right: FloatArray): FloatArray =
        FloatArray(4) { i -> left[i] / right[i] }
    fun f32x4FusedMultiplyAdd(left: FloatArray, factor: FloatArray, addend: FloatArray): FloatArray =
        FloatArray(4) { i -> java.lang.Math.fma(left[i], factor[i], addend[i]) }
    fun f32x4Minimum(left: FloatArray, right: FloatArray): FloatArray =
        FloatArray(4) { i -> kotlin.math.min(left[i], right[i]) }
    fun f32x4Maximum(left: FloatArray, right: FloatArray): FloatArray =
        FloatArray(4) { i -> kotlin.math.max(left[i], right[i]) }
    fun f32x4HorizontalSum(vector: FloatArray): Double =
        ((vector[0] + vector[1]) + (vector[2] + vector[3])).toDouble()
    fun f32x4Dot(left: FloatArray, right: FloatArray): Double =
        ((left[0] * right[0] + left[1] * right[1]) + (left[2] * right[2] + left[3] * right[3])).toDouble()
    fun f32x4EqualMask(left: FloatArray, right: FloatArray): Long {
        var mask = 0L
        for (i in 0 until 4) if (left[i] == right[i]) mask = mask or (1L shl i)
        return mask
    }
    fun f32x4GreaterMask(left: FloatArray, right: FloatArray): Long {
        var mask = 0L
        for (i in 0 until 4) if (left[i] > right[i]) mask = mask or (1L shl i)
        return mask
    }
    fun f32x4LessMask(left: FloatArray, right: FloatArray): Long {
        var mask = 0L
        for (i in 0 until 4) if (left[i] < right[i]) mask = mask or (1L shl i)
        return mask
    }

    fun f64x2Splat(value: Double): DoubleArray = doubleArrayOf(value, value)
    fun f64x2FromLanes(lane0: Double, lane1: Double): DoubleArray = doubleArrayOf(lane0, lane1)
    fun f64x2Lane(vector: DoubleArray, index: Long): Double =
        if (index in 0L..1L) vector[index.toInt()] else 0.0
    fun f64x2WithLane(vector: DoubleArray, index: Long, value: Double): DoubleArray {
        val out = vector.copyOf()
        if (index in 0L..1L) out[index.toInt()] = value
        return out
    }
    fun f64x2Add(left: DoubleArray, right: DoubleArray): DoubleArray =
        doubleArrayOf(left[0] + right[0], left[1] + right[1])
    fun f64x2Subtract(left: DoubleArray, right: DoubleArray): DoubleArray =
        doubleArrayOf(left[0] - right[0], left[1] - right[1])
    fun f64x2Multiply(left: DoubleArray, right: DoubleArray): DoubleArray =
        doubleArrayOf(left[0] * right[0], left[1] * right[1])
    fun f64x2Divide(left: DoubleArray, right: DoubleArray): DoubleArray =
        doubleArrayOf(left[0] / right[0], left[1] / right[1])
    fun f64x2FusedMultiplyAdd(left: DoubleArray, factor: DoubleArray, addend: DoubleArray): DoubleArray =
        doubleArrayOf(
            java.lang.Math.fma(left[0], factor[0], addend[0]),
            java.lang.Math.fma(left[1], factor[1], addend[1])
        )
    fun f64x2Minimum(left: DoubleArray, right: DoubleArray): DoubleArray =
        doubleArrayOf(kotlin.math.min(left[0], right[0]), kotlin.math.min(left[1], right[1]))
    fun f64x2Maximum(left: DoubleArray, right: DoubleArray): DoubleArray =
        doubleArrayOf(kotlin.math.max(left[0], right[0]), kotlin.math.max(left[1], right[1]))
    fun f64x2HorizontalSum(vector: DoubleArray): Double = vector[0] + vector[1]
    fun f64x2Dot(left: DoubleArray, right: DoubleArray): Double = left[0] * right[0] + left[1] * right[1]
    fun f64x2EqualMask(left: DoubleArray, right: DoubleArray): Long =
        (if (left[0] == right[0]) 1L else 0L) or (if (left[1] == right[1]) 2L else 0L)
    fun f64x2GreaterMask(left: DoubleArray, right: DoubleArray): Long =
        (if (left[0] > right[0]) 1L else 0L) or (if (left[1] > right[1]) 2L else 0L)
    fun f64x2LessMask(left: DoubleArray, right: DoubleArray): Long =
        (if (left[0] < right[0]) 1L else 0L) or (if (left[1] < right[1]) 2L else 0L)

    fun i32x4Splat(value: Long): IntArray {
        val v = value.toInt()
        return intArrayOf(v, v, v, v)
    }
    fun i32x4FromLanes(lane0: Long, lane1: Long, lane2: Long, lane3: Long): IntArray =
        intArrayOf(lane0.toInt(), lane1.toInt(), lane2.toInt(), lane3.toInt())
    fun i32x4Lane(vector: IntArray, index: Long): Long =
        if (index in 0L..3L) vector[index.toInt()].toLong() else 0L
    fun i32x4WithLane(vector: IntArray, index: Long, value: Long): IntArray {
        val out = vector.copyOf()
        if (index in 0L..3L) out[index.toInt()] = value.toInt()
        return out
    }
    fun i32x4Add(left: IntArray, right: IntArray): IntArray = IntArray(4) { i -> left[i] + right[i] }
    fun i32x4Subtract(left: IntArray, right: IntArray): IntArray = IntArray(4) { i -> left[i] - right[i] }
    fun i32x4Multiply(left: IntArray, right: IntArray): IntArray = IntArray(4) { i -> left[i] * right[i] }
    fun i32x4Divide(left: IntArray, right: IntArray): IntArray =
        IntArray(4) { i -> if (right[i] == 0) 0 else left[i] / right[i] }
    fun i32x4FusedMultiplyAdd(left: IntArray, factor: IntArray, addend: IntArray): IntArray =
        IntArray(4) { i -> left[i] * factor[i] + addend[i] }
    fun i32x4Minimum(left: IntArray, right: IntArray): IntArray =
        IntArray(4) { i -> kotlin.math.min(left[i], right[i]) }
    fun i32x4Maximum(left: IntArray, right: IntArray): IntArray =
        IntArray(4) { i -> kotlin.math.max(left[i], right[i]) }
    fun i32x4HorizontalSum(vector: IntArray): Long =
        (vector[0] + vector[1] + vector[2] + vector[3]).toLong()
    fun i32x4Dot(left: IntArray, right: IntArray): Long =
        (left[0] * right[0] + left[1] * right[1] + left[2] * right[2] + left[3] * right[3]).toLong()
    fun i32x4BitAnd(left: IntArray, right: IntArray): IntArray = IntArray(4) { i -> left[i] and right[i] }
    fun i32x4BitOr(left: IntArray, right: IntArray): IntArray = IntArray(4) { i -> left[i] or right[i] }
    fun i32x4BitXor(left: IntArray, right: IntArray): IntArray = IntArray(4) { i -> left[i] xor right[i] }
    fun i32x4BitNot(vector: IntArray): IntArray = IntArray(4) { i -> vector[i].inv() }
    fun i32x4EqualMask(left: IntArray, right: IntArray): Long {
        var mask = 0L
        for (i in 0 until 4) if (left[i] == right[i]) mask = mask or (1L shl i)
        return mask
    }
    fun i32x4GreaterMask(left: IntArray, right: IntArray): Long {
        var mask = 0L
        for (i in 0 until 4) if (left[i] > right[i]) mask = mask or (1L shl i)
        return mask
    }
    fun i32x4LessMask(left: IntArray, right: IntArray): Long {
        var mask = 0L
        for (i in 0 until 4) if (left[i] < right[i]) mask = mask or (1L shl i)
        return mask
    }

    fun u8x16Splat(value: Long): ByteArray = ByteArray(16) { (value and 255L).toByte() }
    fun u8x16FromQuads(quad0: Long, quad1: Long, quad2: Long, quad3: Long): ByteArray =
        byteArrayOf(
            (quad0 and 255L).toByte(),
            ((quad0 ushr 8) and 255L).toByte(),
            ((quad0 ushr 16) and 255L).toByte(),
            ((quad0 ushr 24) and 255L).toByte(),
            (quad1 and 255L).toByte(),
            ((quad1 ushr 8) and 255L).toByte(),
            ((quad1 ushr 16) and 255L).toByte(),
            ((quad1 ushr 24) and 255L).toByte(),
            (quad2 and 255L).toByte(),
            ((quad2 ushr 8) and 255L).toByte(),
            ((quad2 ushr 16) and 255L).toByte(),
            ((quad2 ushr 24) and 255L).toByte(),
            (quad3 and 255L).toByte(),
            ((quad3 ushr 8) and 255L).toByte(),
            ((quad3 ushr 16) and 255L).toByte(),
            ((quad3 ushr 24) and 255L).toByte()
        )
    fun u8x16Lane(vector: ByteArray, index: Long): Long =
        if (index in 0L..15L) (vector[index.toInt()].toInt() and 255).toLong() else 0L
    fun u8x16WithLane(vector: ByteArray, index: Long, value: Long): ByteArray {
        val out = vector.copyOf()
        if (index in 0L..15L) out[index.toInt()] = (value and 255L).toByte()
        return out
    }
    fun u8x16Add(left: ByteArray, right: ByteArray): ByteArray =
        ByteArray(16) { i -> ((left[i].toInt() + right[i].toInt()) and 255).toByte() }
    fun u8x16Subtract(left: ByteArray, right: ByteArray): ByteArray =
        ByteArray(16) { i -> ((left[i].toInt() - right[i].toInt()) and 255).toByte() }
    fun u8x16Multiply(left: ByteArray, right: ByteArray): ByteArray =
        ByteArray(16) { i -> ((left[i].toInt() * right[i].toInt()) and 255).toByte() }
    fun u8x16Minimum(left: ByteArray, right: ByteArray): ByteArray =
        ByteArray(16) { i -> kotlin.math.min(left[i].toInt() and 255, right[i].toInt() and 255).toByte() }
    fun u8x16Maximum(left: ByteArray, right: ByteArray): ByteArray =
        ByteArray(16) { i -> kotlin.math.max(left[i].toInt() and 255, right[i].toInt() and 255).toByte() }
    fun u8x16HorizontalSum(vector: ByteArray): Long {
        var total = 0L
        for (i in 0 until 16) total += (vector[i].toInt() and 255).toLong()
        return total
    }
    fun u8x16BitAnd(left: ByteArray, right: ByteArray): ByteArray =
        ByteArray(16) { i -> (left[i].toInt() and right[i].toInt()).toByte() }
    fun u8x16BitOr(left: ByteArray, right: ByteArray): ByteArray =
        ByteArray(16) { i -> (left[i].toInt() or right[i].toInt()).toByte() }
    fun u8x16BitXor(left: ByteArray, right: ByteArray): ByteArray =
        ByteArray(16) { i -> (left[i].toInt() xor right[i].toInt()).toByte() }
    fun u8x16BitNot(vector: ByteArray): ByteArray =
        ByteArray(16) { i -> vector[i].toInt().inv().toByte() }
    fun u8x16EqualMask(left: ByteArray, right: ByteArray): Long {
        var mask = 0L
        for (i in 0 until 16) if (left[i] == right[i]) mask = mask or (1L shl i)
        return mask
    }
    fun u8x16GreaterMask(left: ByteArray, right: ByteArray): Long {
        var mask = 0L
        for (i in 0 until 16) if ((left[i].toInt() and 255) > (right[i].toInt() and 255)) mask = mask or (1L shl i)
        return mask
    }
    fun u8x16LessMask(left: ByteArray, right: ByteArray): Long {
        var mask = 0L
        for (i in 0 until 16) if ((left[i].toInt() and 255) < (right[i].toInt() and 255)) mask = mask or (1L shl i)
        return mask
    }
}
