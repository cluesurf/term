import type { Maybe } from "../../base/code/maybe"

export type Data =
  | { form: "hash"; list: DataEntry[] }
  | { form: "array"; list: Data[] }
  | { form: "text"; value: string }
  | { form: "number"; value: number }
  | { form: "decimal"; value: number }
  | { form: "flag"; value: boolean }
  | { form: "blank" }
  | { form: "graft"; name: string }

export interface DataEntry {
  name: string
  base: Data
}

export interface DataTree {
  name: string
  hold: string
  entries: DataEntry[]
  items: Data[]
}

export interface DataFile {
  root: Data
  trees: DataTree[]
}

export interface DataDefect {
  host: string
  form: string
  note: string
  code: string
  time: number
  link: DataDefectLink
  base: Maybe
  site: Maybe
  flow: any[]
}

export interface DataMismatch {
  host: string
  form: string
  note: string
  code: string
  time: number
  link: DataMismatchLink
  base: Maybe
  site: Maybe
  flow: any[]
}

export interface DataDefectLink {
  thing: string
  value?: string
  expected?: string
  rule: string
  line: number
}

export interface DataMismatchLink {
  thing: string
  expected?: string
  actual?: string
  path: string
  reason: string
}
