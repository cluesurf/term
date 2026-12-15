import { charCodeAt, split } from "../../base/code/text"
import { listGet, listLength } from "../../base/code/list"
import { hashSet } from "../../base/code/hash"
import type { Data } from "./base"
import type { Maybe } from "../../base/code/maybe"

import { __termInt, __termIntStop, __termText_length } from "../../runtime"

const __termVariantNone = Object.freeze({ form: "none" as const })

export function getAt(value: Data, path: string): Maybe<Data> {
  let here: Data = value
  for (const part of split(path, "/")) {
    const next: Maybe<Data> = step(here, part)
    if (next.form === "none") {
      return __termVariantNone
    } else {
      const found = next.value
      here = found
    }
  }
  return { form: "some", value: here }
}

function step(here: Data, part: string): Maybe<Data> {
  if (here.form === "hash") {
    const list = here.list
    for (const entry of list) {
      if (entry.name === part) {
        return { form: "some", value: entry.base }
      }
    }
    return __termVariantNone
  } else if (here.form === "array") {
    const list = here.list
    const index: Maybe<number> = parseIndex(part)
    if (index.form === "none") {
      return __termVariantNone
    } else {
      const at = index.value
      if (at < list.length) {
        return { form: "some", value: listGet(list, at) }
      }
      return __termVariantNone
    }
  } else if (here.form === "text") {
    return __termVariantNone
  } else if (here.form === "number") {
    return __termVariantNone
  } else if (here.form === "decimal") {
    return __termVariantNone
  } else if (here.form === "flag") {
    return __termVariantNone
  } else if (here.form === "blank") {
    return __termVariantNone
  } else {
    return __termVariantNone
  }
}

function parseIndex(part: string): Maybe<number> {
  if (__termText_length(part) === 0) {
    return __termVariantNone
  }
  let out: number = 0
  let index: number = 0
  while (index < __termText_length(part)) {
    const code: number = charCodeAt(part, index)
    if (code < 48 || code > 57) {
      return __termVariantNone
    }
    const __n0 = __termInt(out * 10) + (code - 48); if (
      !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
    ) __termIntStop(__n0); out = __n0
    index = index + 1
  }
  return { form: "some", value: out }
}

export function toHash(value: Data): Map<string, Data> {
  const out: Map<string, Data> = new Map<string, Data>([])
  ;{
    const __at1 = value
    if (__at1.form === "hash") {
    const list = __at1.list
    for (const entry of list) {
      hashSet(out, entry.name, entry.base)
    }
  } else if (__at1.form === "array") {
    return out
  } else if (__at1.form === "text") {
    return out
  } else if (__at1.form === "number") {
    return out
  } else if (__at1.form === "decimal") {
    return out
  } else if (__at1.form === "flag") {
    return out
  } else if (__at1.form === "blank") {
    return out
  } else {
    return out
  }
  }
  return out
}
