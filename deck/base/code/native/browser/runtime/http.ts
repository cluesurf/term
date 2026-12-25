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
  if (name === 'HttpBrowserRefusalError') {
    return ['refused', String(error)]
  }
  const kind = timedOut || name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'outage'
  return [kind, String(error)]
}

const browserHttpIsBlockedHost = (rawHost: string, allowLoopback: boolean): boolean => {
  const trimmed = rawHost.trim().toLowerCase()
  if (trimmed.length === 0) return true
  let host = trimmed
  if (host.startsWith('[')) {
    if (!host.endsWith(']')) return true
    host = host.slice(1, -1)
  }
  const zone = host.indexOf('%')
  if (zone >= 0) host = host.slice(0, zone)
  while (host.endsWith('.')) host = host.slice(0, -1)
  if (host.length === 0 || host.startsWith('-') || host.includes('[') || host.includes(']')) {
    return true
  }
  if (
    host === 'metadata.google.internal' ||
    host === 'metadata.goog' ||
    host === 'metadata' ||
    host === 'instance-data' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true
  }
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === 'localhost.localdomain' ||
    host === 'ip6-localhost' ||
    host === 'ip6-loopback'
  ) {
    return !allowLoopback
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    const parts = host.split('.')
    if (parts.some(p => p.length > 1 && p.startsWith('0'))) return true
    const octets = parts.map(Number)
    if (octets.some(o => o < 0 || o > 255)) return true
    const [a, b, c] = octets as [number, number, number, number]
    if (a === 127) return !allowLoopback
    if (a === 0 || a === 10 || a >= 224) return true
    if (a === 100 && b >= 64 && b <= 127) return true
    if (a === 169 && b === 254) return true
    if (a === 172 && b >= 16 && b <= 31) return true
    if (a === 192 && (b === 168 || (b === 0 && c === 0))) return true
    if (a === 198 && (b === 18 || b === 19)) return true
    return false
  }
  if (/^(?:0x[0-9a-f]+|0[0-7]+|\d+)(?:\.(?:0x[0-9a-f]+|0[0-7]+|\d+)){0,3}$/.test(host)) {
    return true
  }
  if (host.includes(':')) {
    if (host === '::1' || host === '0:0:0:0:0:0:0:1') return !allowLoopback
    if (
      host === '::' ||
      host.startsWith('::ffff:') ||
      host.startsWith('0:0:0:0:0:ffff:') ||
      host.startsWith('64:ff9b:') ||
      host.startsWith('2002:') ||
      host.startsWith('100::') ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe8') ||
      host.startsWith('fe9') ||
      host.startsWith('fea') ||
      host.startsWith('feb') ||
      host.startsWith('fec') ||
      host.startsWith('fed') ||
      host.startsWith('fee') ||
      host.startsWith('fef') ||
      host.startsWith('ff')
    ) {
      return true
    }
    return false
  }
  return false
}

const browserHttpValidatePinnedUrl = (rawUrl: string, allowLoopback: boolean): string | null => {
  const cleaned = rawUrl.trim()
  if (cleaned.length === 0) return 'SSRF blocked: URL is empty'
  for (let i = 0; i < cleaned.length; i += 1) {
    const c = cleaned.charCodeAt(i)
    if (c < 32 || c === 127) return 'SSRF blocked: URL contains control characters'
  }
  const sep = cleaned.indexOf('://')
  if (sep > 0) {
    const after = cleaned.slice(sep + 3)
    const end = Math.min(
      ...['/', '?', '#'].map(ch => {
        const idx = after.indexOf(ch)
        return idx < 0 ? after.length : idx
      }),
    )
    const authority = after.slice(0, end)
    if (authority.includes('@')) return 'SSRF blocked: URL credentials are disallowed'
    const rawHost = authority.startsWith('[')
      ? authority.slice(0, authority.indexOf(']') + 1 || authority.length)
      : authority.split(':')[0] ?? ''
    if (rawHost.length > 0 && browserHttpIsBlockedHost(rawHost, allowLoopback)) {
      return `SSRF blocked: host ${rawHost} is disallowed`
    }
  }
  let parsed: URL
  try {
    parsed = new URL(cleaned)
  } catch {
    return 'SSRF blocked: invalid URL'
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return `SSRF blocked: disallowed scheme ${parsed.protocol}`
  }
  if (parsed.username.length > 0 || parsed.password.length > 0) {
    return 'SSRF blocked: URL credentials are disallowed'
  }
  if (browserHttpIsBlockedHost(parsed.hostname, allowLoopback)) {
    return `SSRF blocked: host ${parsed.hostname} is disallowed`
  }
  return null
}

const BROWSER_HTTP_SENSITIVE_HEADERS = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'cookie2',
])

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

  requestPinned: async (
    method: string,
    url: string,
    body: HttpRequestBody,
    header: Map<string, string> | undefined,
    timeout: number,
    allowLoopback = false,
    credentials?: HttpCredentialsPolicy,
    signal?: AbortSignal | number,
  ): Promise<Array<string>> => {
    const initialErr = browserHttpValidatePinnedUrl(url, allowLoopback)
    if (initialErr !== null) {
      return ['refused', initialErr]
    }
    const composed = composeHttpSignal(timeout, signal)
    let currentUrl = url
    let currentMethod = method.toUpperCase()
    let currentBody: HttpRequestBody | undefined = body
    const outgoing = new Map<string, string>()
    if (header !== undefined && header !== null) {
      for (const [name, value] of header) {
        outgoing.set(name, value)
      }
    }

    try {
      for (let hop = 0; hop <= 10; hop += 1) {
        const hopErr = browserHttpValidatePinnedUrl(currentUrl, allowLoopback)
        if (hopErr !== null) {
          return ['refused', hopErr]
        }
        const prevOrigin = new URL(currentUrl).origin
        const init: RequestInit = {
          method: currentMethod,
          headers: buildHttpHeaders(outgoing),
          credentials: normalizeHttpCredentials(credentials),
          signal: composed.signal,
          redirect: 'manual',
        }
        if (currentBody !== undefined) {
          attachHttpBody(init, currentBody)
        }
        const response = await fetch(currentUrl, init)
        if (response.type === 'opaqueredirect') {
          return ['refused', 'SSRF blocked: opaque cross-origin redirect cannot be verified']
        }
        const loc = response.headers.get('location')
        if (
          (response.status === 301 ||
            response.status === 302 ||
            response.status === 303 ||
            response.status === 307 ||
            response.status === 308) &&
          loc !== null &&
          loc.length > 0
        ) {
          if (hop >= 10) {
            return ['outage', 'too many redirects']
          }
          const nextUrl = new URL(loc, currentUrl)
          if (nextUrl.origin !== prevOrigin) {
            for (const key of Array.from(outgoing.keys())) {
              if (BROWSER_HTTP_SENSITIVE_HEADERS.has(key.toLowerCase())) {
                outgoing.delete(key)
              }
            }
          }
          if (
            response.status === 303 ||
            ((response.status === 301 || response.status === 302) && currentMethod === 'POST')
          ) {
            currentMethod = 'GET'
            currentBody = undefined
          }
          currentUrl = nextUrl.href
          continue
        }
        const text = await response.text()
        const out = ['ok', String(response.status), text]
        response.headers.forEach((value, name) => {
          out.push(name.toLowerCase(), value)
        })
        return out
      }
      return ['outage', 'too many redirects']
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
