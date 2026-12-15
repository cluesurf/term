export class TermException extends Error {
  host!: string
  form!: string
  note!: string
  code!: string
  time!: number
  link!: unknown
  base?: unknown
  // the raised form's identity, its declaring file's portable name and its written name, never enumerated, so no
  // printer or json face sees it: what a fork case's arm compares beside form ("" for a raise of no declared form)
  declare kind: string
  // the whole record a raise builds (host, form, code, time, note, link, base, site, flow), every field copied onto
  // the exception; typed as that record so code checked with tsc takes the fields a raise passes (TS2353 otherwise)
  constructor(base: { note: string; form: string; [field: string]: unknown }, kind?: string) {
    super(base.note)
    Object.assign(this, base)
    Object.defineProperty(
      this,
      "kind",
      { value: kind ?? "", enumerable: false, writable: true, configurable: true },
    )
    this.name = "TermException"
    // the Term frames the raise passes, innermost first, which the raise and every call it leaves through append
    // (term/hive decision 001). Never the platform stack: `capture-trace` gives that, on request
    if (
      !Array.isArray((this as { flow?: unknown }).flow)
    ) (this as { flow?: unknown }).flow = []
    // the hive hears every raise, once wakeHive has hooked it in
    const hive = (globalThis as { __termRaise?: (e: unknown) => void }).__termRaise
    if (hive) hive(this)
  }
}
export function __termFrame(raised: unknown, site: string): void {
  if (site === "") return
  const sites = typeof raised === "object" && raised !== null ? Reflect.get(
    raised,
    Symbol.for("term.caught.sites"),
  ) : undefined
  if (Array.isArray(sites)) {
    for (
      const frame of site.split(String.fromCharCode(10))
    ) if (sites.length < 64) sites.push(frame)
    return
  }
  const flow = (raised as { flow?: unknown } | null)?.flow
  if (site === "" || !Array.isArray(flow)) return
  if (site.indexOf(String.fromCharCode(10)) < 0) {
    if (flow.length < 64) flow.push(site)
    return
  }
  for (
    const frame of site.split(String.fromCharCode(10))
  ) if (flow.length < 64) flow.push(frame)
}
export function __termRaised<T>(raised: T, site: string, _cleared?: string): T {
  __termFrame(raised, site)
  return raised
}
export function __termTop<T>(site: string, call: () => T): T {
  try { return call() } catch (raised) { __termFrame(raised, site); throw raised }
}
export function __termCaught(raised: unknown): unknown {
  if (raised instanceof TermException) return raised
  const mark = Symbol.for("term.caught")
  const held = (typeof raised === "object" && raised !== null) || typeof raised === "function"
  if (held) {
    const seen = raised as object
    if (Reflect.get(seen, mark) === true) return raised
    if (
      typeof Object.getOwnPropertyDescriptor(seen, "form")?.value === "string"
        && typeof Object.getOwnPropertyDescriptor(seen, "note")?.value === "string"
    ) return raised
  }
  const box = held ? (raised as object) : undefined
  const kinds = [TypeError, ReferenceError, RangeError, SyntaxError, EvalError, URIError]
  const form = box !== undefined
    && Reflect.get(box, "expected") !== true
    && kinds.some(kind => raised instanceof kind)
    ? "defect"
    : "failure"
  const message = box !== undefined ? Reflect.get(box, "message") : undefined
  let note = ""
  try { note = typeof message === "string" ? message : String(raised) } catch { note = Object.prototype.toString.call(raised) }
  const frames = (): string[] => {
    const found: string[] = []
    const stack = box !== undefined ? Reflect.get(box, "stack") : undefined
    if (typeof stack === "string") for (
      const line of stack.split(String.fromCharCode(10))
    ) if (line.startsWith("    at ") && found.length < 64) found.push(line.slice(7))
    return found
  }
  if (
    box !== undefined
      && Object.isExtensible(box)
      && !("form" in box)
      && !("note" in box)
      && !("flow" in box)
  ) {
    try {
      // flow is a real list once read: the stack's frames, then the frames the raise gained since (__termFrame)
      const sitesKey = Symbol.for("term.caught.sites")
      const sites: string[] = []
      const settle = (flow: unknown): void => {
        Object.defineProperty(
          box,
          "flow",
          { value: flow, writable: true, configurable: true, enumerable: false },
        )
        Object.defineProperty(
          box,
          sitesKey,
          { value: undefined, writable: true, configurable: true, enumerable: false },
        )
      }
      Object.defineProperty(
        box,
        "form",
        { value: form, writable: true, configurable: true, enumerable: false },
      )
      Object.defineProperty(
        box,
        "note",
        { value: note, writable: true, configurable: true, enumerable: false },
      )
      Object.defineProperty(
        box,
        sitesKey,
        { value: sites, writable: true, configurable: true, enumerable: false },
      )
      Object.defineProperty(
        box,
        "flow",
        { get: (): string[] => {
          const flow = frames()
          for (const site of sites) if (flow.length < 64) flow.push(site)
          settle(flow)
          return flow
        }, set: (flow: unknown): void => settle(flow), configurable: true, enumerable: false },
      )
      Object.defineProperty(
        box,
        mark,
        { value: true, writable: false, configurable: true, enumerable: false },
      )
      return raised
    } catch {
      // an exotic object (a proxy) that refused a property: wrapped below
    }
  }
  const code = box !== undefined && typeof Reflect.get(box, "code") === "string"
    ? String(Reflect.get(box, "code"))
    : ""
  const wrapped = Object.create(TermException.prototype) as TermException
  Object.assign(
    wrapped,
    {
      host: "",
      form,
      note,
      code,
      time: Date.now(),
      link: {},
      base: raised,
      flow: frames(),
      name: "TermException",
    },
  )
  Object.defineProperty(
    wrapped,
    "message",
    { value: note, writable: true, configurable: true, enumerable: false },
  )
  Object.defineProperty(
    wrapped,
    mark,
    { value: true, writable: false, configurable: true, enumerable: false },
  )
  return wrapped
}
export function __termUnhandled(raised: unknown): void {
  const e = raised as { name?: unknown; form?: unknown; note?: unknown; flow?: unknown } | null
  const host = (
    globalThis as { process?: {
      stderr: { write(text: string): unknown }
      exit(code: number): never
    } }
  ).process
  if (!host || !e || e.name !== "TermException") return
  let text = String(e.form) + ": " + String(e.note) + String.fromCharCode(10)
  for (
    const frame of Array.isArray(e.flow) ? e.flow : []
  ) text += "  at " + String(frame) + String.fromCharCode(10)
  host.stderr.write(text)
  host.exit(1)
}

export function __termInt(x: number): number {
  if (!(x <= 9007199254740991 && x >= -9007199254740991)) __termIntStop(x)
  return x
}
export class __TermStop extends Error {
  constructor(note: string) {
    super(note)
    this.name = "__TermStop"
  }
}
export function __termIntStop(x: number): never {
  if (typeof x === "number" && Number.isFinite(x)) throw new __TermStop(
    x > 0
      ? "excess: a number past 9007199254740991"
      : "shortage: a number past -9007199254740991"
  )
  const base = typeof x !== "number"
    ? {
      host: "@term/base",
      form: "mismatch",
      note: "Mismatch",
      code: "",
      time: Date.now(),
      link: {
        thing: "an arithmetic operand",
        expected: "number",
        actual: typeof x === "string" ? "text" : typeof x,
      },
    }
    : !Number.isFinite(x)
    ? {
      host: "@term/base",
      form: "defect",
      note: "Invalid",
      code: "",
      time: Date.now(),
      link: { thing: "a division or remainder by zero" },
    }
    : {
      host: "@term/base",
      form: x > 0 ? "excess" : "shortage",
      note: x > 0 ? "Too large" : "Too small",
      code: "",
      time: Date.now(),
      link: { thing: "number", limit: x > 0 ? 9007199254740991 : -9007199254740991, actual: x },
    }
  throw new TermException(base)
}

export function __termStop(thing: string): never {
  const base = {
    host: "@term/base",
    form: "defect",
    note: "Invalid",
    code: "",
    time: Date.now(),
    link: { thing },
  }
  throw new TermException(base)
}
export function __termAt<T>(a: T[], i: number): T {
  if (!(i >= 0 && i < a.length)) __termStop("a list read at " + i + " of " + a.length)
  return a[i]!
}
export function __termReadPast(a: unknown[], i: number): never {
  return __termStop("a list read at " + i + " of " + a.length)
}
export function __termWritePast(a: unknown[], i: number): never {
  return __termStop("a list write at " + i + " of " + a.length)
}
export function __termPut<T>(a: T[], i: number, v: T): T {
  if (!(i >= 0 && i < a.length)) __termStop("a list write at " + i + " of " + a.length)
  return (a[i] = v)
}
export function __termPop<T>(a: T[]): T {
  if (a.length === 0) __termStop("a pop of an empty list")
  return a.pop()!
}
export function __termShift<T>(a: T[]): T {
  if (a.length === 0) __termStop("a shift of an empty list")
  return a.shift()!
}
export function __termSlice<T>(a: T[], s: number, e?: number): T[] {
  const n = a.length
  const x = Math.min(Math.max(s, 0), n)
  const y = Math.min(Math.max(e === undefined ? n : e, 0), n)
  return x < y ? a.slice(x, y) : []
}
export function __termSplice<T>(a: T[], s: number, d: number, ...items: T[]): T[] {
  const x = Math.min(Math.max(s, 0), a.length)
  return a.splice(x, Math.min(Math.max(d, 0), a.length - x), ...items)
}

export function __termHost<T>(
  value: unknown,
  kind: "string" | "number" | "boolean",
  name: string,
): T {
  if (typeof value === kind) return value as T
  const found = value instanceof Promise
    ? "a promise (nothing waits for the call)"
    : value === null
    ? "null"
    : Array.isArray(value)
    ? "a list"
    : typeof value === "object"
    ? "an object"
    : typeof value === "string"
    ? "a text"
    : typeof value
  const wanted = kind === "string" ? "a text" : kind === "number" ? "a number" : "a boolean"
  throw new TermException({
    host: "@term/data",
    form: "data-mismatch",
    code: "",
    time: Date.now(),
    note: "Data does not fit the shape",
    link: {
      thing: "host value",
      path: name,
      reason: "is " + found + " where " + wanted + " belongs",
    },
  } as never)
}

export function __termMaybe<T>(
  value: T | undefined,
  none: { form: "none" } = { form: "none" },
): { form: "some"; value: T } | { form: "none" } {
  return value === undefined ? none : { form: "some", value }
}
export function __termSome<T>(maybe: {
  form: "some"
  value: T
} | { form: "none" }): T | undefined {
  return maybe.form === "some" ? maybe.value : undefined
}

const __termLinkAcronyms = new Set([
  "uuid",
  "url",
  "uri",
  "http",
  "https",
  "html",
  "xml",
  "json",
  "css",
  "api",
  "sql",
  "ascii",
  "utf8",
  "jwt",
])
export function __termLinkKey(link: any, key: string): any {
  if (link == null || typeof key !== "string" || /[A-Z]/.test(key)) return null
  const parts = key.split(/[-_]/)
  let name = parts[0]
  for (let at = 1; at < parts.length; at++) {
    const part = parts[at]
    name += __termLinkAcronyms.has(part)
      ? part.toUpperCase()
      : part.charAt(0).toUpperCase() + part.slice(1)
  }
  if (!Object.prototype.hasOwnProperty.call(link, name)) return null
  const value = link[name]
  return value === undefined ? null : value
}

const __termShared = /* @__PURE__ */ Symbol.for('term.shared')
export function __termShare<T extends object>(value: T): T {
  Object.defineProperty(value, __termShared, { value: true })
  return value
}
export function __termEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (a == null || b == null) return a == b
  if (typeof a !== 'object' || typeof b !== 'object') return false
  if (__termShared in (a as object) || __termShared in (b as object)) return false
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) if (!__termEqual(a[i], b[i])) return false
    return true
  }
  if (a instanceof Map) {
    if (!(b instanceof Map) || a.size !== b.size) return false
    for (const [k, v] of a) if (!b.has(k) || !__termEqual(v, b.get(k))) return false
    return true
  }
  if (a instanceof Uint8Array) {
    if (!(b instanceof Uint8Array) || a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
    return true
  }
  if (
    Object.getPrototypeOf(a) !== Object.prototype
      || Object.getPrototypeOf(b) !== Object.prototype
  ) return false
  const ka = Object.keys(a as object)
  if (ka.length !== Object.keys(b as object).length) return false
  for (const k of ka) {
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false
    if (!__termEqual(
      (a as Record<string, unknown>)[k],
      (b as Record<string, unknown>)[k],
    )) return false
  }
  return true
}
export function __termKeyText(v: unknown): string {
  if (v === undefined) return 'u'
  if (v === null) return 'z'
  switch (typeof v) {
    case 'number': return 'n' + (Object.is(v, -0) ? '0' : String(v))
    case 'string': return 's' + JSON.stringify(v)
    case 'boolean': return v ? 't' : 'f'
    case 'bigint': return 'b' + String(v)
    case 'object': break
    default: return 'i' + __termIdentity(v as object)
  }
  if (__termShared in (v as object)) return 'i' + __termIdentity(v as object)
  if (Array.isArray(v)) return '[' + v.map(__termKeyText).join(',') + ']'
  if (v instanceof Map) return '{' + Array.from(
    v,
    ([k, x]) => __termKeyText(k) + ':' + __termKeyText(x),
  ).sort().join(',') + '}'
  if (v instanceof Uint8Array) return 'y' + Array.from(v).join('.')
  if (Object.getPrototypeOf(v) !== Object.prototype) return 'i' + __termIdentity(v as object)
  const o = v as Record<string, unknown>
  return '(' + Object.keys(o).sort().map(k =>
    JSON.stringify(k) + ':' + __termKeyText(o[k])
  ).join(',') + ')'
}
export function __termIdentity(v: object): number {
  const g = globalThis as { __termIdentities?: WeakMap<object, number>; __termIdentityNext?: number }
  const ids = (g.__termIdentities ??= new WeakMap())
  let id = ids.get(v)
  if (id === undefined) {
    id = g.__termIdentityNext = (g.__termIdentityNext ?? 0) + 1
    ids.set(v, id)
  }
  return id
}
export function __termKey<T>(k: T): T {
  if (typeof k !== 'object' || k === null) return k
  const g = globalThis as { __termKeys?: Map<string, WeakRef<object>>; __termKeysGone?: FinalizationRegistry<string> }
  const keys = (g.__termKeys ??= new Map())
  const gone = (
    g.__termKeysGone ??= new FinalizationRegistry(text => {
      if (keys.get(text)?.deref() === undefined) keys.delete(text)
    })
  )
  const text = __termKeyText(k)
  const seen = keys.get(text)?.deref()
  if (seen !== undefined) return seen as T
  keys.set(text, new WeakRef(k as object))
  gone.register(k as object, text)
  return k
}

export function __termMismatch(path: string, reason: string): never {
  throw new TermException({
    host: "@term/data",
    form: "data-mismatch",
    code: "",
    time: Date.now(),
    note: "Data does not fit the shape",
    link: { thing: "data", path: path || ".", reason },
  } as never)
}

export function __termFill(value: any, spec: any, path = "", open: any = {}): any {
  const at = (key: string) => (path ? path + "/" + key : key)
  if (value.form !== "hash") __termMismatch(
    path,
    "is " + (
      value.form === "array" ? "a list" : value.form === "blank" ? "void" : "a scalar"
    ) + " where a map belongs",
  )
  const inner = { ...open, [spec.form]: spec }
  const out: Record<string, unknown> = {}
  const present = new Map<string, any>(value.list.map((e: any) => [e.name, e.base]))
  let fields = spec.fields
  let tag: string | undefined = undefined
  if (spec.union) {
    tag = spec.union.tag as string
    const named = present.get(tag)
    if (named === undefined || named.form === "blank") __termMismatch(at(tag), "is missing")
    if (named.form !== "text") __termMismatch(
      at(tag),
      "is " + (
        named.form === "hash"
          ? "a map"
          : named.form === "array"
          ? "a list"
          : named.form === "graft"
          ? "a fuse"
          : named.form
      ) + " where text belongs",
    )
    const chosen = spec.union.cases.find((c: any) => c.form === named.value)
    if (chosen === undefined) __termMismatch(
      at(tag),
      "is \"" + named.value + "\", not a case of the form",
    )
    out[spec.union.member] = named.value
    fields = chosen.fields
  }
  for (const field of fields) {
    const found = present.get(field.name)
    if (found === undefined || found.form === "blank") {
      if (field.kind.kind === "boxed") { out[field.member] = { form: "none" }; continue }
      if (!field.optional) __termMismatch(at(field.name), "is missing")
      continue
    }
    out[field.member] = __termFillKind(found, field.kind, at(field.name), inner)
  }
  for (const entry of value.list) {
    if (entry.name !== tag && !fields.some((f: any) => f.name === entry.name)) __termMismatch(
      at(entry.name),
      "is not in the form",
    )
  }
  return out
}

export function __termFillKind(value: any, kind: any, path: string, open: any = {}): any {
  const have = value.form === "hash"
    ? "map"
    : value.form === "array"
    ? "list"
    : value.form === "blank"
    ? "void"
    : value.form
  switch (kind.kind) {
    case "any":
      return __termMeltless(value)
    case "data":
      return value
    case "form":
      return __termFill(value, kind.spec, path, open)
    case "again":
      return __termFill(value, open[kind.form], path, open)
    case "optional":
      return __termFillKind(value, kind.item, path, open)
    case "boxed":
      return value.form === "blank" ? { form: "none" } : {
        form: "some",
        value: __termFillKind(value, kind.item, path, open),
      }
    case "map":
      if (value.form !== "hash") __termMismatch(
        path,
        "is " + (
          have === "list" ? "a list" : have === "void" ? "void" : "a scalar"
        ) + " where a map belongs",
      )
      return new Map(value.list.map((e: any) => [
        e.name,
        __termFillKind(e.base, kind.item, path ? path + "/" + e.name : e.name, open),
      ]))
    case "list":
      if (value.form !== "array") __termMismatch(
        path,
        "is " + (
          have === "map" ? "a map" : have === "void" ? "void" : "a scalar"
        ) + " where a list belongs",
      )
      return value.list.map((item: any, index: number) =>
        __termFillKind(item, kind.item, path + "/" + index, open)
      )
    case "decimal":
      if (value.form === "decimal" || value.form === "number") return value.value
      __termMismatch(path, "is " + have + " where decimal belongs")
    default:
      if (value.form === kind.kind) return value.value
      __termMismatch(path, "is " + have + " where " + kind.kind + " belongs")
  }
}

export function __termMeltless(value: any): any {
  switch (value.form) {
    case "hash": return Object.fromEntries(value.list.map((e: any) => [
      e.name,
      __termMeltless(e.base),
    ]))
    case "array": return value.list.map(__termMeltless)
    case "blank": return null
    default: return value.value
  }
}

export function __termMelt(value: any, spec: any, open: any = {}): any {
  const inner = { ...open, [spec.form]: spec }
  let fields = spec.fields
  const head: any[] = []
  if (spec.union) {
    const named = value[spec.union.member]
    head.push({ name: spec.union.tag, base: { form: "text", value: String(named) } })
    fields = (spec.union.cases.find((c: any) => c.form === named) ?? { fields: [] }).fields
  }
  return { form: "hash", list: head.concat(fields.flatMap((field: any) => {
    const held = value == null ? undefined : value[field.member]
    if (held === undefined || held === null) return field.optional
      ? []
      : [{ name: field.name, base: { form: "blank" } }]
    if (field.optional && __termMeltEmpty(held, field.kind)) return []
    return [{ name: field.name, base: __termMeltKind(held, field.kind, inner) }]
  })) }
}

export function __termMeltEmpty(value: any, kind: any): boolean {
  switch (kind.kind) {
    case "text": return value === ""
    case "number": case "decimal": return value === 0
    case "flag": return value === false
    case "list": return Array.isArray(value) && value.length === 0
    case "map": return value instanceof Map && value.size === 0
    case "data": return value.form === "blank"
    default: return false
  }
}

export function __termMeltKind(value: any, kind: any, open: any = {}): any {
  switch (kind.kind) {
    case "form": return __termMelt(value, kind.spec, open)
    case "again": return __termMelt(value, open[kind.form], open)
    case "data": return value
    case "optional": return __termMeltKind(value, kind.item, open)
    case "boxed": return value.form === "some" ? __termMeltKind(
      value.value,
      kind.item,
      open,
    ) : { form: "blank" }
    case "map": return {
      form: "hash",
      list: [...(value as Map<unknown, unknown>)].map(([name, base]) =>
        ({ name: String(name), base: __termMeltKind(base, kind.item, open) })
      ),
    }
    case "list": return {
      form: "array",
      list: (value as unknown[]).map(item => __termMeltKind(item, kind.item, open)),
    }
    case "text": return { form: "text", value: String(value) }
    case "number": return { form: "number", value: Number(value) }
    case "decimal": return { form: "decimal", value: Number(value) }
    case "flag": return { form: "flag", value: Boolean(value) }
    default: return __termMeltAny(value)
  }
}

export function __termMeltAny(value: any): any {
  if (value === null || value === undefined) return { form: "blank" }
  if (Array.isArray(value)) return { form: "array", list: value.map(__termMeltAny) }
  if (typeof value === "string") return { form: "text", value }
  if (typeof value === "boolean") return { form: "flag", value }
  if (typeof value === "number") return {
    form: Number.isInteger(value) ? "number" : "decimal",
    value,
  }
  if (value instanceof Map) return {
    form: "hash",
    list: [...value].map(([name, base]) => ({ name: String(name), base: __termMeltAny(base) })),
  }
  return {
    form: "hash",
    list: Object.entries(value as object).map(([name, base]) =>
      ({ name, base: __termMeltAny(base) })
    ),
  }
}

const __termTextEnc = new TextEncoder()
const __termTextDec = new TextDecoder("utf-8")
function __termPutVarint(out: number[], n: number): void {
  let v = n
  while (v >= 128) { out.push((v & 127) | 128); v = Math.floor(v / 128) }
  out.push(v)
}
function __termPutHead(out: number[], major: number, n: number): void {
  if (n < 28) { out.push((major << 5) | n); return }
  out.push((major << 5) | 28)
  __termPutVarint(out, n - 28)
}
function __termPutInt(out: number[], n: number): void {
  if (n >= 0) __termPutHead(out, 0, n)
  else __termPutHead(out, 1, -1 - n)
}
function __termPutText(out: number[], s: string, texts: Map<string, number>): void {
  if (s.length > 0 && texts.has(s)) { __termPutHead(out, 3, texts.get(s)!); return }
  const raw = __termTextEnc.encode(s)
  __termPutHead(out, 2, raw.length)
  for (let i = 0; i < raw.length; i++) out.push(raw[i]!)
  if (s.length > 0) texts.set(s, texts.size)
}
function __termPutData(
  out: number[],
  val: any,
  texts: Map<string,
  number>,
  shapes: Map<string,
  number>,
): void {
  switch (val.form) {
    case "number": __termPutInt(out, Number(val.value)); break
    case "decimal": {
      const d = Number(val.value)
      const negZero = Object.is(d, -0)
      if (
        !negZero && Number.isFinite(d) && Math.trunc(d) === d && Math.abs(d) < 9007199254740992
      ) {
        out.push(229); __termPutInt(out, d)
      } else if (!negZero && Number.isFinite(d) && Math.fround(d) === d) {
        out.push(228)
        const b = new ArrayBuffer(4); new DataView(b).setFloat32(0, d, false)
        const u = new Uint8Array(b); out.push(u[0]!, u[1]!, u[2]!, u[3]!)
      } else {
        out.push(227)
        const b = new ArrayBuffer(8); new DataView(b).setFloat64(0, d, false)
        const u = new Uint8Array(b); for (let i = 0; i < 8; i++) out.push(u[i]!)
      }
      break
    }
    case "text": __termPutText(out, String(val.value), texts); break
    case "flag": out.push(val.value ? 225 : 224); break
    case "blank": out.push(226); break
    case "array": {
      __termPutHead(out, 4, val.list.length)
      for (const one of val.list) __termPutData(out, one, texts, shapes)
      break
    }
    case "hash": {
      let key = String(val.list.length)
      for (const e of val.list) key += "|" + __termTextEnc.encode(e.name).length + ":" + e.name
      if (shapes.has(key)) {
        __termPutHead(out, 6, shapes.get(key)!)
      } else {
        __termPutHead(out, 5, val.list.length)
        for (const e of val.list) __termPutText(out, e.name, texts)
        shapes.set(key, shapes.size)
      }
      for (const e of val.list) __termPutData(out, e.base, texts, shapes)
      break
    }
    default: out.push(226); break
  }
}
export function __termToCode(val: any): Uint8Array {
  const body: number[] = []
  __termPutData(body, val, new Map(), new Map())
  const out: number[] = [211, 84, 82, 1, 1]
  __termPutVarint(out, body.length)
  for (let i = 0; i < body.length; i++) out.push(body[i]!)
  return Uint8Array.from(out)
}
export function __termFromCode(bytes: Uint8Array): any {
  let at = 4
  const readVarint = (): number => {
    let v = 0, shift = 1
    for (;;) {
      const b = bytes[at++]!
      v += (b & 127) * shift
      if (b < 128) return v
      shift *= 128
    }
  }
  const readHead = (minor: number): number => minor < 28 ? minor : 28 + readVarint()
  at++
  readVarint()
  const texts: string[] = []
  const shapes: string[][] = []
  const readText = (major: number, minor: number): string => {
    const n = readHead(minor)
    if (major === 3) return texts[n]!
    const s = __termTextDec.decode(bytes.subarray(at, at + n))
    at += n
    if (s.length > 0) texts.push(s)
    return s
  }
  const readVal = (): any => {
    const tag = bytes[at++]!
    const major = tag >> 5, minor = tag & 31
    if (major === 0) return { form: "number", value: readHead(minor) }
    if (major === 1) return { form: "number", value: -1 - readHead(minor) }
    if (major === 2 || major === 3) return { form: "text", value: readText(major, minor) }
    if (major === 4) {
      const n = readHead(minor), list: any[] = []
      for (let i = 0; i < n; i++) list.push(readVal())
      return { form: "array", list }
    }
    if (major === 5 || major === 6) {
      let keys: string[]
      if (major === 5) {
        const n = readHead(minor); keys = []
        for (let i = 0; i < n; i++) {
          const kt = bytes[at++]!
          keys.push(readText(kt >> 5, kt & 31))
        }
        shapes.push(keys)
      } else {
        keys = shapes[readHead(minor)]!
      }
      const list: any[] = []
      for (let i = 0; i < keys.length; i++) list.push({ name: keys[i]!, base: readVal() })
      return { form: "hash", list }
    }
    if (minor === 0) return { form: "flag", value: false }
    if (minor === 1) return { form: "flag", value: true }
    if (minor === 2) return { form: "blank" }
    if (minor === 3) {
      const dv = new DataView(bytes.buffer, bytes.byteOffset + at, 8)
      at += 8
      return { form: "decimal", value: dv.getFloat64(0, false) }
    }
    if (minor === 4) {
      const dv = new DataView(bytes.buffer, bytes.byteOffset + at, 4)
      at += 4
      return { form: "decimal", value: dv.getFloat32(0, false) }
    }
    if (minor === 5) { const inner = readVal(); return { form: "decimal", value: inner.value } }
    return { form: "blank" }
  }
  return readVal()
}
export function __termParallelWidth(count: number): number {
  if (count <= 1) return count
  const proc = (globalThis as any).process
  const raw = proc?.env?.TERM_THREADS
  let threads = 0
  if (typeof raw === "string" && /^\d+$/.test(raw.trim())) {
    const parsed = Number(raw.trim())
    if (parsed >= 1) threads = parsed
  }
  if (threads < 1) {
    const os = proc?.getBuiltinModule?.("node:os")
    threads = Math.max(1, os ? os.cpus().length : 1)
  }
  return Math.min(threads, count)
}
const __termParallelWorkerCode = [
  "const wt = process.getBuiltinModule('node:worker_threads');",
  "const fs = process.getBuiltinModule('node:fs');",
  "globalThis.__termWorker = true;",
  "const wd = wt.workerData;",
  "let closing = false;",
  "let notifiedExit = false;",
  "const notify = (msg) => { wd.port.postMessage(msg); Atomics.add(wd.signal, 0, 1); Atomics.notify(wd.signal, 0); };",
  "const markExit = (code) => { if (!closing && !notifiedExit) { notifiedExit = true; Atomics.store(wd.signal, wd.thread, code === 0 ? -2 : (code > 0 ? code : -1)); Atomics.add(wd.signal, 0, 1); Atomics.notify(wd.signal, 0); } };",
  "process.on('exit', markExit);",
  "process.on('uncaughtException', (err) => { try { notify({ defect: err instanceof Error ? err.message : String(err) }); } catch {} markExit(1); process.exit(1); });",
  "process.on('unhandledRejection', (err) => { try { notify({ defect: err instanceof Error ? err.message : String(err) }); } catch {} markExit(1); process.exit(1); });",
  "(async () => {",
  "  try {",
  "    await import(wd.url);",
  "    const turn = globalThis.__termTurns && (globalThis.__termTurns[wd.url + '#' + wd.key] || globalThis.__termTurns[wd.key]);",
  "    if (typeof turn !== 'function') { notify({ defect: 'missing parallel turn ' + wd.key }); return; }",
  "    wd.port.on('message', (job) => {",
  "      if (job === null) { closing = true; wd.port.close(); return; }",
  "      if (wd.trace) fs.writeSync(2, 'parallel ' + wd.key + ' turn ' + job.index + ' thread ' + wd.thread + String.fromCharCode(10));",
  "      try { notify(turn(job.item, job.index, wd.captures)); } catch (err) { notify({ index: job.index, defect: err instanceof Error ? err.message : String(err) }); }",
  "    });",
  "  } catch (err) {",
  "    notify({ defect: err instanceof Error ? err.message : String(err) });",
  "  }",
  "})();",
].join(String.fromCharCode(10))
export function __termParallelWalk(
  url: string,
  key: string,
  count: number,
  width: number,
  items: Uint8Array[],
  captures: Uint8Array,
  applySlot: (slot: number, at: number, bytes: Uint8Array) => void,
  onRaise: (bytes: Uint8Array) => void,
): void {
  const proc = (globalThis as any).process
  const wt = proc.getBuiltinModule("node:worker_threads")
  const trace = Boolean(proc.env?.TERM_THREADS_TRACE)
  const signal = new Int32Array(new SharedArrayBuffer((width + 2) * 4))
  const workers: { worker: any; port: any; active: number; dead: boolean }[] = []
  let next = 0
  let raiseIndex = count
  let raiseBytes: Uint8Array | null = null
  let defectMsg: string | null = null
  const answers: (Array<[number, Uint8Array]> | null)[] = new Array(count).fill(null)
  const dispatch = (w: { worker: any; port: any; active: number; dead: boolean }): void => {
    if (!w.dead && w.active === -1 && defectMsg === null && next < count && next < raiseIndex) {
      const idx = next++
      w.active = idx
      w.port.postMessage({ index: idx, item: items[idx]! })
    }
  }
  try {
    const workerExec = url.endsWith(".ts") || url.endsWith(".mts") ? [
      "--experimental-strip-types",
      "--disable-warning=ExperimentalWarning",
    ] : []
    for (let t = 1; t <= width; t++) {
      const ch = new wt.MessageChannel()
      const worker = new wt.Worker(
        __termParallelWorkerCode,
        {
          eval: true,
          execArgv: workerExec,
          workerData: {
            __termWorker: true,
            url,
            key,
            captures,
            port: ch.port2,
            signal,
            thread: t,
            trace,
          },
          transferList: [ch.port2],
        },
      )
      worker.on("error", () => {})
      const entry = { worker, port: ch.port1, active: -1, dead: false }
      workers.push(entry)
      dispatch(entry)
    }
    while (defectMsg === null) {
      let inFlight = 0
      for (const w of workers) {
        if (!w.dead && w.active >= raiseIndex) {
          w.dead = true
          w.active = -1
          w.worker.terminate()
          w.worker.unref()
          w.port.close()
        }
        if (!w.dead && w.active >= 0) inFlight++
      }
      if (inFlight === 0) break
      const seen = Atomics.load(signal, 0)
      let gotAny = false
      for (const w of workers) {
        if (w.dead) continue
        for (;;) {
          const got = wt.receiveMessageOnPort(w.port)
          if (got === undefined) break
          gotAny = true
          const msg = got.message
          if (msg && msg.defect !== undefined) { defectMsg = String(msg.defect); break }
          const idx = msg.index as number
          w.active = -1
          if (msg.raise !== undefined) {
            if (idx < raiseIndex) {
              raiseIndex = idx
              raiseBytes = msg.raise as Uint8Array
              for (const u of workers) {
                if (!u.dead && u.active > raiseIndex) {
                  u.dead = true
                  u.active = -1
                  u.worker.terminate()
                  u.worker.unref()
                  u.port.close()
                }
              }
            }
          } else if (msg.writes !== undefined && idx < raiseIndex) {
            answers[idx] = msg.writes as Array<[number, Uint8Array]>
          }
          dispatch(w)
        }
        if (defectMsg !== null) break
      }
      if (defectMsg === null) {
        for (let t = 0; t < workers.length; t++) {
          const w = workers[t]!
          if (w.dead) continue
          const exited = Atomics.load(signal, t + 1)
          if (exited !== 0) {
            const last = wt.receiveMessageOnPort(w.port)
            if (
              last && last.message && last.message.defect !== undefined
            ) defectMsg = String(last.message.defect)
            else defectMsg = "parallel worker exited unexpectedly (code " + (
              exited === -2 ? 0 : exited
            ) + ")"
            break
          }
        }
      }
      if (!gotAny && defectMsg === null) Atomics.wait(signal, 0, seen, 100)
    }
  } finally {
    for (const w of workers) {
      if (!w.dead) { w.dead = true; w.worker.terminate(); w.worker.unref(); w.port.close() }
    }
  }
  if (defectMsg !== null) throw Object.assign(new Error(defectMsg), { name: "__TermStop" })
  const limit = raiseIndex < count ? raiseIndex : count
  for (let i = 0; i < limit; i++) {
    const writes = answers[i]
    if (writes) for (const [slot, bytes] of writes) applySlot(slot, i, bytes)
  }
  if (raiseBytes !== null) onRaise(raiseBytes)
}

export const __termCover: Set<string> = (
  (globalThis as { __termCover?: Set<string> }).__termCover ??= new Set<string>()
)
export function __termCoverHit(key: string): void {
  __termCover.add(key)
}

const __termSurrogate = { keys: ["", "", "", ""], has: [
  false,
  false,
  false,
  false,
], sizes: [0, 0, 0, 0], next: 0, last: 0, slot(s: string): number {
  const m = this.last
  if (this.keys[m] === s) { this.keys[m] = s; return m }
  for (let k = 0; k < 4; k++) if (k !== m && this.keys[k] === s) {
    this.keys[k] = s
    this.last = k
    return k
  }
  let has = false
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    if (c >= 55296 && c <= 57343) { has = true; break }
  }
  const at = this.next
  this.next = (at + 1) & 3
  this.keys[at] = s
  this.has[at] = has
  this.sizes[at] = has ? -1 : s.length
  this.last = at
  return at
}, test(s: string): boolean {
  if (s.length < 64) {
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i)
      if (c >= 55296 && c <= 57343) return true
    }
    return false
  }
  return this.has[this.slot(s)]!
}, size(s: string): number {
  const at = this.slot(s)
  if (this.sizes[at]! < 0) { let n = 0; for (const _ of s) n++; this.sizes[at] = n }
  return this.sizes[at]!
} }
const __termWhite = /* @__PURE__ */ (() =>
  [
    9,
    10,
    11,
    12,
    13,
    32,
    133,
    160,
    5760,
    8192,
    8193,
    8194,
    8195,
    8196,
    8197,
    8198,
    8199,
    8200,
    8201,
    8202,
    8232,
    8233,
    8239,
    8287,
    12288,
  ].map(c => String.fromCharCode(c)).join('')
)()
const __termWhiteStart = /* @__PURE__ */ (() => new RegExp('^[' + __termWhite + ']+'))()
const __termWhiteEnd = /* @__PURE__ */ (() => new RegExp('[' + __termWhite + ']+$'))()
export function __termText_length(s: string): number {
  if (!__termSurrogate.test(s)) return s.length
  return s.length < 64 ? __termText_count(s, s.length) : __termSurrogate.size(s)
}
// the code points in the first `to` units of a text: each unit but the low half of a pair
export function __termText_count(s: string, to: number): number {
  let n = to
  for (let i = 1; i < to; i++) {
    const c = s.charCodeAt(i)
    if (c >= 56320 && c <= 57343) {
      const p = s.charCodeAt(i - 1)
      if (p >= 55296 && p <= 56319) n--
    }
  }
  return n
}
// the UTF-16 offset of code point i, for a text with surrogates
export function __termText_offset(s: string, i: number): number {
  let at = 0
  let n = 0
  for (const c of s) {
    if (n === i) return at
    at += c.length
    n++
  }
  return s.length
}
export function __termText_charAt(s: string, i: number): string {
  if (!(i >= 0)) return ''
  if (!__termSurrogate.test(s)) return i < s.length ? s[i]! : ''
  let n = 0
  for (const c of s) {
    if (n === i) return c
    n++
  }
  return ''
}
export function __termText_at(s: string, i: number): string {
  return __termText_charAt(s, i)
}
export function __termText_charCodeAt(s: string, i: number): number {
  const c = __termText_charAt(s, i)
  return c === '' ? -1 : c.codePointAt(0)!
}
// a code point read through a cursor, [code-point index, unit offset] of the last read, stepped forward or back
// from, or restarted at the start when that is nearer. A text with no surrogates is read by unit
// the unit offset of code point i, the end past the last, for a text with surrogates
export function __termText_cursorTo(s: string, i: number, c: number[]): number {
  let k = c[0]!
  let u = c[1]!
  if (i < k) {
    if (i <= k - i) {
      k = 0
      u = 0
    } else {
      while (k > i) {
        u--
        const x = s.charCodeAt(u)
        if (
          u > 0
            && x >= 56320
            && x <= 57343
            && s.charCodeAt(u - 1) >= 55296
            && s.charCodeAt(u - 1) <= 56319
        ) u--
        k--
      }
    }
  }
  while (k < i && u < s.length) {
    u += s.codePointAt(u)! > 65535 ? 2 : 1
    k++
  }
  c[0] = k
  c[1] = u
  return u
}
export function __termText_cursorAt(s: string, i: number, c: number[]): number {
  if (!(i >= 0)) return -1
  if (!__termSurrogate.test(s)) return i < s.length ? s.charCodeAt(i) : -1
  const u = __termText_cursorTo(s, i, c)
  return c[0] === i && u < s.length ? s.codePointAt(u)! : -1
}
// the code points from a to e, both clamped and swapped when reversed: JavaScript's own substring on a text with no
// surrogates, the cursor moved to the start and the end counted on from it otherwise
export function __termText_cursorSlice(s: string, a: number, e: number, c: number[]): string {
  if (!__termSurrogate.test(s)) return s.substring(a, e)
  const x = Math.max(Math.min(a, e), 0)
  const y = Math.max(Math.max(a, e), 0)
  const from = __termText_cursorTo(s, x, c)
  let to = from
  let k = c[0]!
  while (k < y && to < s.length) {
    to += s.codePointAt(to)! > 65535 ? 2 : 1
    k++
  }
  return s.slice(from, to)
}
export function __termText_cursorCodeAt(s: string, i: number, c: number[]): number {
  return __termText_cursorAt(s, i, c)
}
export function __termText_cursorCharAt(s: string, i: number, c: number[]): string {
  const x = __termText_cursorAt(s, i, c)
  return x < 0 ? '' : String.fromCodePoint(x)
}
export function __termText_indexOf(s: string, n: string, from: number = 0): number {
  const size = __termText_length(s)
  const f = Math.min(Math.max(from, 0), size)
  if (n === '') return f
  const plain = !__termSurrogate.test(s)
  const found = s.indexOf(n, plain ? f : __termText_offset(s, f))
  if (found < 0) return -1
  return plain ? found : __termText_count(s, found)
}
export function __termText_lastIndexOf(s: string, n: string): number {
  const found = s.lastIndexOf(n)
  if (found < 0) return -1
  return __termSurrogate.test(s) ? __termText_count(s, found) : found
}
export function __termText_split(s: string, d: string): string[] {
  return d === '' ? Array.from(s) : s.split(d)
}
export function __termText_substring(s: string, a: number, b?: number): string {
  const plain = !__termSurrogate.test(s)
  const size = plain ? s.length : __termText_length(s)
  let x = Math.min(Math.max(a, 0), size)
  let y = Math.min(Math.max(b === undefined ? size : b, 0), size)
  if (x > y) [x, y] = [y, x]
  if (plain) return s.slice(x, y)
  const from = __termText_offset(s, x)
  return s.slice(from, from + __termText_offset(s.slice(from), y - x))
}
export function __termText_slice(s: string, a: number, b?: number): string {
  return __termText_substring(s, a, b)
}
export function __termText_toLowerCase(s: string): string {
  return s.toLowerCase()
}
export function __termText_toUpperCase(s: string): string {
  return s.toUpperCase()
}
export function __termText_trim(s: string): string {
  return s.replace(__termWhiteStart, '').replace(__termWhiteEnd, '')
}
export function __termText_trimStart(s: string): string {
  return s.replace(__termWhiteStart, '')
}
export function __termText_trimEnd(s: string): string {
  return s.replace(__termWhiteEnd, '')
}
export function __termText_pad(s: string, w: number, f: string, front: boolean): string {
  const size = __termText_length(s)
  if (size >= w || f === '') return s
  const fill = Array.from(f)
  let out = ''
  for (let i = 0; i < w - size; i++) out += fill[i % fill.length]
  return front ? out + s : s + out
}
export function __termText_padStart(s: string, w: number, f: string): string {
  return __termText_pad(s, w, f, true)
}
export function __termText_padEnd(s: string, w: number, f: string): string {
  return __termText_pad(s, w, f, false)
}
export function __termText_replace(s: string, a: string, b: string): string {
  const at = s.indexOf(a)
  return at < 0 ? s : s.slice(0, at) + b + s.slice(at + a.length)
}
export function __termText_replaceAll(s: string, a: string, b: string): string {
  if (a === '') return b + Array.from(s).join(b) + (s === '' ? '' : b)
  return s.split(a).join(b)
}
export function __termText_includes(s: string, n: string): boolean {
  return s.includes(n)
}
export function __termText_startsWith(s: string, n: string): boolean {
  return s.startsWith(n)
}
export function __termText_endsWith(s: string, n: string): boolean {
  return s.endsWith(n)
}
export function __termText_repeat(s: string, n: number): string {
  return n > 0 ? s.repeat(n) : ''
}
export function __termText_concat(s: string, b: string): string {
  return s + b
}
// code point order, which is UTF-8 byte order: JavaScript's < orders by UTF-16 unit, and the two disagree above
// the basic plane
// read in place: up to the first unit that differs the two agree, so that position is a code point boundary in both
// (or the low half of one shared high surrogate), two units outside the surrogate range order as their code points,
// and only a surrogate needs the whole code point read. It built two arrays of code points per comparison, so a sort
// of texts allocated on every comparison
export function __termText_compare(a: string, b: string): number {
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i++) {
    const x = a.charCodeAt(i)
    const y = b.charCodeAt(i)
    if (x !== y) {
      if ((x < 55296 || x > 57343) && (y < 55296 || y > 57343)) return x < y ? -1 : 1
      const p = a.codePointAt(i)!
      const q = b.codePointAt(i)!
      return p < q ? -1 : p > q ? 1 : 0
    }
  }
  return a.length === b.length ? 0 : a.length < b.length ? -1 : 1
}
