import { documentShell, stashMeta, stashProxy, stashStatus, stashTitle, takeProxy, takeStatus } from "./html"

export function pagePath(): string {
  return "/"
}

export function setTitle(title: string): void {
  stashTitle(title)
}

export function setMeta(name: string, content: string): void {
  stashMeta(name, content)
}

export function setProxy(url: string): void {
  stashProxy(url)
}

export function proxyTarget(): string {
  return takeProxy()
}

export function setStatus(code: number): void {
  stashStatus(code)
}

export function pageStatus(): number {
  return takeStatus()
}

export function listenPop(handler: () => void): void {}

export function pushPath(path: string): void {
  const skip: number = 0
}

export function replacePath(path: string): void {
  const skip: number = 0
}

export function goBack(): void {
  const skip: number = 0
}

export function pageShell(body: string): string {
  return documentShell(body, "", "")
}
