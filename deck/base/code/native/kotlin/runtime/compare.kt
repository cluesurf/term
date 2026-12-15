// Deep structural equality over Any: IEEE 754 float semantics (NaN != NaN, 0.0 == -0.0), exact Long/Double
// comparison, recursive list/map comparison, and R8-safe JsonNull truthiness.
object compareRuntime {
    private fun longDoubleEqual(l: Long, d: Double): Boolean =
        d.isFinite() && d >= -9223372036854775808.0 && d < 9223372036854775808.0 && d % 1.0 == 0.0 && d.toLong() == l

    fun deepEqual(a: Any?, b: Any?): Boolean {
        if (a is Double && b is Double) {
            val x: Double = a
            val y: Double = b
            return x == y
        }
        if (a is Long && b is Double) return longDoubleEqual(a, b)
        if (a is Double && b is Long) return longDoubleEqual(b, a)
        if (a is Int && b is Long) return a.toLong() == b
        if (a is Long && b is Int) return a == b.toLong()

        if (a is List<*> && b is List<*>) {
            if (a.size != b.size) return false

            for (i in a.indices) {
                if (!deepEqual(a[i], b[i])) return false
            }

            return true
        }

        if (a is Map<*, *> && b is Map<*, *>) {
            if (a.size != b.size) return false
            for ((k, v) in a) {
                if (!b.containsKey(k) || !deepEqual(v, b[k])) return false
            }
            return true
        }

        return a == b
    }

    fun numeric(v: Any?): Double = when (v) {
        is Long -> v.toDouble()
        is Int -> v.toDouble()
        is Double -> v
        else -> Double.NaN
    }

    fun contains(list: Any?, value: Any?): Boolean {
        if (list !is List<*>) return false

        return list.any { deepEqual(it, value) }
    }

    fun asText(v: Any?): String = (v as? String) ?: ""

    // JSON's null is runtime/json.kt's JsonNull object, false as JavaScript's `Boolean(null)` is (item
    // term-self-host-001-1379). Checked by sentinel toString as well as class name so R8 minification cannot break it.
    fun isTruthy(v: Any?): Boolean = when (v) {
        null, Unit -> false
        is Boolean -> v
        is Long -> v != 0L
        is Double -> !v.isNaN() && v != 0.0
        is String -> v.isNotEmpty()
        else -> v.toString() != "\u0000term.JsonNull" && v.javaClass.simpleName != "JsonNull"
    }

    fun above(a: Any?, b: Any?): Boolean = numeric(a) > numeric(b)

    fun below(a: Any?, b: Any?): Boolean = numeric(a) < numeric(b)

    fun gap(a: Any?, b: Any?): Double = Math.abs(numeric(a) - numeric(b))
}
