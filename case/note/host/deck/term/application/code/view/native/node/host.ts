import { withRenderScope } from "../../../dom/native/node/html"
import { createElement, serialize } from "../../../dom/native/node/dom"
import { answerFailure, answerNothing, pageMethods } from "../../route-answer"
import { pageShell, pageStatus, proxyTarget } from "../../../dom/native/node/page"
import { readAsset } from "./asset-file"
import { listPush } from "../../../../../base/code/list"
import { serve } from "../../../http/native/node/serve"
import { routeServer } from "../../../http/http"
import type { View } from "../../../dom/native/node/view"
import type { Request, Response, Route } from "../../../http/http"
import type { Maybe } from "../../../../../base/code/maybe"
import type { AssetFile } from "./asset-file"

import { __termCaught, __TermStop } from "../../../../../runtime"

export async function host(
  route: (a0: View, a1: Request) => Promise<Maybe<Response>>,
  port: number,
): Promise<void> {
  const renderRequest: (a0: Request, a1: Map<string, string>) => Response = async (
    request: Request,
    params: Map<string,
    string>
  ) => (await withRenderScope(async () => {
  const root: View = createElement("div")
  let answer: Maybe<Response> = answerNothing()
  try {
    answer = await route(root, request)
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    answer = answerFailure(problem)
  }
  if (answer.form === "some") {
    const given = answer.value
    return given
  } else {
    const drawn: boolean = true
  }
  const status: number = pageStatus()
  const target: string = proxyTarget()
  if (target !== "") {
    return { status: 1, body: target, headers: new Map<string, string>([]) }
  } else {
    return {
      status: status,
      body: pageShell(serialize(root)),
      headers: new Map<string,
      string>([]),
    }
  }
}))
  const serveAsset: (a0: Request, a1: Map<string, string>) => Response = (
    request: Request,
    params: Map<string,
    string>
  ) => {
  const found: AssetFile = readAsset(request.path)
  if (found.found) {
    return { status: 200, body: found.body, headers: new Map<string, string>([]) }
  } else {
    return { status: 404, body: "", headers: new Map<string, string>([]) }
  }
}
  const routes: Route[] = ([] as Route[])
  routes.push({ method: "GET", path: "/base/**", handle: serveAsset })
  for (const method of pageMethods()) {
    routes.push({ method: method, path: "/**", handle: renderRequest })
  }
  serve(routeServer(routes), port)
}
