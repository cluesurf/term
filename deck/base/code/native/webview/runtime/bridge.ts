// The page side of the cask bridge. The one file in the `webview` env that knows how a page reaches its cask.
//
// A call is `{ id, command, arguments }` posted as text through `window.term.post`, which the cask injected at
// document start. The cask answers on the main thread by calling `window.term.reply(reply)` with `{ id, value }` or
// `{ id, exception }`, and the pending promise with that id settles. Ids are tone codes from a counter, never
// reused within one page. Provided to Term via <global:bridge> (docked `name bridge`), so the object IS the binding
// and a native module calls `bridge.invoke("file_read_file", { path })`.
//
// This is what tauri's `invoke` does with a callback id and an error id registered on `window`
// (crates/tauri/scripts/ipc.js in the tauri repository), with one id and one reply function instead.

type Reply = { id: string; value?: unknown; exception?: unknown }

type Pending = {
  resolve: (value: unknown) => void
  reject: (reason: unknown) => void
  timer?: ReturnType<typeof setTimeout>
}

type TermBridge = {
  post: (text: string) => void
  reply: (message: Reply) => void
  push: (name: string, text: string) => void
  onReply: ((message: Reply) => void) | null
  onPush: ((name: string, text: string) => void) | null
}

declare global {
  interface Window {
    term?: TermBridge
  }
}

const DEFAULT_INVOKE_TIMEOUT_MS = 30000

const pending = new Map<string, Pending>()

// what the page listens for, by event name. The cask pushes through `window.term.push(name, text)`
const listeners = new Map<string, ((text: string) => void)[]>()

// how many events the cask has pushed, by the first part of their name (`term-watch`), so a test can tell an answer the
// cask pushed from one the page's own host gave
const counts = new Map<string, number>()

function pushed(name: string, text: string): void {
  const kind = name.split('/')[0]!
  counts.set(kind, (counts.get(kind) ?? 0) + 1)

  for (const handler of [...(listeners.get(name) ?? [])]) {
    handler(text)
  }
}

// Unique per-page-load generation prefix so slow native replies from a prior navigation can never collide with
// ids allocated after a reload or navigation.
function makePageGeneration(): string {
  try {
    const bytes = new Uint8Array(6)
    globalThis.crypto?.getRandomValues?.(bytes)
    let hex = ''
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i]!.toString(16).padStart(2, '0')
    }
    if (hex !== '000000000000') {
      return hex
    }
  } catch {}
  return `${Date.now().toString(36)}r${Math.floor(Math.random() * 1e9).toString(36)}`
}

const pageGeneration = makePageGeneration()

let counter = 0

// the consonant alphabet every id in the house uses, so an id never spells a word
const TONE = 'bcdfghklmnprstvwxz'

function nextId(): string {
  counter += 1
  let n = counter
  const parts: string[] = []
  while (n > 0) {
    parts.push(TONE[n % TONE.length])
    n = Math.floor(n / TONE.length)
  }
  return `${pageGeneration}:${parts.reverse().join('') || TONE[0]}`
}

function settle(message: Reply): void {
  if (!message || typeof message.id !== 'string') {
    return
  }
  const waiting = pending.get(message.id)
  if (!waiting) {
    return
  }
  pending.delete(message.id)
  if (waiting.timer !== undefined) {
    clearTimeout(waiting.timer)
  }
  if (message.exception !== undefined) {
    waiting.reject(exceptionOf(String(message.exception)))
  } else {
    waiting.resolve(message.value)
  }
}

// the cask's exception as the page's own: the carrier the TypeScript backend raises (compile/typescript.ts,
// `TermException`), so a handler reads `error/form` and `error/note` off a refused command as off any raise. The cask
// writes `<form>: <note>` (`out-of-scope: file_read /etc/passwd`), or a bare form (`command-not-allowed`). It was the
// bare text, which a handler read no field of
function exceptionOf(text: string): Error {
  const split = /^([a-z][a-z0-9-]*): ([\s\S]*)$/.exec(text)
  const form = split
    ? split[1]!
    : /^[a-z][a-z0-9-]*$/.test(text)
      ? text
      : 'failure'
  const note = split ? split[2]! : text

  return Object.assign(new Error(note), {
    name: 'TermException',
    host: '',
    form,
    note,
    code: '',
    time: Date.now(),
    link: {},
  })
}

// a line for the cask's own log. Fire and forget: `cask_log` is always allowed and answers nothing worth waiting for
function log(text: string): void {
  const term = window.term
  if (term) {
    term.post(
      JSON.stringify({
        id: '',
        command: 'cask_log',
        arguments: { text },
      }),
    )
  }
}

let installed = false

// the Android cask cannot inject `window.term` before the page runs without a library, so it exposes the native
// half as `__term_native` through addJavascriptInterface, and the page builds the same `window.term` over it
type NativeHalf = { post: (text: string) => void }

declare global {
  interface Window {
    __term_native?: NativeHalf
  }
}

function adopt(): TermBridge | undefined {
  const native = window.__term_native
  if (!native) {
    return undefined
  }
  let replyHandler: ((message: Reply) => void) | null = null
  let pushHandler: ((name: string, text: string) => void) | null = null
  const term: TermBridge = {
    post: text => native.post(String(text)),
    reply: message => replyHandler?.(message),
    push: (name, text) => pushHandler?.(name, text),
    get onReply() {
      return replyHandler
    },
    set onReply(fn: ((message: Reply) => void) | null) {
      if (replyHandler === null) {
        replyHandler = fn
      }
    },
    get onPush() {
      return pushHandler
    },
    set onPush(fn: ((name: string, text: string) => void) | null) {
      if (pushHandler === null) {
        pushHandler = fn
      }
    },
  }
  Object.freeze(term)
  Object.defineProperty(window, 'term', {
    value: term,
    writable: false,
    configurable: false,
    enumerable: true,
  })
  return term
}

function install(): TermBridge {
  const term = window.term ?? adopt()
  if (!term) {
    throw new Error(
      'This page is not inside a cask: window.term is missing',
    )
  }
  if (!installed) {
    installed = true
    term.onReply = settle
    term.onPush = pushed
    try {
      Object.freeze(term)
    } catch {}
    // a page that throws inside a WebView is invisible from outside it. Every uncaught error and every rejected
    // promise nobody caught goes to the cask's log, where CASK_TRACE and the test runner can read it
    window.addEventListener('error', event => {
      log(
        `page error: ${event.message} at ${event.filename}:${event.lineno}`,
      )
    })
    window.addEventListener('unhandledrejection', event => {
      const reason = event.reason
      log(
        `page rejection: ${reason instanceof Error ? `${reason.message}\n${reason.stack ?? ''}` : String(reason)}`,
      )
    })
  }
  return term
}

// Handle lifetime (native-dom-0017). A handle is a value the cask keeps for the page under an id, and the page holds
// the id. When the page lets go of the object carrying an id and the WebView collects it, the cask is told to let go
// too, so a page that queries in a loop for a day does not grow the cask's table for a day. This is Expo's
// SharedObject lifetime (expo-modules-core/common/cpp/SharedObject.cpp: a destructor that deletes the registry entry)
// over a JSON bridge, where FinalizationRegistry is the destructor. Collection is the engine's to schedule, so a
// release may come late and never comes early; `release` lets a page say it at once.
const handles =
  typeof FinalizationRegistry === 'function'
    ? new FinalizationRegistry<{ form: string; handle: string }>(
        held => {
          const term = window.term
          if (term) {
            term.post(
              JSON.stringify({
                id: '',
                command: 'cask_release',
                arguments: held,
              }),
            )
          }
        },
      )
    : undefined

export const bridge = {
  log,

  // register a handle the page just received, so its collection releases it in the cask
  held(form: string, value: object, handle: string): void {
    handles?.register(value, { form, handle }, value)
  },

  // let a handle go now rather than at collection, and stop watching it. A round trip, not a post: the cask answers
  // each message in a task of its own, so a release posted and not waited for could be overtaken by the very next
  // call using the handle, which the cask then answered. Waiting for the cask's reply is what makes "a use after
  // release is refused" true (native-dom-0019 found it, when the dispatcher gained a suspension point)
  release(
    form: string,
    value: object,
    handle: string,
  ): Promise<unknown> {
    handles?.unregister(value)
    return bridge.invoke('cask_release', { form, handle })
  },

  // how many events the cask has pushed whose name begins `<kind>/`, or is `kind`
  pushes(kind: string): number {
    return counts.get(kind) ?? 0
  },

  // receive every event the cask pushes under `name`; returns an unsubscribe function
  listen(name: string, handler: (text: string) => void): () => void {
    install()
    listeners.set(name, [...(listeners.get(name) ?? []), handler])
    return () => {
      const current = listeners.get(name)
      if (!current) {
        return
      }
      const next = current.filter(fn => fn !== handler)
      if (next.length === 0) {
        listeners.delete(name)
      } else {
        listeners.set(name, next)
      }
    }
  },

  // a device watcher answered by the cask's process (term-device-layer-0002). The handler is a function, which does
  // not cross, so it stays here under a watch id, and the cask is asked to watch for that id: it calls the platform's
  // own watcher and pushes each answer back as the event `term-watch/<id>`. A cask that cannot (no device host, as
  // on Linux and Windows, or a window it does not know) answers `unhosted`, and the page watches on its own host
  // through `fallback`, which is the browser's watcher. Answers the drop: it stops the events at once, then lets the
  // cask's watch go (or the page's own). A drop that comes before the cask's reply is sent again once it arrives,
  // since the cask answers each message in a task of its own and may start the watch after it heard the drop
  watch(
    command: string,
    handler: (value: string) => unknown,
    fallback: (handler: (value: string) => unknown) => () => unknown,
  ): () => void {
    const id = `w${nextId()}`
    const name = `term-watch/${id}`
    let dropped = false
    let local: (() => unknown) | undefined
    const heard = (text: string): void => {
      if (!dropped) {
        handler(text)
      }
    }

    bridge.listen(name, heard)

    const page = (): void => {
      if (!dropped && !local) {
        listeners.delete(name)
        local = fallback(handler)
      }
    }

    bridge.invoke(command, { watch: id }).then(reply => {
      if (reply === 'unhosted') {
        page()
      } else if (dropped) {
        bridge
          .invoke('cask_unwatch', { watch: id })
          .catch(() => undefined)
      }
    }, page)

    return () => {
      if (dropped) {
        return
      }
      dropped = true
      listeners.delete(name)
      if (local) {
        local()
      } else {
        bridge
          .invoke('cask_unwatch', { watch: id })
          .catch(() => undefined)
      }
    }
  },

  // send a command to the cask and wait for its reply. Rejects with the cask's exception carrier when the command
  // raised, when the cask refused a command its allowlist does not hold, or when the request exceeds `timeoutMs`
  invoke(
    command: string,
    args: unknown,
    timeoutMs: number = DEFAULT_INVOKE_TIMEOUT_MS,
  ): Promise<unknown> {
    const term = install()
    const id = nextId()
    return new Promise((resolve, reject) => {
      const entry: Pending = { resolve, reject }
      if (timeoutMs > 0 && Number.isFinite(timeoutMs)) {
        entry.timer = setTimeout(() => {
          if (pending.delete(id)) {
            reject(
              exceptionOf(
                `timeout: cask bridge request '${command}' timed out after ${timeoutMs}ms`,
              ),
            )
          }
        }, timeoutMs)
      }
      pending.set(id, entry)
      try {
        term.post(JSON.stringify({ id, command, arguments: args }))
      } catch (error) {
        if (pending.delete(id) && entry.timer !== undefined) {
          clearTimeout(entry.timer)
        }
        reject(error)
      }
    })
  },

  // a command whose reply is text, typed for the natives that return one
  async invokeText(command: string, args: unknown): Promise<string> {
    const value = await bridge.invoke(command, args)
    return typeof value === 'string' ? value : String(value ?? '')
  },

  // a command whose reply is a boolean
  async invokeBoolean(
    command: string,
    args: unknown,
  ): Promise<boolean> {
    return Boolean(await bridge.invoke(command, args))
  },

  // a command whose reply is an integer
  async invokeNumber(command: string, args: unknown): Promise<number> {
    return Math.trunc(Number(await bridge.invoke(command, args)) || 0)
  },

  // a command whose reply is a decimal
  async invokeDecimal(command: string, args: unknown): Promise<number> {
    return Number(await bridge.invoke(command, args)) || 0
  },

  // a command with no reply worth keeping
  async invokeVoid(command: string, args: unknown): Promise<void> {
    await bridge.invoke(command, args)
  },
}
