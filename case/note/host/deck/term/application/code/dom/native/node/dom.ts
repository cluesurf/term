import { listFilter, listFind, listPush } from "../../../../../base/code/list"
import { serializeNode } from "./html"
import type { PageElement, View } from "./view"
import type { PagePair } from "./html"
import type { Maybe } from "../../../../../base/code/maybe"

import { __termShare, __termEqual } from "../../../../../runtime"

const __termVariantNone = Object.freeze({ form: "none" as const })

export interface Listener {
  event: string
  handle: () => void
}

export function createElement(tag: string): View {
  return { handle: __termShare({
    tag: tag,
    text: "",
    value: "",
    attributes: ([] as number[]),
    styles: ([] as number[]),
    classes: ([] as number[]),
    children: ([] as number[]),
    listeners: ([] as number[]),
    parent: __termVariantNone,
  }) }
}

export function createText(value: string): View {
  return { handle: __termShare({
    tag: "",
    text: value,
    value: "",
    attributes: ([] as number[]),
    styles: ([] as number[]),
    classes: ([] as number[]),
    children: ([] as number[]),
    listeners: ([] as number[]),
    parent: __termVariantNone,
  }) }
}

export function setText(node: View, value: string): void {
  node.handle.text = value
}

export function setAttribute(node: View, name: string, value: string): void {
  const self: PageElement = node.handle
  const kept: PagePair[] = listFilter(
    self.attributes,
    (entry: PagePair) => (entry.name !== name),
  )
  self.attributes = kept
  self.attributes.push({ name: name, value: value })
}

export function getAttribute(node: View, name: string): string {
  const self: PageElement = node.handle
  const found: Maybe<PagePair> = listFind(
    self.attributes,
    (entry: PagePair) => (entry.name === name),
  )
  if (found.form === "some") {
    return found.value.value
  } else {
    return ""
  }
}

export function setStyle(node: View, property: string, value: string): void {
  node.handle.styles.push({ name: property, value: value })
}

export function focus(node: View): void {}

export function blur(node: View): void {}

export function addClass(node: View, name: string): void {
  node.handle.classes.push(name)
}

export function removeClass(node: View, name: string): void {
  const self: PageElement = node.handle
  const kept: string[] = listFilter(self.classes, (entry: string) => (entry !== name))
  self.classes = kept
}

export function setProperty(node: View, name: string, value: string): void {
  setAttribute(node, name, value)
}

export function listen(node: View, event: string, handler: () => void): void {
  node.handle.listeners.push({ event: event, handle: handler })
}

export function listenEvent(node: View, event: string, handler: (a0: any) => void): void {
  return
}

export function listenDocument(event: string, handler: (a0: any) => void): () => void {
  return () => {
  const skip: number = 0
}
}

export function listenKey(handler: (a0: string) => void): () => void {
  return () => {
  const skip: number = 0
}
}

export function anchor(
  reference: View,
  panel: View,
  placement: string,
  offset: number,
  flip: boolean,
  shift: boolean,
): () => void {
  return () => {
  const skip: number = 0
}
}

export function pageBody(): View {
  return createElement("body")
}

export function serialize(node: View): string {
  return serializeNode(node.handle)
}

export function observeSize(node: View, handler: (a0: any) => void): void {
  return
}

export function measureWidth(node: View): number {
  return 0
}

export function checkFont(family: string): boolean {
  return true
}

export function watchFont(family: string, handler: (a0: string) => void): void {
  return
}

export function watchDeadline(family: string, threshold: number, handler: () => void): void {
  return
}

export function registerFont(family: string, source: string): boolean {
  return true
}

export function append(parent: View, child: View): void {
  remove(child)
  parent.handle.children.push(child)
  child.handle.parent = { form: "some", value: parent }
}

export function remove(node: View): void {
  const self: PageElement = node.handle
  const edge: Maybe<View> = self.parent
  if (edge.form === "some") {
    const owner: PageElement = edge.value.handle
    const kept: View[] = listFilter(owner.children, (entry: View) => (entry.handle !== self))
    owner.children = kept
    self.parent = __termVariantNone
  } else {
    return
  }
}

export function replace(old: View, new_: View): void {
  remove(new_)
  const gone: PageElement = old.handle
  const edge: Maybe<View> = gone.parent
  if (edge.form === "some") {
    const owner: PageElement = edge.value.handle
    const swapped: View[] = ([] as View[])
    for (const entry of owner.children) {
      if (__termEqual(entry.handle, gone)) {
        swapped.push(new_)
      } else {
        swapped.push(entry)
      }
    }
    owner.children = swapped
    new_.handle.parent = { form: "some", value: edge.value }
    gone.parent = __termVariantNone
  } else {
    return
  }
}

export function insertBefore(node: View, reference: View): void {
  remove(node)
  const anchor: PageElement = reference.handle
  const edge: Maybe<View> = anchor.parent
  if (edge.form === "some") {
    const owner: PageElement = edge.value.handle
    const placed: View[] = ([] as View[])
    for (const entry of owner.children) {
      if (__termEqual(entry.handle, anchor)) {
        placed.push(node)
      }
      placed.push(entry)
    }
    owner.children = placed
    node.handle.parent = { form: "some", value: edge.value }
  } else {
    return
  }
}

export function clear(node: View): void {
  node.handle.children = ([] as number[])
}

export function childCount(node: View): number {
  return node.handle.children.length
}

export function getValue(node: View): string {
  return node.handle.value
}

export function setValue(node: View, value: string): void {
  node.handle.value = value
}
