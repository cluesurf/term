import { knownLocales, readLocale } from "./native/node/environment/language"
import type { Locale } from "./environment/language"

export function directory(): string {
  return process.cwd()
}

export function changeDirectory(path: string): void {
  process.chdir(path)
}

export function variable(name: string): string {
  return (process.env[name] ?? '')
}

export function hasVariable(name: string): boolean {
  return (process.env[name] !== undefined)
}

export function setVariable(name: string, value: string): void {
  void (process.env[name] = value)
}

export function removeVariable(name: string): void {
  void delete process.env[name]
}

export function variables(): Map<string, string> {
  return new Map(
    Object.entries(process.env).filter((entry): entry is [
      string,
      string,
    ] => entry[1] !== undefined)
  )
}

export function locale(): Locale {
  return readLocale()
}

export function locales(): string[] {
  return knownLocales()
}
