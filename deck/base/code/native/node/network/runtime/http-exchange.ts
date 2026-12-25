// minimal-shim-ok: irreducible node:http/node:https/node:dns socket lookup hook for post-DNS IP pinning
// DNS-pinned HTTP(S) exchanges over node:http and node:https, held by number.
//
// Every exchange resolves DNS once via `dns.lookup(..., { all: true, verbatim: true })`, validates EVERY returned
// IPv4/IPv6 address against canonical private/loopback/unspecified/RFC1918/CGNAT/link-local/ULA/NAT64/6to4/
// multicast/IPv4-mapped/cloud-metadata rules BEFORE opening the TCP socket, pins the exact validated IP directly
// into the socket `lookup` hook while preserving the original `Host` header and TLS `servername` SNI, and
// re-validates every redirect hop while stripping cross-origin `Authorization` / `Cookie` / `Proxy-Authorization`.
// Uses a pull-based ReadableStream wrapper over IncomingMessage so mid-stream drops always deliver buffered bytes
// before surfacing drop faults, with monotonic `performance.now()` deadlines.

import * as httpExHttp from 'node:http'
import * as httpExHttps from 'node:https'
import { lookup as httpExDnsLookup } from 'node:dns'
import { isIP as httpExIsIP } from 'node:net'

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

class HttpExRefusalError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HttpExRefusalError'
  }
}

const HTTP_EXCHANGE_COMPACT_THRESHOLD = 65536
const HTTP_EX_MAX_REDIRECTS = 10
const HTTP_EX_SENSITIVE_HEADERS = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'cookie2',
])

const httpExchangeHeld = new Map<number, HttpExchangeHeld>()
let httpExchangeNext = 0

// Monotonic millisecond clock immune to wall-clock / NTP jumps.
const httpExchangeNow = (): number => performance.now()

const httpExNormalizeHost = (raw: string): string => {
  let host = raw.trim().toLowerCase()
  if (host.length === 0) return ''
  if (host.startsWith('[')) {
    if (!host.endsWith(']')) return ''
    host = host.slice(1, -1)
  }
  const zone = host.indexOf('%')
  if (zone >= 0) host = host.slice(0, zone)
  while (host.endsWith('.')) {
    host = host.slice(0, -1)
  }
  return host
}

const httpExParseStrictDottedIpv4 = (host: string): [number, number, number, number] | null => {
  const parts = host.split('.')
  if (parts.length !== 4) return null
  const out: number[] = []
  for (const part of parts) {
    if (part.length === 0 || part.length > 3) return null
    if (part.length > 1 && part[0] === '0') return null
    let val = 0
    for (let i = 0; i < part.length; i += 1) {
      const c = part.charCodeAt(i)
      if (c < 48 || c > 57) return null
      val = val * 10 + (c - 48)
    }
    if (val > 255) return null
    out.push(val)
  }
  return [out[0]!, out[1]!, out[2]!, out[3]!]
}

const httpExParseObfuscatedIpv4 = (host: string): [number, number, number, number] | null => {
  const parts = host.split('.')
  if (parts.length < 1 || parts.length > 4) return null
  const nums: number[] = []
  for (const part of parts) {
    if (part.length === 0) return null
    let radix = 10
    let start = 0
    if (part.length > 2 && (part.startsWith('0x') || part.startsWith('0X'))) {
      radix = 16
      start = 2
    } else if (part.length > 1 && part[0] === '0') {
      radix = 8
      start = 1
    }
    if (start >= part.length) return null
    let val = 0
    for (let i = start; i < part.length; i += 1) {
      const c = part.charCodeAt(i)
      let d = -1
      if (c >= 48 && c <= 57) d = c - 48
      else if (c >= 97 && c <= 102) d = c - 87
      else if (c >= 65 && c <= 70) d = c - 55
      if (d < 0 || d >= radix) return null
      val = val * radix + d
      if (val > 0xffffffff) return null
    }
    nums.push(val)
  }
  let packed = 0
  if (nums.length === 1) {
    packed = nums[0]!
  } else if (nums.length === 2) {
    if (nums[0]! > 255 || nums[1]! > 0xffffff) return null
    packed = nums[0]! * 16777216 + nums[1]!
  } else if (nums.length === 3) {
    if (nums[0]! > 255 || nums[1]! > 255 || nums[2]! > 0xffff) return null
    packed = nums[0]! * 16777216 + nums[1]! * 65536 + nums[2]!
  } else {
    if (nums[0]! > 255 || nums[1]! > 255 || nums[2]! > 255 || nums[3]! > 255) return null
    packed = nums[0]! * 16777216 + nums[1]! * 65536 + nums[2]! * 256 + nums[3]!
  }
  return [
    (packed >>> 24) & 255,
    (packed >>> 16) & 255,
    (packed >>> 8) & 255,
    packed & 255,
  ]
}

const httpExParseIpv6Groups = (raw: string): number[] | null => {
  const host = httpExNormalizeHost(raw)
  if (!host.includes(':')) return null
  const parseSide = (side: string, allowIpv4: boolean): number[] | null => {
    if (side.length === 0) return []
    const pieces = side.split(':')
    const out: number[] = []
    for (let i = 0; i < pieces.length; i += 1) {
      const piece = pieces[i]!
      if (allowIpv4 && i === pieces.length - 1 && piece.includes('.')) {
        const v4 = httpExParseObfuscatedIpv4(piece)
        if (v4 === null) return null
        out.push((v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3])
      } else {
        if (piece.length === 0 || piece.length > 4) return null
        const n = Number.parseInt(piece, 16)
        if (!Number.isFinite(n) || n < 0 || n > 0xffff || !/^[0-9a-f]{1,4}$/.test(piece)) {
          return null
        }
        out.push(n)
      }
    }
    return out
  }
  const dc = host.indexOf('::')
  if (dc >= 0) {
    const leftText = host.slice(0, dc)
    const rightText = host.slice(dc + 2)
    if (rightText.includes('::')) return null
    const left = parseSide(leftText, false)
    const right = parseSide(rightText, true)
    if (left === null || right === null) return null
    const missing = 8 - (left.length + right.length)
    if (missing < 1) return null
    return [...left, ...new Array<number>(missing).fill(0), ...right]
  }
  const full = parseSide(host, true)
  return full !== null && full.length === 8 ? full : null
}

const httpExIsBlockedIpv4 = (
  octets: [number, number, number, number],
  allowLoopback: boolean,
): boolean => {
  const [a, b, c] = octets
  if (a === 127) return !allowLoopback
  if (a === 0 || a === 10 || a >= 224) return true
  if (a === 100 && b >= 64 && b <= 127) return true
  if (a === 169 && b === 254) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && (b === 168 || (b === 0 && c === 0))) return true
  if (a === 198 && (b === 18 || b === 19)) return true
  return false
}

const httpExIsBlockedIpv6 = (groups: number[], allowLoopback: boolean): boolean => {
  if (groups.length !== 8) return true
  const [g0, g1, g2, g3, g4, g5, g6, g7] = groups as [
    number, number, number, number, number, number, number, number,
  ]
  const firstFiveZero = g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0
  if (firstFiveZero && g5 === 0 && g6 === 0 && g7 === 0) return true
  if (firstFiveZero && g5 === 0 && g6 === 0 && g7 === 1) return !allowLoopback
  if (firstFiveZero && g5 === 0) return true
  if (firstFiveZero && g5 === 0xffff) {
    return httpExIsBlockedIpv4([g6 >> 8, g6 & 255, g7 >> 8, g7 & 255], false)
  }
  if (g0 === 0x0064 && g1 === 0xff9b && g2 === 0x0001) return true
  if (g0 === 0x0064 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) {
    return httpExIsBlockedIpv4([g6 >> 8, g6 & 255, g7 >> 8, g7 & 255], false)
  }
  if (g0 === 0x2002) {
    return httpExIsBlockedIpv4([g1 >> 8, g1 & 255, g2 >> 8, g2 & 255], false)
  }
  if (g0 === 0x0100 && g1 === 0 && g2 === 0 && g3 === 0) return true
  return g0 >= 0xfc00
}

const httpExIsBlockedIpAddress = (ip: string, allowLoopback: boolean): boolean => {
  const clean = httpExNormalizeHost(ip)
  const v4 = httpExParseStrictDottedIpv4(clean)
  if (v4 !== null) return httpExIsBlockedIpv4(v4, allowLoopback)
  const v6 = httpExParseIpv6Groups(clean)
  if (v6 !== null) return httpExIsBlockedIpv6(v6, allowLoopback)
  return true
}

const httpExIsExplicitLoopbackHost = (raw: string): boolean => {
  const host = httpExNormalizeHost(raw)
  if (host.length === 0) return false
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === 'localhost.localdomain' ||
    host === 'ip6-localhost' ||
    host === 'ip6-loopback'
  ) {
    return true
  }
  const v4 = httpExParseStrictDottedIpv4(host)
  if (v4 !== null) return v4[0] === 127
  const v6 = httpExParseIpv6Groups(host)
  if (v6 !== null) {
    return (
      v6[0] === 0 && v6[1] === 0 && v6[2] === 0 && v6[3] === 0 &&
      v6[4] === 0 && v6[5] === 0 && v6[6] === 0 && v6[7] === 1
    )
  }
  return false
}

const httpExIsBlockedHostname = (raw: string, allowLoopback: boolean): boolean => {
  const trimmed = raw.trim()
  if (trimmed.length === 0) return true
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i)
    if (code < 32 || code === 127) return true
  }
  if (
    trimmed.includes('*') ||
    trimmed.includes('/') ||
    trimmed.includes('@') ||
    trimmed.includes('\\')
  ) {
    return true
  }
  const host = httpExNormalizeHost(trimmed)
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
  const strictV4 = httpExParseStrictDottedIpv4(host)
  if (strictV4 !== null) return httpExIsBlockedIpv4(strictV4, allowLoopback)
  if (httpExParseObfuscatedIpv4(host) !== null) return true
  const v6 = httpExParseIpv6Groups(host)
  if (v6 !== null) return httpExIsBlockedIpv6(v6, allowLoopback)
  if (host.includes(':')) return true
  return false
}

const httpExExtractRawAuthority = (rawUrl: string): { host: string; hasAt: boolean } | null => {
  const sep = rawUrl.indexOf('://')
  if (sep < 0) return null
  const after = rawUrl.slice(sep + 3)
  let end = after.length
  for (const ch of ['/', '?', '#']) {
    const idx = after.indexOf(ch)
    if (idx >= 0 && idx < end) end = idx
  }
  const authority = after.slice(0, end)
  const hasAt = authority.includes('@')
  let host = authority
  if (authority.startsWith('[')) {
    const close = authority.indexOf(']')
    host = close >= 0 ? authority.slice(0, close + 1) : authority
  } else {
    const colon = authority.indexOf(':')
    host = colon >= 0 ? authority.slice(0, colon) : authority
  }
  return { host, hasAt }
}

const httpExDefaultAllowLoopback = (rawUrl: string): boolean => {
  const rawAuth = httpExExtractRawAuthority(rawUrl.trim())
  return rawAuth !== null && !rawAuth.hasAt && httpExIsExplicitLoopbackHost(rawAuth.host)
}

const httpExValidateAndParseUrl = (rawUrl: string, allowLoopback: boolean): URL => {
  const cleaned = rawUrl.trim()
  if (cleaned.length === 0) {
    throw new HttpExRefusalError('SSRF blocked: URL is empty')
  }
  for (let i = 0; i < cleaned.length; i += 1) {
    const code = cleaned.charCodeAt(i)
    if (code < 32 || code === 127) {
      throw new HttpExRefusalError('SSRF blocked: URL contains control characters')
    }
  }
  const rawAuth = httpExExtractRawAuthority(cleaned)
  if (rawAuth !== null) {
    if (rawAuth.hasAt) {
      throw new HttpExRefusalError('SSRF blocked: credentials in URL are disallowed')
    }
    if (rawAuth.host.length > 0 && httpExIsBlockedHostname(rawAuth.host, allowLoopback)) {
      throw new HttpExRefusalError(`SSRF blocked: host ${rawAuth.host} is disallowed`)
    }
  }
  let parsed: URL
  try {
    parsed = new URL(cleaned)
  } catch {
    throw new HttpExRefusalError(`SSRF blocked: invalid URL ${cleaned}`)
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new HttpExRefusalError(`SSRF blocked: disallowed scheme ${parsed.protocol}`)
  }
  if (parsed.username.length > 0 || parsed.password.length > 0) {
    throw new HttpExRefusalError('SSRF blocked: credentials in URL are disallowed')
  }
  if (httpExIsBlockedHostname(parsed.hostname, allowLoopback)) {
    throw new HttpExRefusalError(`SSRF blocked: host ${parsed.hostname} is disallowed`)
  }
  return parsed
}

const httpExResolveOnce = async (
  cleanHost: string,
  allowLoopback: boolean,
  signal: AbortSignal,
): Promise<Array<{ address: string; family: 4 | 6 }>> => {
  if (signal.aborted) {
    throw signal.reason ?? new DOMException('exchange aborted', 'AbortError')
  }
  const literalFamily = httpExIsIP(cleanHost)
  if (literalFamily === 4 || literalFamily === 6) {
    if (httpExIsBlockedIpAddress(cleanHost, allowLoopback)) {
      throw new HttpExRefusalError(`SSRF blocked: literal IP ${cleanHost} is disallowed`)
    }
    return [{ address: cleanHost, family: literalFamily }]
  }
  const entries = await new Promise<Array<{ address: string; family: number }>>((resolve, reject) => {
    const onAbort = (): void => {
      reject(signal.reason ?? new DOMException('exchange aborted', 'AbortError'))
    }
    if (signal.aborted) {
      onAbort()
      return
    }
    signal.addEventListener('abort', onAbort, { once: true })
    httpExDnsLookup(cleanHost, { all: true, verbatim: true }, (err, list) => {
      signal.removeEventListener('abort', onAbort)
      if (err) {
        reject(err)
        return
      }
      resolve(list)
    })
  })
  if (entries.length === 0) {
    throw new Error(`DNS resolution returned no addresses for ${cleanHost}`)
  }
  const validated: Array<{ address: string; family: 4 | 6 }> = []
  for (const entry of entries) {
    if (httpExIsBlockedIpAddress(entry.address, allowLoopback)) {
      throw new HttpExRefusalError(
        `SSRF blocked: ${cleanHost} resolved to disallowed IP ${entry.address}`,
      )
    }
    validated.push({
      address: entry.address,
      family: entry.family === 6 ? 6 : 4,
    })
  }
  return validated
}

const httpExIncomingToStream = (
  res: httpExHttp.IncomingMessage,
  req: httpExHttp.ClientRequest,
): ReadableStream<Uint8Array> => {
  let chunks: Uint8Array[] = []
  let head = 0
  let buffered = 0
  let ended = false
  let terminalError: unknown = undefined
  let paused = false
  let notify: (() => void) | undefined
  const highWaterMark = 262144
  const lowWaterMark = 65536

  const wake = (): void => {
    const fn = notify
    notify = undefined
    if (fn !== undefined) fn()
  }

  res.on('data', (chunk: Buffer | Uint8Array) => {
    if (chunk.length === 0) return
    const copy = new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength).slice()
    chunks.push(copy)
    buffered += copy.byteLength
    if (!paused && buffered >= highWaterMark) {
      paused = true
      res.pause()
    }
    wake()
  })
  res.on('end', () => {
    if (!res.complete && terminalError === undefined) {
      terminalError = new Error('HTTP response stream truncated before completion')
    }
    ended = true
    wake()
  })
  res.on('error', (err: Error) => {
    if (terminalError === undefined) terminalError = err
    ended = true
    wake()
  })
  res.on('aborted', () => {
    if (terminalError === undefined) terminalError = new Error('HTTP response aborted')
    ended = true
    wake()
  })

  return new ReadableStream<Uint8Array>({
    pull: async (controller) => {
      while (true) {
        if (head < chunks.length) {
          const piece = chunks[head]!
          chunks[head] = new Uint8Array(0)
          head += 1
          buffered = Math.max(0, buffered - piece.byteLength)
          if (head === chunks.length) {
            chunks = []
            head = 0
          } else if (head >= 32 && head * 2 >= chunks.length) {
            chunks = chunks.slice(head)
            head = 0
          }
          if (paused && buffered <= lowWaterMark) {
            paused = false
            res.resume()
          }
          controller.enqueue(piece)
          return
        }
        if (terminalError !== undefined) {
          controller.error(terminalError)
          return
        }
        if (ended) {
          controller.close()
          return
        }
        await new Promise<void>(resolve => {
          notify = resolve
        })
      }
    },
    cancel: () => {
      chunks.length = 0
      head = 0
      buffered = 0
      ended = true
      res.destroy()
      req.destroy()
      wake()
    },
  })
}

const httpExOpenPinned = async (
  initialMethod: string,
  initialUrl: string,
  initialBody: Uint8Array,
  header: Map<string, string> | undefined,
  follow: boolean,
  allowLoopback: boolean,
  signal: AbortSignal,
): Promise<{ status: number; rawHeaders: string[]; stream: ReadableStream<Uint8Array> }> => {
  let currentUrl = initialUrl
  let currentMethod = initialMethod.toUpperCase()
  let currentBody: Uint8Array = initialBody
  const outgoing = new Map<string, string>()
  if (header !== undefined && header !== null) {
    for (const [name, value] of header) {
      outgoing.set(name, value)
    }
  }

  for (let hop = 0; hop <= HTTP_EX_MAX_REDIRECTS; hop += 1) {
    const parsed = httpExValidateAndParseUrl(currentUrl, allowLoopback)
    const cleanHost = httpExNormalizeHost(parsed.hostname)
    const pinnedList = await httpExResolveOnce(cleanHost, allowLoopback, signal)
    const isHttps = parsed.protocol === 'https:'
    const effectivePort = parsed.port.length > 0 ? Number(parsed.port) : isHttps ? 443 : 80

    const reqHeaders: Record<string, string> = {}
    let hasHostHeader = false
    for (const [name, value] of outgoing) {
      if (name.toLowerCase() === 'host') hasHostHeader = true
      reqHeaders[name] = value
    }
    if (!hasHostHeader) {
      reqHeaders.host = parsed.host
    }

    const bodyBuffer =
      currentBody.byteLength > 0
        ? Buffer.from(currentBody.buffer, currentBody.byteOffset, currentBody.byteLength)
        : undefined
    if (bodyBuffer !== undefined && !Object.keys(reqHeaders).some(k => k.toLowerCase() === 'content-length')) {
      reqHeaders['content-length'] = String(bodyBuffer.byteLength)
    }

    const pinnedLookup = (
      _hostname: string,
      options: unknown,
      callback: (
        err: NodeJS.ErrnoException | null,
        address: string | Array<{ address: string; family: number }>,
        family?: number,
      ) => void,
    ): void => {
      if (options && typeof options === 'object' && (options as { all?: boolean }).all) {
        callback(
          null,
          pinnedList.map(entry => ({ address: entry.address, family: entry.family })),
        )
      } else {
        const first = pinnedList[0]!
        callback(null, first.address, first.family)
      }
    }

    const { req, res } = await new Promise<{
      req: httpExHttp.ClientRequest
      res: httpExHttp.IncomingMessage
    }>((resolve, reject) => {
      if (signal.aborted) {
        reject(signal.reason ?? new DOMException('exchange aborted', 'AbortError'))
        return
      }
      const baseOptions = {
        protocol: parsed.protocol,
        hostname: cleanHost,
        port: effectivePort,
        path: `${parsed.pathname}${parsed.search}`,
        method: currentMethod,
        headers: reqHeaders,
        agent: false,
        autoSelectFamily: true,
        lookup: pinnedLookup as unknown as httpExHttp.RequestOptions['lookup'],
      } as httpExHttp.RequestOptions
      const req = isHttps
        ? httpExHttps.request(
            {
              ...baseOptions,
              servername: httpExIsIP(cleanHost) === 0 ? cleanHost : undefined,
            },
            res => {
              signal.removeEventListener('abort', onAbort)
              resolve({ req, res })
            },
          )
        : httpExHttp.request(baseOptions, res => {
            signal.removeEventListener('abort', onAbort)
            resolve({ req, res })
          })

      const onAbort = (): void => {
        const reason = signal.reason ?? new DOMException('exchange aborted', 'AbortError')
        req.destroy(reason instanceof Error ? reason : new Error(String(reason)))
        reject(reason)
      }
      signal.addEventListener('abort', onAbort, { once: true })
      req.on('error', err => {
        signal.removeEventListener('abort', onAbort)
        reject(err)
      })
      if (bodyBuffer !== undefined) {
        req.write(bodyBuffer)
      }
      req.end()
    })

    const status = res.statusCode ?? 0
    const location = res.headers.location
    const isRedirect =
      status === 301 || status === 302 || status === 303 || status === 307 || status === 308

    if (follow && isRedirect && typeof location === 'string' && location.length > 0) {
      res.resume()
      res.destroy()
      if (hop >= HTTP_EX_MAX_REDIRECTS) {
        throw new Error('too many redirects')
      }
      let nextUrl: URL
      try {
        nextUrl = new URL(location, parsed.href)
      } catch {
        throw new HttpExRefusalError(`SSRF blocked: invalid redirect location ${location}`)
      }
      if (nextUrl.origin !== parsed.origin) {
        for (const key of Array.from(outgoing.keys())) {
          if (HTTP_EX_SENSITIVE_HEADERS.has(key.toLowerCase())) {
            outgoing.delete(key)
          }
        }
      }
      if (status === 303 || ((status === 301 || status === 302) && currentMethod === 'POST')) {
        currentMethod = 'GET'
        currentBody = new Uint8Array(0)
        for (const key of Array.from(outgoing.keys())) {
          const lower = key.toLowerCase()
          if (lower === 'content-length' || lower === 'content-type') {
            outgoing.delete(key)
          }
        }
      }
      currentUrl = nextUrl.href
      continue
    }

    return {
      status,
      rawHeaders: res.rawHeaders ?? [],
      stream: httpExIncomingToStream(res, req),
    }
  }

  throw new Error('too many redirects')
}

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

const httpExchangeFailed = (problem: unknown, timedOut = false): string[] => {
  if (problem instanceof HttpExRefusalError) {
    return ['refused', problem.message]
  }
  const name = (problem as { name?: unknown } | null)?.name
  const kind = timedOut || name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'outage'
  return [kind, String(problem)]
}

const httpExchange = {
  open: async (
    method: string,
    url: string,
    body: Uint8Array,
    header: Map<string, string>,
    timeout: number,
    follow: boolean,
    externalSignal?: AbortSignal,
  ): Promise<string[]> => {
    const allowLoopback = httpExDefaultAllowLoopback(url)
    return httpExchange.openPinned(
      method,
      url,
      body,
      header,
      timeout,
      follow,
      allowLoopback,
      externalSignal,
    )
  },

  openPinned: async (
    method: string,
    url: string,
    body: Uint8Array,
    header: Map<string, string>,
    timeout: number,
    follow: boolean,
    allowLoopback = false,
    externalSignal?: AbortSignal,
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
    try {
      const response = await httpExOpenPinned(
        method,
        url,
        body,
        header,
        follow,
        allowLoopback,
        controller.signal,
      )
      httpExchangeNext += 1
      const ticket = httpExchangeNext
      const held: HttpExchangeHeld = {
        reader: response.stream.getReader(),
        rest: new Uint8Array(0),
        ended: false,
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
      httpExchangeHeld.set(ticket, held)
      const out = ['ok', String(ticket), String(response.status)]
      for (let i = 0; i + 1 < response.rawHeaders.length; i += 2) {
        out.push(response.rawHeaders[i]!.toLowerCase(), response.rawHeaders[i + 1]!)
      }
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

  read: async (ticket: number, room: number): Promise<Uint8Array> => {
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
    if (want === 0) {
      return new Uint8Array(0)
    }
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
