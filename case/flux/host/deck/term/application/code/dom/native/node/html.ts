import { listJoin, listPush } from "../../../../../base/code/list"
import { split, startsWith, trim } from "../../../../../base/code/text"
import type { Maybe } from "../../../../../base/code/maybe"
import type { PageElement } from "./view"

import * as __dock_nodeAsyncHooks from "node:async_hooks"
const nodeAsyncHooks: any = __dock_nodeAsyncHooks
import * as __dock_nodeFs from "node:fs"
const nodeFs: any = __dock_nodeFs
import * as __dock_nodePath from "node:path"
const nodePath: any = __dock_nodePath
import { __termCaught, __termInt, __TermStop, __termShare } from "../../../../../runtime"

const __termVariantNone = Object.freeze({ form: "none" as const })

export interface PagePair {
  name: string
  value: string
}

export interface HtmlStash {
  title: Maybe<string>
  meta: PagePair[]
  proxy: string
  status: Maybe<number>
}

export function makeStash(): HtmlStash {
  return __termShare({
    title: __termVariantNone,
    meta: ([] as PagePair[]),
    proxy: "",
    status: __termVariantNone,
  })
}

export const fallbackStash: HtmlStash = makeStash()

export const renderStorage: any = (
  (
    hooks: { AsyncLocalStorage?: new <T>() => {
      getStore(): T | undefined
      run<R>(store: T, fn: () => R): R
    } }
  ) => { const g = globalThis as Record<string, unknown>; if (!g.__term_html_tree_render_scope && hooks && typeof hooks.AsyncLocalStorage === 'function') { g.__term_html_tree_render_scope = new hooks.AsyncLocalStorage() } return g.__term_html_tree_render_scope ?? null }
)(nodeAsyncHooks)

export function currentStash(): HtmlStash {
  return (
    (
      renderStorage && typeof renderStorage.getStore === 'function'
        ? renderStorage.getStore()
        : undefined
    ) ?? fallbackStash
  )
}

export async function withRenderScope<R>(work: () => Promise<R>): Promise<R> {
  return await (
    renderStorage && typeof renderStorage.run === 'function' ? renderStorage.run(
      makeStash(),
      work,
    ) : work()
  )
}

export interface HtmlMemo {
  manifestRead: boolean
  manifest: any
  importMapRead: boolean
  importMap: string
}

export const memo: HtmlMemo = __termShare({
  manifestRead: false,
  manifest: null,
  importMapRead: false,
  importMap: "",
})

export function prettyWanted(): boolean {
  const mode: string = process.env.TERM_HTML ?? process.env.SEED_HTML ?? ''
  if (mode === "pretty") {
    return true
  }
  if (mode === "compact") {
    return false
  }
  return !(process.env.NODE_ENV === 'production')
}

export const pretty: boolean = prettyWanted()

export const development: boolean = !(process.env.NODE_ENV === 'production')

export function stashTitle(title: string): void {
  const active: HtmlStash = currentStash()
  active.title = { form: "some", value: title }
}

export function stashMeta(name: string, content: string): void {
  const active: HtmlStash = currentStash()
  const kept: PagePair[] = ([] as PagePair[])
  let found: boolean = false
  for (const entry of active.meta) {
    if (!found && entry.name === name) {
      found = true
      kept.push({ name: name, value: content })
    } else {
      kept.push(entry)
    }
  }
  if (!found) {
    kept.push({ name: name, value: content })
  }
  active.meta = kept
}

export function resetMeta(): void {
  const active: HtmlStash = currentStash()
  active.title = __termVariantNone
  active.meta = ([] as PagePair[])
}

export function stashProxy(url: string): void {
  const active: HtmlStash = currentStash()
  active.proxy = url
}

export function takeProxy(): string {
  const active: HtmlStash = currentStash()
  const url: string = active.proxy
  active.proxy = ""
  return url
}

export function stashStatus(code: number): void {
  const active: HtmlStash = currentStash()
  active.status = { form: "some", value: code }
}

export function takeStatus(): number {
  const active: HtmlStash = currentStash()
  let code: number = 200
  const status: Maybe<number> = active.status
  if (status.form === "some") {
    code = status.value
  } else {
    const skip: number = 0
  }
  active.status = __termVariantNone
  return code
}

export const voidTags: string[] = [
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]

export function isVoid(tag: string): boolean {
  for (const void_ of voidTags) {
    if (void_ === tag) {
      return true
    }
  }
  return false
}

export function openTag(element: PageElement): string {
  let classAttribute: string = ""
  if (element.classes.length > 0) {
    classAttribute = ` class="${String(listJoin(element.classes, " ") ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`
  }
  let attributes: string = ""
  for (const attribute of element.attributes) {
    attributes = `${attributes} ${attribute.name}="${String(attribute.value ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`
  }
  return `<${element.tag}${classAttribute}${attributes}>`
}

export function compactNode(element: PageElement): string {
  if (element.tag === "") {
    return String(element.text ?? '').replace(
      /&/g,
      '&amp;',
    ).replace(/</g, '&lt;').replace(/>/g, '&gt;')
  }
  const open: string = openTag(element)
  if (isVoid(element.tag)) {
    return open
  }
  const inner: string[] = ([] as string[])
  for (const child of element.children) {
    inner.push(compactNode(child.handle))
  }
  return `${open}${listJoin(inner, "")}</${element.tag}>`
}

export function prettyNode(element: PageElement, depth: number): string {
  if (element.tag === "") {
    return String(element.text ?? '').replace(
      /&/g,
      '&amp;',
    ).replace(/</g, '&lt;').replace(/>/g, '&gt;')
  }
  const pad: string = '  '.repeat(depth)
  const open: string = openTag(element)
  if (isVoid(element.tag)) {
    return `${pad}${open}`
  }
  if (element.children.length === 0) {
    return `${pad}${open}</${element.tag}>`
  }
  let inline: boolean = false
  for (const child of element.children) {
    if (child.handle.tag === "") {
      inline = true
      break
    }
  }
  if (inline) {
    const inner: string[] = ([] as string[])
    for (const child of element.children) {
      inner.push(compactNode(child.handle))
    }
    return `${pad}${open}${listJoin(inner, "")}</${element.tag}>`
  }
  const lines: string[] = ([] as string[])
  for (const child of element.children) {
    lines.push(prettyNode(child.handle, __termInt(depth + 1)))
  }
  return `${pad}${open}
${listJoin(lines, "\n")}
${pad}</${element.tag}>`
}

export function serializeNode(element: PageElement): string {
  if (pretty) {
    return prettyNode(element, 0)
  }
  return compactNode(element)
}

export function assetMap(): any {
  if (memo.manifestRead) {
    return memo.manifest
  }
  memo.manifestRead = true
  const baked: any = (globalThis as Record<string, unknown>)["__SEED_ASSET_MANIFEST__"]
  if (Boolean(baked)) {
    memo.manifest = baked
    return baked
  }
  try {
    const file: any = nodePath.join(process.cwd(), "build", "asset-manifest.json")
    memo.manifest = JSON.parse(nodeFs.readFileSync(file, "utf8"))
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    memo.manifest = null
  }
  return memo.manifest
}

export function buildVersion(): string {
  try {
    const file: any = nodePath.join(process.cwd(), "build", "__id")
    const got: any = nodeFs.readFileSync(file, "utf8")
    return trim(got)
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    return ""
  }
}

export function assetUrl(logical: string): string {
  const resolved: string = ((__bind_manifest) =>
    ((__bind_manifest && __bind_manifest[logical]) || logical)
  )(assetMap())
  const base: string = `/base/${resolved}`
  if (!(process.env.NODE_ENV === 'production')) {
    return `${base}?v=${buildVersion()}`
  }
  return base
}

export function importMapMarkup(parsed: any): string {
  if (Boolean(parsed.imports && Object.keys(parsed.imports).length)) {
    return `<script type="importmap">${JSON.stringify(parsed)}</script>`
  }
  return ""
}

export function importMapScript(): string {
  if (memo.importMapRead) {
    return memo.importMap
  }
  memo.importMapRead = true
  const baked: any = (globalThis as Record<string, unknown>)["__SEED_IMPORT_MAP__"]
  if (Boolean(baked)) {
    memo.importMap = importMapMarkup(baked)
    return memo.importMap
  }
  try {
    const file: any = nodePath.join(process.cwd(), "build", "import-map.json")
    const parsed: any = JSON.parse(nodeFs.readFileSync(file, "utf8"))
    memo.importMap = importMapMarkup(parsed)
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    memo.importMap = ""
  }
  return memo.importMap
}

export function devReloadScript(): string {
  if (development) {
    return "<script>(function(){var id;function p(){fetch(\"/base/__id\",{cache:\"no-store\"}).then(function(r){return r.text()}).then(function(t){if(id===undefined){id=t}else if(t!==id){location.reload()}}).catch(function(){})}setInterval(p,500)})()</script>"
  }
  return ""
}

export function metaTag(name: string, content: string): string {
  let attribute: string = "name"
  if (startsWith(name, "og:") || startsWith(name, "article:")) {
    attribute = "property"
  }
  return `<meta ${attribute}="${String(name ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;')}" content="${String(content ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;')}">`
}

export function documentShell(
  body: string,
  fallbackTitle: string = "",
  icon: string = "",
): string {
  const styleHref: string = assetUrl("style/look.css")
  const scriptSrc: string = assetUrl("boot.js")
  const importMap: string = importMapScript()
  const active: HtmlStash = currentStash()
  let title: string = fallbackTitle
  const pending: Maybe<string> = active.title
  if (pending.form === "some") {
    title = pending.value
  } else {
    const skip: number = 0
  }
  let iconHref: string = icon
  const tags: string[] = ([] as string[])
  for (const entry of active.meta) {
    if (entry.name === "icon") {
      iconHref = entry.value
    } else {
      tags.push(metaTag(entry.name, entry.value))
    }
  }
  resetMeta()
  let iconTag: string = ""
  if (iconHref !== "") {
    iconTag = `<link rel="icon" href="${String(iconHref ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;')}">`
  }
  let titleTag: string = ""
  if (title !== "") {
    titleTag = `<title>${String(title ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</title>`
  }
  if (!pretty) {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${iconTag}${titleTag}${listJoin(tags, "")}<link rel="stylesheet" href="${styleHref}">${importMap}<script type="module" src="${scriptSrc}"></script>${devReloadScript()}</head><body>${body}</body></html>`
  }
  const bodyLines: string[] = ([] as string[])
  const bodyParts: string[] = split(body, "\n")
  for (const line of bodyParts) {
    bodyLines.push(`    ${line}`)
  }
  const lines: string[] = ([] as string[])
  lines.push("<!doctype html>")
  lines.push("<html lang=\"en\">")
  lines.push("  <head>")
  lines.push("    <meta charset=\"utf-8\">")
  lines.push("    <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">")
  if (iconTag !== "") {
    lines.push(`    ${iconTag}`)
  }
  if (titleTag !== "") {
    lines.push(`    ${titleTag}`)
  }
  for (const tag of tags) {
    lines.push(`    ${tag}`)
  }
  lines.push(`    <link rel="stylesheet" href="${styleHref}">`)
  if (importMap !== "") {
    lines.push(`    ${importMap}`)
  }
  lines.push(`    <script type="module" src="${scriptSrc}"></script>`)
  if (development) {
    lines.push(`    ${devReloadScript()}`)
  }
  lines.push("  </head>")
  lines.push("  <body>")
  lines.push(listJoin(bodyLines, "\n"))
  lines.push("  </body>")
  lines.push("</html>")
  return listJoin(lines, "\n")
}
