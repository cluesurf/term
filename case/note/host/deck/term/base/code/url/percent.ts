import { listGet, listJoin } from "../list"

import { __termInt, __termIntStop } from "../../../runtime"

export const encodeSetC0Control: number = 0

export const encodeSetFragment: number = 1

export const encodeSetQuery: number = 2

export const encodeSetSpecialQuery: number = 3

export const encodeSetPath: number = 4

export const encodeSetUserinfo: number = 5

export const encodeSetComponent: number = 6

export const encodeSetUrlencoded: number = 7

export function isAmong(c: number, codes: string): boolean {
  const runes: number[] = Array.from(codes, function (rune) { return rune.codePointAt(0) ?? 0 })
  let at: number = 0
  while (at < runes.length) {
    const value: number = hexValue(listGet(runes, at)) * 16 + hexValue(listGet(
      runes,
      __termInt(at + 1),
    ))
    if (value === c) {
      return true
    }
    const __n0 = at + 2; if (
      !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
    ) __termIntStop(__n0); at = __n0
  }
  return false
}

export function isEncoded(c: number, set: number): boolean {
  if (c < 32 || c > 126) {
    return true
  }
  if (set === encodeSetC0Control) {
    return false
  }
  if (c === 32) {
    return true
  }
  if (set === encodeSetFragment) {
    return isAmong(c, "223c3e60")
  }
  if (isAmong(c, "22233c3e")) {
    return true
  }
  if (set === encodeSetQuery) {
    return false
  }
  if (set === encodeSetSpecialQuery) {
    return c === 39
  }
  if (isAmong(c, "3f5e607b7d")) {
    return true
  }
  if (set === encodeSetPath) {
    return false
  }
  if (isAmong(c, "2f3a3b3d405b5c5d7c")) {
    return true
  }
  if (set === encodeSetUserinfo) {
    return false
  }
  if (isAmong(c, "2425262b2c")) {
    return true
  }
  if (set === encodeSetComponent) {
    return false
  }
  return isAmong(c, "212728297e")
}

export function utf8Bytes(c: number): number[] {
  const out: number[] = ([] as number[])
  if (c < 128) {
    out.push(c)
    return out
  }
  if (c < 2048) {
    out.push(192 + Math.trunc(c / 64))
    out.push(__termInt(128 + remainderOf(c, 64)))
    return out
  }
  if (c < 65536) {
    out.push(224 + Math.trunc(c / 4096))
    out.push(__termInt(128 + remainderOf(Math.trunc(c / 64), 64)))
    out.push(__termInt(128 + remainderOf(c, 64)))
    return out
  }
  out.push(__termInt(240 + Math.trunc(c / 262144)))
  out.push(__termInt(128 + remainderOf(Math.trunc(c / 4096), 64)))
  out.push(__termInt(128 + remainderOf(Math.trunc(c / 64), 64)))
  out.push(__termInt(128 + remainderOf(c, 64)))
  return out
}

export function remainderOf(value: number, divisor: number): number {
  const __n1 = value - __termInt(__termInt(Math.trunc(value / divisor)) * divisor); if (
    !(__n1 <= 9007199254740991 && __n1 >= -9007199254740991)
  ) __termIntStop(__n1); return __n1
}

export function hexDigit(n: number): string {
  if (n < 10) {
    return ((__bind_code) =>
      String.fromCodePoint(
        (__bind_code) >= 0xD800 && (__bind_code) <= 0xDFFF ? 0xFFFD : __bind_code
      )
    )(__termInt(48 + n))
  }
  return ((__bind_code) =>
    String.fromCodePoint(
      (__bind_code) >= 0xD800 && (__bind_code) <= 0xDFFF ? 0xFFFD : __bind_code
    )
  )(__termInt(55 + n))
}

export function percentByte(byte: number): string {
  const high: string = hexDigit(Math.trunc(byte / 16))
  const low: string = hexDigit(remainderOf(byte, 16))
  return `%${high}${low}`
}

export function percentEncodeRune(c: number, set: number): string {
  if (isEncoded(c, set)) {
    const parts: string[] = ([] as string[])
    const bytes: number[] = utf8Bytes(c)
    let at: number = 0
    while (at < bytes.length) {
      parts.push(percentByte(listGet(bytes, at)))
      at = at + 1
    }
    return listJoin(parts, "")
  }
  return String.fromCodePoint((c) >= 0xD800 && (c) <= 0xDFFF ? 0xFFFD : c)
}

export function percentEncodeRunes(
  runes: number[],
  from: number,
  to: number,
  set: number,
): string {
  const parts: string[] = ([] as string[])
  let at: number = from
  while (at < to && at < runes.length) {
    parts.push(percentEncodeRune(listGet(runes, at), set))
    const __n2 = at + 1; if (
      !(__n2 <= 9007199254740991 && __n2 >= -9007199254740991)
    ) __termIntStop(__n2); at = __n2
  }
  return listJoin(parts, "")
}

export function percentEncode(value: string, set: number): string {
  const runes: number[] = Array.from(value, function (rune) { return rune.codePointAt(0) ?? 0 })
  return percentEncodeRunes(runes, 0, runes.length, set)
}

export function hexValue(c: number): number {
  if (c >= 48 && c <= 57) {
    return c - 48
  }
  if (c >= 65 && c <= 70) {
    return c - 55
  }
  if (c >= 97 && c <= 102) {
    return c - 87
  }
  return 0 - 1
}

export function percentDecode(runes: number[]): number[] {
  const bytes: number[] = ([] as number[])
  let at: number = 0
  while (at < runes.length) {
    const c: number = listGet(runes, at)
    if (c === 37 && __termInt(at + 2) < runes.length) {
      const high: number = hexValue(listGet(runes, __termInt(at + 1)))
      const low: number = hexValue(listGet(runes, __termInt(at + 2)))
      if (high >= 0 && low >= 0) {
        bytes.push(high * 16 + low)
        const __n3 = at + 3; if (
          !(__n3 <= 9007199254740991 && __n3 >= -9007199254740991)
        ) __termIntStop(__n3); at = __n3
        continue
      }
    }
    const own: number[] = utf8Bytes(c)
    let k: number = 0
    while (k < own.length) {
      bytes.push(listGet(own, k))
      k = k + 1
    }
    const __n4 = at + 1; if (
      !(__n4 <= 9007199254740991 && __n4 >= -9007199254740991)
    ) __termIntStop(__n4); at = __n4
  }
  return bytes
}

export function utf8Decode(bytes: number[]): number[] {
  const out: number[] = ([] as number[])
  let at: number = 0
  let needed: number = 0
  let seen: number = 0
  let point: number = 0
  let lower: number = 128
  let upper: number = 191
  while (at < bytes.length) {
    const byte: number = listGet(bytes, at)
    if (needed === 0) {
      const __n5 = at + 1; if (
        !(__n5 <= 9007199254740991 && __n5 >= -9007199254740991)
      ) __termIntStop(__n5); at = __n5
      if (byte < 128) {
        out.push(byte)
      } else if (byte >= 194 && byte <= 223) {
        needed = 1
        point = remainderOf(byte, 32)
      } else if (byte >= 224 && byte <= 239) {
        if (byte === 224) {
          lower = 160
        }
        if (byte === 237) {
          upper = 159
        }
        needed = 2
        point = remainderOf(byte, 16)
      } else if (byte >= 240 && byte <= 244) {
        if (byte === 240) {
          lower = 144
        }
        if (byte === 244) {
          upper = 143
        }
        needed = 3
        point = remainderOf(byte, 8)
      } else {
        out.push(65533)
      }
    } else {
      if (byte >= lower && byte <= upper) {
        lower = 128
        upper = 191
        const __n6 = __termInt(point * 64) + remainderOf(byte, 64); if (
          !(__n6 <= 9007199254740991 && __n6 >= -9007199254740991)
        ) __termIntStop(__n6); point = __n6
        const __n7 = seen + 1; if (
          !(__n7 <= 9007199254740991 && __n7 >= -9007199254740991)
        ) __termIntStop(__n7); seen = __n7
        const __n8 = at + 1; if (
          !(__n8 <= 9007199254740991 && __n8 >= -9007199254740991)
        ) __termIntStop(__n8); at = __n8
        if (seen === needed) {
          out.push(point)
          needed = 0
          seen = 0
          point = 0
        }
      } else {
        needed = 0
        seen = 0
        point = 0
        lower = 128
        upper = 191
        out.push(65533)
      }
    }
  }
  if (needed !== 0) {
    out.push(65533)
  }
  return out
}
