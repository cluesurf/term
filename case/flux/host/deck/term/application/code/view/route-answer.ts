import { split, startsWith as startsWithIn00, substring, toUpperCase } from "../../../base/code/text"
import { listPush } from "../../../base/code/list"
import { hashSet } from "../../../base/code/hash"
import { routeParam } from "./navigation"
import { reportRaise } from "../report"
import type { Request, Response } from "../http/http"
import type { Maybe } from "../../../base/code/maybe"
import type { Exception } from "../../../base/code/exception"

const __termVariantNone = Object.freeze({ form: "none" as const })

export function pageMethods(): string[] {
  const methods: string[] = ([] as string[])
  for (const method of split("GET HEAD POST PUT PATCH DELETE", " ")) {
    methods.push(method)
  }
  return methods
}

export function makePageRequest(path: string): Request {
  return {
    method: "GET",
    path: path,
    body: "",
    headers: new Map<string,
    string>([]),
    query: new Map<string,
    string>([]),
  }
}

export function readRoutePath(request: Request): string {
  return request.path
}

export function readRouteMethod(request: Request): string {
  return toUpperCase(request.method)
}

export function isPageMethod(method: string): boolean {
  return method === "GET" || method === "HEAD"
}

export function readRouteParams(pattern: string, path: string): Map<string, string> {
  const params: Map<string, string> = new Map<string, string>([])
  for (const segment of split(pattern, "/")) {
    if (startsWithIn00(segment, ":")) {
      const name: string = substring(segment, 1, 9007199254740991)
      hashSet(params, name, routeParam(pattern, path, name))
    }
  }
  return params
}

export function answerRoute(answer: Response): Maybe<Response> {
  return { form: "some", value: answer }
}

export function answerNothing(): Maybe<Response> {
  return __termVariantNone
}

export function answerFailure(problem: Exception<any>): Maybe<Response> {
  reportRaise("route", problem)
  return {
    form: "some",
    value: { status: 500, body: "internal error", headers: new Map<string, string>([]) },
  }
}

export function refuseMethod(allow: string): Maybe<Response> {
  const headers: Map<string, string> = new Map<string, string>([])
  hashSet(headers, "allow", allow)
  return { form: "some", value: { status: 405, body: "", headers: headers } }
}
