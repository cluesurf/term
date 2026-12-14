// The HTTP client primitive over the host fetch.
//
// `request` buffers the whole answer as a flat list of text: `ok`, the status, the body, then each response header as
// a lower-case name and its value; or `timeout` / `outage` and the host's message.
//
// Opt-in streaming response consumption (`openStream`, `readStreamText`, `closeStream`, `streamBufferedBytes`, and
// `requestStream`) enforces a high-water mark so slow readers apply backpressure instead of buffering unbounded bytes,
// decodes UTF-8 incrementally with `TextDecoder('utf-8', { ignoreBOM: true })` and `decode(chunk, { stream: true })` so
// multi-byte scalars split across chunks never corrupt, tracks deadlines monotonically via `performance.now()`, and
// propagates cancellation through `AbortController` / `AbortSignal`.

type HttpStreamHeld = {
  reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  rest: Uint8Array
  decoder: TextDecoder
  highWaterMark: number
  deadline: number
  timeout: number
  controller: AbortController
  overallTimer: ReturnType<typeof setTimeout> | undefined
  timedOut: boolean
  cancelled: boolean
  ended: boolean
  done: boolean
  detachExternalAbort: (() => void) | undefined
}

type HttpStreamOptions = {
  highWaterMark?: number
  overallTimeoutMs?: number
  followRedirects?: boolean
  signal?: AbortSignal
}

const HTTP_STREAM_COMPACT_THRESHOLD = 65536
const httpStreamsHeld = new Map<number, HttpStreamHeld>()
let httpStreamNext = 0

const httpNow = (): number => performance.now()

const httpRetainStreamTail = (tail: Uint8Array, copyFresh: boolean): Uint8Array => {
  if (tail.length === 0) {
    return new Uint8Array(0)
  }
  if (copyFresh) {
    return new Uint8Array(tail)
  }
  if (
    tail.buffer.byteLength > HTTP_STREAM_COMPACT_THRESHOLD &&
    tail.length * 8 <= tail.buffer.byteLength
  ) {
    return new Uint8Array(tail)
  }
  return tail
}

const httpDisarmStream = (held: HttpStreamHeld): void => {
  if (held.overallTimer !== undefined) {
    clearTimeout(held.overallTimer)
    held.overallTimer = undefined
  }
  if (held.detachExternalAbort !== undefined) {
    held.detachExternalAbort()
    held.detachExternalAbort = undefined
  }
}

const httpStreamFailure = (
  problem: unknown,
  timedOut: boolean,
  cancelled: boolean,
): Array<string> => {
  if (cancelled) {
    return ['cancelled', String(problem)]
  }
  const name = (problem as { name?: unknown } | null)?.name
  if (timedOut || name === 'TimeoutError') {
    return ['timeout', String(problem)]
  }
  if (name === 'AbortError') {
    return ['cancelled', String(problem)]
  }
  return ['outage', String(problem)]
}

const http = {
  request: async (
    method: string,
    url: string,
    body: string,
    header: Map<string, string>,
    timeout: number,
  ): Promise<Array<string>> => {
    const headers: Record<string, string> = {}

    for (const [name, value] of header) {
      headers[name] = value
    }

    const init: RequestInit = {
      method,
      headers,
      signal: AbortSignal.timeout(Math.max(0, timeout)),
    }

    if (body.length > 0) {
      init.body = body
    }

    try {
      const response = await fetch(url, init)
      const text = await response.text()
      const out = ['ok', String(response.status), text]

      response.headers.forEach((value, name) => {
        out.push(name.toLowerCase(), value)
      })

      return out
    } catch (error) {
      const name = (error as { name?: string }).name

      return [
        name === 'TimeoutError' || name === 'AbortError'
          ? 'timeout'
          : 'outage',
        String(error),
      ]
    }
  },

  openStream: async (
    method: string,
    url: string,
    body: string,
    header: Map<string, string>,
    timeout: number,
    highWaterMark = 65536,
    follow = true,
    externalSignal?: AbortSignal,
  ): Promise<Array<string>> => {
    const limit = Math.max(0, timeout)
    const waterMark = Math.max(1, Math.floor(highWaterMark > 0 ? highWaterMark : 65536))
    const deadline = httpNow() + limit
    const controller = new AbortController()
    let heldRef: HttpStreamHeld | undefined
    let timedOut = false
    let cancelled = false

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
        cancelled = true
        controller.abort(externalSignal.reason ?? new DOMException('stream aborted', 'AbortError'))
      } else {
        const onExternalAbort = (): void => {
          cancelled = true
          if (heldRef !== undefined) {
            heldRef.cancelled = true
          }
          controller.abort(externalSignal.reason ?? new DOMException('stream aborted', 'AbortError'))
        }
        externalSignal.addEventListener('abort', onExternalAbort, { once: true })
        detachExternalAbort = () => {
          externalSignal.removeEventListener('abort', onExternalAbort)
        }
      }
    }

    const headers: Record<string, string> = {}
    for (const [name, value] of header) {
      headers[name] = value
    }

    const init: RequestInit = {
      method,
      headers,
      signal: controller.signal,
      redirect: follow ? 'follow' : 'manual',
    }
    if (body.length > 0) {
      init.body = body
    }

    try {
      const response = await fetch(url, init)
      httpStreamNext += 1
      const ticket = httpStreamNext
      const ended = response.body === null
      const held: HttpStreamHeld = {
        reader: response.body === null ? undefined : response.body.getReader(),
        rest: new Uint8Array(0),
        decoder: new TextDecoder('utf-8', { ignoreBOM: true }),
        highWaterMark: waterMark,
        deadline,
        timeout: limit,
        controller,
        overallTimer,
        timedOut,
        cancelled,
        ended,
        done: false,
        detachExternalAbort,
      }
      heldRef = held
      if (ended) {
        httpDisarmStream(held)
      }
      httpStreamsHeld.set(ticket, held)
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
      return httpStreamFailure(problem, timedOut, cancelled)
    }
  },

  readStreamText: async (
    ticket: number,
    maxBytes = 0,
    chunkTimeout = -1,
  ): Promise<Array<string>> => {
    const held = httpStreamsHeld.get(ticket)
    if (held === undefined) {
      return ['gone', `no stream ${ticket} is held`]
    }
    if (held.done) {
      httpDisarmStream(held)
      httpStreamsHeld.delete(ticket)
      return ['end', '']
    }
    if (held.cancelled) {
      httpDisarmStream(held)
      httpStreamsHeld.delete(ticket)
      return ['cancelled', 'stream cancelled']
    }

    const want =
      maxBytes > 0
        ? Math.min(Math.floor(maxBytes), held.highWaterMark)
        : held.highWaterMark

    while (true) {
      if (held.rest.length > 0) {
        const take = Math.min(want, held.rest.length)
        const piece = held.rest.slice(0, take)
        held.rest = httpRetainStreamTail(held.rest.subarray(take), false)
        const text = held.decoder.decode(piece, { stream: true })
        if (text.length > 0) {
          return ['chunk', text]
        }
        continue
      }

      if (held.ended || held.reader === undefined) {
        const tail = held.decoder.decode(new Uint8Array(0), { stream: false })
        held.done = true
        httpDisarmStream(held)
        httpStreamsHeld.delete(ticket)
        return ['end', tail]
      }

      const now = httpNow()
      const overallLeft = held.deadline - now
      if (overallLeft <= 0) {
        const reader = held.reader
        held.reader = undefined
        held.done = true
        held.timedOut = true
        httpDisarmStream(held)
        httpStreamsHeld.delete(ticket)
        held.controller.abort(new DOMException(`timed out after ${held.timeout} ms`, 'TimeoutError'))
        reader.cancel().catch(() => undefined)
        return ['timeout', `timed out after ${held.timeout} ms`]
      }

      const pieceWins = chunkTimeout >= 0 && chunkTimeout < overallLeft
      const waitMs = pieceWins ? chunkTimeout : overallLeft
      if (waitMs <= 0) {
        const reader = held.reader
        held.reader = undefined
        held.done = true
        held.timedOut = true
        const message = pieceWins
          ? `timed out after ${Math.max(0, chunkTimeout)} ms`
          : `timed out after ${held.timeout} ms`
        httpDisarmStream(held)
        httpStreamsHeld.delete(ticket)
        held.controller.abort(new DOMException(message, 'TimeoutError'))
        reader.cancel().catch(() => undefined)
        return ['timeout', message]
      }

      let timer: ReturnType<typeof setTimeout> | undefined
      let timedOut = false
      const readPromise = held.reader.read()
      readPromise.catch(() => undefined)
      const timerPromise = new Promise<null>(resolve => {
        timer = setTimeout(() => {
          timedOut = true
          resolve(null)
        }, waitMs)
      })

      try {
        const result = await Promise.race([readPromise, timerPromise])
        if (timer !== undefined) {
          clearTimeout(timer)
        }
        if (held.cancelled) {
          const reader = held.reader
          held.reader = undefined
          held.done = true
          httpDisarmStream(held)
          httpStreamsHeld.delete(ticket)
          reader?.cancel().catch(() => undefined)
          return ['cancelled', 'stream cancelled']
        }
        if (timedOut || result === null) {
          const reader = held.reader
          held.reader = undefined
          held.done = true
          held.timedOut = true
          const message = pieceWins
            ? `timed out after ${Math.max(0, chunkTimeout)} ms`
            : `timed out after ${held.timeout} ms`
          httpDisarmStream(held)
          httpStreamsHeld.delete(ticket)
          held.controller.abort(new DOMException(message, 'TimeoutError'))
          reader?.cancel().catch(() => undefined)
          return ['timeout', message]
        }
        if (result.done) {
          held.reader = undefined
          held.ended = true
          const tail = held.decoder.decode(new Uint8Array(0), { stream: false })
          held.done = true
          httpDisarmStream(held)
          httpStreamsHeld.delete(ticket)
          return ['end', tail]
        }
        const value = result.value
        if (value === undefined || value.length === 0) {
          continue
        }
        let piece: Uint8Array
        if (value.length <= want) {
          piece = value
        } else {
          piece = value.subarray(0, want)
          held.rest = httpRetainStreamTail(value.subarray(want), true)
        }
        const text = held.decoder.decode(piece, { stream: true })
        if (text.length > 0) {
          return ['chunk', text]
        }
      } catch (problem) {
        if (timer !== undefined) {
          clearTimeout(timer)
        }
        held.reader = undefined
        held.ended = true
        held.done = true
        httpDisarmStream(held)
        httpStreamsHeld.delete(ticket)
        return httpStreamFailure(problem, held.timedOut, held.cancelled)
      }
    }
  },

  streamBufferedBytes: (ticket: number): number => {
    const held = httpStreamsHeld.get(ticket)
    return held === undefined ? 0 : held.rest.length
  },

  closeStream: (ticket: number): void => {
    const held = httpStreamsHeld.get(ticket)
    httpStreamsHeld.delete(ticket)
    if (held !== undefined) {
      held.cancelled = true
      held.done = true
      held.rest = new Uint8Array(0)
      httpDisarmStream(held)
      held.controller.abort(new DOMException('stream closed', 'AbortError'))
      if (held.reader !== undefined) {
        const reader = held.reader
        held.reader = undefined
        reader.cancel().catch(() => undefined)
      }
    }
  },

  requestStream: async (
    method: string,
    url: string,
    body: string,
    header: Map<string, string>,
    options: HttpStreamOptions = {},
  ): Promise<{
    ok: boolean
    status: number
    headers: Map<string, string>
    errorKind: string
    errorMessage: string
    readText: (maxBytes?: number, chunkTimeout?: number) => Promise<Array<string>>
    bufferedBytes: () => number
    close: () => void
  }> => {
    const opened = await http.openStream(
      method,
      url,
      body,
      header,
      options.overallTimeoutMs ?? 30000,
      options.highWaterMark ?? 65536,
      options.followRedirects ?? true,
      options.signal,
    )
    if (opened[0] !== 'ok') {
      return {
        ok: false,
        status: 0,
        headers: new Map<string, string>(),
        errorKind: opened[0] ?? 'outage',
        errorMessage: opened[1] ?? '',
        readText: async () => ['gone', 'stream did not open'],
        bufferedBytes: () => 0,
        close: () => undefined,
      }
    }
    const ticket = Number(opened[1] ?? 0)
    const status = Number(opened[2] ?? 0)
    const headers = new Map<string, string>()
    for (let at = 3; at + 1 < opened.length; at += 2) {
      const key = opened[at]!
      const value = opened[at + 1]!
      const prev = headers.get(key)
      headers.set(key, prev === undefined ? value : `${prev}, ${value}`)
    }
    return {
      ok: true,
      status,
      headers,
      errorKind: '',
      errorMessage: '',
      readText: (maxBytes = 0, chunkTimeout = -1) => http.readStreamText(ticket, maxBytes, chunkTimeout),
      bufferedBytes: () => http.streamBufferedBytes(ticket),
      close: () => http.closeStream(ticket),
    }
  },
}
