import type { Maybe } from "./maybe"

import {
  __termText_cursorCharAt,
  __termText_indexOf,
  __termText_replaceAll,
} from "../../runtime"

export interface Exception<P = any> {
  host: string
  form: string
  note: string
  code: string
  time: number
  link: P
  base: Maybe
  site: Maybe
  flow: any[]
}

export function exceptionCode(): string {
  const __cursorHex: number[] = [0, 0]
  const __cursorToneAlpha: number[] = [0, 0]
  const raw: string = crypto.randomUUID()
  const hex: string = __termText_replaceAll(raw, "-", "")
  const hexAlpha: string = "0123456789abcdef"
  const toneAlpha: string = "mndbtkhsfvzxcwlr"
  let out: string = ""
  let i: number = 0
  while (i < 32) {
    if (i > 0) {
      if (i % 8 === 0) {
        out = `${out}-`
      }
    }
    const ch: string = __termText_cursorCharAt(hex, i, __cursorHex)
    const idx: number = __termText_indexOf(hexAlpha, ch)
    const letter: string = __termText_cursorCharAt(toneAlpha, idx, __cursorToneAlpha)
    out = `${out}${letter}`
    i = i + 1
  }
  return out
}

export function exceptionTime(): number {
  return Date.now()
}

export interface Defect {
  host: string
  form: string
  note: string
  code: string
  time: number
  link: DefectLink
  base: Maybe
  site: Maybe
  flow: any[]
}

export interface Omission {
  host: string
  form: string
  note: string
  code: string
  time: number
  link: OmissionLink
  base: Maybe
  site: Maybe
  flow: any[]
}

export interface Excess {
  host: string
  form: string
  note: string
  code: string
  time: number
  link: ExcessLink
  base: Maybe
  site: Maybe
  flow: any[]
}

export interface Shortage {
  host: string
  form: string
  note: string
  code: string
  time: number
  link: ShortageLink
  base: Maybe
  site: Maybe
  flow: any[]
}

export interface Mismatch {
  host: string
  form: string
  note: string
  code: string
  time: number
  link: MismatchLink
  base: Maybe
  site: Maybe
  flow: any[]
}

export interface Exclusion {
  host: string
  form: string
  note: string
  code: string
  time: number
  link: ExclusionLink
  base: Maybe
  site: Maybe
  flow: any[]
}

export interface Absence {
  host: string
  form: string
  note: string
  code: string
  time: number
  link: AbsenceLink
  base: Maybe
  site: Maybe
  flow: any[]
}

export interface Conflict {
  host: string
  form: string
  note: string
  code: string
  time: number
  link: ConflictLink
  base: Maybe
  site: Maybe
  flow: any[]
}

export interface Refusal {
  host: string
  form: string
  note: string
  code: string
  time: number
  link: RefusalLink
  base: Maybe
  site: Maybe
  flow: any[]
}

export interface Anonymity {
  host: string
  form: string
  note: string
  code: string
  time: number
  link: AnonymityLink
  base: Maybe
  site: Maybe
  flow: any[]
}

export interface Denial {
  host: string
  form: string
  note: string
  code: string
  time: number
  link: DenialLink
  base: Maybe
  site: Maybe
  flow: any[]
}

export interface Overload {
  host: string
  form: string
  note: string
  code: string
  time: number
  link: OverloadLink
  base: Maybe
  site: Maybe
  flow: any[]
}

export interface Outage {
  host: string
  form: string
  note: string
  code: string
  time: number
  link: OutageLink
  base: Maybe
  site: Maybe
  flow: any[]
}

export interface Timeout {
  host: string
  form: string
  note: string
  code: string
  time: number
  link: TimeoutLink
  base: Maybe
  site: Maybe
  flow: any[]
}

export interface Overage {
  host: string
  form: string
  note: string
  code: string
  time: number
  link: OverageLink
  base: Maybe
  site: Maybe
  flow: any[]
}

export interface Failure {
  host: string
  form: string
  note: string
  code: string
  time: number
  link: FailureLink
  base: Maybe
  site: Maybe
  flow: any[]
}

export interface Bundle {
  host: string
  form: string
  note: string
  code: string
  time: number
  link: BundleLink
  base: Maybe
  site: Maybe
  flow: any[]
}

export interface DefectLink {
  thing: string
  value?: string
  expected?: string
}

export interface OmissionLink {
  thing: string
}

export interface ExcessLink {
  thing: string
  limit?: number
  actual?: number
}

export interface ShortageLink {
  thing: string
  limit?: number
  actual?: number
}

export interface MismatchLink {
  thing: string
  expected?: string
  actual?: string
}

export interface ExclusionLink {
  thing: string
  value?: string
  accepted?: string[]
}

export interface AbsenceLink {
  thing: string
}

export interface ConflictLink {
  thing: string
  current?: string
}

export interface RefusalLink {
  thing: string
  reason?: string
}

export interface AnonymityLink {
  thing?: string
}

export interface DenialLink {
  thing?: string
}

export interface OverloadLink {
  thing?: string
  retryAfter?: number
}

export interface OutageLink {
  thing: string
  retryAfter?: number
}

export interface TimeoutLink {
  thing: string
  waited?: number
}

export interface OverageLink {
  thing: string
  limit?: number
  retryAfter?: number
}

export interface FailureLink {
  thing: string
}

export interface BundleLink {
  thing?: string
  list: Exception[]
}
