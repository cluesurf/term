// Deep structural equality over the dynamic value, the same semantics on every backend: identical scalars
// are equal, two lists are equal when their sizes match and every element pair is deep-equal, and anything
// else answers by identity. Kept behavior-identical to the Term implementation it replaced (see
// native/shared/test/compare.tree, 2026-08-31: the body moved into per-backend shims so the rust, swift and
// kotlin builds do not need structural operations over their boxed dynamics).
const deepEqualWithSeen = (
  a: unknown,
  b: unknown,
  seen: WeakMap<object, Set<object>>,
): boolean => {
  if (a === b) {
    return true
  }

  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    return false
  }

  const prior = seen.get(a)
  if (prior !== undefined && prior.has(b)) {
    return true
  }
  if (prior !== undefined) {
    prior.add(b)
  } else {
    seen.set(a, new Set([b]))
  }

  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false
    }

    for (let i = 0; i < a.length; i++) {
      if (!deepEqualWithSeen(a[i], b[i], seen)) {
        return false
      }
    }

    return true
  }

  if (a instanceof Uint8Array || b instanceof Uint8Array) {
    if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array) || a.length !== b.length) {
      return false
    }
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) {
        return false
      }
    }
    return true
  }

  if (a instanceof Map || b instanceof Map) {
    if (!(a instanceof Map) || !(b instanceof Map) || a.size !== b.size) {
      return false
    }
    for (const [key, value] of a) {
      if (!b.has(key) || !deepEqualWithSeen(value, b.get(key), seen)) {
        return false
      }
    }
    return true
  }

  const protoA = Object.getPrototypeOf(a)
  const protoB = Object.getPrototypeOf(b)
  const plainA = protoA === Object.prototype || protoA === null
  const plainB = protoB === Object.prototype || protoB === null
  if (plainA && plainB) {
    const keysA = Object.keys(a)
    const keysB = Object.keys(b)
    if (keysA.length !== keysB.length) {
      return false
    }
    for (let i = 0; i < keysA.length; i++) {
      const key = keysA[i]
      if (
        !Object.prototype.hasOwnProperty.call(b, key) ||
        !deepEqualWithSeen((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key], seen)
      ) {
        return false
      }
    }
    return true
  }

  return false
}

const compare = {
  deepEqual(a: unknown, b: unknown): boolean {
    if (a === b) {
      return true
    }
    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
      return false
    }
    return deepEqualWithSeen(a, b, new WeakMap())
  },

  contains(list: unknown, value: unknown): boolean {
    if (!Array.isArray(list)) {
      return false
    }

    return list.some(item => compare.deepEqual(item, value))
  },
  asText(value: unknown): string {
    return typeof value === 'string' ? value : ''
  },
  isTruthy(value: unknown): boolean {
    return Boolean(value)
  },
  numeric(value: unknown): number {
    return typeof value === 'number' ? value : Number.NaN
  },
  above(a: unknown, b: unknown): boolean {
    return compare.numeric(a) > compare.numeric(b)
  },
  below(a: unknown, b: unknown): boolean {
    return compare.numeric(a) < compare.numeric(b)
  },
  gap(a: unknown, b: unknown): number {
    return Math.abs(
      compare.numeric(a) - compare.numeric(b),
    )
  },
}
