// minimal-shim-ok: browser Fetch ReadableStream, credentials, AbortSignal, and binary/FormData body bridge
// HTTP exchanges over the page's fetch, held by number, as the node shim holds them. A page's fetch answers a redirect
// under `manual` as an opaque one (status 0, no headers), so a page sees no hop to follow: only node and the native
// backends answer it as it is. `open` sends the request, its body as bytes (none when empty), redirects followed only
// under `follow`, and answers `ok`, the exchange's number, the status, then each response header as a lower-case name
// and its value; or `timeout` / `outage` and the host's message. The body stays unread: `read` drains up to `room`
// bytes of it, `readPart` takes the next available bytes as they arrive (at most `room`, waiting at most `pieceTimeout`
// ms when non-negative, answering buffered bytes before any drop fault), `fault` says after each read whether it broke
// off (and lets go of an exchange whose body ended), `cancel` lets it go unread and aborts the underlying controller.
//
// Deadlines use monotonic `performance.now()` (matching Node, Rust `Instant::now()`, Swift `DispatchTime.now()`, and
// Kotlin `System.nanoTime()`), so NTP and manual wall-clock adjustments cannot shorten or extend active timeouts.
// Browser tab-suspension caveat: browsers may throttle `setTimeout` and pause `performance.now()` progression while a
// tab is frozen or the host OS sleeps, so elapsed deadlines reflect active page monotonic time rather than suspended
// wall time. `rest` uses a private subarray cursor with geometric compaction above 64 KiB so small repeated reads stay
// linear. The public http module (base/code/network/http.term) raises from these, so every backend answers alike.

type HttpExchangeHeld = {
  reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  rest: Uint8Array
  ended: boolean
  pendingFault: string[] | undefined
  done: boolean
  fault: string[]
  deadline: number
  timeout: number
  controller: AbortController
  overallTimer: ReturnType<typeof setTimeout> | undefined
  timedOut: boolean
  cancelled: boolean
  detachExternalAbort: (() => void) | undefined
}

const HTTP_EXCHANGE_COMPACT_THRESHOLD = 65536

const httpExchangeHeld = new Map<number, HttpExchangeHeld>()
let httpExchangeNext = 0

// Monotonic millisecond clock immune to wall-clock / NTP jumps. Note that frozen background
// browser tabs or OS sleep may pause monotonic clock progression alongside timer clamping.
const httpExchangeNow = (): number => performance.now()

const httpExchangeDisarm = (held: HttpExchangeHeld): void => {
  if (held.overallTimer !== undefined) {
    clearTimeout(held.overallTimer)
    held.overallTimer = undefined
  }
  if (held.detachExternalAbort !== undefined) {
    held.detachExternalAbort()
    held.detachExternalAbort = undefined
  }
}

// Keep the unread tail private. Release backing stores on exhaustion and compact
// geometrically once an oversized (>64 KiB) backing store drops to <= 1/8 live bytes.
const httpExchangeRetainTail = (tail: Uint8Array, copyFresh: boolean): Uint8Array => {
  if (tail.length === 0) {
    return new Uint8Array(0)
  }
  if (copyFresh) {
    return new Uint8Array(tail)
  }
  if (
    tail.buffer.byteLength > HTTP_EXCHANGE_COMPACT_THRESHOLD &&
    tail.length * 8 <= tail.buffer.byteLength
  ) {
    return new Uint8Array(tail)
  }
  return tail
}

const httpExchangeJoinMany = (parts: Uint8Array[], total: number): Uint8Array => {
  if (total <= 0 || parts.length === 0) {
    return new Uint8Array(0)
  }
  if (parts.length === 1) {
    return httpExchangeRetainTail(parts[0]!, true)
  }
  const out = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

// a timeout is the signal's TimeoutError (or the AbortError of an older engine), anything else an outage
const httpExchangeFailed = (problem: unknown, timedOut = false): string[] => {
  const name = (problem as { name?: unknown } | null)?.name
  const kind = timedOut || name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'outage'
  return [kind, String(problem)]
}

const httpExBrowserBlockedHost = (rawHost: string, allowLoopback: boolean): boolean => {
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

const httpExBrowserValidateUrl = (rawUrl: string, allowLoopback: boolean): string | null => {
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
    if (rawHost.length > 0 && httpExBrowserBlockedHost(rawHost, allowLoopback)) {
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
  if (httpExBrowserBlockedHost(parsed.hostname, allowLoopback)) {
    return `SSRF blocked: host ${parsed.hostname} is disallowed`
  }
  return null
}

const HTTP_EX_BROWSER_SENSITIVE = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'cookie2',
])

const httpExchange = {
  open: async (
    method: string,
    url: string,
    body: Uint8Array | ArrayBuffer | Blob | FormData | string,
    header: Map<string, string>,
    timeout: number,
    follow: boolean,
    externalSignal?: AbortSignal,
    credentials: 'include' | 'same-origin' | 'omit' = 'same-origin',
  ): Promise<string[]> => {
    const limit = Math.max(0, timeout)
    const deadline = httpExchangeNow() + limit
    const controller = new AbortController()
    let heldRef: HttpExchangeHeld | undefined
    let timedOut = false
    let overallTimer: ReturnType<typeof setTimeout> | undefined = setTimeout(() => {
      timedOut = true
      if (heldRef !== undefined) {
        heldRef.timedOut = true
      }
      controller.abort(new DOMException(`timed out after ${limit} ms`, 'TimeoutError'))
    }, limit)
    let detachExternalAbort: (() => void) | undefined
    if (externalSignal !== undefined) {
      if (externalSignal.aborted) {
        controller.abort(externalSignal.reason ?? new DOMException('exchange aborted', 'AbortError'))
      } else {
        const onExternalAbort = (): void => {
          controller.abort(externalSignal.reason ?? new DOMException('exchange aborted', 'AbortError'))
        }
        externalSignal.addEventListener('abort', onExternalAbort, { once: true })
        detachExternalAbort = () => {
          externalSignal.removeEventListener('abort', onExternalAbort)
        }
      }
    }
    const init: RequestInit = {
      method,
      headers: Object.fromEntries(header),
      credentials:
        credentials === 'include' || credentials === 'omit' ? credentials : 'same-origin',
      signal: controller.signal,
      redirect: follow ? 'follow' : 'manual',
    }
    if (typeof body === 'string') {
      if (body.length > 0) {
        init.body = body
      }
    } else if (body instanceof Uint8Array) {
      if (body.byteLength > 0) {
        init.body = body as Uint8Array<ArrayBuffer>
      }
    } else if (body instanceof ArrayBuffer) {
      if (body.byteLength > 0) {
        init.body = body
      }
    } else if (typeof Blob !== 'undefined' && body instanceof Blob) {
      if (body.size > 0) {
        init.body = body
      }
    } else if (typeof FormData !== 'undefined' && body instanceof FormData) {
      init.body = body
    }
    try {
      const response = await fetch(url, init)
      httpExchangeNext += 1
      const ticket = httpExchangeNext
      const ended = response.body === null
      const held: HttpExchangeHeld = {
        reader: response.body === null ? undefined : response.body.getReader(),
        rest: new Uint8Array(0),
        ended,
        pendingFault: undefined,
        done: false,
        fault: ['', ''],
        deadline,
        timeout: limit,
        controller,
        overallTimer,
        timedOut,
        cancelled: false,
        detachExternalAbort,
      }
      heldRef = held
      if (ended) {
        httpExchangeDisarm(held)
      }
      httpExchangeHeld.set(ticket, held)
      const out = ['ok', String(ticket), String(response.status)]
      response.headers.forEach((value, name) => {
        out.push(name.toLowerCase(), value)
      })
      return out
    } catch (problem) {
      if (overallTimer !== undefined) {
        clearTimeout(overallTimer)
        overallTimer = undefined
      }
      if (detachExternalAbort !== undefined) {
        detachExternalAbort()
        detachExternalAbort = undefined
      }
      return httpExchangeFailed(problem, timedOut)
    }
  },

  openPinned: async (
    method: string,
    url: string,
    body: Uint8Array | ArrayBuffer | Blob | FormData | string,
    header: Map<string, string> | undefined,
    timeout: number,
    follow: boolean,
    allowLoopback = false,
    externalSignal?: AbortSignal,
    credentials: 'include' | 'same-origin' | 'omit' = 'same-origin',
  ): Promise<string[]> => {
    const initialErr = httpExBrowserValidateUrl(url, allowLoopback)
    if (initialErr !== null) {
      return ['refused', initialErr]
    }
    if (!follow) {
      return httpExchange.open(method, url, body, header, timeout, false, externalSignal, credentials)
    }
    let currentUrl = url
    let currentMethod = method.toUpperCase()
    let currentBody: Uint8Array | ArrayBuffer | Blob | FormData | string = body
    const outgoing = new Map<string, string>()
    if (header !== undefined && header !== null) {
      for (const [name, value] of header) {
        outgoing.set(name, value)
      }
    }
    for (let hop = 0; hop <= 10; hop += 1) {
      const hopErr = httpExBrowserValidateUrl(currentUrl, allowLoopback)
      if (hopErr !== null) {
        return ['refused', hopErr]
      }
      const opened = await httpExchange.open(
        currentMethod,
        currentUrl,
        currentBody,
        outgoing,
        timeout,
        false,
        externalSignal,
        credentials,
      )
      if (opened[0] !== 'ok') return opened
      const ticket = Number(opened[1] ?? 0)
      const status = Number(opened[2] ?? 0)
      if (status === 0) {
        httpExchange.cancel(ticket)
        return ['refused', 'SSRF blocked: opaque cross-origin redirect cannot be verified']
      }
      let loc = ''
      for (let at = 3; at + 1 < opened.length; at += 2) {
        if (opened[at] === 'location') {
          loc = opened[at + 1] ?? ''
          break
        }
      }
      if (
        (status === 301 || status === 302 || status === 303 || status === 307 || status === 308) &&
        loc.length > 0
      ) {
        httpExchange.cancel(ticket)
        if (hop >= 10) return ['outage', 'too many redirects']
        const prevOrigin = new URL(currentUrl).origin
        const nextUrl = new URL(loc, currentUrl)
        if (nextUrl.origin !== prevOrigin) {
          for (const key of Array.from(outgoing.keys())) {
            if (HTTP_EX_BROWSER_SENSITIVE.has(key.toLowerCase())) {
              outgoing.delete(key)
            }
          }
        }
        if (status === 303 || ((status === 301 || status === 302) && currentMethod === 'POST')) {
          currentMethod = 'GET'
          currentBody = new Uint8Array(0)
        }
        currentUrl = nextUrl.href
        continue
      }
      return opened
    }
    return ['outage', 'too many redirects']
  },

  read: async (ticket: number, room: number): Promise<Uint8Array> => {
    const held = httpExchangeHeld.get(ticket)
    if (held === undefined) {
      return new Uint8Array(0)
    }
    // a body already read to its end, asked again: gone, as `fault` then says
    if (held.done) {
      httpExchangeDisarm(held)
      httpExchangeHeld.delete(ticket)
      return new Uint8Array(0)
    }
    held.fault = ['', '']
    const want = Math.max(0, Math.floor(room))
    if (want === 0) {
      return new Uint8Array(0)
    }
    // Fast path: already have enough buffered bytes to satisfy `want` without touching the stream.
    if (held.rest.length >= want) {
      const out = held.rest.slice(0, want)
      held.rest = httpExchangeRetainTail(held.rest.subarray(want), false)
      if (held.reader === undefined && held.rest.length === 0 && held.pendingFault === undefined) {
        held.done = true
        httpExchangeDisarm(held)
      }
      return out
    }
    const parts: Uint8Array[] = []
    let total = 0
    if (held.rest.length > 0) {
      parts.push(held.rest)
      total += held.rest.length
      held.rest = new Uint8Array(0)
    }
    if (held.pendingFault !== undefined) {
      held.fault = held.pendingFault
      held.pendingFault = undefined
      held.reader = undefined
      held.ended = true
      httpExchangeDisarm(held)
    } else {
      try {
        while (held.reader !== undefined && total < want) {
          const chunk = await held.reader.read()
          if (chunk.done) {
            held.reader = undefined
            held.ended = true
            httpExchangeDisarm(held)
            break
          }
          if (chunk.value !== undefined && chunk.value.length > 0) {
            parts.push(chunk.value)
            total += chunk.value.length
          }
        }
      } catch (problem) {
        held.fault = httpExchangeFailed(problem, held.timedOut)
        held.reader = undefined
        held.ended = true
        httpExchangeDisarm(held)
      }
    }
    const out = new Uint8Array(Math.min(total, want))
    let at = 0
    const remainderParts: Uint8Array[] = []
    let remainderTotal = 0
    for (const part of parts) {
      if (at >= out.length) {
        remainderParts.push(part)
        remainderTotal += part.length
        continue
      }
      const take = part.subarray(0, out.length - at)
      out.set(take, at)
      at += take.length
      if (take.length < part.length) {
        const leftover = part.subarray(take.length)
        remainderParts.push(leftover)
        remainderTotal += leftover.length
      }
    }
    held.rest = httpExchangeJoinMany(remainderParts, remainderTotal)
    if (held.reader === undefined && held.rest.length === 0) {
      held.done = true
      httpExchangeDisarm(held)
    }
    return out
  },

  readPart: async (ticket: number, room: number, pieceTimeout: number): Promise<Uint8Array> => {
    const held = httpExchangeHeld.get(ticket)
    if (held === undefined) {
      return new Uint8Array(0)
    }
    if (held.done) {
      httpExchangeDisarm(held)
      httpExchangeHeld.delete(ticket)
      return new Uint8Array(0)
    }
    held.fault = ['', '']
    const want = Math.max(0, Math.floor(room))
    if (held.rest.length > 0) {
      if (want === 0) {
        return new Uint8Array(0)
      }
      const take = Math.min(want, held.rest.length)
      const out = held.rest.slice(0, take)
      // Keep the tail private. Release oversized backing stores geometrically.
      held.rest = httpExchangeRetainTail(held.rest.subarray(take), false)
      return out
    }
    if (held.pendingFault !== undefined) {
      held.fault = held.pendingFault
      held.pendingFault = undefined
      held.done = true
      held.reader = undefined
      httpExchangeDisarm(held)
      return new Uint8Array(0)
    }
    if (held.ended || held.reader === undefined) {
      held.done = true
      httpExchangeDisarm(held)
      return new Uint8Array(0)
    }
    if (want === 0) {
      return new Uint8Array(0)
    }
    const now = httpExchangeNow()
    const overallLeft = held.deadline - now
    if (overallLeft <= 0) {
      const reader = held.reader
      held.reader = undefined
      held.done = true
      held.timedOut = true
      held.fault = ['timeout', `timed out after ${held.timeout} ms`]
      httpExchangeDisarm(held)
      held.controller.abort(new DOMException(`timed out after ${held.timeout} ms`, 'TimeoutError'))
      reader.cancel().catch(() => undefined)
      return new Uint8Array(0)
    }
    const pieceWins = pieceTimeout >= 0 && pieceTimeout < overallLeft
    const waitMs = pieceWins ? pieceTimeout : overallLeft
    if (waitMs <= 0) {
      const reader = held.reader
      held.reader = undefined
      held.done = true
      held.timedOut = true
      held.fault = pieceWins
        ? ['timeout-part', `timed out after ${Math.max(0, pieceTimeout)} ms`]
        : ['timeout', `timed out after ${held.timeout} ms`]
      httpExchangeDisarm(held)
      held.controller.abort(new DOMException(held.fault[1], 'TimeoutError'))
      reader.cancel().catch(() => undefined)
      return new Uint8Array(0)
    }
    const deadlineAt = now + waitMs
    while (held.reader !== undefined) {
      const left = deadlineAt - httpExchangeNow()
      if (left <= 0) {
        const reader = held.reader
        held.reader = undefined
        held.done = true
        held.timedOut = true
        held.fault = pieceWins
          ? ['timeout-part', `timed out after ${Math.max(0, pieceTimeout)} ms`]
          : ['timeout', `timed out after ${held.timeout} ms`]
        httpExchangeDisarm(held)
        held.controller.abort(new DOMException(held.fault[1], 'TimeoutError'))
        reader.cancel().catch(() => undefined)
        return new Uint8Array(0)
      }
      let timer: ReturnType<typeof setTimeout> | undefined
      let timedOut = false
      const readPromise = held.reader.read()
      readPromise.catch(() => undefined)
      const timerPromise = new Promise<null>(resolve => {
        timer = setTimeout(() => {
          timedOut = true
          resolve(null)
        }, left)
      })
      try {
        const result = await Promise.race([readPromise, timerPromise])
        if (timer !== undefined) {
          clearTimeout(timer)
        }
        if (timedOut || result === null) {
          const reader = held.reader
          held.reader = undefined
          held.done = true
          held.timedOut = true
          held.fault = pieceWins
            ? ['timeout-part', `timed out after ${Math.max(0, pieceTimeout)} ms`]
            : ['timeout', `timed out after ${held.timeout} ms`]
          httpExchangeDisarm(held)
          held.controller.abort(new DOMException(held.fault[1], 'TimeoutError'))
          reader.cancel().catch(() => undefined)
          return new Uint8Array(0)
        }
        if (result.done) {
          held.reader = undefined
          held.ended = true
          held.done = true
          httpExchangeDisarm(held)
          return new Uint8Array(0)
        }
        const value = result.value
        if (value === undefined || value.length === 0) {
          continue
        }
        if (value.length <= want) {
          return value.slice()
        }
        held.rest = httpExchangeRetainTail(value.subarray(want), true)
        return value.slice(0, want)
      } catch (problem) {
        if (timer !== undefined) {
          clearTimeout(timer)
        }
        held.fault = httpExchangeFailed(problem, held.timedOut)
        held.reader = undefined
        held.ended = true
        held.done = true
        httpExchangeDisarm(held)
        return new Uint8Array(0)
      }
    }
    held.done = true
    httpExchangeDisarm(held)
    return new Uint8Array(0)
  },

  fault: (ticket: number): string[] => {
    const held = httpExchangeHeld.get(ticket)
    if (held === undefined) {
      return ['gone', `no exchange ${ticket} is held`]
    }
    if (held.done) {
      httpExchangeDisarm(held)
      httpExchangeHeld.delete(ticket)
    }
    return held.fault
  },

  cancel: (ticket: number): void => {
    const held = httpExchangeHeld.get(ticket)
    httpExchangeHeld.delete(ticket)
    if (held !== undefined) {
      held.cancelled = true
      held.rest = new Uint8Array(0)
      httpExchangeDisarm(held)
      held.controller.abort(new DOMException('exchange cancelled', 'AbortError'))
      if (held.reader !== undefined) {
        const reader = held.reader
        held.reader = undefined
        reader.cancel().catch(() => undefined)
      }
    }
  },
}
