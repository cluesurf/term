import { closeScope, disposeScope, makeEffect, onCleanup, openScope, readSignal, writeSignal } from "./reactive"
import { append, createElement, createText, insertBefore, listen, remove, replace as replaceIn00, setAttribute, setText } from "../dom/native/node/dom"
import { reportRaise } from "../report"
import { listGet, listPush } from "../../../base/code/list"
import type { Owner, Signal } from "./reactive"
import type { View } from "../dom/native/node/view"

import {
  __termCaught,
  __termInt,
  __TermStop,
  __termIntStop,
  __termShare,
} from "../../../runtime"

export interface BranchSlot {
  scope: Owner
}

export interface BranchList {
  scopes: Owner[]
}

export function makeIdleOwner(): Owner {
  return __termShare({ effects: ([] as Effect[]), cleanups: ([] as () => void[]) })
}

export function makeEmptyOwners(): Owner[] {
  return ([] as Owner[])
}

export function makeBranchSlot(): BranchSlot {
  const slot: BranchSlot = __termShare({ scope: makeIdleOwner() })
  onCleanup(() => {
  disposeScope(slot.scope)
})
  return slot
}

export function makeBranchList(): BranchList {
  const held: BranchList = __termShare({ scopes: makeEmptyOwners() })
  onCleanup(() => {
  for (const scope of held.scopes) {
    disposeScope(scope)
  }
})
  return held
}

export function buildOwned(build: () => View, into: BranchSlot): View {
  const scope: Owner = openScope()
  let node: View = createText("")
  let built: boolean = false
  try {
    node = build()
    built = true
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    reportRaise("build-owned/build", problem)
  }
  closeScope()
  if (built) {
    into.scope = scope
  } else {
    disposeScope(scope)
    into.scope = makeIdleOwner()
  }
  return node
}

export function makeEmptyView(): View {
  return createText("")
}

export function rebuild(slot: BranchSlot, build: () => View): View {
  disposeScope(slot.scope)
  return buildOwned(build, slot)
}

export function makeElement(tag: string): View {
  return createElement(tag)
}

export function makeText(value: string): View {
  return createText(value)
}

export function writeAttribute(node: View, name: string, value: string): void {
  setAttribute(node, name, value)
}

export function attachEvent(node: View, name: string, handler: () => void): void {
  listen(node, name, handler)
}

export function bindAttribute(node: View, name: string, source: () => string): void {
  makeEffect(() => {
  let shown: string = ""
  try {
    shown = source()
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    reportRaise("bind-attribute/source", problem)
  }
  setAttribute(node, name, shown)
})
}

export function makeDynamicText(source: () => string): View {
  const host: View = createText("")
  makeEffect(() => {
  let shown: string = ""
  try {
    shown = source()
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    reportRaise("make-dynamic-text/source", problem)
  }
  setText(host, shown)
})
  return host
}

export function show(
  host: View,
  when: () => boolean,
  then: () => View,
  other: () => View,
): void {
  let current: View = createText("")
  append(host, current)
  const slot: BranchSlot = makeBranchSlot()
  makeEffect(() => {
  let holds: boolean = false
  let known: boolean = false
  try {
    holds = when()
    known = true
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    reportRaise("show/when", problem)
  }
  const next: View = holds ? rebuild(slot, then) : known ? rebuild(slot, other) : rebuild(
    slot,
    makeEmptyView,
  )
  replaceIn00(current, next)
  current = next
})
}

export function listIntegers(base: number, head: number): number[] {
  const out: number[] = ([] as number[])
  let step: number = base
  while (step < head) {
    out.push(step)
    step = step + 1
  }
  return out
}

export function makeEmptyViews(): View[] {
  return ([] as View[])
}

export function makeEmptyTexts(): string[] {
  return ([] as string[])
}

export function renderEach<T>(host: View, items: () => T[], build: (a0: T) => View): void {
  let mounted: View[] = ([] as View[])
  const marker: View = createText("")
  append(host, marker)
  const held: BranchList = makeBranchList()
  makeEffect(() => {
  for (const old of mounted) {
    remove(old)
  }
  for (const oldScope of held.scopes) {
    disposeScope(oldScope)
  }
  const fresh: View[] = makeEmptyViews()
  const owned: Owner[] = makeEmptyOwners()
  let current: T[] = ([] as T[])
  try {
    current = items()
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    reportRaise("render-each/items", problem)
  }
  for (const item of current) {
    const scope: Owner = openScope()
    let built: boolean = false
    try {
      fresh.push(build(item))
      built = true
    } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
      reportRaise("render-each/build", problem)
    }
    closeScope()
    if (built) {
      owned.push(scope)
    } else {
      disposeScope(scope)
    }
  }
  for (const node of fresh) {
    insertBefore(node, marker)
  }
  mounted = fresh
  held.scopes = owned
})
}

export function renderEachKeyed<T>(
  host: View,
  items: () => T[],
  key: (a0: T) => string,
  build: (a0: T) => View,
): void {
  let keys: string[] = ([] as string[])
  let nodes: View[] = ([] as View[])
  const marker: View = createText("")
  append(host, marker)
  const held: BranchList = makeBranchList()
  makeEffect(() => {
  let current: T[] = ([] as T[])
  try {
    current = items()
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    reportRaise("render-each-keyed/items", problem)
  }
  const nextKeys: string[] = makeEmptyTexts()
  const nextNodes: View[] = makeEmptyViews()
  const nextScopes: Owner[] = makeEmptyOwners()
  for (const item of current) {
    let k: string = ""
    let keyed: boolean = false
    try {
      k = key(item)
      keyed = true
    } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
      reportRaise("render-each-keyed/key", problem)
    }
    if (keyed) {
      let found: number = 0
      let i: number = 0
      for (const oldKey of keys) {
        if (oldKey === k) {
          const __n0 = i + 1; if (
            !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
          ) __termIntStop(__n0); found = __n0
        }
        const __n1 = i + 1; if (
          !(__n1 <= 9007199254740991 && __n1 >= -9007199254740991)
        ) __termIntStop(__n1); i = __n1
      }
      if (found > 0) {
        nextKeys.push(k)
        nextNodes.push(listGet(nodes, __termInt(found - 1)))
        nextScopes.push(listGet(held.scopes, __termInt(found - 1)))
      } else {
        const scope: Owner = openScope()
        let built: boolean = false
        try {
          nextNodes.push(build(item))
          built = true
        } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
          reportRaise("render-each-keyed/build", problem)
        }
        closeScope()
        if (built) {
          nextKeys.push(k)
          nextScopes.push(scope)
        } else {
          disposeScope(scope)
        }
      }
    }
  }
  let j: number = 0
  for (const oldKey of keys) {
    let still: number = 0
    for (const nk of nextKeys) {
      if (nk === oldKey) {
        const __n2 = still + 1; if (
          !(__n2 <= 9007199254740991 && __n2 >= -9007199254740991)
        ) __termIntStop(__n2); still = __n2
      }
    }
    if (still === 0) {
      remove(listGet(nodes, j))
      disposeScope(listGet(held.scopes, j))
    }
    const __n3 = j + 1; if (
      !(__n3 <= 9007199254740991 && __n3 >= -9007199254740991)
    ) __termIntStop(__n3); j = __n3
  }
  for (const node of nextNodes) {
    insertBefore(node, marker)
  }
  keys = nextKeys
  nodes = nextNodes
  held.scopes = nextScopes
})
}

export function renderDynamicView(host: View, source: () => View): void {
  let current: View = createText("")
  append(host, current)
  const slot: BranchSlot = makeBranchSlot()
  makeEffect(() => {
  const next: View = rebuild(slot, source)
  replaceIn00(current, next)
  current = next
})
}

export function renderGate(
  host: View,
  status: () => string,
  pending: () => View,
  failed: () => View,
  ready: () => View,
): void {
  let current: View = createText("")
  append(host, current)
  const slot: BranchSlot = makeBranchSlot()
  makeEffect(() => {
  let state: string = "error"
  try {
    state = status()
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    reportRaise("render-gate/status", problem)
  }
  const next: View = state === "pending"
    ? rebuild(slot, pending)
    : state === "error"
    ? rebuild(slot, failed)
    : rebuild(slot, ready)
  replaceIn00(current, next)
  current = next
})
}

export interface RaiseBoard {
  note: Signal<string>
}

export const raised: RaiseBoard = __termShare({ note: __termShare({
  value: "",
  observers: ([] as Effect[]),
}) })

export function keepRaise(note: string): void {
  writeSignal(raised.note, note)
}

export function lastRaise(): string {
  return readSignal(raised.note)
}

export function mount(host: View, build: () => View): void {
  append(host, build())
}

export function mountPortal(target: View, build: () => View): View {
  const marker: View = createText("")
  const content: View = build()
  append(target, content)
  onCleanup(() => {
  remove(content)
})
  return marker
}
