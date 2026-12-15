import { replace as replaceIn01, startsWith as startsWithIn01 } from "../../../base/code/text/string"
import { listDropFirst, listGet, listJoin, listLength, listPush } from "../../../base/code/list"
import { split } from "../../../base/code/text"
import { hashGet, hashSet } from "../../../base/code/hash"
import { maybeUnwrapOr } from "../../../base/code/maybe"
import type { Maybe } from "../../../base/code/maybe"

import { __termCaught, __termInt, __TermStop, __termIntStop } from "../../../runtime"

const __termVariantNone = Object.freeze({ form: "none" as const })

export interface Request {
  method: string
  path: string
  body: string
  headers: Map<string, string>
  query: Map<string, string>
}

export interface Response {
  status: number
  body: string
  headers: Map<string, string>
}

export interface Route {
  method: string
  path: string
  handle: (a0: Request, a1: Map<string, string>) => Response
}

export interface ParamSpec {
  index: number
  name: string
  rest: boolean
}

export interface HandlerData {
  handle: (a0: Request, a1: Map<string, string>) => Response
  params: ParamSpec[]
}

export interface Node {
  static: Map<string, Node>
  param: Node[]
  paramName: string
  wildcard: Node[]
  wildcardName: string
  handlers: Map<string, HandlerData>
}

export interface Server {
  root: Node
}

export function emptyNode(): Node {
  return {
    static: new Map<string,
    Node>([]),
    param: ([] as Node[]),
    paramName: "",
    wildcard: ([] as Node[]),
    wildcardName: "",
    handlers: new Map<string,
    HandlerData>([]),
  }
}

export function isWildcard(segment: string): boolean {
  return startsWithIn01(segment, "*")
}

export function paramNameOf(segment: string): string {
  const bare: string = replaceIn01(replaceIn01(segment, ":", ""), "*", "")
  if (bare === "") {
    return "rest"
  } else {
    return bare
  }
}

export function childOrEmpty(slot: Node[]): Node {
  if (slot.length > 0) {
    return listGet(slot, 0)
  }
  return emptyNode()
}

export function oneChild(child: Node): Node[] {
  const slot: Node[] = ([] as Node[])
  slot.push(child)
  return slot
}

export function addRoute(
  root: Node,
  method: string,
  path: string,
  handle: (a0: Request, a1: Map<string, string>) => Response,
): Node {
  const specs: ParamSpec[] = ([] as ParamSpec[])
  return insertRoute({ ...root }, split(path, "/"), 0, method, handle, specs)
}

export function insertRoute(
  node: Node,
  segments: string[],
  index: number,
  method: string,
  handle: (a0: Request, a1: Map<string, string>) => Response,
  specs: ParamSpec[],
): Node {
  if (index >= segments.length) {
    hashSet(node.handlers, method, { handle: handle, params: specs })
    return node
  }
  const segment: string = listGet(segments, index)
  if (isWildcard(segment)) {
    specs.push({ index: index, name: paramNameOf(segment), rest: true })
    const child: Node = insertRoute(
      { ...childOrEmpty(node.wildcard) },
      segments,
      segments.length,
      method,
      handle,
      specs,
    )
    node.wildcard = oneChild(child)
    node.wildcardName = paramNameOf(segment)
    return node
  }
  if (startsWithIn01(segment, ":")) {
    specs.push({ index: index, name: paramNameOf(segment), rest: false })
    const child: Node = insertRoute(
      { ...childOrEmpty(node.param) },
      segments,
      __termInt(index + 1),
      method,
      handle,
      specs,
    )
    node.param = oneChild(child)
    node.paramName = paramNameOf(segment)
    return node
  }
  const existing: Maybe<Node> = hashGet(node.static, segment)
  const child: Node = insertRoute(
    { ...maybeUnwrapOr(existing, emptyNode()) },
    segments,
    __termInt(index + 1),
    method,
    handle,
    specs,
  )
  hashSet(node.static, segment, child)
  return node
}

export function routeServer(routes: Route[]): Server {
  let root: Node = emptyNode()
  for (const r of routes) {
    root = addRoute({ ...root }, r.method, r.path, r.handle)
  }
  return { root: root }
}

export function findNode(
  node: Node,
  method: string,
  segments: string[],
  index: number,
): Maybe<HandlerData> {
  if (index >= segments.length) {
    return hashGet(node.handlers, method)
  } else {
    const segment: string = listGet(segments, index)
    const __n0 = index + 1; if (
      !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
    ) __termIntStop(__n0); const next: number = __n0
    const staticChild: Maybe<Node> = hashGet(node.static, segment)
    if (staticChild.form === "some") {
      const via: Maybe<HandlerData> = findNode(staticChild.value, method, segments, next)
      if (via.form === "some") {
        return via
      } else {
        0
      }
    } else {
      0
    }
    if (node.param.length > 0) {
      const via: Maybe<HandlerData> = findNode(listGet(node.param, 0), method, segments, next)
      if (via.form === "some") {
        return via
      } else {
        0
      }
    }
    if (node.wildcard.length > 0) {
      const wildNode: Node = listGet(node.wildcard, 0)
      return hashGet(wildNode.handlers, method)
    }
    return __termVariantNone
  }
}

export function bindParams(
  specs: ParamSpec[],
  segments: string[],
  into: Map<string,
  string>,
): Map<string, string> {
  for (const spec of specs) {
    if (spec.rest) {
      hashSet(into, spec.name, listJoin(listDropFirst(segments, spec.index), "/"))
    } else {
      hashSet(into, spec.name, listGet(segments, spec.index))
    }
  }
  return into
}

export function handleRequest(server: Server, request: Request): Response {
  const segments: string[] = split(request.path, "/")
  const found: Maybe<HandlerData> = findNode(server.root, request.method, segments, 0)
  if (found.form === "some") {
    const params: Map<string, string> = bindParams(
      found.value.params,
      segments,
      new Map<string,
      string>([]),
    )
    let answered: Response = {
      status: 500,
      body: "internal error",
      headers: new Map<string,
      string>([]),
    }
    try {
      answered = found.value.handle(request, params)
    } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
      const skip: number = 0
    }
    return answered
  } else {
    return { status: 404, body: "not found", headers: new Map<string, string>([]) }
  }
}
