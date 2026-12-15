import { listGet, listSet } from "../list"
import { substring } from "../text"

import { __termInt, __termIntStop } from "../../../runtime"

export const limbBase: number = 4294967296

export function limbAt(value: number[], index: number): number {
  if (index < value.length) {
    return listGet(value, index)
  }
  return 0
}

export function makeWide(value: number): number[] {
  const out: number[] = ([] as number[])
  out.push(__termInt(value % limbBase))
  out.push(__termInt(Math.trunc(value / limbBase)))
  return out
}

export function makeZeros(count: number): number[] {
  const out: number[] = ([] as number[])
  let i: number = 0
  while (i < count) {
    out.push(0)
    i = i + 1
  }
  return out
}

export function addWide(left: number[], right: number[]): number[] {
  let count: number = left.length
  if (right.length > count) {
    count = right.length
  }
  const out: number[] = ([] as number[])
  let carry: number = 0
  let i: number = 0
  while (i < count) {
    const __n0 = __termInt(limbAt(left, i) + limbAt(right, i)) + carry; if (
      !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
    ) __termIntStop(__n0); const total: number = __n0
    out.push(__termInt(total % limbBase))
    const __n1 = Math.trunc(total / limbBase); if (
      !(__n1 <= 9007199254740991 && __n1 >= -9007199254740991)
    ) __termIntStop(__n1); carry = __n1
    i = i + 1
  }
  out.push(carry)
  return out
}

export function multiplyWide(left: number[], right: number[]): number[] {
  const leftCount: number = left.length
  const rightCount: number = right.length
  const __n2 = leftCount + rightCount; if (
    !(__n2 <= 9007199254740991 && __n2 >= -9007199254740991)
  ) __termIntStop(__n2); const count: number = __n2
  const columns: number[] = new Array<number>(Math.max(count, 0)).fill(0)
  let i: number = 0
  while (i < leftCount) {
    const a: number = listGet(left, i)
    const aLow: number = a % 65536
    const aHigh: number = Math.trunc(a / 65536)
    let j: number = 0
    while (j < rightCount) {
      const b: number = listGet(right, j)
      const bLow: number = b % 65536
      const bHigh: number = Math.trunc(b / 65536)
      const lowTimesLow: number = aLow * bLow
      const __n3 = __termInt(aHigh * bLow) + __termInt(aLow * bHigh); if (
        !(__n3 <= 9007199254740991 && __n3 >= -9007199254740991)
      ) __termIntStop(__n3); const cross: number = __n3
      const __n4 = (cross % 65536 * 65536 + lowTimesLow) % limbBase; if (
        !(__n4 <= 9007199254740991 && __n4 >= -9007199254740991)
      ) __termIntStop(__n4); const lowPart: number = __n4
      const __n5 = __termInt(aHigh * bHigh) + Math.trunc(
        __termInt(cross + Math.trunc(lowTimesLow / 65536)) / 65536
      ); if (
        !(__n5 <= 9007199254740991 && __n5 >= -9007199254740991)
      ) __termIntStop(__n5); const highPart: number = __n5
      const __n6 = i + j; if (
        !(__n6 <= 9007199254740991 && __n6 >= -9007199254740991)
      ) __termIntStop(__n6); const at: number = __n6
      listSet(columns, at, __termInt(listGet(columns, at) + lowPart))
      listSet(
        columns,
        __termInt(at + 1),
        __termInt(listGet(columns, __termInt(at + 1)) + highPart),
      )
      j = j + 1
    }
    i = i + 1
  }
  const out: number[] = ([] as number[])
  let carry: number = 0
  let k: number = 0
  while (k < count) {
    const __n7 = listGet(columns, k) + carry; if (
      !(__n7 <= 9007199254740991 && __n7 >= -9007199254740991)
    ) __termIntStop(__n7); const total: number = __n7
    out.push(__termInt(total % limbBase))
    const __n8 = Math.trunc(total / limbBase); if (
      !(__n8 <= 9007199254740991 && __n8 >= -9007199254740991)
    ) __termIntStop(__n8); carry = __n8
    k = k + 1
  }
  return out
}

export function multiplyWideSmall(value: number[], factor: number): number[] {
  const out: number[] = ([] as number[])
  let carry: number = 0
  let i: number = 0
  while (i < value.length) {
    const __n9 = __termInt(listGet(value, i) * factor) + carry; if (
      !(__n9 <= 9007199254740991 && __n9 >= -9007199254740991)
    ) __termIntStop(__n9); const total: number = __n9
    out.push(__termInt(total % limbBase))
    const __n10 = Math.trunc(total / limbBase); if (
      !(__n10 <= 9007199254740991 && __n10 >= -9007199254740991)
    ) __termIntStop(__n10); carry = __n10
    i = i + 1
  }
  out.push(carry)
  return out
}

export function divideWideSmall(value: number[], divisor: number): number[] {
  const count: number = value.length
  const out: number[] = new Array<number>(Math.max(count, 0)).fill(0)
  let rest: number = 0
  let n: number = 0
  while (n < count) {
    const __n11 = __termInt(count - n) - 1; if (
      !(__n11 <= 9007199254740991 && __n11 >= -9007199254740991)
    ) __termIntStop(__n11); const at: number = __n11
    const __n12 = __termInt(rest * limbBase) + listGet(value, at); if (
      !(__n12 <= 9007199254740991 && __n12 >= -9007199254740991)
    ) __termIntStop(__n12); const total: number = __n12
    listSet(out, at, __termInt(Math.trunc(total / divisor)))
    const __n13 = total % divisor; if (
      !(__n13 <= 9007199254740991 && __n13 >= -9007199254740991)
    ) __termIntStop(__n13); rest = __n13
    n = n + 1
  }
  return out
}

export function remainderWideSmall(value: number[], divisor: number): number {
  let rest: number = 0
  let n: number = 0
  while (n < value.length) {
    const __n14 = __termInt(value.length - n) - 1; if (
      !(__n14 <= 9007199254740991 && __n14 >= -9007199254740991)
    ) __termIntStop(__n14); const at: number = __n14
    const __n15 = __termInt(__termInt(rest * limbBase) + listGet(value, at)) % divisor; if (
      !(__n15 <= 9007199254740991 && __n15 >= -9007199254740991)
    ) __termIntStop(__n15); rest = __n15
    n = n + 1
  }
  return rest
}

export function compareWide(left: number[], right: number[]): number {
  let count: number = left.length
  if (right.length > count) {
    count = right.length
  }
  let answer: number = 0
  let n: number = 0
  while (answer === 0 && n < count) {
    const __n16 = __termInt(count - n) - 1; if (
      !(__n16 <= 9007199254740991 && __n16 >= -9007199254740991)
    ) __termIntStop(__n16); const at: number = __n16
    const x: number = limbAt(left, at)
    const y: number = limbAt(right, at)
    if (x < y) {
      answer = 0 - 1
    } else if (x > y) {
      answer = 1
    }
    const __n17 = n + 1; if (
      !(__n17 <= 9007199254740991 && __n17 >= -9007199254740991)
    ) __termIntStop(__n17); n = __n17
  }
  return answer
}

export function shiftWideRight(value: number[], count: number): number[] {
  const drop: number = Math.trunc(count / 32)
  const bits: number = count % 32
  let power: number = 1
  let n: number = 0
  while (n < bits) {
    const __n18 = power * 2; if (
      !(__n18 <= 9007199254740991 && __n18 >= -9007199254740991)
    ) __termIntStop(__n18); power = __n18
    n = n + 1
  }
  const above: number = Math.trunc(limbBase / power)
  const out: number[] = ([] as number[])
  let i: number = drop
  while (i < value.length) {
    out.push(
      __termInt(Math.trunc(limbAt(value, i) / power) + __termInt(limbAt(
        value,
        i + 1,
      ) % power * above))
    )
    i = i + 1
  }
  return out
}

export function hasLowBits(value: number[], count: number): boolean {
  const whole: number = Math.trunc(count / 32)
  const bits: number = count % 32
  let power: number = 1
  let n: number = 0
  while (n < bits) {
    const __n19 = power * 2; if (
      !(__n19 <= 9007199254740991 && __n19 >= -9007199254740991)
    ) __termIntStop(__n19); power = __n19
    n = n + 1
  }
  let found: boolean = false
  let i: number = 0
  while (i < whole) {
    if (limbAt(value, i) > 0) {
      found = true
    }
    i = i + 1
  }
  if (limbAt(value, whole) % power > 0) {
    found = true
  }
  return found
}

export function isWideZero(value: number[]): boolean {
  let found: boolean = true
  let i: number = 0
  while (i < value.length) {
    if (listGet(value, i) > 0) {
      found = false
    }
    i = i + 1
  }
  return found
}

export function writeWide(value: number[]): string {
  if (isWideZero(value)) {
    return "0"
  }
  let out: string = ""
  let rest: number[] = value
  while (isWideZero(rest) === false) {
    const group: number = remainderWideSmall(rest, 1000000)
    rest = divideWideSmall(rest, 1000000)
    if (isWideZero(rest)) {
      out = `${group}${out}`
    } else {
      const __n20 = group + 1000000; if (
        !(__n20 <= 9007199254740991 && __n20 >= -9007199254740991)
      ) __termIntStop(__n20); const seven: number = __n20
      const padded: string = substring(`${seven}`, 1, 9007199254740991)
      out = `${padded}${out}`
    }
  }
  return out
}
