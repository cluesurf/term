// Bitwise integer operations over the JVM (full 64-bit Long). Reached only through the public bit API.
// Shift contract: 0..63 performs standard 64-bit shift; count < 0 returns 0;
// count >= 64 returns 0 for left/unsigned-right and sign-fill (-1 or 0) for arithmetic right.
object bit {
    fun and(left: Long, right: Long): Long = left and right
    fun or(left: Long, right: Long): Long = left or right
    fun exclusiveOr(left: Long, right: Long): Long = left xor right
    fun not(value: Long): Long = value.inv()
    fun shiftLeft(value: Long, count: Long): Long =
        if (count < 0L || count >= 64L) 0L else value shl count.toInt()
    fun shiftRight(value: Long, count: Long): Long =
        when {
            count < 0L -> 0L
            count >= 64L -> if (value < 0L) -1L else 0L
            else -> value shr count.toInt()
        }
    fun shiftRightUnsigned(value: Long, count: Long): Long =
        if (count < 0L || count >= 64L) 0L else value ushr count.toInt()
    // A SIGNED 32-BIT MULTIPLY WITH WRAPAROUND, `Math.imul` semantics: the high bits are DISCARDED, which is
    // what the classic string hashes are defined in terms of. A 64-bit product would give a different number.
    fun multiply32(left: Long, right: Long): Long = (left.toInt() * right.toInt()).toLong()
}
