import { maybeUnwrapOr } from "./maybe"
import type { Maybe } from "./maybe"
import type { Pair } from "./pair"

import { __termIntStop, __termReadPast, __termKey } from "../../runtime"

const __termVariantNone = Object.freeze({ form: "none" as const })

export function hashGet<K, V>(self: Map<K, V>, key: K): Maybe<V> {
  if (self.has(__termKey(key))) {
    return { form: "some", value: self.get(__termKey(key))! }
  } else {
    return __termVariantNone
  }
}

export function hashSet<K, V>(self: Map<K, V>, key: K, value: V): Map<K, V> {
  return self.set(__termKey(key), value)
}

export function hashHas<K, V>(self: Map<K, V>, key: K): boolean {
  return self.has(__termKey(key))
}

export function hashRemove<K, V>(self: Map<K, V>, key: K): boolean {
  return self.delete(__termKey(key))
}

export function hashLength<K, V>(self: Map<K, V>): number {
  return self.size
}

export function hashSize<K, V>(self: Map<K, V>): number {
  return self.size
}

export function hashIsEmpty<K, V>(self: Map<K, V>): boolean {
  return self.size === 0
}

export function hashKeys<K, V>(self: Map<K, V>): K[] {
  return Array.from(self.keys())
}

export function hashValues<K, V>(self: Map<K, V>): V[] {
  return Array.from(self.values())
}

export function hashCount<K, V>(self: Map<K, V>): number {
  return self.size
}

export function hashGetOrDefault<K, V>(self: Map<K, V>, key: K, fallback: V): V {
  return maybeUnwrapOr(hashGet(self, key), fallback)
}

export function hashClear<K, V>(self: Map<K, V>): Map<K, V> {
  for (const key of hashKeys(self)) {
    self.delete(__termKey(key))
  }
  return self
}

export function hashEntries<K, V>(self: Map<K, V>): Pair<K, V>[] {
  const ks: K[] = hashKeys(self)
  const vs: V[] = hashValues(self)
  const out: Pair<K, V>[] = ([] as Pair<K, V>[])
  let at: number = 0
  for (const key of ks) {
    if (at < vs.length) {
      out.push({
        first: key,
        second: (at >= 0 && at < vs.length ? vs[at]! : __termReadPast(vs, at)),
      })
    }
    const __n0 = at + 1; if (
      !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
    ) __termIntStop(__n0); at = __n0
  }
  return out
}

export function hashChange<K, V>(self: Map<K, V>, key: K, fallback: V, call: (a0: V) => V): V {
  const value: V = call(hashGetOrDefault(self, key, fallback))
  self.set(__termKey(key), value)
  return value
}

export function hashMapValues<K, V, W>(self: Map<K, V>, call: (a0: V) => W): Map<K, W> {
  const vs: V[] = hashValues(self)
  const out: Map<K, W> = new Map<K, W>([])
  let at: number = 0
  for (const key of hashKeys(self)) {
    if (at < vs.length) {
      out.set(
        __termKey(key),
        call((at >= 0 && at < vs.length ? vs[at]! : __termReadPast(vs, at))),
      )
    }
    const __n1 = at + 1; if (
      !(__n1 <= 9007199254740991 && __n1 >= -9007199254740991)
    ) __termIntStop(__n1); at = __n1
  }
  return out
}

export function hashMerge<K, V>(self: Map<K, V>, other: Map<K, V>): Map<K, V> {
  for (const key of hashKeys(other)) {
    hashSet(self, key, other.get(__termKey(key))!)
  }
  return self
}
