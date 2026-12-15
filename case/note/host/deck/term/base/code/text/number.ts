import { charAt, charCount } from "../text"
import { exceptionCode, exceptionTime } from "../exception"
import { listGet, listLength } from "../list"
import type { Maybe } from "../maybe"

import {
  TermException,
  __termRaised,
  __termInt,
  __termIntStop,
  __termPut,
} from "../../../runtime"

const __termVariantNone = Object.freeze({ form: "none" as const })

export function decimalDigit(letter: string): number {
  if (letter === "0") {
    return 0
  } else if (letter === "1") {
    return 1
  } else if (letter === "2") {
    return 2
  } else if (letter === "3") {
    return 3
  } else if (letter === "4") {
    return 4
  } else if (letter === "5") {
    return 5
  } else if (letter === "6") {
    return 6
  } else if (letter === "7") {
    return 7
  } else if (letter === "8") {
    return 8
  } else if (letter === "9") {
    return 9
  } else {
    return -1
  }
}

export function readNumber(value: string): Maybe<number> {
  let total: number = 0
  let divisor: number = 1
  let afterPoint: boolean = false
  let sign: number = 1
  let digits: number = 0
  let broken: boolean = false
  const walkHead0: number = charCount(value)
  let at: number = 0
  while (at < walkHead0) {
    const letter: string = charAt(value, at)
    const digit: number = decimalDigit(letter)
    if (digit > -1) {
      total = total * 10 + digit
      const __n0 = digits + 1; if (
        !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
      ) __termIntStop(__n0); digits = __n0
      if (afterPoint) {
        divisor = divisor * 10
      } else {
        const skip: number = 0
      }
    } else if (letter === "-") {
      if (at === 0) {
        sign = -1
      } else {
        broken = true
      }
    } else if (letter === ".") {
      if (afterPoint) {
        broken = true
      } else {
        afterPoint = true
      }
    } else {
      broken = true
    }
    at = at + 1
  }
  if (broken) {
    return __termVariantNone
  } else if (digits === 0) {
    return __termVariantNone
  } else {
    return { form: "some", value: sign * (total / divisor) }
  }
}

export interface NumberMismatch {
  host: string
  form: string
  note: string
  code: string
  time: number
  link: NumberMismatchLink
  base: Maybe
  site: Maybe
  flow: any[]
}

function refuseNumber(at: number, reason: string): number {
  throw __termRaised(
    new TermException(
      {
        host: "@term/base",
        form: "number-mismatch",
        code: exceptionCode(),
        time: exceptionTime(),
        note: "Not a number",
        link: { thing: "number", at: at, reason: reason },
        base: undefined as any,
        site: undefined as any,
        flow: [],
      },
      "@term/base/code/text/number.tree#number-mismatch",
    ),
    "refuse-number @term/base/code/text/number.tree:218",
  )
}

function numberRuneAt(runes: number[], at: number): number {
  if (at >= 0 && at < runes.length) {
    return listGet(runes, at)
  }
  return 0 - 1
}

function digitValue(c: number): number {
  if (c >= 48 && c <= 57) {
    return c - 48
  }
  if (c >= 97 && c <= 122) {
    return c - 87
  }
  if (c >= 65 && c <= 90) {
    return c - 55
  }
  return 0 - 1
}

export function parseInteger(value: string, radix: number = 10): number {
  if (radix < 2 || radix > 36) {
    refuseNumber(0, "a radix is from 2 to 36")
  }
  const r: number[] = Array.from(value, function (rune) { return rune.codePointAt(0) ?? 0 })
  const n: number = r.length
  let i: number = 0
  let negative: boolean = false
  const first: number = numberRuneAt(r, 0)
  if (first === 45) {
    negative = true
    i = 1
  } else if (first === 43) {
    i = 1
  }
  if (i >= n) {
    refuseNumber(i, "no digits")
  }
  let total: number = 0
  while (i < n && i < r.length) {
    const d: number = digitValue(listGet(r, i))
    if (d < 0 || d >= radix) {
      refuseNumber(i, `not a digit in base ${radix}`)
    }
    if (negative) {
      const __n1 = __termInt(total * radix) - d; if (
        !(__n1 <= 9007199254740991 && __n1 >= -9007199254740991)
      ) __termIntStop(__n1); total = __n1
    } else {
      const __n2 = __termInt(total * radix) + d; if (
        !(__n2 <= 9007199254740991 && __n2 >= -9007199254740991)
      ) __termIntStop(__n2); total = __n2
    }
    const __n3 = i + 1; if (
      !(__n3 <= 9007199254740991 && __n3 >= -9007199254740991)
    ) __termIntStop(__n3); i = __n3
  }
  return total
}

function numberDigitsEnd(runes: number[], at: number): number {
  let i: number = at
  while (i < runes.length && (numberRuneAt(runes, i) >= 48 && numberRuneAt(runes, i) <= 57)) {
    const __n4 = i + 1; if (
      !(__n4 <= 9007199254740991 && __n4 >= -9007199254740991)
    ) __termIntStop(__n4); i = __n4
  }
  return i
}

export function parseFloat(value: string): number {
  const r: number[] = Array.from(value, function (rune) { return rune.codePointAt(0) ?? 0 })
  const n: number = r.length
  let i: number = 0
  if (numberRuneAt(r, 0) === 45) {
    i = 1
  }
  let end: number = numberDigitsEnd(r, i)
  if (end === i) {
    refuseNumber(i, "a digit was expected")
  }
  i = end
  if (numberRuneAt(r, i) === 46) {
    end = numberDigitsEnd(r, __termInt(i + 1))
    if (end === __termInt(i + 1)) {
      refuseNumber(__termInt(i + 1), "a digit was expected after the point")
    }
    i = end
  }
  const mark: number = numberRuneAt(r, i)
  if (mark === 101 || mark === 69) {
    const __n5 = i + 1; if (
      !(__n5 <= 9007199254740991 && __n5 >= -9007199254740991)
    ) __termIntStop(__n5); i = __n5
    const sign: number = numberRuneAt(r, i)
    if (sign === 43 || sign === 45) {
      const __n6 = i + 1; if (
        !(__n6 <= 9007199254740991 && __n6 >= -9007199254740991)
      ) __termIntStop(__n6); i = __n6
    }
    end = numberDigitsEnd(r, i)
    if (end === i) {
      refuseNumber(i, "a digit was expected in the exponent")
    }
    i = end
  }
  if (i < n) {
    refuseNumber(i, "the number ends before this")
  }
  return Number(value)
}

export function toRadix(value: number, radix: number): string {
  if (radix < 2 || radix > 36) {
    throw __termRaised(
      new TermException(
        {
          host: "@term/base",
          form: "number-mismatch",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not a number",
          link: { thing: "radix", at: 0, reason: "a radix is from 2 to 36" },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/base/code/text/number.tree#number-mismatch",
      ),
      "to-radix @term/base/code/text/number.tree:617",
    )
  }
  if (value === 0) {
    return "0"
  }
  const letters: string = "0123456789abcdefghijklmnopqrstuvwxyz"
  const alphabet: number[] = Array.from(
    letters,
    function (rune) { return rune.codePointAt(0) ?? 0 },
  )
  let out: string = ""
  let rest: number = value
  let turns: number = 0
  while (rest !== 0 && turns < 64) {
    turns = turns + 1
    const next: number = Math.trunc(rest / radix)
    const __n7 = rest - __termInt(next * radix); if (
      !(__n7 <= 9007199254740991 && __n7 >= -9007199254740991)
    ) __termIntStop(__n7); let remainder: number = __n7
    if (remainder < 0) {
      const __n8 = 0 - remainder; if (
        !(__n8 <= 9007199254740991 && __n8 >= -9007199254740991)
      ) __termIntStop(__n8); remainder = __n8
    }
    const digit: string = ((__bind_code) =>
      String.fromCodePoint(
        (__bind_code) >= 0xD800 && (__bind_code) <= 0xDFFF ? 0xFFFD : __bind_code
      )
    )(numberRuneAt(alphabet, remainder))
    out = `${digit}${out}`
    rest = next
  }
  if (value < 0) {
    return `-${out}`
  }
  return out
}

export function plainDecimal(shown: string): string {
  if (shown === "NaN" || (shown === "Infinity" || shown === "-Infinity")) {
    return shown
  }
  const digits: number[] = ([] as number[])
  let point: number = 0 - 1
  let exponent: number = 0
  let exponentNegative: boolean = false
  let inExponent: boolean = false
  let negative: boolean = false
  let ended: boolean = false
  for (const c of Array.from(shown, function (rune) { return rune.codePointAt(0) ?? 0 })) {
    if (ended) {
      continue
    }
    if (c === 101 || c === 69) {
      inExponent = true
    } else if (c === 45) {
      if (inExponent) {
        exponentNegative = true
      } else {
        negative = true
      }
    } else if (c === 46 && inExponent) {
      ended = true
    } else if (c === 46) {
      point = digits.length
    } else if (c >= 48 && c <= 57) {
      if (inExponent) {
        const __n9 = __termInt(exponent * 10) + __termInt(c - 48); if (
          !(__n9 <= 9007199254740991 && __n9 >= -9007199254740991)
        ) __termIntStop(__n9); exponent = __n9
      } else {
        digits.push(__termInt(c - 48))
      }
    }
  }
  if (point < 0) {
    point = digits.length
  }
  if (exponentNegative) {
    const __n10 = 0 - exponent; if (
      !(__n10 <= 9007199254740991 && __n10 >= -9007199254740991)
    ) __termIntStop(__n10); exponent = __n10
  }
  const __n11 = point + exponent; if (
    !(__n11 <= 9007199254740991 && __n11 >= -9007199254740991)
  ) __termIntStop(__n11); const shift: number = __n11
  let whole: string = ""
  let fraction: string = ""
  let started: boolean = false
  const count: number = digits.length
  let before: number = 0
  let after: number = 0
  if (shift < 0) {
    const __n12 = 0 - shift; if (
      !(__n12 <= 9007199254740991 && __n12 >= -9007199254740991)
    ) __termIntStop(__n12); before = __n12
  } else if (shift > count) {
    const __n13 = shift - count; if (
      !(__n13 <= 9007199254740991 && __n13 >= -9007199254740991)
    ) __termIntStop(__n13); after = __n13
  }
  let k: number = 0
  while (k < before) {
    fraction = `${fraction}0`
    k = k + 1
  }
  k = 0
  for (const d of digits) {
    const written: string = ((__bind_code) =>
      String.fromCodePoint(
        (__bind_code) >= 0xD800 && (__bind_code) <= 0xDFFF ? 0xFFFD : __bind_code
      )
    )(__termInt(d + 48))
    if (k < shift) {
      if (started || d !== 0) {
        started = true
        whole = `${whole}${written}`
      }
    } else {
      fraction = `${fraction}${written}`
    }
    const __n14 = k + 1; if (
      !(__n14 <= 9007199254740991 && __n14 >= -9007199254740991)
    ) __termIntStop(__n14); k = __n14
  }
  k = 0
  while (k < after) {
    whole = `${whole}0`
    k = k + 1
  }
  if (whole === "") {
    whole = "0"
  }
  if (fraction === "") {
    fraction = "0"
  }
  let sign: string = ""
  if (negative) {
    sign = "-"
  }
  return `${sign}${whole}.${fraction}`
}

export function toFixed(value: number, places: number): string {
  if (places < 0 || places > 100) {
    throw __termRaised(
      new TermException(
        {
          host: "@term/base",
          form: "number-mismatch",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not a number",
          link: { thing: "places", at: 0, reason: "places is from 0 to 100" },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/base/code/text/number.tree#number-mismatch",
      ),
      "to-fixed @term/base/code/text/number.tree:958",
    )
  }
  const shown: string = `${value}`
  if (shown === "NaN" || (shown === "Infinity" || shown === "-Infinity")) {
    return shown
  }
  const r: number[] = Array.from(shown, function (rune) { return rune.codePointAt(0) ?? 0 })
  const n: number = r.length
  const negative: boolean = numberRuneAt(r, 0) === 45
  let i: number = 0
  if (negative) {
    i = 1
  }
  const digits: number[] = ([] as number[])
  let point: number = 0 - 1
  let exponent: number = 0
  let exponentNegative: boolean = false
  let inExponent: boolean = false
  while (i < n) {
    const c: number = listGet(r, i)
    if (c === 101) {
      inExponent = true
    } else if (c === 45) {
      exponentNegative = true
    } else if (c === 46) {
      point = digits.length
    } else if (c >= 48 && c <= 57) {
      if (inExponent) {
        const __n15 = __termInt(exponent * 10) + (c - 48); if (
          !(__n15 <= 9007199254740991 && __n15 >= -9007199254740991)
        ) __termIntStop(__n15); exponent = __n15
      } else {
        digits.push(c - 48)
      }
    }
    i = i + 1
  }
  if (point < 0) {
    point = digits.length
  }
  if (exponentNegative) {
    const __n16 = 0 - exponent; if (
      !(__n16 <= 9007199254740991 && __n16 >= -9007199254740991)
    ) __termIntStop(__n16); exponent = __n16
  }
  const __n17 = __termInt(point + exponent) + places; if (
    !(__n17 <= 9007199254740991 && __n17 >= -9007199254740991)
  ) __termIntStop(__n17); const keep: number = __n17
  const kept: number[] = ([] as number[])
  let k: number = 0
  while (k < keep) {
    if (k < digits.length) {
      kept.push(listGet(digits, k))
    } else {
      kept.push(0)
    }
    k = k + 1
  }
  let next: number = 0
  if (keep >= 0 && keep < digits.length) {
    next = listGet(digits, keep)
  }
  if (next >= 5) {
    let carry: boolean = true
    let j: number = kept.length
    while (carry && j > 0) {
      const __n18 = j - 1; if (
        !(__n18 <= 9007199254740991 && __n18 >= -9007199254740991)
      ) __termIntStop(__n18); j = __n18
      const __n19 = listGet(kept, j) + 1; if (
        !(__n19 <= 9007199254740991 && __n19 >= -9007199254740991)
      ) __termIntStop(__n19); const d: number = __n19
      if (d === 10) {
        __termPut(kept, j, 0)
      } else {
        __termPut(kept, j, d)
        carry = false
      }
    }
    if (carry) {
      kept.unshift(1)
    }
  }
  const __n20 = places + 1 - kept.length; if (
    !(__n20 <= 9007199254740991 && __n20 >= -9007199254740991)
  ) __termIntStop(__n20); const missing: number = __n20
  let pad: number = 0
  while (pad < missing) {
    kept.unshift(0)
    pad = pad + 1
  }
  const __n21 = kept.length - places; if (
    !(__n21 <= 9007199254740991 && __n21 >= -9007199254740991)
  ) __termIntStop(__n21); const wholeCount: number = __n21
  let whole: string = ""
  let fraction: string = ""
  let started: boolean = false
  let nonzero: boolean = false
  k = 0
  for (const d of kept) {
    if (d !== 0) {
      nonzero = true
    }
    const written: string = ((__bind_code) =>
      String.fromCodePoint(
        (__bind_code) >= 0xD800 && (__bind_code) <= 0xDFFF ? 0xFFFD : __bind_code
      )
    )(__termInt(d + 48))
    if (k < wholeCount) {
      if (started || d !== 0 || k === __termInt(wholeCount - 1)) {
        started = true
        whole = `${whole}${written}`
      }
    } else {
      fraction = `${fraction}${written}`
    }
    const __n22 = k + 1; if (
      !(__n22 <= 9007199254740991 && __n22 >= -9007199254740991)
    ) __termIntStop(__n22); k = __n22
  }
  let sign: string = ""
  if (negative && nonzero) {
    sign = "-"
  }
  if (places === 0) {
    return `${sign}${whole}`
  }
  return `${sign}${whole}.${fraction}`
}

export interface NumberMismatchLink {
  thing: string
  expected?: string
  actual?: string
  at: number
  reason: string
}
