import { answerFailure, answerNothing, isPageMethod, readRouteMethod, readRoutePath, refuseMethod } from "../deck/term/application/code/view/route-answer"
import { setStatus, setTitle } from "../deck/term/application/code/dom/native/node/page"
import { host } from "../deck/term/application/code/view/native/node/host"
import { parseRule, seedGlider } from "./grid"
import { fluxApp } from "./view"
import { attachEvent, bindAttribute, makeDynamicText, makeElement, makeText, renderEach, show, writeAttribute } from "../deck/term/application/code/view/render"
import { append, remove } from "../deck/term/application/code/dom/native/node/dom"
import { closeScope, disposeScope, makeSignal, openScope, readSignal } from "../deck/term/application/code/view/reactive"
import type { View } from "../deck/term/application/code/dom/native/node/view"
import type { Request, Response } from "../deck/term/application/code/http/http"
import type { Maybe } from "../deck/term/base/code/maybe"

const hot = typeof __seedHot !== "undefined" ? __seedHot(import.meta.url) : undefined

import { __termCaught, __TermStop } from "../deck/term/runtime"

export function home(host: View) {
  const __seed = (hot && hot.data.signals && hot.data.signals["home"]) || {}
  const __scope = openScope()
  const initial = seedGlider(24, 16)
  const rules = parseRule("B3/S23")
  const view0 = makeElement("flux-app")
  bindAttribute(view0, "initial", () => initial)
  bindAttribute(view0, "initial-rules", () => rules)
  writeAttribute(view0, "initial-preset", "glider")
  append(host, view0)
  closeScope()
  if (hot) (hot.data.instances || (hot.data.instances = [])).push({
    zone: "home",
    host: host,
    signals: {  },
    scope: __scope,
    nodes: [view0],
  })
}

export function dispatchRoute(host: View, request: Request): Maybe<Response> {
  const path: string = readRoutePath(request)
  const method: string = readRouteMethod(request)
  if (path === "/") {
    if (!isPageMethod(method)) {
      return refuseMethod("GET, HEAD")
    }
    setTitle("Flux Cellular Automata")
    home(host)
    return answerNothing()
  } else {
    setStatus(404)
  }
  return answerNothing()
}

export function route(host: View, request: Request): Maybe<Response> {
  let answer: Maybe<Response> = answerNothing()
  try {
    answer = dispatchRoute(host, request)
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    answer = answerFailure(problem)
  }
  return answer
}

export async function boot(url: string, port: number): Promise<void> {
  return await host(route, port)
}


if (hot) {
  hot.dispose((data) => {
    data.signals = {}
    data.remount = []
    for (const inst of (data.instances || [])) {
      const snapshot = {}
      for (const key in inst.signals) snapshot[key] = readSignal(inst.signals[key])
      data.signals[inst.zone] = snapshot
      disposeScope(inst.scope)
      for (const node of inst.nodes) remove(node)
      data.remount.push({ zone: inst.zone, host: inst.host })
    }
    data.instances = []
  })
  hot.accept((mod) => {
    for (const entry of (hot.data.remount || [])) mod[entry.zone](entry.host)
    hot.data.remount = []
  })
}