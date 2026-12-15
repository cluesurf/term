// Kotlin JSON with no library: the JDK has no JSON parser and nothing sits on a bare classpath, so the reader and
// the writer live here, small and complete (RFC 8259: objects, arrays, strings with every escape, numbers, the
// three words). The parsed value is the opaque dynamic value (Any: a LinkedHashMap<String, Any> keeping key order,
// a MutableList<Any>, a String, a Double, a Boolean, or JsonNull for null).

object JsonNull {
    override fun toString(): String = "\u0000term.JsonNull"
}

object json {
    private const val MAX_DEPTH = 512

    fun parse(text: String): Any = JsonReader(text, MAX_DEPTH).read()

    fun stringify(value: Any): String {
        val out = StringBuilder()
        val active = java.util.IdentityHashMap<Any, Boolean>()
        write(value, out, 0, active)
        return out.toString()
    }

    // a number is spelled as JSON.stringify spells it, at any depth (item 1854): ECMAScript's Number toString layout over
    // the shortest digits that read back to the same float, so `12345678901234567000` and `1e-7` where Double's
    // toString wrote `1.2345678901234567E19` and `1.0E-7`. Negative zero is `0`, and NaN or an infinity is `null`
    // Unit is Kotlin's loose empty value (an absent prop read by its name, `problem/link/{key}`), so it writes as null,
    // as compiler decision 015 rule 3 has it on all four. It wrote its toString, the text `kotlin.Unit` (item 0939)
    private fun write(value: Any?, out: StringBuilder, depth: Int, active: java.util.IdentityHashMap<Any, Boolean>) {
        if (depth > MAX_DEPTH) {
            out.append("null")
            return
        }
        when (value) {
            null, JsonNull, Unit -> out.append("null")
            is Boolean -> out.append(if (value) "true" else "false")
            is Double -> out.append(number(value))
            is Float -> out.append(number(value.toDouble()))
            is Long -> out.append(if (value >= -SAFE && value <= SAFE) value.toString() else number(value.toDouble()))
            is Int -> out.append(value.toString())
            is Number -> out.append(number(value.toDouble()))
            is String -> writeText(value, out)
            is Map<*, *> -> {
                if (active.containsKey(value)) {
                    out.append("null")
                    return
                }
                active[value] = true
                out.append('{')
                var first = true
                for ((key, item) in value) {
                    if (!first) out.append(',')
                    first = false
                    writeText(key.toString(), out)
                    out.append(':')
                    write(item, out, depth + 1, active)
                }
                out.append('}')
                active.remove(value)
            }
            is List<*> -> {
                if (active.containsKey(value)) {
                    out.append("null")
                    return
                }
                active[value] = true
                out.append('[')
                var first = true
                for (item in value) {
                    if (!first) out.append(',')
                    first = false
                    write(item, out, depth + 1, active)
                }
                out.append(']')
                active.remove(value)
            }
            else -> out.append("null")
        }
    }

    // 2 to the 53: every whole number up to it is a float exactly, so its digits are its shortest
    private const val SAFE = 9007199254740992L

    private fun number(x: Double): String {
        if (x.isNaN() || x.isInfinite()) return "null"
        if (x == 0.0) return "0"
        if (x == Math.rint(x) && Math.abs(x) <= SAFE.toDouble()) return x.toLong().toString()
        val (digits, n) = shortest(Math.abs(x))
        val k = digits.length
        val body = when {
            k <= n && n <= 21 -> digits + "0".repeat(n - k)
            0 < n && n <= 21 -> digits.substring(0, n) + "." + digits.substring(n)
            -6 < n && n <= 0 -> "0." + "0".repeat(-n) + digits
            else -> {
                val e = n - 1
                (if (k == 1) digits else digits.substring(0, 1) + "." + digits.substring(1)) + "e" + (if (e < 0) "-" else "+") + Math.abs(e)
            }
        }
        return if (x < 0) "-$body" else body
    }

    // the fewest significant digits that read back to `x` (positive and finite), and where the point falls: the value
    // is 0.digits times 10 to the n. At each length the nearest decimal is tried, then the one on the other side of
    // `x`, so among the shortest the nearest wins, as ECMAScript's rule has it. Double's own toString is not used: it
    // writes at least two digits, `4.9E-324` where the shortest is `5e-324`
    private fun shortest(x: Double): Pair<String, Int> {
        val exact = java.math.BigDecimal(x)
        for (p in 1..17) {
            var r = exact.round(java.math.MathContext(p, java.math.RoundingMode.HALF_EVEN))
            if (r.toDouble() != x) {
                val side = if (r < exact) java.math.RoundingMode.CEILING else java.math.RoundingMode.FLOOR
                r = exact.round(java.math.MathContext(p, side))
                if (r.toDouble() != x) continue
            }
            val held = r.stripTrailingZeros()
            val digits = held.unscaledValue().toString()
            return Pair(digits, digits.length - held.scale())
        }
        val held = exact.round(java.math.MathContext(17, java.math.RoundingMode.HALF_EVEN)).stripTrailingZeros()
        val digits = held.unscaledValue().toString()
        return Pair(digits, digits.length - held.scale())
    }

    private fun writeText(text: String, out: StringBuilder) {
        out.append('"')
        for (c in text) {
            when (c) {
                '"' -> out.append("\\\"")
                '\\' -> out.append("\\\\")
                '\n' -> out.append("\\n")
                '\r' -> out.append("\\r")
                '\t' -> out.append("\\t")
                '\b' -> out.append("\\b")
                '' -> out.append("\\f")
                else -> if (c < ' ') out.append(String.format("\\u%04x", c.code)) else out.append(c)
            }
        }
        out.append('"')
    }

    fun getField(value: Any, key: String): Any = if (value is Map<*, *> && value.containsKey(key)) (value[key] ?: JsonNull) else JsonNull
    fun getItem(value: Any, index: Long): Any = if (value is List<*> && index >= 0 && index < value.size) (value[index.toInt()] ?: JsonNull) else JsonNull
    fun asNumber(value: Any): Double = (value as? Number)?.toDouble() ?: 0.0
    fun asText(value: Any): String = value as? String ?: ""
    fun asBoolean(value: Any): Boolean = value as? Boolean ?: false
    fun isNull(value: Any): Boolean = value === JsonNull
    fun makeObject(): Any = LinkedHashMap<String, Any>()
    @Suppress("UNCHECKED_CAST")
    fun setField(value: Any, key: String, field: Any): Any { if (value is MutableMap<*, *>) (value as MutableMap<String, Any>)[key] = held(field); return value }
    fun makeArray(): Any = kotlin.collections.mutableListOf<Any>()
    @Suppress("UNCHECKED_CAST")
    fun pushItem(value: Any, item: Any): Any { if (value is MutableList<*>) (value as MutableList<Any>).add(held(item)); return value }
    // the loose empty value goes into an object or array as JSON's null, so a read of it back answers is-null
    private fun held(value: Any): Any = if (value === Unit) JsonNull else value
    fun fromText(value: String): Any = value
    fun fromNumber(value: Number): Any = value.toDouble()
    fun fromBoolean(value: Boolean): Any = value
    fun makeNull(): Any = JsonNull
    // the shape questions: what a parsed value is, so a reader can walk it without guessing
    fun isArray(value: Any): Boolean = value is List<*>
    fun isObject(value: Any): Boolean = value is Map<*, *>
    fun isText(value: Any): Boolean = value is String
    fun isBoolean(value: Any): Boolean = value is Boolean
    fun arraySize(value: Any): Long = ((value as? List<*>)?.size ?: 0).toLong()
    fun arrayItem(value: Any, index: Long): Any = getItem(value, index)
    fun objectKeys(value: Any): MutableList<String> = (value as? Map<*, *>)?.keys?.map { it.toString() }?.toMutableList() ?: kotlin.collections.mutableListOf()
}

// a recursive-descent reader over the text. Malformed text or depth past maxDepth reads as JsonNull, the way the other shims answer.
private class JsonReader(private val text: String, private val maxDepth: Int = 512) {
    private var at = 0
    private var depth = 0

    fun read(): Any {
        return try {
            skip()
            val value = value()
            skip()
            if (at != text.length) JsonNull else value
        } catch (e: RuntimeException) {
            JsonNull
        }
    }

    private fun skip() { while (at < text.length && text[at].isWhitespace()) at++ }

    private fun value(): Any {
        if (at >= text.length) throw RuntimeException("end")
        return when (text[at]) {
            '{' -> obj()
            '[' -> array()
            '"' -> string()
            't' -> word("true", true)
            'f' -> word("false", false)
            'n' -> word("null", JsonNull)
            else -> number()
        }
    }

    private fun word(spelling: String, value: Any): Any {
        if (!text.startsWith(spelling, at)) throw RuntimeException("word")
        at += spelling.length
        return value
    }

    private fun obj(): Any {
        depth++
        if (depth > maxDepth) throw RuntimeException("depth")
        val out = LinkedHashMap<String, Any>()
        at++
        skip()
        if (at < text.length && text[at] == '}') { at++; depth--; return out }
        while (true) {
            skip()
            val key = string()
            skip()
            if (at >= text.length || text[at] != ':') throw RuntimeException("colon")
            at++
            skip()
            out[key] = value()
            skip()
            if (at >= text.length) throw RuntimeException("end")
            if (text[at] == ',') { at++; continue }
            if (text[at] == '}') { at++; depth--; return out }
            throw RuntimeException("object")
        }
    }

    private fun array(): Any {
        depth++
        if (depth > maxDepth) throw RuntimeException("depth")
        val out = kotlin.collections.mutableListOf<Any>()
        at++
        skip()
        if (at < text.length && text[at] == ']') { at++; depth--; return out }
        while (true) {
            skip()
            out.add(value())
            skip()
            if (at >= text.length) throw RuntimeException("end")
            if (text[at] == ',') { at++; continue }
            if (text[at] == ']') { at++; depth--; return out }
            throw RuntimeException("array")
        }
    }

    private fun string(): String {
        if (at >= text.length || text[at] != '"') throw RuntimeException("quote")
        at++
        val out = StringBuilder()
        while (true) {
            if (at >= text.length) throw RuntimeException("end")
            val c = text[at++]
            when (c) {
                '"' -> return out.toString()
                '\\' -> {
                    if (at >= text.length) throw RuntimeException("end")
                    when (val e = text[at++]) {
                        '"' -> out.append('"')
                        '\\' -> out.append('\\')
                        '/' -> out.append('/')
                        'b' -> out.append('\b')
                        'f' -> out.append('')
                        'n' -> out.append('\n')
                        'r' -> out.append('\r')
                        't' -> out.append('\t')
                        'u' -> {
                            if (at + 4 > text.length) throw RuntimeException("unicode")
                            out.append(text.substring(at, at + 4).toInt(16).toChar())
                            at += 4
                        }
                        else -> throw RuntimeException("escape $e")
                    }
                }
                else -> out.append(c)
            }
        }
    }

    private fun number(): Any {
        val start = at
        if (at < text.length && text[at] == '-') at++
        while (at < text.length && (text[at].isDigit() || text[at] == '.' || text[at] == 'e' || text[at] == 'E' || text[at] == '+' || text[at] == '-')) at++
        if (start == at) throw RuntimeException("value")
        return whole(text.substring(start, at).toDouble())
    }

    // a whole number up to 2 to the 53 reads as a Long, the Term number a `case number` arm takes (`is Long`), as Swift's
    // NSNumber and TypeScript's number read (item 0764). A fraction, a larger number and negative zero stay a Double
    private fun whole(x: Double): Any =
        if (x == Math.rint(x) && Math.abs(x) <= 9007199254740992.0 && !(x == 0.0 && 1.0 / x < 0.0)) x.toLong() else x
}
