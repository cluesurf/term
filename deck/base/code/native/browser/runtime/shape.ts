// Runtime shape checks. The type system cannot answer these, so they are a platform capability like any other:
// the host is asked what a value actually is. Reached only through the public shape API.
//
// `typeOf` answers in Term's words, the same on every backend: `null`, `list`, `text`, `boolean`, `number` or
// `object` (item term-self-host-001-1089). JavaScript's own `typeof` said `string`, `undefined`, `bigint` and
// `function`, which no other backend answers.
const shape = {
  isList: (value: unknown): boolean => Array.isArray(value),
  // the same answer as typeOf's `number`, on every backend (item term-self-host-001-1091)
  isNumber: (value: unknown): boolean =>
    typeof value === 'number' || typeof value === 'bigint',
  isText: (value: unknown): boolean => typeof value === 'string',
  isNull: (value: unknown): boolean =>
    value === null || value === undefined,
  typeOf: (value: unknown): string =>
    value === null || value === undefined
      ? 'null'
      : Array.isArray(value)
        ? 'list'
        : typeof value === 'string'
          ? 'text'
          : typeof value === 'boolean'
            ? 'boolean'
            : typeof value === 'number' || typeof value === 'bigint'
              ? 'number'
              : 'object',
  isPresent: (value: unknown): boolean =>
    value !== null && value !== undefined,
  hashLookup: <K, V, R>(
    map: Map<K, V>,
    key: K,
    onFound: (value: V) => R,
    missing: R,
  ): R => {
    const found = map.get(key)
    if (found !== undefined || map.has(key)) {
      return onFound(found as V)
    }
    return missing
  },
  hashLookupOr: <K, V>(map: Map<K, V>, key: K, fallback: V): V => {
    const found = map.get(key)
    if (found !== undefined || map.has(key)) {
      return found as V
    }
    return fallback
  },
  hashClear: <K, V>(map: Map<K, V>): Map<K, V> => {
    map.clear()
    return map
  },
  hashMapValues: <K, V, W>(
    source: Map<K, V>,
    target: Map<K, W>,
    transform: (value: V) => W,
  ): Map<K, W> => {
    for (const [entryKey, entryValue] of source) {
      target.set(entryKey, transform(entryValue))
    }
    return target
  },
  hashFoldEntries: <K, V, S>(
    map: Map<K, V>,
    initial: S,
    combine: (state: S, key: K, value: V) => S,
  ): S => {
    let state = initial
    for (const [entryKey, entryValue] of map) {
      state = combine(state, entryKey, entryValue)
    }
    return state
  },
}
