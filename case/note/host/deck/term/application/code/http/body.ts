import { fromRunes } from "../../../base/code/text/unicode"
import { percentDecode, utf8Decode } from "../../../base/code/url/percent"
import { indexOf, replaceAll, split, startsWith as startsWithIn00, substring, toLowerCase } from "../../../base/code/text"
import { listPush } from "../../../base/code/list"
import { fromJson, toJson } from "../../../data/code/json"
import { exceptionCode, exceptionTime } from "../../../base/code/exception"
import { hashSet } from "../../../base/code/hash"
import type { ExclusionLink } from "../../../base/code/exception"
import type { Maybe } from "../../../base/code/maybe"
import type { Data, DataEntry } from "../../../data/code/base"
import type { Request, Response } from "./http"

import { TermException, __termRaised, __termInt } from "../../../runtime"

export interface BodyExclusion {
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

export function decodeField(value: string): string {
  return fromRunes(utf8Decode(percentDecode(Array.from(
    replaceAll(value, "+", " "),
    function (rune) { return rune.codePointAt(0) ?? 0 },
  ))))
}

export function fieldName(name: string): string {
  return replaceAll(decodeField(name), "_", "-")
}

export function readForm(body: string): Data {
  const entries: DataEntry[] = ([] as DataEntry[])
  for (const pair of split(body, "&")) {
    if (pair === "") {
      continue
    }
    const at: number = indexOf(pair, "=", 0)
    let name: string = pair
    let value: string = ""
    if (at >= 0) {
      name = substring(pair, 0, at)
      value = substring(pair, __termInt(at + 1), 9007199254740991)
    }
    entries.push({ name: fieldName(name), base: { form: "text", value: decodeField(value) } })
  }
  return { form: "hash", list: entries }
}

export function readJson(body: string): Data {
  return fromJson(body)
}

export function readBody(request: Request): Data {
  let kind: string = ""
  if (request.headers.has("content-type")) {
    kind = toLowerCase(request.headers.get("content-type")!)
  }
  if (startsWithIn00(kind, "application/x-www-form-urlencoded")) {
    return readForm(request.body)
  }
  if (startsWithIn00(kind, "application/json")) {
    return readJson(request.body)
  }
  throw __termRaised(
    new TermException(
      {
        host: "@term/application",
        form: "body-exclusion",
        code: exceptionCode(),
        time: exceptionTime(),
        note: "Body type not accepted",
        link: { thing: "body", value: kind },
        base: undefined as any,
        site: undefined as any,
        flow: [],
      },
      "@term/application/code/http/body.tree#body-exclusion",
    ),
    "read-body @term/application/code/http/body.tree:177",
  )
}

export function redirect(path: string): Response {
  const headers: Map<string, string> = new Map<string, string>([])
  hashSet(headers, "location", path)
  return { status: 303, body: "", headers: headers }
}

export function answerJson(value: Data, status: number): Response {
  const headers: Map<string, string> = new Map<string, string>([])
  hashSet(headers, "content-type", "application/json; charset=utf-8")
  return { status: status, body: toJson(value, false), headers: headers }
}
