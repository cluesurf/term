import { exceptionCode, exceptionTime } from "../../base/code/exception"
import { count, fromText as fromTextIn00, toHex, toText as toTextIn00 } from "../../base/code/bytes"
import { bitwiseAnd, bitwiseNot, bitwiseOr, shiftLeft, shiftRight } from "../../base/code/bit"
import { substring } from "../../base/code/text"
import { absolute, round } from "../../base/code/float"
import type { Maybe } from "../../base/code/maybe"
import type { Data, DataEntry } from "./base"

import {
  TermException,
  __termRaised,
  __termInt,
  __termIntStop,
  __termAt,
  __termReadPast,
  __termPut,
  __termShare,
} from "../../runtime"

const __termVariantBlank = Object.freeze({ form: "blank" as const })

export interface CodeDefect {
  host: string
  form: string
  note: string
  code: string
  time: number
  link: CodeDefectLink
  base: Maybe
  site: Maybe
  flow: any[]
}

export interface CodeReader {
  input: number[]
  at: number
  end: number
  depthLimit: number
  frameLimit: number
  ended: boolean
}

export interface CodeTables {
  texts: string[]
  known: Map<string, boolean>
  shapes: string[][]
  shaped: Map<string, boolean>
}

export const wholeLimit: number = 9007199254740992

export const wideLimit: number = 9223372036854776000

export const countLimit: number = 9007199254740991

function refuseCode(problem: string, at: number, reason: string): number {
  throw __termRaised(
    new TermException(
      {
        host: "@term/data",
        form: "code-defect",
        code: exceptionCode(),
        time: exceptionTime(),
        note: "Not tree/code",
        link: { thing: "tree/code", problem: problem, at: at, reason: reason },
        base: undefined as any,
        site: undefined as any,
        flow: [],
      },
      "@term/data/code/code.tree#code-defect",
    ),
    "refuse-code @term/data/code/code.tree:116",
  )
}

function numberData(n: number): Data {
  return { form: "number", value: n }
}

function decimalData(n: number): Data {
  return { form: "decimal", value: n }
}

function textData(value: string): Data {
  return { form: "text", value: value }
}

function flagData(value: boolean): Data {
  return { form: "flag", value: value }
}

function arrayData(items: Data[]): Data {
  return { form: "array", list: items }
}

function hashData(entries: DataEntry[]): Data {
  return { form: "hash", list: entries }
}

function utf8Length(value: string): number {
  const raw: number[] = Array.from(fromTextIn00(value))
  return raw.length
}

function numberIsDouble(): boolean {
  const probe: number = Math.trunc(wholeLimit)
  return bitwiseOr(probe, 1) === probe
}

function hexOfByte(one: number): string {
  const raw: number[] = ([] as number[])
  raw.push(one)
  return toHex(Uint8Array.from(raw, function (n) { return n & 255 }))
}

function byteOrderMark(): string {
  const raw: number[] = ([] as number[])
  raw.push(97)
  raw.push(239)
  raw.push(187)
  raw.push(191)
  return substring(
    toTextIn00(Uint8Array.from(raw, function (n) { return n & 255 })),
    1,
    9007199254740991,
  )
}

function textOfUtf8(raw: number[]): string {
  let marks: string = ""
  let from: number = 0
  while (__termInt(raw.length - from) >= 3 && ((from >= 0 && from < raw.length ? raw[from]! : __termReadPast(raw, from)) === 239 && (__termAt(
    raw,
    __termInt(from + 1),
  ) === 187 && __termAt(raw, __termInt(from + 2)) === 191))) {
    marks = `${marks}${byteOrderMark()}`
    const __n0 = from + 3; if (
      !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
    ) __termIntStop(__n0); from = __n0
  }
  if (from === 0) {
    return toTextIn00(Uint8Array.from(raw, function (n) { return n & 255 }))
  }
  const rest: number[] = ([] as number[])
  let k: number = from
  while (k < raw.length) {
    rest.push((k >= 0 && k < raw.length ? raw[k]! : __termReadPast(raw, k)))
    k = k + 1
  }
  return `${marks}${toTextIn00(Uint8Array.from(rest, function (n) { return n & 255 }))}`
}

function clipText(value: string): string {
  const raw: number[] = Array.from(fromTextIn00(value))
  let units: number = 0
  let cut: number = -1
  let k: number = 0
  while (k < raw.length) {
    const one: number = (k >= 0 && k < raw.length ? raw[k]! : __termReadPast(raw, k))
    if (one < 128 || one >= 192) {
      let width: number = 1
      if (one >= 240) {
        width = 2
      }
      if (cut < 0 && __termInt(units + width) > 40) {
        cut = k
      }
      const __n1 = units + width; if (
        !(__n1 <= 9007199254740991 && __n1 >= -9007199254740991)
      ) __termIntStop(__n1); units = __n1
    }
    k = k + 1
  }
  if (units <= 40) {
    return value
  }
  const kept: number[] = ([] as number[])
  k = 0
  while (k < cut) {
    kept.push((k >= 0 && k < raw.length ? raw[k]! : __termReadPast(raw, k)))
    k = k + 1
  }
  return `${textOfUtf8(kept)}...`
}

function digitsAdd(digits: number[], more: number): number[] {
  const out: number[] = ([] as number[])
  let carry: number = more
  for (const one of digits) {
    const __n2 = one + carry; if (
      !(__n2 <= 9007199254740991 && __n2 >= -9007199254740991)
    ) __termIntStop(__n2); const sum: number = __n2
    out.push(bitwiseAnd(sum, 127))
    carry = shiftRight(sum, 7)
  }
  while (carry > 0) {
    out.push(bitwiseAnd(carry, 127))
    carry = shiftRight(carry, 7)
  }
  return out
}

function digitsSubtract(digits: number[], less: number): number[] {
  const out: number[] = ([] as number[])
  let borrow: number = less
  for (const one of digits) {
    const __n3 = one - borrow; if (
      !(__n3 <= 9007199254740991 && __n3 >= -9007199254740991)
    ) __termIntStop(__n3); let left: number = __n3
    borrow = 0
    while (left < 0) {
      const __n4 = left + 128; if (
        !(__n4 <= 9007199254740991 && __n4 >= -9007199254740991)
      ) __termIntStop(__n4); left = __n4
      const __n5 = borrow + 1; if (
        !(__n5 <= 9007199254740991 && __n5 >= -9007199254740991)
      ) __termIntStop(__n5); borrow = __n5
    }
    out.push(left)
  }
  return out
}

function digitsBits(digits: number[]): number {
  const __n6 = digits.length - 1; if (
    !(__n6 <= 9007199254740991 && __n6 >= -9007199254740991)
  ) __termIntStop(__n6); let top: number = __n6
  while (top > 0 && (top >= 0 && top < digits.length ? digits[top]! : __termReadPast(
    digits,
    top,
  )) === 0) {
    const __n7 = top - 1; if (
      !(__n7 <= 9007199254740991 && __n7 >= -9007199254740991)
    ) __termIntStop(__n7); top = __n7
  }
  let high: number = (top >= 0 && top < digits.length ? digits[top]! : __termReadPast(
    digits,
    top,
  ))
  let size: number = 0
  while (high > 0) {
    const __n8 = size + 1; if (
      !(__n8 <= 9007199254740991 && __n8 >= -9007199254740991)
    ) __termIntStop(__n8); size = __n8
    high = shiftRight(high, 1)
  }
  const __n9 = __termInt(top * 7) + size; if (
    !(__n9 <= 9007199254740991 && __n9 >= -9007199254740991)
  ) __termIntStop(__n9); return __n9
}

function digitsBit(digits: number[], at: number): number {
  const slot: number = Math.trunc(at / 7)
  if (slot >= digits.length) {
    return 0
  }
  return bitwiseAnd(
    shiftRight(
      (slot >= 0 && slot < digits.length ? digits[slot]! : __termReadPast(digits, slot)),
      __termInt(at - __termInt(slot * 7)),
    ),
    1,
  )
}

function digitsValue(digits: number[]): number {
  let value: number = 0
  const __n10 = digits.length - 1; if (
    !(__n10 <= 9007199254740991 && __n10 >= -9007199254740991)
  ) __termIntStop(__n10); let k: number = __n10
  while (k >= 0) {
    const __n11 = __termInt(value * 128) + (
      k >= 0 && k < digits.length ? digits[k]! : __termReadPast(digits, k)
    ); if (
      !(__n11 <= 9007199254740991 && __n11 >= -9007199254740991)
    ) __termIntStop(__n11); value = __n11
    k = k - 1
  }
  return value
}

function digitsDecimal(digits: number[]): string {
  const rest: number[] = ([] as number[])
  for (const one of digits) {
    rest.push(one)
  }
  let out: string = ""
  let going: boolean = true
  while (going) {
    let remainder: number = 0
    let nonzero: boolean = false
    const __n12 = rest.length - 1; if (
      !(__n12 <= 9007199254740991 && __n12 >= -9007199254740991)
    ) __termIntStop(__n12); let k: number = __n12
    while (k >= 0) {
      const __n13 = __termInt(remainder * 128) + (
        k >= 0 && k < rest.length ? rest[k]! : __termReadPast(rest, k)
      ); if (
        !(__n13 <= 9007199254740991 && __n13 >= -9007199254740991)
      ) __termIntStop(__n13); const current: number = __n13
      const quotient: number = Math.trunc(current / 10)
      const __n14 = current - __termInt(quotient * 10); if (
        !(__n14 <= 9007199254740991 && __n14 >= -9007199254740991)
      ) __termIntStop(__n14); remainder = __n14
      __termPut(rest, k, quotient)
      if (quotient > 0) {
        nonzero = true
      }
      k = k - 1
    }
    out = `${remainder}${out}`
    going = nonzero
  }
  return out
}

function powerOfTwo(power: number): number {
  let value: number = 1
  let k: number = 0
  while (k < power) {
    value = value * 2
    k = k + 1
  }
  return value
}

function numberOfDigits(digits: number[], negative: boolean, at: number): number {
  const bits: number = digitsBits(digits)
  if (bits <= 53) {
    const small: number = digitsValue(digits)
    if (negative) {
      const __n15 = 0 - small; if (
        !(__n15 <= 9007199254740991 && __n15 >= -9007199254740991)
      ) __termIntStop(__n15); return __n15
    }
    return small
  }
  const __n16 = bits - 53; if (
    !(__n16 <= 9007199254740991 && __n16 >= -9007199254740991)
  ) __termIntStop(__n16); const below: number = __n16
  let high: number = 0
  const __n17 = bits - 1; if (
    !(__n17 <= 9007199254740991 && __n17 >= -9007199254740991)
  ) __termIntStop(__n17); let k: number = __n17
  while (k >= below) {
    const __n18 = __termInt(high * 2) + digitsBit(digits, k); if (
      !(__n18 <= 9007199254740991 && __n18 >= -9007199254740991)
    ) __termIntStop(__n18); high = __n18
    const __n19 = k - 1; if (
      !(__n19 <= 9007199254740991 && __n19 >= -9007199254740991)
    ) __termIntStop(__n19); k = __n19
  }
  let lowZero: boolean = true
  k = 0
  while (lowZero && k < below) {
    if (digitsBit(digits, k) === 1) {
      lowZero = false
    }
    const __n20 = k + 1; if (
      !(__n20 <= 9007199254740991 && __n20 >= -9007199254740991)
    ) __termIntStop(__n20); k = __n20
  }
  const fits: boolean = bits <= 63 || negative && (bits === 64 && lowZero)
  if (fits) {
    let low: number = 0
    const __n21 = below - 1; if (
      !(__n21 <= 9007199254740991 && __n21 >= -9007199254740991)
    ) __termIntStop(__n21); k = __n21
    while (k >= 0) {
      const __n22 = __termInt(low * 2) + digitsBit(digits, k); if (
        !(__n22 <= 9007199254740991 && __n22 >= -9007199254740991)
      ) __termIntStop(__n22); low = __n22
      k = k - 1
    }
    if (!negative) {
      return bitwiseOr(shiftLeft(high, below), low)
    }
    if (low === 0) {
      return shiftLeft(__termInt(0 - high), below)
    }
    return bitwiseOr(shiftLeft(bitwiseNot(high), below), __termInt(shiftLeft(1, below) - low))
  }
  if (!numberIsDouble()) {
    refuseCode(
      "too-large",
      at,
      `an integer of ${bits} bits, past the 64-bit range a number holds here`,
    )
  }
  const round: number = digitsBit(digits, __termInt(below - 1))
  let sticky: boolean = false
  k = 0
  while (!sticky && k < __termInt(below - 1)) {
    if (digitsBit(digits, k) === 1) {
      sticky = true
    }
    const __n23 = k + 1; if (
      !(__n23 <= 9007199254740991 && __n23 >= -9007199254740991)
    ) __termIntStop(__n23); k = __n23
  }
  let standIn: number = 0
  if (round === 0 && sticky) {
    standIn = powerOfTwo(__termInt(below - 2))
  }
  if (round === 1 && !sticky) {
    standIn = powerOfTwo(__termInt(below - 1))
  }
  if (round === 1 && sticky) {
    standIn = 3 * powerOfTwo(__termInt(below - 2))
  }
  const whole: number = high * powerOfTwo(below) + standIn
  if (negative) {
    return Math.trunc((0 - whole))
  }
  return Math.trunc(whole)
}

function integerDigits(value: number): number[] {
  const digits: number[] = ([] as number[])
  const magnitude: number = absolute(value)
  if (magnitude > wideLimit) {
    let rest: number = magnitude
    while (rest > 0) {
      const part: number = Math.trunc((rest / 128))
      digits.push(Math.trunc((rest - part * 128)))
      rest = part
    }
    if (value < 0) {
      return digitsSubtract(digits, 1)
    }
    return digits
  }
  let rest: number = value
  if (value >= 0) {
    while (rest > 0) {
      digits.push(bitwiseAnd(rest, 127))
      rest = shiftRight(rest, 7)
    }
    return digits
  }
  while (rest !== -1) {
    digits.push(__termInt(127 - bitwiseAnd(rest, 127)))
    rest = shiftRight(rest, 7)
  }
  return digits
}

export function toCode(item: Data): Uint8Array {
  const items: Data[] = ([] as Data[])
  items.push(item)
  return toCodeWith(items, false, 256, false, keepPlain)
}

export function toCodeAll(items: Data[]): Uint8Array {
  return toCodeWith(items, false, 256, false, keepPlain)
}

export function toCodeWith(
  items: Data[],
  pack: boolean,
  above: number,
  end: boolean,
  compress: (a0: Uint8Array) => Uint8Array,
): Uint8Array {
  const out: number[] = ([] as number[])
  putHeader(out)
  for (const item of items) {
    putFrame(out, item, pack, above, compress)
  }
  if (end) {
    out.push(0)
  }
  return Uint8Array.from(out, function (n) { return n & 255 })
}

export function codeFrame(
  item: Data,
  pack: boolean,
  above: number,
  compress: (a0: Uint8Array) => Uint8Array,
): Uint8Array {
  const out: number[] = ([] as number[])
  putFrame(out, item, pack, above, compress)
  return Uint8Array.from(out, function (n) { return n & 255 })
}

export function codeHeader(): Uint8Array {
  const out: number[] = ([] as number[])
  putHeader(out)
  return Uint8Array.from(out, function (n) { return n & 255 })
}

function keepPlain(plain: Uint8Array): Uint8Array {
  return plain
}

function putHeader(out: number[]): number {
  out.push(211)
  out.push(84)
  out.push(82)
  out.push(1)
  return 0
}

function putFrame(
  out: number[],
  item: Data,
  pack: boolean,
  above: number,
  compress: (a0: Uint8Array) => Uint8Array,
): number {
  const body: number[] = ([] as number[])
  const texts: Map<string, number> = new Map<string, number>([])
  const shapes: Map<string, number> = new Map<string, number>([])
  putValue(body, item, texts, shapes)
  if (pack && body.length >= above) {
    const packed: number[] = Array.from(compress(Uint8Array.from(
      body,
      function (n) { return n & 255 },
    )))
    const size: number[] = ([] as number[])
    putVarint(size, body.length)
    if (__termInt(packed.length + size.length) < body.length) {
      out.push(2)
      putVarint(out, __termInt(size.length + packed.length))
      putVarint(out, body.length)
      for (const one of packed) {
        out.push(one)
      }
      return 0
    }
  }
  out.push(1)
  putVarint(out, body.length)
  for (const one of body) {
    out.push(one)
  }
  return 0
}

function putValue(
  out: number[],
  item: Data,
  texts: Map<string,
  number>,
  shapes: Map<string,
  number>,
): number {
  if (item.form === "number") {
    const value = item.value
    putInteger(out, value)
  } else if (item.form === "decimal") {
    const value = item.value
    putDecimal(out, value)
  } else if (item.form === "text") {
    const value = item.value
    putText(out, value, texts)
  } else if (item.form === "flag") {
    const value = item.value
    if (value) {
      out.push(225)
    } else {
      out.push(224)
    }
  } else if (item.form === "blank") {
    out.push(226)
  } else if (item.form === "array") {
    const items = item.list
    putHead(out, 4, items.length)
    for (const one of items) {
      putValue(out, one, texts, shapes)
    }
  } else if (item.form === "hash") {
    const entries = item.list
    putHash(out, entries, texts, shapes)
  } else {
    const name = item.name
    refuseCode(
      "unencodable",
      0,
      `an unexpanded \`fuse ${name}\`: expand the anchors before encoding`,
    )
  }
  return 0
}

function putHash(
  out: number[],
  entries: DataEntry[],
  texts: Map<string,
  number>,
  shapes: Map<string,
  number>,
): number {
  let name: string = `${entries.length}`
  const seen: Map<string, boolean> = new Map<string, boolean>([])
  for (const entry of entries) {
    const key: string = entry.name
    if (seen.has(key)) {
      refuseCode("unencodable", 0, `"${key}" is a key twice in one map`)
    }
    seen.set(key, true)
    const size: number = utf8Length(key)
    name = `${name}|${size}:${key}`
  }
  if (shapes.has(name)) {
    putHead(out, 6, shapes.get(name)!)
  } else {
    putHead(out, 5, entries.length)
    for (const entry of entries) {
      putText(out, entry.name, texts)
    }
    shapes.set(name, shapes.size)
  }
  for (const entry of entries) {
    putValue(out, entry.base, texts, shapes)
  }
  return 0
}

function putText(out: number[], value: string, texts: Map<string, number>): number {
  const filled: boolean = value !== ""
  let known: boolean = false
  if (filled) {
    known = texts.has(value)
  }
  if (known) {
    putHead(out, 3, texts.get(value)!)
  } else {
    const lone: number = (function (codeText) {
      for (let codeAt = 0; codeAt < codeText.length; codeAt++) {
        const codeUnit = codeText.charCodeAt(codeAt)
        if (codeUnit >= 0xd800 && codeUnit <= 0xdbff) {
          const codeNext = codeText.charCodeAt(codeAt + 1)
          if (!(codeNext >= 0xdc00 && codeNext <= 0xdfff)) return codeAt
          codeAt++
        } else if (codeUnit >= 0xdc00 && codeUnit <= 0xdfff) return codeAt
      }
      return -1
    })(value)
    if (lone >= 0) {
      refuseCode(
        "unencodable",
        0,
        `a text holds a lone surrogate at ${lone}, which UTF-8 cannot carry`,
      )
    }
    const raw: number[] = Array.from(fromTextIn00(value))
    putHead(out, 2, raw.length)
    for (const one of raw) {
      out.push(one)
    }
    if (filled) {
      texts.set(value, texts.size)
    }
  }
  return 0
}

function putInteger(out: number[], value: number): number {
  const whole: number = value
  if (!Number.isFinite(whole) || Math.trunc(whole) !== whole) {
    refuseCode("unencodable", 0, `${value} is an integer value that is not whole`)
  }
  if (value <= countLimit && value >= __termInt(0 - countLimit)) {
    if (value >= 0) {
      putHead(out, 0, value)
    } else {
      putHead(out, 1, __termInt(__termInt(0 - value) - 1))
    }
    return 0
  }
  let major: number = 0
  if (value < 0) {
    major = 1
  }
  out.push(major * 32 + 28)
  putDigits(out, digitsSubtract(integerDigits(value), 28))
  return 0
}

function isNegativeZero(value: number): boolean {
  if (value !== 0) {
    return false
  }
  const bits: number[] = Array.from(
    ((function (v) { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, v); return b })(value))
  )
  return (0 < bits.length ? bits[0]! : __termReadPast(bits, 0)) >= 128
}

function isSmallWhole(value: number): boolean {
  return Math.trunc(value) === value && absolute(value) < wholeLimit
}

function putDecimal(out: number[], value: number): number {
  if (!Number.isFinite(value)) {
    refuseCode(
      "unencodable",
      0,
      `${value} is not a value Term data holds: tree/text has no spelling for it`,
    )
  }
  const signed: boolean = isNegativeZero(value)
  if (isSmallWhole(value) && !signed) {
    out.push(229)
    putInteger(out, Math.trunc(value))
    return 0
  }
  if (((function (v) { return Math.fround(v) === v })(value)) && !signed) {
    out.push(228)
    for (
      const one of Array.from(
        ((function (v) { const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, v); return b })(value))
      )
    ) {
      out.push(one)
    }
    return 0
  }
  out.push(227)
  for (
    const one of Array.from(
      ((function (v) { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, v); return b })(value))
    )
  ) {
    out.push(one)
  }
  return 0
}

function putHead(out: number[], major: number, n: number): number {
  if (n < 28) {
    out.push(__termInt(__termInt(major * 32) + n))
  } else {
    out.push(__termInt(__termInt(major * 32) + 28))
    putVarint(out, __termInt(n - 28))
  }
  return 0
}

function putVarint(out: number[], value: number): number {
  let rest: number = value
  while (rest >= 128) {
    out.push(bitwiseOr(bitwiseAnd(rest, 127), 128))
    rest = shiftRight(rest, 7)
  }
  out.push(rest)
  return 0
}

function putDigits(out: number[], digits: number[]): number {
  const __n24 = digits.length - 1; if (
    !(__n24 <= 9007199254740991 && __n24 >= -9007199254740991)
  ) __termIntStop(__n24); let top: number = __n24
  while (top > 0 && (top >= 0 && top < digits.length ? digits[top]! : __termReadPast(
    digits,
    top,
  )) === 0) {
    const __n25 = top - 1; if (
      !(__n25 <= 9007199254740991 && __n25 >= -9007199254740991)
    ) __termIntStop(__n25); top = __n25
  }
  let k: number = 0
  while (k < top) {
    out.push(bitwiseOr(
      (k >= 0 && k < digits.length ? digits[k]! : __termReadPast(digits, k)),
      128,
    ))
    k = k + 1
  }
  out.push((top >= 0 && top < digits.length ? digits[top]! : __termReadPast(digits, top)))
  return 0
}

export function fromCode(input: Uint8Array): Data[] {
  return fromCodeWith(input, 256, 67108864, false, keepPacked)
}

export function fromCodeWith(
  input: Uint8Array,
  depth: number,
  frame: number,
  unpack: boolean,
  decompress: (a0: Uint8Array, a1: number) => Uint8Array,
): Data[] {
  const reader: CodeReader = openCode(input, depth, frame)
  const out: Data[] = ([] as Data[])
  let going: boolean = codeMore(reader)
  while (going) {
    const value: Data = takeCodeFrame(reader, unpack, decompress)
    out.push(value)
    going = codeMore(reader)
  }
  return out
}

function keepPacked(packed: Uint8Array, size: number): Uint8Array {
  return packed
}

export function openCode(input: Uint8Array, depth: number, frame: number): CodeReader {
  const all: number[] = Array.from(input)
  const reader: CodeReader = __termShare({
    input: all,
    at: 0,
    end: all.length,
    depthLimit: depth,
    frameLimit: frame,
    ended: false,
  })
  if (all.length < 4) {
    refuseCode(
      "not-tree-code",
      0,
      "the input does not start with the tree/code header (d3 54 52)",
    )
  }
  if (
    (0 < all.length ? all[0]! : __termReadPast(all, 0)) !== 211
      || (
        (1 < all.length ? all[1]! : __termReadPast(all, 1)) !== 84
          || (2 < all.length ? all[2]! : __termReadPast(all, 2)) !== 82
      )
  ) {
    refuseCode(
      "not-tree-code",
      0,
      "the input does not start with the tree/code header (d3 54 52)",
    )
  }
  const version: number = (3 < all.length ? all[3]! : __termReadPast(all, 3))
  if (version !== 1) {
    refuseCode(
      "unknown-version",
      3,
      `tree/code version ${version}, and this decoder reads version 1`,
    )
  }
  reader.at = 4
  return reader
}

export function codeMore(reader: CodeReader): boolean {
  if (reader.ended || reader.at >= reader.end) {
    return false
  }
  const at: number = reader.at
  if ((at >= 0 && at < reader.input.length ? reader.input[at]! : __termReadPast(
    reader.input,
    at,
  )) === 0) {
    reader.at = __termInt(at + 1)
    if (reader.at < reader.end) {
      refuseCode("frame-length", reader.at, "bytes follow the end of the stream")
    }
    reader.ended = true
    return false
  }
  return true
}

export function takeCodeFrame(
  reader: CodeReader,
  unpack: boolean,
  decompress: (a0: Uint8Array, a1: number) => Uint8Array,
): Data {
  const kindAt: number = reader.at
  const kind: number = takeByte(reader)
  if (kind !== 1 && kind !== 2) {
    refuseCode("unknown-tag", kindAt, `0x${hexOfByte(kind)} is not a frame kind`)
  }
  const length: number = takeCount(reader)
  const __n26 = reader.end - reader.at; if (
    !(__n26 <= 9007199254740991 && __n26 >= -9007199254740991)
  ) __termIntStop(__n26); const left: number = __n26
  if (length > left) {
    refuseCode("truncated", reader.at, `the frame says ${length} bytes and ${left} are left`)
  }
  const start: number = reader.at
  reader.at = __termInt(start + length)
  const frame: CodeReader = __termShare({
    input: reader.input,
    at: start,
    end: __termInt(start + length),
    depthLimit: reader.depthLimit,
    frameLimit: reader.frameLimit,
    ended: false,
  })
  if (kind === 1) {
    return takeFrameValue(frame)
  }
  const size: number = takeCount(frame)
  if (size > frame.frameLimit) {
    refuseCode(
      "too-large",
      frame.at,
      `a compressed frame says it holds ${size} bytes, past the limit of ${frame.frameLimit}`,
    )
  }
  if (!unpack) {
    refuseCode("no-decompressor", frame.at, "a Zstandard frame, and no decompressor was given")
  }
  const packed: number[] = ([] as number[])
  let k: number = frame.at
  while (k < frame.end) {
    packed.push((k >= 0 && k < frame.input.length ? frame.input[k]! : __termReadPast(
      frame.input,
      k,
    )))
    k = k + 1
  }
  frame.at = frame.end
  const plain: number[] = Array.from(decompress(
    Uint8Array.from(packed, function (n) { return n & 255 }),
    size,
  ))
  if (plain.length !== size) {
    refuseCode(
      "frame-length",
      frame.at,
      `a compressed frame says ${size} bytes and holds ${plain.length}`,
    )
  }
  const unpacked: CodeReader = __termShare({
    input: plain,
    at: 0,
    end: plain.length,
    depthLimit: reader.depthLimit,
    frameLimit: reader.frameLimit,
    ended: false,
  })
  return takeFrameValue(unpacked)
}

function takeFrameValue(frame: CodeReader): Data {
  const tables: CodeTables = __termShare({
    texts: ([] as string[]),
    known: new Map<string,
    boolean>([]),
    shapes: ([] as string[][]),
    shaped: new Map<string,
    boolean>([]),
  })
  const value: Data = takeValue(frame, tables, 0)
  if (frame.at < frame.end) {
    const __n27 = frame.end - frame.at; if (
      !(__n27 <= 9007199254740991 && __n27 >= -9007199254740991)
    ) __termIntStop(__n27); const past: number = __n27
    refuseCode("frame-length", frame.at, `the frame holds ${past} bytes past its value`)
  }
  return value
}

function takeByte(reader: CodeReader): number {
  if (reader.at >= reader.end) {
    refuseCode("truncated", reader.at, "the input ends inside a value")
  }
  const at: number = reader.at
  const one: number = (at >= 0 && at < reader.input.length ? reader.input[at]! : __termReadPast(
    reader.input,
    at,
  ))
  reader.at = __termInt(at + 1)
  return one
}

function takeVarintDigits(reader: CodeReader): number[] {
  const start: number = reader.at
  const digits: number[] = ([] as number[])
  let last: number = 128
  while (last >= 128) {
    last = takeByte(reader)
    digits.push(bitwiseAnd(last, 127))
  }
  if (digits.length > 1 && last === 0) {
    refuseCode("non-canonical", start, "a varint is longer than it needs to be")
  }
  return digits
}

function takeCount(reader: CodeReader): number {
  const digits: number[] = takeVarintDigits(reader)
  if (digitsBits(digits) > 53) {
    refuseCode("too-large", reader.at, `a length of ${digitsDecimal(digits)}`)
  }
  return digitsValue(digits)
}

function takeHeadDigits(reader: CodeReader, minor: number, at: number): number[] {
  if (minor < 28) {
    const small: number[] = ([] as number[])
    small.push(minor)
    return small
  }
  if (minor !== 28) {
    refuseCode("unknown-tag", at, `minor ${minor} is not defined`)
  }
  const extra: number[] = takeVarintDigits(reader)
  return digitsAdd(extra, 28)
}

function takeHead(reader: CodeReader, minor: number, at: number): number {
  const digits: number[] = takeHeadDigits(reader, minor, at)
  if (digitsBits(digits) > 53) {
    refuseCode("too-large", at, `a count of ${digitsDecimal(digits)}`)
  }
  return digitsValue(digits)
}

function takeValue(reader: CodeReader, tables: CodeTables, depth: number): Data {
  if (depth > reader.depthLimit) {
    refuseCode("too-deep", reader.at, `values nest deeper than ${reader.depthLimit}`)
  }
  const at: number = reader.at
  const first: number = takeByte(reader)
  const major: number = shiftRight(first, 5)
  const minor: number = bitwiseAnd(first, 31)
  if (major === 7) {
    return takeSimple(reader, tables, minor, at, depth)
  }
  if (major === 0) {
    const digits: number[] = takeHeadDigits(reader, minor, at)
    const positive: number = numberOfDigits(digits, false, at)
    return numberData(positive)
  }
  if (major === 1) {
    const digits: number[] = takeHeadDigits(reader, minor, at)
    const negative: number = numberOfDigits(digitsAdd(digits, 1), true, at)
    return numberData(negative)
  }
  const n: number = takeHead(reader, minor, at)
  const __n28 = reader.end - reader.at; if (
    !(__n28 <= 9007199254740991 && __n28 >= -9007199254740991)
  ) __termIntStop(__n28); const left: number = __n28
  if (major === 2) {
    return takeText(reader, tables, n, at)
  }
  if (major === 3) {
    const known: number = tables.texts.length
    if (n >= known) {
      refuseCode("bad-reference", at, `text ${n} is referred to, and the frame has ${known}`)
    }
    return textData((n >= 0 && n < tables.texts.length ? tables.texts[n]! : __termReadPast(
      tables.texts,
      n,
    )))
  }
  if (major === 4) {
    if (n > left) {
      refuseCode("truncated", at, `a list of ${n} values, and ${left} bytes are left`)
    }
    const items: Data[] = ([] as Data[])
    let k: number = 0
    while (k < n) {
      const item: Data = takeValue(reader, tables, __termInt(depth + 1))
      items.push(item)
      k = k + 1
    }
    return arrayData(items)
  }
  if (major === 5) {
    if (n > Math.trunc(left / 2)) {
      refuseCode("truncated", at, `a map of ${n} keys, and ${left} bytes are left`)
    }
    return takeShape(reader, tables, n, at, depth)
  }
  if (major === 6) {
    const known: number = tables.shapes.length
    if (n >= known) {
      refuseCode("bad-reference", at, `shape ${n} is referred to, and the frame has ${known}`)
    }
    return takeEntries(
      reader,
      tables,
      (n >= 0 && n < tables.shapes.length ? tables.shapes[n]! : __termReadPast(
        tables.shapes,
        n,
      )),
      depth,
    )
  }
  refuseCode("unknown-tag", at, `0x${hexOfByte(first)} is not a tag`)
  return __termVariantBlank
}

function takeText(reader: CodeReader, tables: CodeTables, n: number, at: number): Data {
  const __n29 = reader.end - reader.at; if (
    !(__n29 <= 9007199254740991 && __n29 >= -9007199254740991)
  ) __termIntStop(__n29); const left: number = __n29
  if (n > left) {
    refuseCode("truncated", at, `a text of ${n} bytes, and ${left} are left`)
  }
  const textAt: number = reader.at
  const raw: Uint8Array = takeBytes(reader, n)
  const written: number[] = Array.from(raw)
  const value: string = textOfUtf8(written)
  const again: number[] = Array.from(fromTextIn00(value))
  if (again.length !== n) {
    refuseCode("bad-text", textAt, "a text is not valid UTF-8")
  }
  let k: number = 0
  if (k >= 0 && n - 1 < again.length && n - 1 < written.length) {
    while (k < n) {
      if (again[k]! !== written[k]!) {
        refuseCode("bad-text", textAt, "a text is not valid UTF-8")
      }
      k = k + 1
    }
  } else {
    while (k < n) {
      if (
        (k >= 0 && k < again.length ? again[k]! : __termReadPast(again, k)) !== (
          k >= 0 && k < written.length ? written[k]! : __termReadPast(written, k)
        )
      ) {
        refuseCode("bad-text", textAt, "a text is not valid UTF-8")
      }
      k = k + 1
    }
  }
  if (value !== "") {
    if (tables.known.has(value)) {
      refuseCode(
        "non-canonical",
        at,
        `"${clipText(value)}" is written again where a reference to it belongs`,
      )
    }
    tables.texts.push(value)
    tables.known.set(value, true)
  }
  return textData(value)
}

function takeShape(
  reader: CodeReader,
  tables: CodeTables,
  n: number,
  at: number,
  depth: number,
): Data {
  const keys: string[] = ([] as string[])
  const seen: Map<string, boolean> = new Map<string, boolean>([])
  let name: string = `${n}`
  let k: number = 0
  while (k < n) {
    const keyAt: number = reader.at
    const key: Data = takeValue(reader, tables, __termInt(depth + 1))
    if (key.form === "text") {
      const value = key.value
      if (seen.has(value)) {
        refuseCode("repeated-key", keyAt, `"${clipText(value)}" is a key twice in one shape`)
      }
      seen.set(value, true)
      keys.push(value)
      const size: number = utf8Length(value)
      name = `${name}|${size}:${value}`
    } else {
      refuseCode("unknown-tag", keyAt, "a key of a map is not a text")
    }
    k = k + 1
  }
  if (tables.shaped.has(name)) {
    refuseCode("non-canonical", at, "a shape is written again where a reference to it belongs")
  }
  tables.shapes.push(keys)
  tables.shaped.set(name, true)
  return takeEntries(reader, tables, keys, depth)
}

function takeEntries(
  reader: CodeReader,
  tables: CodeTables,
  keys: string[],
  depth: number,
): Data {
  const __n30 = reader.end - reader.at; if (
    !(__n30 <= 9007199254740991 && __n30 >= -9007199254740991)
  ) __termIntStop(__n30); const left: number = __n30
  const count: number = keys.length
  if (count > left) {
    refuseCode("truncated", reader.at, `a map of ${count} values, and ${left} bytes are left`)
  }
  const entries: DataEntry[] = ([] as DataEntry[])
  for (const key of keys) {
    const taken: Data = takeValue(reader, tables, __termInt(depth + 1))
    const entry: DataEntry = { name: key, base: taken }
    entries.push(entry)
  }
  return hashData(entries)
}

function takeSimple(
  reader: CodeReader,
  tables: CodeTables,
  minor: number,
  at: number,
  depth: number,
): Data {
  if (minor === 0) {
    return flagData(false)
  }
  if (minor === 1) {
    return flagData(true)
  }
  if (minor === 2) {
    return __termVariantBlank
  }
  if (minor === 3) {
    const raw: Uint8Array = takeBytes(reader, 8)
    const value: number = (function (b) {
      return new DataView(b.buffer, b.byteOffset, 8).getFloat64(0)
    })(raw)
    if (!Number.isFinite(value)) {
      refuseCode(
        "unknown-tag",
        at,
        "a decimal that is not finite, which Term data does not hold",
      )
    }
    if (
      (isSmallWhole(value) || ((function (v) { return Math.fround(v) === v })(value)))
        && !isNegativeZero(value)
    ) {
      refuseCode(
        "non-canonical",
        at,
        `the decimal ${value} is written as a double, and a shorter form holds it`,
      )
    }
    return decimalData(value)
  }
  if (minor === 4) {
    const raw: Uint8Array = takeBytes(reader, 4)
    const value: number = (function (b) {
      return new DataView(b.buffer, b.byteOffset, 4).getFloat32(0)
    })(raw)
    if (!Number.isFinite(value)) {
      refuseCode(
        "unknown-tag",
        at,
        "a decimal that is not finite, which Term data does not hold",
      )
    }
    if (isSmallWhole(value) || isNegativeZero(value)) {
      refuseCode(
        "non-canonical",
        at,
        `the decimal ${value} is written as a single, and it belongs elsewhere`,
      )
    }
    return decimalData(value)
  }
  if (minor === 5) {
    return takeWhole(reader, tables, at, depth)
  }
  refuseCode("unknown-tag", at, `simple ${minor} is not defined in tree/code version 1`)
  return __termVariantBlank
}

function takeWhole(reader: CodeReader, tables: CodeTables, at: number, depth: number): Data {
  if (__termInt(depth + 1) > reader.depthLimit) {
    refuseCode("too-deep", reader.at, `values nest deeper than ${reader.depthLimit}`)
  }
  const innerAt: number = reader.at
  const first: number = takeByte(reader)
  const major: number = shiftRight(first, 5)
  if (major < 2) {
    let digits: number[] = takeHeadDigits(reader, bitwiseAnd(first, 31), innerAt)
    if (major === 1) {
      digits = digitsAdd(digits, 1)
    }
    if (digitsBits(digits) > 53) {
      refuseCode(
        "non-canonical",
        at,
        "a whole decimal holds something other than an integer under 2^53",
      )
    }
    const whole: number = digitsValue(digits)
    if (major === 1) {
      return decimalData(0 - whole)
    }
    return decimalData(whole)
  }
  reader.at = innerAt
  takeValue(reader, tables, __termInt(depth + 1))
  refuseCode(
    "non-canonical",
    at,
    "a whole decimal holds something other than an integer under 2^53",
  )
  return __termVariantBlank
}

function takeBytes(reader: CodeReader, count: number): Uint8Array {
  const __n31 = reader.end - reader.at; if (
    !(__n31 <= 9007199254740991 && __n31 >= -9007199254740991)
  ) __termIntStop(__n31); const left: number = __n31
  if (count > left) {
    refuseCode("truncated", reader.at, `${count} bytes are needed and ${left} are left`)
  }
  const raw: number[] = ([] as number[])
  let k: number = 0
  const at: number = reader.at
  while (k < count) {
    const __n32 = at + k; if (
      !(__n32 <= 9007199254740991 && __n32 >= -9007199254740991)
    ) __termIntStop(__n32); const index: number = __n32
    raw.push(
      (index >= 0 && index < reader.input.length ? reader.input[index]! : __termReadPast(
        reader.input,
        index,
      ))
    )
    k = k + 1
  }
  reader.at = __termInt(at + count)
  return Uint8Array.from(raw, function (n) { return n & 255 })
}

export interface CodeDefectLink {
  thing: string
  expected?: string
  actual?: string
  problem: string
  at: number
  reason: string
}
