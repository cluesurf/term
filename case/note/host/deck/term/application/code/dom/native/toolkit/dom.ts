import { reportRaise } from "../../../report"
import type { View } from "../node/view"

declare const nativeView: any
import { __termCaught, __TermStop } from "../../../../../runtime"

export function createElement(tag: string): View {
  return { handle: nativeView.createElement(tag) }
}

export function createText(value: string): View {
  return { handle: nativeView.createText(value) }
}

export function setText(node: View, value: string): void {
  nativeView.setText(node.handle, value)
}

export function setAttribute(node: View, name: string, value: string): void {
  nativeView.setAttribute(node.handle, name, value)
}

export function getAttribute(node: View, name: string): string {
  return nativeView.getAttribute(node.handle, name)
}

export function setStyle(node: View, property: string, value: string): void {
  nativeView.setStyle(node.handle, property, value)
}

export function addClass(node: View, name: string): void {
  nativeView.addClass(node.handle, name)
}

export function removeClass(node: View, name: string): void {
  nativeView.removeClass(node.handle, name)
}

export function setProperty(node: View, name: string, value: string): void {
  nativeView.setAttribute(node.handle, name, value)
}

export function focus(node: View): void {
  nativeView.focus(node.handle)
}

export function blur(node: View): void {
  nativeView.blur(node.handle)
}

export function listen(node: View, event: string, handler: () => void): void {
  nativeView.listen(node.handle, event, () => {
  try {
    handler()
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    reportRaise(`listen ${event}`, problem)
  }
})
}

export function listenEvent(node: View, event: string, handler: (a0: any) => void): void {}

export function listenDocument(event: string, handler: (a0: any) => void): () => void {
  return () => {
  try {
    const skip: number = 0
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    reportRaise("listen-document/drop", problem)
  }
}
}

export function listenKey(handler: (a0: string) => void): () => void {
  const number: any = nativeView.listenKey((key: string) => {
  try {
    handler(key)
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    reportRaise("listen-key", problem)
  }
})
  return () => {
  try {
    nativeView.dropKey(number)
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    reportRaise("listen-key/drop", problem)
  }
}
}

export function liveNodes(): number {
  return nativeView.liveNodes()
}

export function typeKey(key: string): void {
  nativeView.typeKey(key)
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
  try {
    const skip: number = 0
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    reportRaise("anchor/drop", problem)
  }
}
}

export function pageBody(): View {
  return { handle: nativeView.pageBody() }
}

export function observeSize(node: View, handler: (a0: any) => void): void {}

export function measureWidth(node: View): number {
  return nativeView.measureWidth(node.handle)
}

export function checkFont(family: string): boolean {
  return nativeView.hasFont(family)
}

export function watchFont(family: string, handler: (a0: string) => void): void {
  let status: string = "error"
  if (nativeView.hasFont(family)) {
    status = "ready"
  }
  try {
    handler(status)
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    reportRaise("watch-font", problem)
  }
}

export function registerFont(family: string, source: string): boolean {
  return nativeView.registerFont(family, source)
}

export function watchDeadline(family: string, threshold: number, handler: () => void): void {}

export function serialize(node: View): string {
  return nativeView.serialize(node.handle)
}

export function append(parent: View, child: View): void {
  nativeView.append(parent.handle, child.handle)
}

export function hostedName(node: View): string {
  return nativeView.hostedName(node.handle)
}

export function hostedAttribute(node: View, name: string): string {
  return nativeView.hostedAttribute(node.handle, name)
}

export function performHosted(node: View, action: string): void {
  nativeView.performHosted(node.handle, action)
}

export function insertBefore(node: View, reference: View): void {
  nativeView.insertBefore(node.handle, reference.handle)
}

export function remove(node: View): void {
  nativeView.remove(node.handle)
}

export function replace(old: View, new_: View): void {
  nativeView.replace(old.handle, new_.handle)
}

export function clear(node: View): void {
  nativeView.clear(node.handle)
}

export function childCount(node: View): number {
  return nativeView.childCount(node.handle)
}

export function getValue(node: View): string {
  return nativeView.getValue(node.handle)
}

export function setValue(node: View, value: string): void {
  nativeView.setValue(node.handle, value)
}

export function openRoot(title: string, width: number, height: number): View {
  return { handle: nativeView.openRoot(title, width, height) }
}

export function afterLaunch(body: () => void): void {
  nativeView.afterLaunch(() => {
  try {
    body()
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    reportRaise("after-launch", problem)
  }
})
}

export function launch(body: () => Promise<void>): void {
  nativeView.launch(async () => {
  try {
    await body()
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    reportRaise("launch", problem)
  }
})
}

export function showWindow(): void {
  nativeView.show()
}

export function runApp(): void {
  nativeView.run()
}

export function exitApp(status: number): void {
  nativeView.exit(status)
}

export function onBack(handler: () => boolean): void {
  nativeView.onBack(() => {
  let taken: boolean = false
  try {
    taken = handler()
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    reportRaise("on-back", problem)
  }
  return taken
})
}

export function pressBack(): void {
  nativeView.pressBack()
}

export function press(node: View): void {
  nativeView.press(node.handle)
}

export function later(body: () => void): void {
  nativeView.later(() => {
  try {
    body()
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    reportRaise("later", problem)
  }
})
}

export function dismiss(node: View): void {
  nativeView.dismiss(node.handle)
}

export function typeText(node: View, text: string): void {
  nativeView.type(node.handle, text)
}

export function composingText(node: View): string {
  return nativeView.composingText(node.handle)
}

export function accessibilityOf(node: View): string {
  return nativeView.accessibilityOf(node.handle)
}

export function missingGlyphs(node: View): string {
  return nativeView.missingGlyphs(node.handle)
}

export function compose(node: View, text: string): void {
  nativeView.compose(node.handle, text)
}

export function commitComposition(node: View, text: string): void {
  nativeView.commitComposition(node.handle, text)
}

export function choose(node: View, value: string): void {
  nativeView.choose(node.handle, value)
}

export function slide(node: View, value: string): void {
  nativeView.slide(node.handle, value)
}

export function snapshot(path: string): void {
  nativeView.snapshot(path)
}

export function childAt(node: View, index: number): View {
  return { handle: nativeView.childAt(node.handle, index) }
}

export function say(line: string): void {
  nativeView.say(line)
}

export function frameOf(node: View): string {
  return nativeView.frameOf(node.handle)
}

export function safeArea(): string {
  return nativeView.safeArea()
}

export function styleOf(node: View, property: string): string {
  return nativeView.styleOf(node.handle, property)
}

export function unsupportedStyles(): string {
  return nativeView.unsupportedStyles()
}
