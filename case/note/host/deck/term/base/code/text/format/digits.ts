import { parseInteger } from "../number"
import { charAt, charCount, substring } from "../../text"
import { powerLimb0, powerLimb1, powerLimb2, powerLimb3 } from "./digits-table"
import { addWide, compareWide, divideWideSmall, hasLowBits, limbAt, makeWide, multiplyWide, multiplyWideSmall, shiftWideRight, writeWide } from "../../float/wide"
import { listGet, listSet } from "../../list"

import { __termInt, __termIntStop } from "../../../../runtime"

export interface FloatDigits {
  negative: boolean
  finite: boolean
  digits: string
  exponent: number
}

function floorQuotient(value: number, divisor: number): number {
  const __n0 = Math.trunc(value / divisor); if (
    !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
  ) __termIntStop(__n0); const q: number = __n0
  if (__termInt(q * divisor) > value) {
    const __n1 = q - 1; if (
      !(__n1 <= 9007199254740991 && __n1 >= -9007199254740991)
    ) __termIntStop(__n1); return __n1
  }
  return q
}

function floorLog10Pow2(e: number): number {
  return floorQuotient(__termInt(e * 661971961083), 2199023255552)
}

function floorLog2Pow10(e: number): number {
  return floorQuotient(__termInt(e * 913124641741), 274877906944)
}

function floorLog10ThreeQuartersPow2(e: number): number {
  return floorQuotient(__termInt(__termInt(e * 661971961083) - 274743187321), 2199023255552)
}

function twoTo(count: number): number {
  let out: number = 1
  let i: number = 0
  while (i < count) {
    const __n2 = out * 2; if (
      !(__n2 <= 9007199254740991 && __n2 >= -9007199254740991)
    ) __termIntStop(__n2); out = __n2
    i = i + 1
  }
  return out
}

function readPower(k: number): number[] {
  const __n3 = __termInt(k + 324) * 10; if (
    !(__n3 <= 9007199254740991 && __n3 >= -9007199254740991)
  ) __termIntStop(__n3); const at: number = __n3
  const __n4 = at + 10; if (
    !(__n4 <= 9007199254740991 && __n4 >= -9007199254740991)
  ) __termIntStop(__n4); const end: number = __n4
  const out: number[] = ([] as number[])
  out.push(parseInteger(substring(powerLimb0, at, end), 10))
  out.push(parseInteger(substring(powerLimb1, at, end), 10))
  out.push(parseInteger(substring(powerLimb2, at, end), 10))
  out.push(parseInteger(substring(powerLimb3, at, end), 10))
  return out
}

function roundOdd(power: number[], scaled: number[], k: number): number[] {
  const product: number[] = multiplyWide(scaled, power)
  const out: number[] = shiftWideRight(product, 127)
  let leftOver: boolean = false
  if (k >= 1 && k <= 23) {
    leftOver = limbAt(product, 2) > 0 || limbAt(product, 3) % 2147483648 > 0
  } else {
    leftOver = hasLowBits(product, 127)
  }
  if (leftOver && listGet(out, 0) % 2 === 0) {
    listSet(out, 0, __termInt(listGet(out, 0) + 1))
  }
  return out
}

function isWithin(value: number[], odd: number, limit: number[]): boolean {
  return compareWide(addWide(value, makeWide(odd)), limit) <= 0
}

function shortestOf(negative: boolean, q: number, c: number): FloatDigits {
  const odd: number = c % 2
  const regular: boolean = c !== 4503599627370496 || q === 0 - 1074
  let k: number = 0
  let edge: number = 2
  if (regular) {
    k = floorLog10Pow2(q)
  } else {
    k = floorLog10ThreeQuartersPow2(q)
    edge = 3
  }
  const __n5 = __termInt(q + floorLog2Pow10(__termInt(0 - k))) + 2; if (
    !(__n5 <= 9007199254740991 && __n5 >= -9007199254740991)
  ) __termIntStop(__n5); const h: number = __n5
  const power: number[] = readPower(k)
  const factor: number = twoTo(h)
  const cb: number[] = multiplyWideSmall(makeWide(c), 4)
  const cbl: number[] = addWide(
    multiplyWideSmall(makeWide(__termInt(c - 1)), 4),
    makeWide(edge),
  )
  const cbr: number[] = addWide(cb, makeWide(2))
  const vb: number[] = roundOdd(power, multiplyWideSmall(cb, factor), k)
  const vbl: number[] = roundOdd(power, multiplyWideSmall(cbl, factor), k)
  const vbr: number[] = roundOdd(power, multiplyWideSmall(cbr, factor), k)
  const s: number[] = shiftWideRight(vb, 2)
  let found: boolean = false
  let chosen: number[] = makeWide(0)
  if (compareWide(s, makeWide(10)) >= 0) {
    const coarse: number[] = multiplyWideSmall(divideWideSmall(s, 10), 10)
    const coarseUp: number[] = addWide(coarse, makeWide(10))
    const coarseIn: boolean = isWithin(vbl, odd, multiplyWideSmall(coarse, 4))
    const coarseUpIn: boolean = compareWide(
      addWide(multiplyWideSmall(coarseUp, 4), makeWide(odd)),
      vbr,
    ) <= 0
    if (coarseIn !== coarseUpIn) {
      found = true
      if (coarseIn) {
        chosen = coarse
      } else {
        chosen = coarseUp
      }
    }
  }
  if (found === false) {
    const up: number[] = addWide(s, makeWide(1))
    const downIn: boolean = isWithin(vbl, odd, multiplyWideSmall(s, 4))
    const upIn: boolean = compareWide(
      addWide(multiplyWideSmall(up, 4), makeWide(odd)),
      vbr,
    ) <= 0
    if (downIn !== upIn) {
      if (downIn) {
        chosen = s
      } else {
        chosen = up
      }
    } else {
      const order: number = compareWide(vb, multiplyWideSmall(addWide(s, up), 2))
      if (order < 0 || order === 0 && limbAt(s, 0) % 2 === 0) {
        chosen = s
      } else {
        chosen = up
      }
    }
  }
  const written: string = writeWide(chosen)
  let end: number = charCount(written)
  let zeros: number = 0
  while (end > 1 && charAt(written, __termInt(end - 1)) === "0") {
    const __n6 = end - 1; if (
      !(__n6 <= 9007199254740991 && __n6 >= -9007199254740991)
    ) __termIntStop(__n6); end = __n6
    const __n7 = zeros + 1; if (
      !(__n7 <= 9007199254740991 && __n7 >= -9007199254740991)
    ) __termIntStop(__n7); zeros = __n7
  }
  return {
    negative: negative,
    finite: true,
    digits: substring(written, 0, end),
    exponent: __termInt(k + zeros),
  }
}

export function shortestDigits(value: number): FloatDigits {
  const high: number = (function (v, w) { w[0][0] = v; return w[1][1] })(
    value,
    ((globalThis as any).__termWords ??= (function () { const f = new Float64Array(1); return [
      f,
      new Uint32Array(f.buffer),
    ] })()),
  )
  const low: number = (function (v, w) { w[0][0] = v; return w[1][0] })(
    value,
    ((globalThis as any).__termWords ??= (function () { const f = new Float64Array(1); return [
      f,
      new Uint32Array(f.buffer),
    ] })()),
  )
  const negative: boolean = high >= 2147483648
  const biased: number = Math.trunc(high / 1048576) % 2048
  const __n8 = high % 1048576 * 4294967296 + low; if (
    !(__n8 <= 9007199254740991 && __n8 >= -9007199254740991)
  ) __termIntStop(__n8); const fraction: number = __n8
  if (biased === 2047) {
    if (fraction === 0) {
      return { negative: negative, finite: false, digits: "Infinity", exponent: 0 }
    }
    return { negative: false, finite: false, digits: "NaN", exponent: 0 }
  }
  if (biased === 0 && fraction === 0) {
    return { negative: negative, finite: true, digits: "0", exponent: 0 }
  }
  let q: number = 0
  let c: number = 0
  if (biased === 0) {
    q = 0 - 1074
    c = fraction
  } else {
    q = biased - 1075
    const __n9 = fraction + 4503599627370496; if (
      !(__n9 <= 9007199254740991 && __n9 >= -9007199254740991)
    ) __termIntStop(__n9); c = __n9
  }
  return shortestOf(negative, q, c)
}
