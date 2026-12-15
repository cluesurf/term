import { listGet, listLength, sort } from "../list"
import { count, length as lengthIn00 } from "../bytes"
import { fromTexts } from "../ordering"
import { readNumber } from "../text/number"
import { maybeUnwrapOr } from "../maybe"
import { exchangeCancel, exchangeFault, exchangeOpen, exchangeRead, exchangeReadPart, sendRequest } from "../native/node/network/http"
import { exceptionCode, exceptionTime } from "../exception"
import type { Maybe } from "../maybe"
import type { HttpResponse } from "./response"

import { TermException, __termRaised, __termInt, __termIntStop } from "../../../runtime"

function headersOf(got: string[], from: number): Map<string, string> {
  const seen: Map<string, string> = new Map<string, string>([])
  const names: string[] = ([] as string[])
  const count: number = got.length
  let k: number = from
  while (__termInt(k + 1) < count && __termInt(k + 1) < got.length) {
    const name: string = listGet(got, k)
    const value: string = listGet(got, __termInt(k + 1))
    if (seen.has(name)) {
      const before: string = seen.get(name)!
      seen.set(name, `${before}, ${value}`)
    } else {
      seen.set(name, value)
      names.push(name)
    }
    const __n0 = k + 2; if (
      !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
    ) __termIntStop(__n0); k = __n0
  }
  const headers: Map<string, string> = new Map<string, string>([])
  for (const name of sort(names, fromTexts)) {
    headers.set(name, seen.get(name)!)
  }
  return headers
}

function digitsOf(value: string): number {
  const number: Maybe<number> = readNumber(value)
  return Math.trunc(maybeUnwrapOr(number, 0))
}

export async function request(
  method: string,
  url: string,
  body: string,
  header: Map<string,
  string>,
  timeout: number = 30000,
): Promise<HttpResponse> {
  const got: string[] = await sendRequest(method, url, body, header, timeout)
  let outcome: string = "outage"
  if (got.length > 0) {
    outcome = listGet(got, 0)
  }
  if (outcome === "timeout") {
    throw __termRaised(
      new TermException(
        {
          host: "@term/base",
          form: "timeout",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Timed out",
          link: { thing: url, waited: timeout },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/base/code/exception.tree#timeout",
      ),
      "request @term/base/code/network/http.tree:201",
    )
  }
  if (outcome !== "ok" || got.length < 3) {
    throw __termRaised(
      new TermException(
        {
          host: "@term/base",
          form: "outage",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Unavailable",
          link: { thing: url },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/base/code/exception.tree#outage",
      ),
      "request @term/base/code/network/http.tree:215",
    )
  }
  const statusText: string = listGet(got, 1)
  body = listGet(got, 2)
  const headers: Map<string, string> = headersOf(got, 3)
  return { status: digitsOf(statusText), body: body, headers: headers }
}

export async function fetch_(
  url: string,
  header: Map<string,
  string>,
  timeout: number = 30000,
): Promise<HttpResponse> {
  return await request("GET", url, "", header, timeout)
}

export async function post(
  url: string,
  body: string,
  header: Map<string,
  string>,
  timeout: number = 30000,
): Promise<HttpResponse> {
  return await request("POST", url, body, header, timeout)
}

export interface Response {
  status: number
  dock: any
}

export interface HttpExchange {
  status: number
  headers: Map<string, string>
  url: string
  timeout: number
  ticket: number
}

function isRedirectStatus(status: number): boolean {
  return status === 301
    || status === 302
    || (status === 303 || status === 307 || status === 308)
}

export async function openExchange(
  method: string,
  url: string,
  body: Uint8Array,
  header: Map<string,
  string>,
  timeout: number = 30000,
  redirect: string = "follow",
): Promise<HttpExchange> {
  if (redirect !== "follow" && (redirect !== "manual" && redirect !== "refuse")) {
    throw __termRaised(
      new TermException(
        {
          host: "@term/base",
          form: "exclusion",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not accepted",
          link: { thing: "redirect", value: redirect },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/base/code/exception.tree#exclusion",
      ),
      "open-exchange @term/base/code/network/http.tree:363",
    )
  }
  const got: string[] = await exchangeOpen(
    method,
    url,
    body,
    header,
    timeout,
    redirect === "follow",
  )
  let outcome: string = "outage"
  if (got.length > 0) {
    outcome = listGet(got, 0)
  }
  if (outcome === "timeout") {
    throw __termRaised(
      new TermException(
        {
          host: "@term/base",
          form: "timeout",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Timed out",
          link: { thing: url, waited: timeout },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/base/code/exception.tree#timeout",
      ),
      "open-exchange @term/base/code/network/http.tree:395",
    )
  }
  if (outcome !== "ok" || got.length < 3) {
    throw __termRaised(
      new TermException(
        {
          host: "@term/base",
          form: "outage",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Unavailable",
          link: { thing: url },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/base/code/exception.tree#outage",
      ),
      "open-exchange @term/base/code/network/http.tree:409",
    )
  }
  const ticketText: string = listGet(got, 1)
  const statusText: string = listGet(got, 2)
  const opened: HttpExchange = {
    status: digitsOf(statusText),
    headers: headersOf(got, 3),
    url: url,
    timeout: timeout,
    ticket: digitsOf(ticketText),
  }
  if (redirect === "refuse" && isRedirectStatus(opened.status)) {
    exchangeCancel(opened.ticket)
    throw __termRaised(
      new TermException(
        {
          host: "@term/base",
          form: "refusal",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Refused",
          link: { thing: url, reason: `redirect ${statusText}` },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/base/code/exception.tree#refusal",
      ),
      "open-exchange @term/base/code/network/http.tree:445",
    )
  }
  return opened
}

export async function readExchange(exchange: HttpExchange, limit: number): Promise<Uint8Array> {
  if (exchange.headers.has("content-length")) {
    const declared: number = digitsOf(exchange.headers.get("content-length")!)
    if (declared > limit) {
      exchangeCancel(exchange.ticket)
      throw __termRaised(
        new TermException(
          {
            host: "@term/base",
            form: "excess",
            code: exceptionCode(),
            time: exceptionTime(),
            note: "Too large",
            link: { thing: exchange.url, limit: limit, actual: declared },
            base: undefined as any,
            site: undefined as any,
            flow: [],
          },
          "@term/base/code/exception.tree#excess",
        ),
        "read-exchange @term/base/code/network/http.tree:476",
      )
    }
  }
  const got: Uint8Array = await exchangeRead(exchange.ticket, __termInt(limit + 1))
  const fault: string[] = exchangeFault(exchange.ticket)
  let kind: string = "gone"
  if (fault.length > 0) {
    kind = listGet(fault, 0)
  }
  if (kind === "gone") {
    throw __termRaised(
      new TermException(
        {
          host: "@term/base",
          form: "absence",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not found",
          link: { thing: exchange.url },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/base/code/exception.tree#absence",
      ),
      "read-exchange @term/base/code/network/http.tree:508",
    )
  }
  if (kind === "timeout") {
    throw __termRaised(
      new TermException(
        {
          host: "@term/base",
          form: "timeout",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Timed out",
          link: { thing: exchange.url, waited: exchange.timeout },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/base/code/exception.tree#timeout",
      ),
      "read-exchange @term/base/code/network/http.tree:516",
    )
  }
  if (kind !== "") {
    throw __termRaised(
      new TermException(
        {
          host: "@term/base",
          form: "outage",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Unavailable",
          link: { thing: exchange.url },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/base/code/exception.tree#outage",
      ),
      "read-exchange @term/base/code/network/http.tree:525",
    )
  }
  const size: number = lengthIn00(got)
  if (size > limit) {
    exchangeCancel(exchange.ticket)
    throw __termRaised(
      new TermException(
        {
          host: "@term/base",
          form: "excess",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Too large",
          link: { thing: exchange.url, limit: limit, actual: size },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/base/code/exception.tree#excess",
      ),
      "read-exchange @term/base/code/network/http.tree:538",
    )
  }
  return got
}

export async function readExchangePart(
  exchange: HttpExchange,
  size: number,
  timeout: number = -1,
): Promise<Uint8Array> {
  if (size < 1) {
    throw __termRaised(
      new TermException(
        {
          host: "@term/base",
          form: "exclusion",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not accepted",
          link: { thing: "size", value: `${size}` },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/base/code/exception.tree#exclusion",
      ),
      "read-exchange-part @term/base/code/network/http.tree:561",
    )
  }
  const got: Uint8Array = await exchangeReadPart(exchange.ticket, size, timeout)
  const fault: string[] = exchangeFault(exchange.ticket)
  let kind: string = "gone"
  if (fault.length > 0) {
    kind = listGet(fault, 0)
  }
  if (kind === "gone") {
    throw __termRaised(
      new TermException(
        {
          host: "@term/base",
          form: "absence",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not found",
          link: { thing: exchange.url },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/base/code/exception.tree#absence",
      ),
      "read-exchange-part @term/base/code/network/http.tree:591",
    )
  }
  if (kind === "timeout-part") {
    throw __termRaised(
      new TermException(
        {
          host: "@term/base",
          form: "timeout",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Timed out",
          link: { thing: exchange.url, waited: timeout },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/base/code/exception.tree#timeout",
      ),
      "read-exchange-part @term/base/code/network/http.tree:599",
    )
  }
  if (kind === "timeout") {
    throw __termRaised(
      new TermException(
        {
          host: "@term/base",
          form: "timeout",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Timed out",
          link: { thing: exchange.url, waited: exchange.timeout },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/base/code/exception.tree#timeout",
      ),
      "read-exchange-part @term/base/code/network/http.tree:608",
    )
  }
  if (kind !== "") {
    throw __termRaised(
      new TermException(
        {
          host: "@term/base",
          form: "outage",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Unavailable",
          link: { thing: exchange.url },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/base/code/exception.tree#outage",
      ),
      "read-exchange-part @term/base/code/network/http.tree:617",
    )
  }
  return got
}

export function cancelExchange(exchange: HttpExchange): void {
  exchangeCancel(exchange.ticket)
}
