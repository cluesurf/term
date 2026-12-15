import { concat } from "../../base/code/text/string"
import { charAt, charCodeAt, startsWith as startsWithIn00 } from "../../base/code/text"

import { __termInt, __termIntStop, __termText_length } from "../../runtime"

export type ScanNode =
  | { form: "word"; word: string }
  | { form: "text"; value: string }
  | { form: "number"; value: number }
  | { form: "decimal"; value: number }
  | { form: "group"; head: string; kids: ScanNode[] }

export function quote(name: string): string {
  return concat("\"", concat(name, "\""))
}

export function integerText(value: number): string {
  if (value === 0) {
    return "0"
  }
  let rest: number = value
  let negative: boolean = false
  if (value < 0) {
    negative = true
    const __n0 = 0 - value; if (
      !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
    ) __termIntStop(__n0); rest = __n0
  }
  let out: string = ""
  while (rest > 0) {
    const digit: number = rest % 10
    out = concat(charAt("0123456789", digit), out)
    rest = Math.trunc(__termInt(rest - digit) / 10)
  }
  if (negative) {
    return concat("-", out)
  }
  return out
}

export function parseInteger(word: string): number {
  let value: number = 0
  let index: number = 0
  let negative: boolean = false
  if (startsWithIn00(word, "-")) {
    negative = true
    index = 1
  }
  while (index < __termText_length(word)) {
    const code: number = charCodeAt(word, index)
    if (code >= 48 && code <= 57) {
      const __n1 = __termInt(value * 10) + (code - 48); if (
        !(__n1 <= 9007199254740991 && __n1 >= -9007199254740991)
      ) __termIntStop(__n1); value = __n1
    }
    index = index + 1
  }
  if (negative) {
    const __n2 = 0 - value; if (
      !(__n2 <= 9007199254740991 && __n2 >= -9007199254740991)
    ) __termIntStop(__n2); return __n2
  }
  return value
}
