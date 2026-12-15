import { checkJson } from "./json/check"
import { jsonArrayItem, jsonArraySize, jsonAsBoolean, jsonAsNumber, jsonAsText, jsonGetField, jsonGetItem, jsonIsBoolean, jsonIsObject, jsonIsText, jsonObjectKeys, jsonPushItem, jsonSetField } from "./native/node/json"
import { exceptionCode, exceptionTime } from "./exception"

import { TermException, __termRaised } from "../../runtime"

export function parse(text: string): any {
  const fast: any = null
  if (!true) {
    return fast
  }
  checkJson(text)
  return JSON.parse(text)
}

export function stringify(value: any): string {
  return JSON.stringify(value)
}

export function getField(value: any, key: string): any {
  return jsonGetField(value, key)
}

export function getItem(value: any, index: number): any {
  return jsonGetItem(value, index)
}

export function jsonKind(value: any): string {
  if ((value == null)) {
    return "null"
  }
  if (jsonIsText(value)) {
    return "text"
  }
  if (jsonIsBoolean(value)) {
    return "boolean"
  }
  if (Array.isArray(value)) {
    return "array"
  }
  if (jsonIsObject(value)) {
    return "object"
  }
  return "number"
}

export function isWrongKind(kind: string, wanted: string): boolean {
  return kind !== wanted && kind !== "null"
}

export function asNumber(value: any): number {
  const kind: string = jsonKind(value)
  if (isWrongKind(kind, "number")) {
    throw __termRaised(
      new TermException(
        {
          host: "@term/base",
          form: "mismatch",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Mismatch",
          link: { thing: "a JSON value", expected: "number", actual: kind },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/base/code/exception.tree#mismatch",
      ),
      "as-number @term/base/code/json.tree:183",
    )
  }
  return jsonAsNumber(value)
}

export function asText(value: any): string {
  if (jsonIsText(value)) {
    return jsonAsText(value)
  }
  if ((value == null)) {
    return ""
  }
  const kind: string = jsonKind(value)
  throw __termRaised(
    new TermException(
      {
        host: "@term/base",
        form: "mismatch",
        code: exceptionCode(),
        time: exceptionTime(),
        note: "Mismatch",
        link: { thing: "a JSON value", expected: "text", actual: kind },
        base: undefined as any,
        site: undefined as any,
        flow: [],
      },
      "@term/base/code/exception.tree#mismatch",
    ),
    "as-text @term/base/code/json.tree:211",
  )
}

export function asBoolean(value: any): boolean {
  if (jsonIsBoolean(value)) {
    return jsonAsBoolean(value)
  }
  if ((value == null)) {
    return false
  }
  const kind: string = jsonKind(value)
  throw __termRaised(
    new TermException(
      {
        host: "@term/base",
        form: "mismatch",
        code: exceptionCode(),
        time: exceptionTime(),
        note: "Mismatch",
        link: { thing: "a JSON value", expected: "boolean", actual: kind },
        base: undefined as any,
        site: undefined as any,
        flow: [],
      },
      "@term/base/code/exception.tree#mismatch",
    ),
    "as-boolean @term/base/code/json.tree:236",
  )
}

export function isNull(value: any): boolean {
  return (value == null)
}

export function fieldText(value: any, key: string): string {
  return asText(getField(value, key))
}

export function fieldNumber(value: any, key: string): number {
  return asNumber(getField(value, key))
}

export function fieldBoolean(value: any, key: string): boolean {
  return asBoolean(getField(value, key))
}

export function makeObject(): any {
  return ({})
}

export function setField(value: any, key: string, field: any): any {
  return jsonSetField(value, key, field)
}

export function makeArray(): any {
  return []
}

export function pushItem(value: any, item: any): any {
  return jsonPushItem(value, item)
}

export function fromText(value: string): any {
  return value
}

export function fromNumber(value: number): any {
  return value
}

export function fromBoolean(value: boolean): any {
  return value
}

export function makeNull(): any {
  return null
}

export function isArray(value: any): boolean {
  return Array.isArray(value)
}

export function isObject(value: any): boolean {
  return jsonIsObject(value)
}

export function isText(value: any): boolean {
  return jsonIsText(value)
}

export function isBoolean(value: any): boolean {
  return jsonIsBoolean(value)
}

export function arraySize(value: any): number {
  return jsonArraySize(value)
}

export function arrayItem(value: any, index: number): any {
  return jsonArrayItem(value, index)
}

export function objectKeys(value: any): string[] {
  return jsonObjectKeys(value)
}
