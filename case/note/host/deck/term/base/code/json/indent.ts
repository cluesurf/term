import { listJoin, listLength, listPush, listSlice } from "../list"
import { jsonHexFour, jsonIsDigit, jsonRuneAt } from "./check"
import { shortestDigits } from "../text/format/digits"
import { fromRunes } from "../text/unicode"
import type { FloatDigits } from "../text/format/digits"

import { __termInt, __termIntStop } from "../../../runtime"

function pushIndentBreak(parts: string[], gap: string, depth: number): number {
  if (gap === "") {
    return 0
  }
  parts.push(String.fromCodePoint((10) >= 0xD800 && (10) <= 0xDFFF ? 0xFFFD : 10))
  let k: number = 0
  while (k < depth) {
    parts.push(gap)
    k = k + 1
  }
  return k
}

function hexDigitText(digit: number): string {
  if (digit < 10) {
    return ((__bind_code) =>
      String.fromCodePoint(
        (__bind_code) >= 0xD800 && (__bind_code) <= 0xDFFF ? 0xFFFD : __bind_code
      )
    )(__termInt(digit + 48))
  }
  return ((__bind_code) =>
    String.fromCodePoint(
      (__bind_code) >= 0xD800 && (__bind_code) <= 0xDFFF ? 0xFFFD : __bind_code
    )
  )(__termInt(digit + 87))
}

function unicodeEscapeText(unit: number): string {
  const parts: string[] = ([] as string[])
  parts.push(String.fromCodePoint((92) >= 0xD800 && (92) <= 0xDFFF ? 0xFFFD : 92))
  parts.push("u")
  parts.push(hexDigitText(Math.trunc(unit / 4096) % 16))
  parts.push(hexDigitText(Math.trunc(unit / 256) % 16))
  parts.push(hexDigitText(Math.trunc(unit / 16) % 16))
  parts.push(hexDigitText(unit % 16))
  return listJoin(parts, "")
}

function shortEscapeText(letter: string): string {
  return `${String.fromCodePoint((92) >= 0xD800 && (92) <= 0xDFFF ? 0xFFFD : 92)}${letter}`
}

function quotedRuneText(c: number): string {
  if (c === 34) {
    return shortEscapeText(String.fromCodePoint((34) >= 0xD800 && (34) <= 0xDFFF ? 0xFFFD : 34))
  }
  if (c === 92) {
    return shortEscapeText(String.fromCodePoint((92) >= 0xD800 && (92) <= 0xDFFF ? 0xFFFD : 92))
  }
  if (c === 8) {
    return shortEscapeText("b")
  }
  if (c === 9) {
    return shortEscapeText("t")
  }
  if (c === 10) {
    return shortEscapeText("n")
  }
  if (c === 12) {
    return shortEscapeText("f")
  }
  if (c === 13) {
    return shortEscapeText("r")
  }
  if (c < 32 || c >= 55296 && c <= 57343) {
    return unicodeEscapeText(c)
  }
  return String.fromCodePoint((c) >= 0xD800 && (c) <= 0xDFFF ? 0xFFFD : c)
}

function escapedRune(letter: number): number {
  if (letter === 98) {
    return 8
  }
  if (letter === 116) {
    return 9
  }
  if (letter === 110) {
    return 10
  }
  if (letter === 102) {
    return 12
  }
  if (letter === 114) {
    return 13
  }
  return letter
}

function pushJsonStringPiece(runes: number[], at: number, parts: string[]): number {
  const c: number = jsonRuneAt(runes, at)
  if (c !== 92) {
    parts.push(quotedRuneText(c))
    const __n0 = at + 1; if (
      !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
    ) __termIntStop(__n0); return __n0
  }
  const letter: number = jsonRuneAt(runes, __termInt(at + 1))
  if (letter !== 117) {
    parts.push(quotedRuneText(escapedRune(letter)))
    const __n1 = at + 2; if (
      !(__n1 <= 9007199254740991 && __n1 >= -9007199254740991)
    ) __termIntStop(__n1); return __n1
  }
  const unit: number = jsonHexFour(runes, __termInt(at + 2))
  if (unit >= 55296 && unit <= 56319 && (jsonRuneAt(
    runes,
    __termInt(at + 6),
  ) === 92 && jsonRuneAt(runes, __termInt(at + 7)) === 117)) {
    const low: number = jsonHexFour(runes, __termInt(at + 8))
    if (low >= 56320 && low <= 57343) {
      parts.push(
        ((__bind_code) =>
          String.fromCodePoint(
            (__bind_code) >= 0xD800 && (__bind_code) <= 0xDFFF ? 0xFFFD : __bind_code
          )
        )((65536 + ((unit - 55296) * 1024 + (low - 56320))))
      )
      const __n2 = at + 12; if (
        !(__n2 <= 9007199254740991 && __n2 >= -9007199254740991)
      ) __termIntStop(__n2); return __n2
    }
  }
  parts.push(quotedRuneText(unit))
  const __n3 = at + 6; if (
    !(__n3 <= 9007199254740991 && __n3 >= -9007199254740991)
  ) __termIntStop(__n3); return __n3
}

function pushJsonString(runes: number[], at: number, parts: string[]): number {
  const n: number = runes.length
  parts.push(String.fromCodePoint((34) >= 0xD800 && (34) <= 0xDFFF ? 0xFFFD : 34))
  const __n4 = at + 1; if (
    !(__n4 <= 9007199254740991 && __n4 >= -9007199254740991)
  ) __termIntStop(__n4); let i: number = __n4
  while (i < n && jsonRuneAt(runes, i) !== 34) {
    i = pushJsonStringPiece(runes, i, parts)
  }
  parts.push(String.fromCodePoint((34) >= 0xD800 && (34) <= 0xDFFF ? 0xFFFD : 34))
  const __n5 = i + 1; if (
    !(__n5 <= 9007199254740991 && __n5 >= -9007199254740991)
  ) __termIntStop(__n5); return __n5
}

function pushZeros(parts: string[], count: number): number {
  let k: number = 0
  while (k < count) {
    parts.push("0")
    k = k + 1
  }
  return k
}

export function jsonNumberText(value: number): string {
  const found: FloatDigits = shortestDigits(value)
  if (!found.finite) {
    return "null"
  }
  if (found.digits === "0") {
    return "0"
  }
  const digits: number[] = Array.from(
    found.digits,
    function (rune) { return rune.codePointAt(0) ?? 0 },
  )
  const k: number = digits.length
  const __n6 = found.exponent + k; if (
    !(__n6 <= 9007199254740991 && __n6 >= -9007199254740991)
  ) __termIntStop(__n6); const n: number = __n6
  const parts: string[] = ([] as string[])
  if (found.negative) {
    parts.push("-")
  }
  if (k <= n && n <= 21) {
    parts.push(found.digits)
    pushZeros(parts, __termInt(n - k))
    return listJoin(parts, "")
  }
  if (n > 0 && n <= 21) {
    parts.push(fromRunes(listSlice(digits, 0, n)))
    parts.push(".")
    parts.push(fromRunes(listSlice(digits, n, k)))
    return listJoin(parts, "")
  }
  if (n > 0 - 6 && n <= 0) {
    parts.push("0.")
    pushZeros(parts, 0 - n)
    parts.push(found.digits)
    return listJoin(parts, "")
  }
  parts.push(fromRunes(listSlice(digits, 0, 1)))
  if (k > 1) {
    parts.push(".")
    parts.push(fromRunes(listSlice(digits, 1, k)))
  }
  const __n7 = n - 1; if (
    !(__n7 <= 9007199254740991 && __n7 >= -9007199254740991)
  ) __termIntStop(__n7); const power: number = __n7
  if (power >= 0) {
    parts.push(`e+${power}`)
  } else {
    parts.push(`e-${__termInt(0 - power)}`)
  }
  return listJoin(parts, "")
}

function endsBare(c: number): boolean {
  return c === 44
    || c === 58
    || (c === 93 || c === 125)
    || (c === 34 || c < 33 || (c === 91 || c === 123))
}

function pushJsonBare(runes: number[], at: number, parts: string[]): number {
  const n: number = runes.length
  const __n8 = at + 1; if (
    !(__n8 <= 9007199254740991 && __n8 >= -9007199254740991)
  ) __termIntStop(__n8); let end: number = __n8
  while (end < n && !endsBare(jsonRuneAt(runes, end))) {
    const __n9 = end + 1; if (
      !(__n9 <= 9007199254740991 && __n9 >= -9007199254740991)
    ) __termIntStop(__n9); end = __n9
  }
  const word: string = fromRunes(listSlice(runes, at, end))
  const first: number = jsonRuneAt(runes, at)
  const second: number = jsonRuneAt(runes, __termInt(at + 1))
  if (jsonIsDigit(first) || first === 45 && jsonIsDigit(second)) {
    parts.push(jsonNumberText(Number(word)))
    return end
  }
  if (word === "true" || word === "false") {
    parts.push(word)
    return end
  }
  parts.push("null")
  return end
}

function pushJsonContainer(
  runes: number[],
  at: number,
  gap: string,
  depth: number,
  parts: string[],
): number {
  const n: number = runes.length
  const open: number = jsonRuneAt(runes, at)
  const __n10 = open + 2; if (
    !(__n10 <= 9007199254740991 && __n10 >= -9007199254740991)
  ) __termIntStop(__n10); const close: number = __n10
  parts.push(String.fromCodePoint((open) >= 0xD800 && (open) <= 0xDFFF ? 0xFFFD : open))
  if (jsonRuneAt(runes, __termInt(at + 1)) === close) {
    parts.push(String.fromCodePoint((close) >= 0xD800 && (close) <= 0xDFFF ? 0xFFFD : close))
    const __n11 = at + 2; if (
      !(__n11 <= 9007199254740991 && __n11 >= -9007199254740991)
    ) __termIntStop(__n11); return __n11
  }
  const __n12 = depth + 1; if (
    !(__n12 <= 9007199254740991 && __n12 >= -9007199254740991)
  ) __termIntStop(__n12); const inner: number = __n12
  const __n13 = at + 1; if (
    !(__n13 <= 9007199254740991 && __n13 >= -9007199254740991)
  ) __termIntStop(__n13); let i: number = __n13
  while (i < n) {
    pushIndentBreak(parts, gap, inner)
    if (open === 123) {
      i = pushJsonString(runes, i, parts)
      parts.push(":")
      if (gap !== "") {
        parts.push(" ")
      }
      const __n14 = i + 1; if (
        !(__n14 <= 9007199254740991 && __n14 >= -9007199254740991)
      ) __termIntStop(__n14); i = __n14
    }
    i = pushJsonValue(runes, i, gap, inner, parts)
    if (jsonRuneAt(runes, i) !== 44) {
      pushIndentBreak(parts, gap, depth)
      parts.push(String.fromCodePoint((close) >= 0xD800 && (close) <= 0xDFFF ? 0xFFFD : close))
      const __n15 = i + 1; if (
        !(__n15 <= 9007199254740991 && __n15 >= -9007199254740991)
      ) __termIntStop(__n15); return __n15
    }
    parts.push(",")
    const __n16 = i + 1; if (
      !(__n16 <= 9007199254740991 && __n16 >= -9007199254740991)
    ) __termIntStop(__n16); i = __n16
  }
  return i
}

function pushJsonValue(
  runes: number[],
  at: number,
  gap: string,
  depth: number,
  parts: string[],
): number {
  const c: number = jsonRuneAt(runes, at)
  if (c === 123 || c === 91) {
    return pushJsonContainer(runes, at, gap, depth, parts)
  }
  if (c === 34) {
    return pushJsonString(runes, at, parts)
  }
  return pushJsonBare(runes, at, parts)
}

export function indentJson(text: string, indent: number): string {
  if (text === "") {
    return ""
  }
  const gapParts: string[] = ([] as string[])
  let k: number = 0
  while (k < indent && k < 10) {
    gapParts.push(" ")
    k = k + 1
  }
  const gap: string = listJoin(gapParts, "")
  const parts: string[] = ([] as string[])
  pushJsonValue(
    Array.from(text, function (rune) { return rune.codePointAt(0) ?? 0 }),
    0,
    gap,
    0,
    parts,
  )
  return listJoin(parts, "")
}

export function stringifyIndented(value: any, indent: number): string {
  return indentJson(JSON.stringify(value), indent)
}
