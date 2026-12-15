import { split } from "../../../text"
import type { Locale } from "../../../environment/language"

import { __termReadPast } from "../../../../../runtime"

export function readLocale(): Locale {
  const options: any = Intl.DateTimeFormat().resolvedOptions()
  const tag: any = options.locale
  const parts: string[] = split(tag, "-")
  const language: string = parts.length > 0
    ? (0 < parts.length ? parts[0]! : __termReadPast(parts, 0))
    : ""
  const region: string = parts.length > 1
    ? (1 < parts.length ? parts[1]! : __termReadPast(parts, 1))
    : ""
  const timezone: any = options.timeZone
  return { language: language, region: region, tag: tag, timezone: timezone }
}

export function knownLocales(): string[] {
  const options: any = Intl.DateTimeFormat().resolvedOptions()
  const tag: any = options.locale
  return [tag]
}
