// Arbitrary-precision integers over JVM `java.math.BigInteger`. Reached through `native/kotlin/integer/big.term`.
object termbig {
    fun parse(value: String): Any = java.math.BigInteger(value)
    fun fromInt(value: Long): Any = java.math.BigInteger.valueOf(value)
    fun text(value: Any): String = (value as java.math.BigInteger).toString()
    fun add(a: Any, b: Any): Any = (a as java.math.BigInteger).add(b as java.math.BigInteger)
    fun subtract(a: Any, b: Any): Any = (a as java.math.BigInteger).subtract(b as java.math.BigInteger)
    fun multiply(a: Any, b: Any): Any = (a as java.math.BigInteger).multiply(b as java.math.BigInteger)
    fun divide(a: Any, b: Any): Any = (a as java.math.BigInteger).divide(b as java.math.BigInteger)
    fun remainder(a: Any, b: Any): Any = (a as java.math.BigInteger).remainder(b as java.math.BigInteger)
    fun negate(value: Any): Any = (value as java.math.BigInteger).negate()
    fun compare(a: Any, b: Any): Long = (a as java.math.BigInteger).compareTo(b as java.math.BigInteger).toLong()
}
