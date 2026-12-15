import type { Maybe } from "../../maybe"

import { __termSome } from "../../../../runtime"

export interface Header {
  name: string
  value: string
}

export interface EventStream {
  id: number
}

export interface Response {
  status: number
  headers: Header[]
  body: string
  data: Uint8Array
  stream?: EventStream
}

export function makeOk(body: string): Response {
  return {
    status: 200,
    headers: ([] as Header[]),
    body: body,
    data: Uint8Array.from(([] as number[]), function (n) { return n & 255 }),
  }
}

export function makeBytes(data: Uint8Array, status: number = 200): Response {
  return { status: status, headers: ([] as Header[]), body: "", data: data }
}

export function makeStream(stream: EventStream): Response {
  const headers: Header[] = ([] as Header[])
  headers.push({ name: "content-type", value: "text/event-stream" })
  headers.push({ name: "cache-control", value: "no-cache" })
  return {
    status: 200,
    headers: headers,
    body: "",
    stream: __termSome({ form: "some", value: stream }),
    data: Uint8Array.from(([] as number[]), function (n) { return n & 255 }),
  }
}

export function makeStatus(status: number): Response {
  return {
    status: status,
    headers: ([] as Header[]),
    body: "",
    data: Uint8Array.from(([] as number[]), function (n) { return n & 255 }),
  }
}

export function make(status: number = 200, body: string = ""): Response {
  return {
    status: status,
    headers: ([] as Header[]),
    body: body,
    data: Uint8Array.from(([] as number[]), function (n) { return n & 255 }),
  }
}

export function withHeader(response: Response, name: string, value: string): Response {
  response.headers.push({ name: name, value: value })
  return response
}

export function withContentType(response: Response, kind: string): Response {
  return withHeader(response, "content-type", kind)
}
