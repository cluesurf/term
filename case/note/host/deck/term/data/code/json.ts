import { arrayItem, arraySize, asBoolean, asNumber, asText, fromBoolean, fromNumber, fromText as fromTextIn01, getField, isArray, isBoolean, isNull, isObject, isText, makeArray, makeNull, makeObject, objectKeys, parse, pushItem, setField, stringify } from "../../base/code/json"
import { count } from "../../base/code/bytes"
import { listPush } from "../../base/code/list"
import { isKey } from "./write"
import { charCodeAt, replaceAll } from "../../base/code/text"
import type { Data, DataEntry } from "./base"

import { __termText_length } from "../../runtime"

const __termVariantBlank = Object.freeze({ form: "blank" as const })

export function toJson(value: Data, keep: boolean = false): string {
  return stringify(toDynamic(value, keep))
}

export function toDynamic(item: Data, keep: boolean = false): any {
  if (item.form === "hash") {
    const list = item.list
    let out: any = makeObject()
    for (const entry of list) {
      let key: string = entry.name
      if (!keep) {
        key = snake(entry.name)
      }
      out = setField(out, key, toDynamic(entry.base, keep))
    }
    return out
  } else if (item.form === "array") {
    const list = item.list
    let out: any = makeArray()
    for (const item of list) {
      out = pushItem(out, toDynamic(item, keep))
    }
    return out
  } else if (item.form === "text") {
    const value = item.value
    return fromTextIn01(value)
  } else if (item.form === "number") {
    const value = item.value
    return fromNumber(value)
  } else if (item.form === "decimal") {
    const value = item.value
    return fromNumber(value)
  } else if (item.form === "flag") {
    const value = item.value
    return fromBoolean(value)
  } else if (item.form === "blank") {
    return makeNull()
  } else {
    return makeNull()
  }
}

export function fromJson(input: string): Data {
  return fromDynamic(parse(input))
}

export function fromDynamic(value: any): Data {
  if (isNull(value)) {
    return __termVariantBlank
  }
  if (isArray(value)) {
    const out: Data[] = ([] as Data[])
    let index: number = 0
    const count: number = arraySize(value)
    while (index < count) {
      out.push(fromDynamic(arrayItem(value, index)))
      index = index + 1
    }
    return { form: "array", list: out }
  }
  if (isObject(value)) {
    const out: DataEntry[] = ([] as DataEntry[])
    for (const key of objectKeys(value)) {
      out.push({ name: kebab(key), base: fromDynamic(getField(value, key)) })
    }
    return { form: "hash", list: out }
  }
  if (isText(value)) {
    return { form: "text", value: asText(value) }
  }
  if (isBoolean(value)) {
    return { form: "flag", value: asBoolean(value) }
  }
  const number: number = asNumber(value)
  if (isWhole(number)) {
    return { form: "number", value: Math.trunc(number) }
  }
  return { form: "decimal", value: number }
}

function isWhole(value: number): boolean {
  return value % 1 === 0
}

export function snake(key: string): string {
  if (isKey(key)) {
    return replaceAll(key, "-", "_")
  }
  return key
}

export function kebab(key: string): string {
  if (isSnake(key)) {
    return replaceAll(key, "_", "-")
  }
  return key
}

function isSnake(key: string): boolean {
  if (__termText_length(key) === 0) {
    return false
  }
  let index: number = 0
  while (index < __termText_length(key)) {
    const code: number = charCodeAt(key, index)
    const lower: boolean = code >= 97 && code <= 122
    const digit: boolean = code >= 48 && code <= 57
    const under: boolean = code === 95
    if (index === 0 && !lower) {
      return false
    }
    if (!(lower || (digit || under))) {
      return false
    }
    index = index + 1
  }
  return true
}
