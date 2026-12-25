// minimal-shim-ok: Browser Web Worker and MessageChannel runtime bridge
// Reached only through `@fate/base/native/browser/worker`.
type BrowserWorkerHandle = {
  instance: Worker | null
  queue: string[]
  head: number
  waiting: Array<() => void>
  joining: Array<() => void>
  ended: boolean
  exited: boolean
  form: string
}

type BrowserWorkerScope = {
  __fateWorkerQueue?: string[]
  __fateWorkerHead?: number
  __fateWorkerTaken?: string
  __fateWorkerClosed?: boolean
  postMessage?: (message: unknown) => void
}

const browserWorkerScope = (): BrowserWorkerScope =>
  globalThis as unknown as BrowserWorkerScope

const wakeAll = (list: Array<() => void>): void => {
  const callbacks = list.splice(0, list.length)
  for (let index = 0; index < callbacks.length; index += 1) {
    callbacks[index]!()
  }
}

const worker = {
  start: (entry: string): BrowserWorkerHandle => {
    const held: BrowserWorkerHandle = {
      instance: null,
      queue: [],
      head: 0,
      waiting: [],
      joining: [],
      ended: false,
      exited: false,
      form: '',
    }
    if (typeof Worker === 'undefined') {
      held.ended = true
      held.exited = true
      held.form = 'absence'
      return held
    }
    try {
      const targetUrl = new URL(import.meta.url)
      targetUrl.searchParams.set('__fateWorker', entry)
      const instance = new Worker(targetUrl, { type: 'module', name: entry })
      held.instance = instance
      instance.onmessage = (event: MessageEvent): void => {
        const payload = event.data as { __fateWorkerEnd?: boolean; form?: unknown } | null
        if (payload !== null && typeof payload === 'object' && payload.__fateWorkerEnd === true) {
          held.ended = true
          held.exited = true
          held.form = String(payload.form ?? '')
          wakeAll(held.waiting)
          wakeAll(held.joining)
        } else {
          held.queue.push(String(event.data))
          wakeAll(held.waiting)
        }
      }
      instance.onerror = (): void => {
        held.form = 'defect'
        held.ended = true
        held.exited = true
        wakeAll(held.waiting)
        wakeAll(held.joining)
      }
      instance.postMessage({ __fateWorkerStart: entry })
    } catch {
      held.ended = true
      held.exited = true
      held.form = 'defect'
    }
    return held
  },

  post: (held: BrowserWorkerHandle, message: string): void => {
    held.instance?.postMessage(message)
  },

  close: (held: BrowserWorkerHandle): void => {
    held.instance?.postMessage({ __fateWorkerClose: true })
  },

  take: (held: BrowserWorkerHandle): Promise<boolean> =>
    new Promise<boolean>(resolve => {
      const check = (): void => {
        if (held.head < held.queue.length) {
          resolve(true)
        } else if (held.ended) {
          resolve(false)
        } else {
          held.waiting.push(check)
        }
      }
      check()
    }),

  taken: (held: BrowserWorkerHandle): string => {
    if (held.head >= held.queue.length) {
      return ''
    }
    const item = held.queue[held.head]!
    held.head += 1
    if (held.head > 64 && held.head * 2 >= held.queue.length) {
      held.queue = held.queue.slice(held.head)
      held.head = 0
    }
    return item
  },

  join: (held: BrowserWorkerHandle): Promise<string> =>
    new Promise<string>(resolve => {
      if (held.exited) {
        held.instance?.terminate()
        resolve(held.form)
      } else {
        held.joining.push(() => {
          held.instance?.terminate()
          resolve(held.form)
        })
      }
    }),

  ownTake: (): boolean => {
    const scope = browserWorkerScope()
    const queue = scope.__fateWorkerQueue
    const head = scope.__fateWorkerHead ?? 0
    if (scope.__fateWorkerClosed === true || queue === undefined || head >= queue.length) {
      return false
    }
    scope.__fateWorkerTaken = queue[head]!
    scope.__fateWorkerHead = head + 1
    return true
  },

  ownTaken: (): string => String(browserWorkerScope().__fateWorkerTaken ?? ''),

  ownPost: (message: string): void => {
    const scope = browserWorkerScope()
    if (typeof scope.postMessage === 'function') {
      scope.postMessage(message)
    }
  },
}
