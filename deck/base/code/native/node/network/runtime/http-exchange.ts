// HTTP exchanges over the host fetch, held by number. `open` sends the request, its body as bytes (none when empty),
// redirects followed only under `follow` (else fetch's `manual`, which on node answers the redirect as it is), and
// answers `ok`, the exchange's number, the status, then each response header as a lower-case name and its value; or
// `timeout` / `outage` and the host's message. The body stays unread: `read` drains up to `room` bytes of it,
// `readPart` takes the next available bytes as they arrive (at most `room`, waiting at most `pieceTimeout` ms when
// non-negative, answering buffered bytes before any drop fault), `fault` says after each read whether it broke off
// (and lets go of an exchange whose body ended), `cancel` lets it go unread. The time limit is fetch's signal, so it
// holds over the body's reads too. The public http module (base/code/network/http.tree) raises from these, so every
// backend answers alike.

type HttpExchangeHeld = {
  reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  rest: Uint8Array
  ended: boolean
  pendingFault: string[] | undefined
  done: boolean
  fault: string[]
  deadline: number
  timeout: number
}

const httpExchangeHeld = new Map<number, HttpExchangeHeld>()
let httpExchangeNext = 0

// a timeout is the signal's TimeoutError (or the AbortError of an older node), anything else an outage
const httpExchangeFailed = (problem: unknown): string[] => {
  const name = (problem as { name?: unknown } | null)?.name
  const kind = name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'outage'
  return [kind, String(problem)]
}

const httpExchangeJoin = (left: Uint8Array, right: Uint8Array): Uint8Array => {
  const out = new Uint8Array(left.length + right.length)
  out.set(left, 0)
  out.set(right, left.length)
  return out
}

const httpExchange = {
  open: async (
    method: string,
    url: string,
    body: Uint8Array,
    header: Map<string, string>,
    timeout: number,
    follow: boolean,
  ): Promise<string[]> => {
    const limit = Math.max(0, timeout)
    const deadline = Date.now() + limit
    const init: RequestInit = {
      method,
      headers: Object.fromEntries(header),
      signal: AbortSignal.timeout(limit),
      redirect: follow ? 'follow' : 'manual',
    }
    if (body.length > 0) {
      // a Term bytes value is a Uint8Array over a plain ArrayBuffer, never a shared one. @types/node 25 with
      // TypeScript 5.9 types BodyInit's view as Uint8Array<ArrayBuffer>, so the ArrayBufferLike default is refused
      // by tsc (deck/base's `make` script, build-all/base, item term-self-host-001-1815)
      init.body = body as Uint8Array<ArrayBuffer>
    }
    try {
      const response = await fetch(url, init)
      httpExchangeNext += 1
      const ticket = httpExchangeNext
      httpExchangeHeld.set(ticket, {
        reader: response.body === null ? undefined : response.body.getReader(),
        rest: new Uint8Array(0),
        ended: response.body === null,
        pendingFault: undefined,
        done: false,
        fault: ['', ''],
        deadline,
        timeout: limit,
      })
      const out = ['ok', String(ticket), String(response.status)]
      response.headers.forEach((value, name) => {
        out.push(name.toLowerCase(), value)
      })
      return out
    } catch (problem) {
      return httpExchangeFailed(problem)
    }
  },

  read: async (ticket: number, room: number): Promise<Uint8Array> => {
    const held = httpExchangeHeld.get(ticket)
    if (held === undefined) {
      return new Uint8Array(0)
    }
    // a body already read to its end, asked again: gone, as `fault` then says
    if (held.done) {
      httpExchangeHeld.delete(ticket)
      return new Uint8Array(0)
    }
    held.fault = ['', '']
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
    } else {
      try {
        while (held.reader !== undefined && total < room) {
          const chunk = await held.reader.read()
          if (chunk.done) {
            held.reader = undefined
            held.ended = true
            break
          }
          parts.push(chunk.value)
          total += chunk.value.length
        }
      } catch (problem) {
        held.fault = httpExchangeFailed(problem)
        held.reader = undefined
        held.ended = true
      }
    }
    const out = new Uint8Array(Math.min(total, Math.max(0, room)))
    let at = 0
    for (const part of parts) {
      if (at >= out.length) {
        held.rest = httpExchangeJoin(held.rest, part)
        continue
      }
      const take = part.subarray(0, out.length - at)
      out.set(take, at)
      at += take.length
      if (take.length < part.length) {
        held.rest = httpExchangeJoin(held.rest, part.subarray(take.length))
      }
    }
    if (held.reader === undefined && held.rest.length === 0) {
      held.done = true
    }
    return out
  },

  readPart: async (ticket: number, room: number, pieceTimeout: number): Promise<Uint8Array> => {
    const held = httpExchangeHeld.get(ticket)
    if (held === undefined) {
      return new Uint8Array(0)
    }
    if (held.done) {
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
      held.rest = held.rest.slice(take)
      return out
    }
    if (held.pendingFault !== undefined) {
      held.fault = held.pendingFault
      held.pendingFault = undefined
      held.done = true
      held.reader = undefined
      return new Uint8Array(0)
    }
    if (held.ended || held.reader === undefined) {
      held.done = true
      return new Uint8Array(0)
    }
    if (want === 0) {
      return new Uint8Array(0)
    }
    const now = Date.now()
    const overallLeft = held.deadline - now
    if (overallLeft <= 0) {
      const reader = held.reader
      held.reader = undefined
      held.done = true
      held.fault = ['timeout', `timed out after ${held.timeout} ms`]
      reader.cancel().catch(() => undefined)
      return new Uint8Array(0)
    }
    const pieceWins = pieceTimeout >= 0 && pieceTimeout < overallLeft
    const waitMs = pieceWins ? pieceTimeout : overallLeft
    if (waitMs <= 0) {
      const reader = held.reader
      held.reader = undefined
      held.done = true
      held.fault = pieceWins
        ? ['timeout-part', `timed out after ${Math.max(0, pieceTimeout)} ms`]
        : ['timeout', `timed out after ${held.timeout} ms`]
      reader.cancel().catch(() => undefined)
      return new Uint8Array(0)
    }
    const deadlineAt = now + waitMs
    while (held.reader !== undefined) {
      const left = deadlineAt - Date.now()
      if (left <= 0) {
        const reader = held.reader
        held.reader = undefined
        held.done = true
        held.fault = pieceWins
          ? ['timeout-part', `timed out after ${Math.max(0, pieceTimeout)} ms`]
          : ['timeout', `timed out after ${held.timeout} ms`]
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
          held.fault = pieceWins
            ? ['timeout-part', `timed out after ${Math.max(0, pieceTimeout)} ms`]
            : ['timeout', `timed out after ${held.timeout} ms`]
          reader.cancel().catch(() => undefined)
          return new Uint8Array(0)
        }
        if (result.done) {
          held.reader = undefined
          held.ended = true
          held.done = true
          return new Uint8Array(0)
        }
        const value = result.value
        if (value === undefined || value.length === 0) {
          continue
        }
        if (value.length <= want) {
          return value.slice()
        }
        held.rest = value.slice(want)
        return value.slice(0, want)
      } catch (problem) {
        if (timer !== undefined) {
          clearTimeout(timer)
        }
        held.fault = httpExchangeFailed(problem)
        held.reader = undefined
        held.ended = true
        held.done = true
        return new Uint8Array(0)
      }
    }
    held.done = true
    return new Uint8Array(0)
  },

  fault: (ticket: number): string[] => {
    const held = httpExchangeHeld.get(ticket)
    if (held === undefined) {
      return ['gone', `no exchange ${ticket} is held`]
    }
    if (held.done) {
      httpExchangeHeld.delete(ticket)
    }
    return held.fault
  },

  cancel: (ticket: number): void => {
    const held = httpExchangeHeld.get(ticket)
    httpExchangeHeld.delete(ticket)
    if (held?.reader !== undefined) {
      held.reader.cancel().catch(() => undefined)
    }
  },
}
