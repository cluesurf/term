import { listLength } from "../list"
import { exceptionCode, exceptionTime } from "../exception"
import type { Maybe } from "../maybe"

import {
  TermException,
  __termRaised,
  __termInt,
  __termIntStop,
  __termReadPast,
} from "../../../runtime"

export interface JsonMismatch {
  host: string
  form: string
  note: string
  code: string
  time: number
  link: JsonMismatchLink
  base: Maybe
  site: Maybe
  flow: any[]
}

export function jsonRuneAt(runes: number[], at: number): number {
  if (at >= 0 && at < runes.length) {
    return (at >= 0 && at < runes.length ? runes[at]! : __termReadPast(runes, at))
  }
  return 0 - 1
}

export function refuseJson(at: number, reason: string): number {
  throw __termRaised(
    new TermException(
      {
        host: "@term/base",
        form: "json-mismatch",
        code: exceptionCode(),
        time: exceptionTime(),
        note: "Not JSON",
        link: { thing: "json", at: at, reason: reason },
        base: undefined as any,
        site: undefined as any,
        flow: [],
      },
      "@term/base/code/json/check.tree#json-mismatch",
    ),
    "refuse-json @term/base/code/json/check.tree:59",
  )
}

export function jsonIsSpace(c: number): boolean {
  return c === 32 || c === 9 || (c === 10 || c === 13)
}

export function jsonIsDigit(c: number): boolean {
  return c >= 48 && c <= 57
}

export function jsonIsHex(c: number): boolean {
  return jsonIsDigit(c) || (c >= 97 && c <= 102 || c >= 65 && c <= 70)
}

export function jsonSkipSpace(runes: number[], at: number): number {
  const n: number = runes.length
  let i: number = at
  while (i < n && jsonIsSpace(jsonRuneAt(runes, i))) {
    const __n0 = i + 1; if (
      !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
    ) __termIntStop(__n0); i = __n0
  }
  return i
}

export function jsonHexFour(runes: number[], at: number): number {
  let total: number = 0
  let k: number = 0
  while (k < 4) {
    const c: number = jsonRuneAt(runes, __termInt(at + k))
    if (jsonIsHex(c)) {} else {
      return 0 - 1
    }
    const __n1 = c - 48; if (
      !(__n1 <= 9007199254740991 && __n1 >= -9007199254740991)
    ) __termIntStop(__n1); let digit: number = __n1
    if (c >= 97) {
      const __n2 = c - 87; if (
        !(__n2 <= 9007199254740991 && __n2 >= -9007199254740991)
      ) __termIntStop(__n2); digit = __n2
    }
    if (c >= 65 && c <= 70) {
      digit = c - 55
    }
    const __n3 = __termInt(total * 16) + digit; if (
      !(__n3 <= 9007199254740991 && __n3 >= -9007199254740991)
    ) __termIntStop(__n3); total = __n3
    k = k + 1
  }
  return total
}

export function jsonWord(runes: number[], at: number, word: number[]): number {
  const sizeOfWord: number = word.length
  let k: number = 0
  while (k < sizeOfWord) {
    if (jsonRuneAt(runes, __termInt(at + k)) !== jsonRuneAt(word, k)) {
      refuseJson(__termInt(at + k), "a literal is misspelled")
    }
    k = k + 1
  }
  const __n4 = at + k; if (
    !(__n4 <= 9007199254740991 && __n4 >= -9007199254740991)
  ) __termIntStop(__n4); return __n4
}

export function jsonDigits(runes: number[], at: number): number {
  if (jsonIsDigit(jsonRuneAt(runes, at))) {} else {
    refuseJson(at, "a digit is missing")
  }
  const n: number = runes.length
  const __n5 = at + 1; if (
    !(__n5 <= 9007199254740991 && __n5 >= -9007199254740991)
  ) __termIntStop(__n5); let i: number = __n5
  while (i < n && jsonIsDigit(jsonRuneAt(runes, i))) {
    const __n6 = i + 1; if (
      !(__n6 <= 9007199254740991 && __n6 >= -9007199254740991)
    ) __termIntStop(__n6); i = __n6
  }
  return i
}

export function jsonNumber(runes: number[], at: number): number {
  const signed: number = jsonSign(runes, at)
  const whole: number = jsonWhole(runes, signed)
  const fraction: number = jsonFraction(runes, whole)
  const exponent: number = jsonExponent(runes, fraction)
  return exponent
}

export function jsonSign(runes: number[], at: number): number {
  if (jsonRuneAt(runes, at) === 45) {
    const __n7 = at + 1; if (
      !(__n7 <= 9007199254740991 && __n7 >= -9007199254740991)
    ) __termIntStop(__n7); return __n7
  }
  return at
}

export function jsonWhole(runes: number[], at: number): number {
  if (jsonRuneAt(runes, at) === 48) {
    const __n8 = at + 1; if (
      !(__n8 <= 9007199254740991 && __n8 >= -9007199254740991)
    ) __termIntStop(__n8); return __n8
  }
  const digits: number = jsonDigits(runes, at)
  return digits
}

export function jsonFraction(runes: number[], at: number): number {
  if (jsonRuneAt(runes, at) === 46) {
    const digits: number = jsonDigits(runes, __termInt(at + 1))
    return digits
  }
  return at
}

export function jsonExponent(runes: number[], at: number): number {
  const e: number = jsonRuneAt(runes, at)
  if (e === 101 || e === 69) {
    const signed: number = jsonPlusOrMinus(runes, __termInt(at + 1))
    const digits: number = jsonDigits(runes, signed)
    return digits
  }
  return at
}

export function jsonPlusOrMinus(runes: number[], at: number): number {
  const sign: number = jsonRuneAt(runes, at)
  if (sign === 43 || sign === 45) {
    const __n9 = at + 1; if (
      !(__n9 <= 9007199254740991 && __n9 >= -9007199254740991)
    ) __termIntStop(__n9); return __n9
  }
  return at
}

export function jsonEscape(runes: number[], at: number): number {
  const e: number = jsonRuneAt(runes, __termInt(at + 1))
  if (e !== 117) {
    if (
      e === 34
        || e === 92
        || (e === 47 || e === 98)
        || (e === 102 || e === 110 || (e === 114 || e === 116))
    ) {} else {
      refuseJson(at, "an escape is not one JSON knows")
    }
    const __n10 = at + 2; if (
      !(__n10 <= 9007199254740991 && __n10 >= -9007199254740991)
    ) __termIntStop(__n10); return __n10
  }
  const unit: number = jsonHexFour(runes, __termInt(at + 2))
  if (unit < 0) {
    refuseJson(at, "a unicode escape needs four hex digits")
  }
  if (unit >= 56320 && unit <= 57343) {
    refuseJson(at, "an escaped surrogate must be a pair")
  }
  if (unit >= 55296 && unit <= 56319) {
    const low: number = jsonHexFour(runes, __termInt(at + 8))
    if (jsonRuneAt(
      runes,
      __termInt(at + 6),
    ) === 92 && jsonRuneAt(
      runes,
      __termInt(at + 7),
    ) === 117 && (low >= 56320 && low <= 57343)) {} else {
      refuseJson(at, "an escaped surrogate must be a pair")
    }
    const __n11 = at + 12; if (
      !(__n11 <= 9007199254740991 && __n11 >= -9007199254740991)
    ) __termIntStop(__n11); return __n11
  }
  const __n12 = at + 6; if (
    !(__n12 <= 9007199254740991 && __n12 >= -9007199254740991)
  ) __termIntStop(__n12); return __n12
}

export function jsonString(runes: number[], at: number): number {
  const n: number = runes.length
  const __n13 = at + 1; if (
    !(__n13 <= 9007199254740991 && __n13 >= -9007199254740991)
  ) __termIntStop(__n13); let i: number = __n13
  while (i < n) {
    const c: number = jsonRuneAt(runes, i)
    if (c === 34) {
      const __n14 = i + 1; if (
        !(__n14 <= 9007199254740991 && __n14 >= -9007199254740991)
      ) __termIntStop(__n14); return __n14
    }
    if (c < 32) {
      refuseJson(i, "a control character in a string must be escaped")
    }
    const next: number = jsonStringStep(runes, i, c)
    i = next
  }
  refuseJson(at, "a string is not closed")
  return i
}

export function jsonStringStep(runes: number[], at: number, c: number): number {
  if (c === 92) {
    const escaped: number = jsonEscape(runes, at)
    return escaped
  }
  const __n15 = at + 1; if (
    !(__n15 <= 9007199254740991 && __n15 >= -9007199254740991)
  ) __termIntStop(__n15); return __n15
}

export function jsonContainer(runes: number[], at: number, object: boolean): number {
  let close: number = 93
  if (object) {
    close = 125
  }
  const n: number = runes.length
  let i: number = jsonSkipSpace(runes, __termInt(at + 1))
  if (jsonRuneAt(runes, i) === close) {
    const __n16 = i + 1; if (
      !(__n16 <= 9007199254740991 && __n16 >= -9007199254740991)
    ) __termIntStop(__n16); return __n16
  }
  while (i < n) {
    const start: number = jsonKey(runes, i, object)
    const value: number = jsonValue(runes, start)
    const after: number = jsonSkipSpace(runes, value)
    const c: number = jsonRuneAt(runes, after)
    if (c === close) {
      const __n17 = after + 1; if (
        !(__n17 <= 9007199254740991 && __n17 >= -9007199254740991)
      ) __termIntStop(__n17); return __n17
    }
    if (c !== 44) {
      refuseJson(after, "a comma or a closing bracket is missing")
    }
    const next: number = jsonSkipSpace(runes, __termInt(after + 1))
    i = next
  }
  refuseJson(i, "a value is missing")
  const __n18 = i + 1; if (
    !(__n18 <= 9007199254740991 && __n18 >= -9007199254740991)
  ) __termIntStop(__n18); return __n18
}

export function jsonKey(runes: number[], at: number, object: boolean): number {
  if (object) {} else {
    return at
  }
  if (jsonRuneAt(runes, at) !== 34) {
    refuseJson(at, "a key must be a string")
  }
  const key: number = jsonString(runes, at)
  const after: number = jsonSkipSpace(runes, key)
  if (jsonRuneAt(runes, after) !== 58) {
    refuseJson(after, "a key must be followed by a colon")
  }
  const __n19 = after + 1; if (
    !(__n19 <= 9007199254740991 && __n19 >= -9007199254740991)
  ) __termIntStop(__n19); return __n19
}

export function jsonValue(runes: number[], at: number): number {
  const i: number = jsonSkipSpace(runes, at)
  const c: number = jsonRuneAt(runes, i)
  if (c < 0) {
    refuseJson(i, "a value is missing")
  }
  if (c === 123) {
    const found: number = jsonContainer(runes, i, true)
    return found
  }
  if (c === 91) {
    const found: number = jsonContainer(runes, i, false)
    return found
  }
  if (c === 34) {
    const found: number = jsonString(runes, i)
    return found
  }
  if (c === 45 || jsonIsDigit(c)) {
    const found: number = jsonNumber(runes, i)
    return found
  }
  if (c === 116) {
    const found: number = jsonWord(
      runes,
      i,
      Array.from("true", function (rune) { return rune.codePointAt(0) ?? 0 }),
    )
    return found
  }
  if (c === 102) {
    const found: number = jsonWord(
      runes,
      i,
      Array.from("false", function (rune) { return rune.codePointAt(0) ?? 0 }),
    )
    return found
  }
  if (c === 110) {
    const found: number = jsonWord(
      runes,
      i,
      Array.from("null", function (rune) { return rune.codePointAt(0) ?? 0 }),
    )
    return found
  }
  refuseJson(i, "a value cannot start here")
  return i
}

export function checkJson(text: string): boolean {
  const runes: number[] = Array.from(text, function (rune) { return rune.codePointAt(0) ?? 0 })
  const end: number = jsonSkipSpace(runes, jsonValue(runes, 0))
  if (end < runes.length) {
    refuseJson(end, "text follows the value")
  }
  return true
}

export interface JsonMismatchLink {
  thing: string
  expected?: string
  actual?: string
  at: number
  reason: string
}
