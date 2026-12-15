import {
  __termText_charAt,
  __termText_charCodeAt,
  __termText_indexOf,
  __termText_lastIndexOf,
  __termText_split,
  __termText_substring,
  __termText_toLowerCase,
  __termText_toUpperCase,
  __termText_trim,
  __termText_trimStart,
  __termText_trimEnd,
  __termText_padStart,
  __termText_padEnd,
  __termText_replace,
  __termText_replaceAll,
  __termText_includes,
  __termText_startsWith,
  __termText_endsWith,
} from "../../runtime"

export function charCount(value: string): number {
  return Array.from(value).length
}

export function charAt(value: string, index: number): string {
  return __termText_charAt(value, index)
}

export function charCodeAt(value: string, index: number): number {
  return __termText_charCodeAt(value, index)
}

export function indexOf(value: string, search: string, startIndex: number = 0): number {
  return __termText_indexOf(value, search, startIndex)
}

export function lastIndexOf(value: string, search: string): number {
  return __termText_lastIndexOf(value, search)
}

export function split(value: string, delimiter: string): string[] {
  return __termText_split(value, delimiter)
}

export function substring(
  value: string,
  startIndex: number,
  endIndex: number = 9007199254740991,
): string {
  return __termText_substring(value, startIndex, endIndex)
}

export function toLowerCase(value: string): string {
  return __termText_toLowerCase(value)
}

export function toUpperCase(value: string): string {
  return __termText_toUpperCase(value)
}

export function startsWith(value: string, prefix: string): boolean {
  return __termText_startsWith(value, prefix)
}

export function endsWith(value: string, suffix: string): boolean {
  return __termText_endsWith(value, suffix)
}

export function trim(value: string): string {
  return __termText_trim(value)
}

export function trimStart(value: string): string {
  return __termText_trimStart(value)
}

export function trimEnd(value: string): string {
  return __termText_trimEnd(value)
}

export function padLeft(value: string, length: number, fill: string): string {
  return __termText_padStart(value, length, fill)
}

export function padRight(value: string, length: number, fill: string): string {
  return __termText_padEnd(value, length, fill)
}

export function replace(value: string, search: string, replacement: string): string {
  return __termText_replace(value, search, replacement)
}

export function replaceAll(value: string, search: string, replacement: string): string {
  return __termText_replaceAll(value, search, replacement)
}

export function contains(value: string, search: string): boolean {
  return __termText_includes(value, search)
}
