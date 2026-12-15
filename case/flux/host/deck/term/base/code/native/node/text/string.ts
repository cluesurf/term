import {
  __termText_slice,
  __termText_toLowerCase,
  __termText_toUpperCase,
  __termText_trim,
  __termText_replaceAll,
  __termText_includes,
  __termText_startsWith,
  __termText_endsWith,
  __termText_repeat,
  __termText_concat,
} from "../../../../../runtime"

export function stringUpper(input: string): string {
  return __termText_toUpperCase(input)
}

export function stringLower(input: string): string {
  return __termText_toLowerCase(input)
}

export function stringTrim(input: string): string {
  return __termText_trim(input)
}

export function stringRepeat(input: string, count: number): string {
  return __termText_repeat(input, count)
}

export function stringContains(input: string, part: string): boolean {
  return __termText_includes(input, part)
}

export function stringStartsWith(input: string, prefix: string): boolean {
  return __termText_startsWith(input, prefix)
}

export function stringEndsWith(input: string, suffix: string): boolean {
  return __termText_endsWith(input, suffix)
}

export function stringReplace(input: string, from: string, to: string): string {
  return __termText_replaceAll(input, from, to)
}

export function stringSlice(input: string, start: number, end: number): string {
  return __termText_slice(input, start, end)
}

export function stringConcat(input: string, other: string): string {
  return __termText_concat(input, other)
}

export function stringToText(value: any): string {
  return value.toString()
}
