import { contains as containsIn00, endsWith as endsWithIn00, replaceAll, startsWith as startsWithIn00, toLowerCase, toUpperCase, trim as trimIn00 } from "../text"
import { stringConcat, stringRepeat, stringSlice, stringToText } from "../native/node/text/string"

export function toUpper(input: string): string {
  return toUpperCase(input)
}

export function toLower(input: string): string {
  return toLowerCase(input)
}

export function trim(input: string): string {
  return trimIn00(input)
}

export function repeat(input: string, count: number): string {
  return stringRepeat(input, count)
}

export function contains(input: string, part: string): boolean {
  return containsIn00(input, part)
}

export function startsWith(input: string, prefix: string): boolean {
  return startsWithIn00(input, prefix)
}

export function endsWith(input: string, suffix: string): boolean {
  return endsWithIn00(input, suffix)
}

export function replace(input: string, from: string, to: string): string {
  return replaceAll(input, from, to)
}

export function slice(input: string, start: number, end: number): string {
  return stringSlice(input, start, end)
}

export function concat(input: string, other: string): string {
  return stringConcat(input, other)
}

export function toText(value: any): string {
  return stringToText(value)
}
