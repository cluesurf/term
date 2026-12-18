// Runtime shape checks. The type system cannot answer these, so they are a platform capability like any other:
// the host is asked what a value actually is. Reached only through the public shape API.
object shape {
    fun isList(value: Any?): Boolean = value is List<*>

    // the same answer as typeOf's `number`, on every backend (item term-self-host-001-1091)
    fun isNumber(value: Any?): Boolean = value is Number

    fun isText(value: Any?): Boolean = value is String

    fun isNull(value: Any?): Boolean = value == null

    fun typeOf(value: Any?): String = when (value) {
        null -> "null"
        is List<*> -> "list"
        is String -> "text"
        is Boolean -> "boolean"
        is Number -> "number"
        else -> "object"
    }
    fun isPresent(value: Any?): Boolean = value != null

    fun <K, V, R> hashLookup(
        map: Map<K, V>,
        key: K,
        onFound: (V) -> R,
        missing: R,
    ): R {
        val value = map[key]
        if (value != null) {
            return onFound(value)
        }
        if (map.containsKey(key)) {
            @Suppress("UNCHECKED_CAST")
            return onFound(value as V)
        }
        return missing
    }

    fun <K, V> hashLookupOr(map: Map<K, V>, key: K, fallback: V): V {
        val value = map[key]
        if (value != null) {
            return value
        }
        if (map.containsKey(key)) {
            @Suppress("UNCHECKED_CAST")
            return value as V
        }
        return fallback
    }

    fun <K, V> hashClear(map: MutableMap<K, V>): MutableMap<K, V> {
        map.clear()
        return map
    }

    fun <K, V, W> hashMapValues(
        source: Map<K, V>,
        target: MutableMap<K, W>,
        transform: (V) -> W,
    ): MutableMap<K, W> {
        for ((entryKey, entryValue) in source.entries) {
            target[entryKey] = transform(entryValue)
        }
        return target
    }

    fun <K, V, S> hashFoldEntries(
        map: Map<K, V>,
        initial: S,
        combine: (S, K, V) -> S,
    ): S {
        var state = initial
        for ((entryKey, entryValue) in map.entries) {
            state = combine(state, entryKey, entryValue)
        }
        return state
    }
}
