import { fromNumbers, orderingIsGreater, orderingIsLess } from "./ordering"
import { hashGetOrDefault } from "./hash"
import type { Maybe } from "./maybe"
import type { Side } from "./side"
import type { Ordering } from "./ordering"
import type { Pair } from "./pair"

import {
  __termInt,
  __termIntStop,
  __termAt,
  __termReadPast,
  __termPop,
  __termSlice,
  __termSplice,
  __termEqual,
  __termKey,
} from "../../runtime"

const __termVariantNone = Object.freeze({ form: "none" as const })

const __termVariantEqual = Object.freeze({ form: "equal" as const })

export function listLength<T>(self: T[]): number {
  return self.length
}

export function listSize<T>(self: T[]): number {
  return self.length
}

export function listIsEmpty<T>(self: T[]): boolean {
  return self.length === 0
}

export function listPush<T>(self: T[], item: T): number {
  return self.push(item)
}

export function listPop<T>(self: T[]): T {
  return __termPop(self)
}

export function listGet<T>(self: T[], index: number): T {
  return (index >= 0 && index < self.length ? self[index]! : __termReadPast(self, index))
}

export function listSet<T>(self: T[], index: number, item: T): T[] {
  __termSplice(self, index, 1, item)
  return self
}

export function listClear<T>(self: T[]): T[] {
  while (self.length > 0) {
    listPop(self)
  }
  return self
}

export function listCopy<T>(self: T[]): T[] {
  return __termSlice(self, 0)
}

export function listContains<T>(self: T[], item: T): boolean {
  return self.some((__e) => __termEqual(__e, item))
}

export function listFindIndex<T>(self: T[], test: (a0: T) => boolean): number {
  const count: number = self.length
  let i: number = 0
  while (i < count && i < self.length) {
    const hit: boolean = test((i >= 0 && i < self.length ? self[i]! : __termReadPast(self, i)))
    if (hit && i < self.length) {
      return i
    }
    const __n0 = i + 1; if (
      !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
    ) __termIntStop(__n0); i = __n0
  }
  return 0 - 1
}

export function listJoin<T>(self: T[], separator: string): string {
  return self.join(separator)
}

export function listReverse<T>(self: T[]): T[] {
  return self.toReversed()
}

export function listConcat<T>(self: T[], other: T[]): T[] {
  return self.concat(other)
}

export function listSlice<T>(self: T[], start: number, end: number): T[] {
  return __termSlice(self, start, end)
}

export function listMap<T, S>(self: T[], call: (a0: T) => S): S[] {
  return self.map(call)
}

export function listFilter<T>(self: T[], test: (a0: T) => boolean): T[] {
  return self.filter(test)
}

export function listAny<T>(self: T[], test: (a0: T) => boolean): boolean {
  return self.some(test)
}

export function listAll<T>(self: T[], test: (a0: T) => boolean): boolean {
  return self.every(test)
}

export function listReduce<T, S>(self: T[], call: (a0: S, a1: T) => S, initial: S): S {
  return self.reduce(call, initial)
}

export function listFirst<T>(self: T[]): Maybe<T> {
  if (self.length > 0) {
    return { form: "some", value: (0 < self.length ? self[0]! : __termReadPast(self, 0)) }
  } else {
    return __termVariantNone
  }
}

export function listLast<T>(self: T[]): Maybe<T> {
  if (self.length > 0) {
    return { form: "some", value: __termAt(self, __termInt(self.length - 1)) }
  } else {
    return __termVariantNone
  }
}

export function listIndexOf<T>(self: T[], item: T): number {
  return self.findIndex((__e) => __termEqual(__e, item))
}

export function listTakeFirst<T>(self: T[], count: number): T[] {
  return __termSlice(self, 0, count)
}

export function listDropFirst<T>(self: T[], count: number): T[] {
  return __termSlice(self, count)
}

export function listCount<T>(self: T[]): number {
  return self.length
}

export function listTake<T>(self: T[], count: number, side: Side): T[] {
  if (side.form === "end") {
    return __termSlice(self, __termInt(self.length - count))
  } else if (side.form === "start") {
    return __termSlice(self, 0, count)
  } else {
    const out: T[] = ([] as T[])
    let at: number = 0
    const __n1 = self.length - count; if (
      !(__n1 <= 9007199254740991 && __n1 >= -9007199254740991)
    ) __termIntStop(__n1); const cut: number = __n1
    for (const item of self) {
      if (at < count || at >= cut) {
        out.push(item)
      }
      const __n2 = at + 1; if (
        !(__n2 <= 9007199254740991 && __n2 >= -9007199254740991)
      ) __termIntStop(__n2); at = __n2
    }
    return out
  }
}

export function listDrop<T>(self: T[], count: number, side: Side): T[] {
  if (side.form === "end") {
    return __termSlice(self, 0, __termInt(self.length - count))
  } else if (side.form === "start") {
    return __termSlice(self, count)
  } else {
    return __termSlice(self, count, __termInt(self.length - count))
  }
}

export function listTakeLast<T>(self: T[], count: number): T[] {
  return __termSlice(self, __termInt(self.length - count))
}

export function listDropLast<T>(self: T[], count: number): T[] {
  return __termSlice(self, 0, __termInt(self.length - count))
}

export function listLastIndexOf<T>(self: T[], item: T): number {
  return self.findLastIndex((__e) => __termEqual(__e, item))
}

export function listSum<T>(self: number[]): number {
  let total: number = 0
  for (const value of self) {
    const __n3 = total + value; if (
      !(__n3 <= 9007199254740991 && __n3 >= -9007199254740991)
    ) __termIntStop(__n3); total = __n3
  }
  return total
}

export function listProduct<T>(self: number[]): number {
  let total: number = 1
  for (const value of self) {
    const __n4 = total * value; if (
      !(__n4 <= 9007199254740991 && __n4 >= -9007199254740991)
    ) __termIntStop(__n4); total = __n4
  }
  return total
}

export function listUnique<T>(self: T[]): T[] {
  const out: T[] = ([] as T[])
  for (const value of self) {
    const seen: boolean = out.some((__e) => __termEqual(__e, value))
    if (seen === false) {
      out.push(value)
    }
  }
  return out
}

export function listFind<T>(self: T[], test: (a0: T) => boolean): Maybe<T> {
  const index: number = listFindIndex(self, test)
  if (index >= 0) {
    return { form: "some", value: listGet(self, index) }
  } else {
    return __termVariantNone
  }
}

export function flatten<T>(lists: T[][]): T[] {
  const out: T[] = ([] as T[])
  for (const inner of lists) {
    for (const item of inner) {
      out.push(item)
    }
  }
  return out
}

function mergePass<T>(source: T[], width: number, compare: (a0: T, a1: T) => Ordering): T[] {
  const n: number = source.length
  const merged: T[] = ([] as T[])
  let low: number = 0
  while (low < n) {
    const __n5 = low + width; if (
      !(__n5 <= 9007199254740991 && __n5 >= -9007199254740991)
    ) __termIntStop(__n5); let middle: number = __n5
    if (middle > n) {
      middle = n
    }
    const __n6 = middle + width; if (
      !(__n6 <= 9007199254740991 && __n6 >= -9007199254740991)
    ) __termIntStop(__n6); let high: number = __n6
    if (high > n) {
      high = n
    }
    let i: number = low
    let j: number = middle
    while (i < middle && j < high && (i < source.length && j < source.length)) {
      const left: T = listGet(source, i)
      const right: T = listGet(source, j)
      if (orderingIsGreater(compare(left, right))) {
        merged.push(right)
        const __n7 = j + 1; if (
          !(__n7 <= 9007199254740991 && __n7 >= -9007199254740991)
        ) __termIntStop(__n7); j = __n7
      } else {
        merged.push(left)
        const __n8 = i + 1; if (
          !(__n8 <= 9007199254740991 && __n8 >= -9007199254740991)
        ) __termIntStop(__n8); i = __n8
      }
    }
    while (i < middle && i < source.length) {
      merged.push(listGet(source, i))
      const __n9 = i + 1; if (
        !(__n9 <= 9007199254740991 && __n9 >= -9007199254740991)
      ) __termIntStop(__n9); i = __n9
    }
    while (j < high && j < source.length) {
      merged.push(listGet(source, j))
      const __n10 = j + 1; if (
        !(__n10 <= 9007199254740991 && __n10 >= -9007199254740991)
      ) __termIntStop(__n10); j = __n10
    }
    low = high
  }
  return merged
}

export function sort<T>(items: T[], compare: (a0: T, a1: T) => Ordering): T[] {
  let source: T[] = ([] as T[])
  for (const item of items) {
    source.push(item)
  }
  const total: number = source.length
  let width: number = 1
  while (width < total) {
    source = mergePass(source, width, compare)
    const __n11 = width * 2; if (
      !(__n11 <= 9007199254740991 && __n11 >= -9007199254740991)
    ) __termIntStop(__n11); const doubled: number = __n11
    if (doubled > total) {
      width = total
      continue
    } else {
      width = doubled
      continue
    }
  }
  return source
}

function byFirstKey<T>(left: Pair<number, T>, right: Pair<number, T>): Ordering {
  return fromNumbers(left.first, right.first)
}

export function sortBy<T>(items: T[], key: (a0: T) => number): T[] {
  const keyed: Pair<number, T>[] = ([] as Pair<number, T>[])
  for (const item of items) {
    keyed.push({ first: key(item), second: item })
  }
  const sorted: Pair<number, T>[] = sort(keyed, byFirstKey)
  const out: T[] = ([] as T[])
  for (const entry of sorted) {
    out.push(entry.second)
  }
  return out
}

export function zip<A, B>(left: A[], right: B[]): Pair<A, B>[] {
  const out: Pair<A, B>[] = ([] as Pair<A, B>[])
  let count: number = left.length
  if (right.length < count) {
    count = right.length
  }
  let at: number = 0
  while (at < count) {
    out.push({ first: listGet(left, at), second: listGet(right, at) })
    at = at + 1
  }
  return out
}

export function enumerate<T>(items: T[]): Pair<number, T>[] {
  const out: Pair<number, T>[] = ([] as Pair<number, T>[])
  let at: number = 0
  for (const item of items) {
    out.push({ first: at, second: item })
    const __n12 = at + 1; if (
      !(__n12 <= 9007199254740991 && __n12 >= -9007199254740991)
    ) __termIntStop(__n12); at = __n12
  }
  return out
}

export function chunk<T>(items: T[], count: number): T[][] {
  let width: number = count
  if (width < 1) {
    width = 1
  }
  const out: T[][] = ([] as T[][])
  let run: T[] = listTakeFirst(items, 0)
  for (const item of items) {
    run.push(item)
    if (run.length === width) {
      out.push(run)
      run = listTakeFirst(items, 0)
    }
  }
  if (run.length > 0) {
    out.push(run)
  }
  return out
}

export function window_<T>(items: T[], count: number): T[][] {
  const out: T[][] = ([] as T[][])
  let start: number = 0
  const n: number = items.length
  while (count > 0 && __termInt(start + count) <= n) {
    const run: T[] = listTakeFirst(items, 0)
    let k: number = 0
    while (k < count && __termInt(start + k) < items.length) {
      run.push(listGet(items, __termInt(start + k)))
      const __n13 = k + 1; if (
        !(__n13 <= 9007199254740991 && __n13 >= -9007199254740991)
      ) __termIntStop(__n13); k = __n13
    }
    out.push(run)
    const __n14 = start + 1; if (
      !(__n14 <= 9007199254740991 && __n14 >= -9007199254740991)
    ) __termIntStop(__n14); start = __n14
  }
  return out
}

export function groupBy<T, K>(items: T[], keyOf: (a0: T) => K): Map<K, T[]> {
  const out: Map<K, T[]> = new Map<K, T[]>([])
  for (const item of items) {
    const key: K = keyOf(item)
    if (out.has(__termKey(key))) {} else {
      out.set(__termKey(key), listTakeFirst(items, 0))
    }
    const group: T[] = hashGetOrDefault(out, key, listTakeFirst(items, 0))
    group.push(item)
  }
  return out
}

export function partition<T>(items: T[], test: (a0: T) => boolean): T[][] {
  const yes: T[] = listTakeFirst(items, 0)
  const no: T[] = listTakeFirst(items, 0)
  for (const item of items) {
    if (test(item)) {
      yes.push(item)
    } else {
      no.push(item)
    }
  }
  const out: T[][] = ([] as T[][])
  out.push(yes)
  out.push(no)
  return out
}

export function flatMap<T, S>(items: T[], call: (a0: T) => S[]): S[] {
  const out: S[] = ([] as S[])
  for (const item of items) {
    for (const inner of call(item)) {
      out.push(inner)
    }
  }
  return out
}

export function insertAt<T>(items: T[], at: number, item: T): T[] {
  const out: T[] = ([] as T[])
  let k: number = 0
  let placed: boolean = false
  for (const existing of items) {
    if (placed === false && k >= at) {
      out.push(item)
      placed = true
    }
    out.push(existing)
    const __n15 = k + 1; if (
      !(__n15 <= 9007199254740991 && __n15 >= -9007199254740991)
    ) __termIntStop(__n15); k = __n15
  }
  if (placed) {} else {
    out.push(item)
  }
  return out
}

export function removeAt<T>(items: T[], at: number): T[] {
  const out: T[] = ([] as T[])
  let k: number = 0
  for (const existing of items) {
    if (k !== at) {
      out.push(existing)
    }
    const __n16 = k + 1; if (
      !(__n16 <= 9007199254740991 && __n16 >= -9007199254740991)
    ) __termIntStop(__n16); k = __n16
  }
  return out
}

export function minBy<T>(items: T[], compare: (a0: T, a1: T) => Ordering): Maybe<T> {
  if (items.length === 0) {
    return __termVariantNone
  }
  let best: T = listGet(items, 0)
  for (const item of items) {
    if (orderingIsGreater(compare(best, item))) {
      best = item
    }
  }
  return { form: "some", value: best }
}

export function maxBy<T>(items: T[], compare: (a0: T, a1: T) => Ordering): Maybe<T> {
  if (items.length === 0) {
    return __termVariantNone
  }
  let best: T = listGet(items, 0)
  for (const item of items) {
    if (orderingIsGreater(compare(item, best))) {
      best = item
    }
  }
  return { form: "some", value: best }
}

export function binarySearch<T>(
  items: T[],
  target: T,
  compare: (a0: T, a1: T) => Ordering,
): Maybe<number> {
  let low: number = 0
  let high: number = items.length
  while (low < high && high <= items.length) {
    const __n17 = low + Math.trunc(__termInt(high - low) / 2); if (
      !(__n17 <= 9007199254740991 && __n17 >= -9007199254740991)
    ) __termIntStop(__n17); const middle: number = __n17
    if (orderingIsLess(compare(listGet(items, middle), target))) {
      const __n18 = middle + 1; if (
        !(__n18 <= 9007199254740991 && __n18 >= -9007199254740991)
      ) __termIntStop(__n18); low = __n18
      continue
    } else {
      high = middle
      continue
    }
  }
  if (low < items.length && __termEqual(
    compare(listGet(items, low), target),
    __termVariantEqual,
  )) {
    return { form: "some", value: low }
  }
  return __termVariantNone
}
