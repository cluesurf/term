// minimal-shim-ok: browser Fetch, AbortController, credentials, and ReadableStream host primitives
// The HTTP primitive over the browser Fetch API. `request` preserves the flat text-list contract
// (`['ok', status, body, ...lowerHeaders]` or `['timeout' | 'outage', message]`) while adding
// binary/multipart bodies, explicit credentials policy, AbortController handles, and streaming
// ReadableStream chunk consumption (`fetchStream`, `readStreamChunk`, `cancelStream`).
type HttpRequestBody = string | Uint8Array | ArrayBuffer | Blob | FormData
type HttpCredentialsPolicy = 'include' | 'same-origin' | 'omit'

type HttpComposedSignal = {
  signal: AbortSignal
  controller: AbortController
  didTimeout: () => boolean
  cleanup: () => void
}

type HttpStreamEntry = {
  reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  composed: HttpComposedSignal
  done: boolean
  fault: Array<string>
}

const httpAbortControllers = new Map<number, AbortController>()
const httpStreamEntries = new Map<number, HttpStreamEntry>()
let httpHandleSequence = 0

const normalizeHttpCredentials = (credentials?: HttpCredentialsPolicy): RequestCredentials =>
  credentials === 'include' || credentials === 'omit' ? credentials : 'same-origin'

const attachHttpBody = (init: RequestInit, body: HttpRequestBody): void => {
  if (typeof body === 'string') {
    if (body.length > 0) {
      init.body = body
    }
    return
  }
  if (body instanceof Uint8Array) {
    if (body.byteLength > 0) {
      init.body = body as Uint8Array<ArrayBuffer>
    }
    return
  }
  if (body instanceof ArrayBuffer) {
    if (body.byteLength > 0) {
      init.body = body
    }
    return
  }
  if (typeof Blob !== 'undefined' && body instanceof Blob) {
    if (body.size > 0) {
      init.body = body
    }
    return
  }
  if (typeof FormData !== 'undefined' && body instanceof FormData) {
    init.body = body
  }
}

const buildHttpHeaders = (header: Map<string, string>): Record<string, string> => {
  const headers: Record<string, string> = {}
  for (const [name, value] of header) {
    headers[name] = value
  }
  return headers
}

const resolveExternalSignal = (external?: AbortSignal | number): AbortSignal | undefined => {
  if (external === undefined) {
    return undefined
  }
  if (typeof external === 'number') {
    return httpAbortControllers.get(external)?.signal
  }
  return external
}

const composeHttpSignal = (
  timeout: number,
  external?: AbortSignal | number,
): HttpComposedSignal => {
  const limit = Math.max(0, timeout)
  const controller = new AbortController()
  let timedOut = false
  let timer: ReturnType<typeof setTimeout> | undefined = setTimeout(() => {
    timedOut = true
    controller.abort(new DOMException(`timed out after ${limit} ms`, 'TimeoutError'))
  }, limit)

  const externalSignal = resolveExternalSignal(external)
  let detachExternal: (() => void) | undefined
  if (externalSignal !== undefined) {
    const forwardAbort = (): void => {
      controller.abort(externalSignal.reason ?? new DOMException('request aborted', 'AbortError'))
    }
    if (externalSignal.aborted) {
      forwardAbort()
    } else {
      externalSignal.addEventListener('abort', forwardAbort, { once: true })
      detachExternal = () => {
        externalSignal.removeEventListener('abort', forwardAbort)
      }
    }
  }

  const cleanup = (): void => {
    if (timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }
    if (detachExternal !== undefined) {
      detachExternal()
      detachExternal = undefined
    }
  }

  return {
    signal: controller.signal,
    controller,
    didTimeout: () => timedOut,
    cleanup,
  }
}

const classifyHttpError = (error: unknown, timedOut: boolean): Array<string> => {
  const name = (error as { name?: unknown } | null)?.name
  const kind = timedOut || name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'outage'
  return [kind, String(error)]
}

const http = {
  createAbortController: (): number => {
    httpHandleSequence += 1
    httpAbortControllers.set(httpHandleSequence, new AbortController())
    return httpHandleSequence
  },

  abortController: (handle: number, reason?: string): void => {
    const controller = httpAbortControllers.get(handle)
    if (controller !== undefined && !controller.signal.aborted) {
      controller.abort(new DOMException(reason ?? 'request aborted', 'AbortError'))
    }
  },

  isAborted: (handle: number): boolean => {
    const controller = httpAbortControllers.get(handle)
    return controller !== undefined ? controller.signal.aborted : true
  },

  getAbortSignal: (handle: number): AbortSignal | undefined =>
    httpAbortControllers.get(handle)?.signal,

  releaseAbortController: (handle: number): void => {
    httpAbortControllers.delete(handle)
  },

  request: async (
    method: string,
    url: string,
    body: HttpRequestBody,
    header: Map<string, string>,
    timeout: number,
    credentials?: HttpCredentialsPolicy,
    signal?: AbortSignal | number,
  ): Promise<Array<string>> => {
    const composed = composeHttpSignal(timeout, signal)
    const init: RequestInit = {
      method,
      headers: buildHttpHeaders(header),
      credentials: normalizeHttpCredentials(credentials),
      signal: composed.signal,
    }
    attachHttpBody(init, body)

    try {
      const response = await fetch(url, init)
      const text = await response.text()
      const out = ['ok', String(response.status), text]
      response.headers.forEach((value, name) => {
        out.push(name.toLowerCase(), value)
      })
      return out
    } catch (error) {
      return classifyHttpError(error, composed.didTimeout())
    } finally {
      composed.cleanup()
    }
  },

  fetchStream: async (
    method: string,
    url: string,
    body: HttpRequestBody,
    header: Map<string, string>,
    timeout: number,
    credentials?: HttpCredentialsPolicy,
    signal?: AbortSignal | number,
  ): Promise<Array<string>> => {
    const composed = composeHttpSignal(timeout, signal)
    const init: RequestInit = {
      method,
      headers: buildHttpHeaders(header),
      credentials: normalizeHttpCredentials(credentials),
      signal: composed.signal,
    }
    attachHttpBody(init, body)

    try {
      const response = await fetch(url, init)
      httpHandleSequence += 1
      const handle = httpHandleSequence
      const reader = response.body === null ? undefined : response.body.getReader()
      const done = reader === undefined
      if (done) {
        composed.cleanup()
      }
      httpStreamEntries.set(handle, {
        reader,
        composed,
        done,
        fault: ['', ''],
      })
      const out = ['ok', String(handle), String(response.status)]
      response.headers.forEach((value, name) => {
        out.push(name.toLowerCase(), value)
      })
      return out
    } catch (error) {
      composed.cleanup()
      return classifyHttpError(error, composed.didTimeout())
    }
  },

  readStreamChunk: async (handle: number): Promise<Uint8Array> => {
    const entry = httpStreamEntries.get(handle)
    if (entry === undefined || entry.done || entry.reader === undefined) {
      if (entry !== undefined) {
        entry.composed.cleanup()
        httpStreamEntries.delete(handle)
      }
      return new Uint8Array(0)
    }

    try {
      while (true) {
        const result = await entry.reader.read()
        if (result.done) {
          entry.reader = undefined
          entry.done = true
          entry.composed.cleanup()
          httpStreamEntries.delete(handle)
          return new Uint8Array(0)
        }
        if (result.value !== undefined && result.value.byteLength > 0) {
          return result.value
        }
      }
    } catch (error) {
      entry.fault = classifyHttpError(error, entry.composed.didTimeout())
      entry.reader = undefined
      entry.done = true
      entry.composed.cleanup()
      return new Uint8Array(0)
    }
  },

  streamStatus: (handle: number): Array<string> => {
    const entry = httpStreamEntries.get(handle)
    if (entry === undefined) {
      return ['gone', '']
    }
    if (entry.fault[0] !== '') {
      const fault = entry.fault
      httpStreamEntries.delete(handle)
      return fault
    }
    if (entry.done) {
      httpStreamEntries.delete(handle)
      return ['done', '']
    }
    return ['open', '']
  },

  cancelStream: (handle: number): void => {
    const entry = httpStreamEntries.get(handle)
    httpStreamEntries.delete(handle)
    if (entry !== undefined) {
      entry.done = true
      entry.composed.cleanup()
      entry.composed.controller.abort(new DOMException('stream cancelled', 'AbortError'))
      if (entry.reader !== undefined) {
        const reader = entry.reader
        entry.reader = undefined
        reader.cancel().catch(() => undefined)
      }
    }
  },
}
