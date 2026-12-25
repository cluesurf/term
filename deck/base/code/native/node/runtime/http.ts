// minimal-shim-ok: irreducible node:http/node:https/node:dns socket lookup hook for post-DNS IP pinning
// DNS-pinned HTTP(S) client over node:http and node:https.
//
// Every HTTP/HTTPS connection resolves DNS once via `dns.lookup(..., { all: true, verbatim: true })`, validates
// EVERY returned IPv4/IPv6 address against canonical private/loopback/unspecified/RFC1918/CGNAT/link-local/ULA/
// NAT64/6to4/multicast/IPv4-mapped/cloud-metadata rules BEFORE opening the TCP socket, and pins the exact validated
// IP directly into the socket `lookup` hook while preserving the original `Host` header and TLS `servername` SNI.
// Every redirect hop is manually re-validated (scheme, credentials, host, DNS-pinned IP) with cross-origin
// `Authorization` / `Cookie` / `Proxy-Authorization` header stripping.

import * as httpPinHttp from 'node:http'
import * as httpPinHttps from 'node:https'
import { lookup as httpPinDnsLookup } from 'node:dns'
import { isIP as httpPinIsIP } from 'node:net'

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
  allowLoopback?: boolean
}

type HttpPinResponse = {
  status: number
  rawHeaders: string[]
  stream: ReadableStream<Uint8Array>
}

class HttpPinRefusalError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HttpPinRefusalError'
  }
}

const HTTP_STREAM_COMPACT_THRESHOLD = 65536
const HTTP_PIN_MAX_REDIRECTS = 10
const HTTP_PIN_SENSITIVE_HEADERS = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'cookie2',
])
const httpStreamsHeld = new Map<number, HttpStreamHeld>()
let httpStreamNext = 0

const httpNow = (): number => performance.now()

const httpPinNormalizeHost = (raw: string): string => {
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

const httpPinParseStrictDottedIpv4 = (host: string): [number, number, number, number] | null => {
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

const httpPinParseObfuscatedIpv4 = (host: string): [number, number, number, number] | null => {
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

const httpPinParseIpv6Groups = (raw: string): number[] | null => {
  const host = httpPinNormalizeHost(raw)
  if (!host.includes(':')) return null
  const parseSide = (side: string, allowIpv4: boolean): number[] | null => {
    if (side.length === 0) return []
    const pieces = side.split(':')
    const out: number[] = []
    for (let i = 0; i < pieces.length; i += 1) {
      const piece = pieces[i]!
      if (allowIpv4 && i === pieces.length - 1 && piece.includes('.')) {
        const v4 = httpPinParseObfuscatedIpv4(piece)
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

const httpPinIsBlockedIpv4 = (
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

const httpPinIsBlockedIpv6 = (groups: number[], allowLoopback: boolean): boolean => {
  if (groups.length !== 8) return true
  const [g0, g1, g2, g3, g4, g5, g6, g7] = groups as [
    number, number, number, number, number, number, number, number,
  ]
  const firstFiveZero = g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0
  if (firstFiveZero && g5 === 0 && g6 === 0 && g7 === 0) return true
  if (firstFiveZero && g5 === 0 && g6 === 0 && g7 === 1) return !allowLoopback
  if (firstFiveZero && g5 === 0) return true
  if (firstFiveZero && g5 === 0xffff) {
    return httpPinIsBlockedIpv4([g6 >> 8, g6 & 255, g7 >> 8, g7 & 255], false)
  }
  if (g0 === 0x0064 && g1 === 0xff9b && g2 === 0x0001) return true
  if (g0 === 0x0064 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) {
    return httpPinIsBlockedIpv4([g6 >> 8, g6 & 255, g7 >> 8, g7 & 255], false)
  }
  if (g0 === 0x2002) {
    return httpPinIsBlockedIpv4([g1 >> 8, g1 & 255, g2 >> 8, g2 & 255], false)
  }
  if (g0 === 0x0100 && g1 === 0 && g2 === 0 && g3 === 0) return true
  return g0 >= 0xfc00
}

const httpPinIsBlockedIpAddress = (ip: string, allowLoopback: boolean): boolean => {
  const clean = httpPinNormalizeHost(ip)
  const v4 = httpPinParseStrictDottedIpv4(clean)
  if (v4 !== null) return httpPinIsBlockedIpv4(v4, allowLoopback)
  const v6 = httpPinParseIpv6Groups(clean)
  if (v6 !== null) return httpPinIsBlockedIpv6(v6, allowLoopback)
  return true
}

const httpPinIsExplicitLoopbackHost = (raw: string): boolean => {
  const host = httpPinNormalizeHost(raw)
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
  const v4 = httpPinParseStrictDottedIpv4(host)
  if (v4 !== null) return v4[0] === 127
  const v6 = httpPinParseIpv6Groups(host)
  if (v6 !== null) {
    return (
      v6[0] === 0 && v6[1] === 0 && v6[2] === 0 && v6[3] === 0 &&
      v6[4] === 0 && v6[5] === 0 && v6[6] === 0 && v6[7] === 1
    )
  }
  return false
}

const httpPinIsBlockedHostname = (raw: string, allowLoopback: boolean): boolean => {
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
  const host = httpPinNormalizeHost(trimmed)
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
  const strictV4 = httpPinParseStrictDottedIpv4(host)
  if (strictV4 !== null) return httpPinIsBlockedIpv4(strictV4, allowLoopback)
  if (httpPinParseObfuscatedIpv4(host) !== null) return true
  const v6 = httpPinParseIpv6Groups(host)
  if (v6 !== null) return httpPinIsBlockedIpv6(v6, allowLoopback)
  if (host.includes(':')) return true
  return false
}

const httpPinExtractRawAuthority = (rawUrl: string): { host: string; hasAt: boolean } | null => {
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

const httpPinDefaultAllowLoopback = (rawUrl: string): boolean => {
  const rawAuth = httpPinExtractRawAuthority(rawUrl.trim())
  return rawAuth !== null && !rawAuth.hasAt && httpPinIsExplicitLoopbackHost(rawAuth.host)
}

const httpPinValidateAndParseUrl = (rawUrl: string, allowLoopback: boolean): URL => {
  const cleaned = rawUrl.trim()
  if (cleaned.length === 0) {
    throw new HttpPinRefusalError('SSRF blocked: URL is empty')
  }
  for (let i = 0; i < cleaned.length; i += 1) {
    const code = cleaned.charCodeAt(i)
    if (code < 32 || code === 127) {
      throw new HttpPinRefusalError('SSRF blocked: URL contains control characters')
    }
  }
  const rawAuth = httpPinExtractRawAuthority(cleaned)
  if (rawAuth !== null) {
    if (rawAuth.hasAt) {
      throw new HttpPinRefusalError('SSRF blocked: credentials in URL are disallowed')
    }
    if (rawAuth.host.length > 0 && httpPinIsBlockedHostname(rawAuth.host, allowLoopback)) {
      throw new HttpPinRefusalError(`SSRF blocked: host ${rawAuth.host} is disallowed`)
    }
  }
  let parsed: URL
  try {
    parsed = new URL(cleaned)
  } catch {
    throw new HttpPinRefusalError(`SSRF blocked: invalid URL ${cleaned}`)
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new HttpPinRefusalError(`SSRF blocked: disallowed scheme ${parsed.protocol}`)
  }
  if (parsed.username.length > 0 || parsed.password.length > 0) {
    throw new HttpPinRefusalError('SSRF blocked: credentials in URL are disallowed')
  }
  if (httpPinIsBlockedHostname(parsed.hostname, allowLoopback)) {
    throw new HttpPinRefusalError(`SSRF blocked: host ${parsed.hostname} is disallowed`)
  }
  return parsed
}

const httpPinResolveOnce = async (
  cleanHost: string,
  allowLoopback: boolean,
  signal: AbortSignal,
): Promise<Array<{ address: string; family: 4 | 6 }>> => {
  if (signal.aborted) {
    throw signal.reason ?? new DOMException('request aborted', 'AbortError')
  }
  const literalFamily = httpPinIsIP(cleanHost)
  if (literalFamily === 4 || literalFamily === 6) {
    if (httpPinIsBlockedIpAddress(cleanHost, allowLoopback)) {
      throw new HttpPinRefusalError(`SSRF blocked: literal IP ${cleanHost} is disallowed`)
    }
    return [{ address: cleanHost, family: literalFamily }]
  }
  const entries = await new Promise<Array<{ address: string; family: number }>>((resolve, reject) => {
    const onAbort = (): void => {
      reject(signal.reason ?? new DOMException('request aborted', 'AbortError'))
    }
    if (signal.aborted) {
      onAbort()
      return
    }
    signal.addEventListener('abort', onAbort, { once: true })
    httpPinDnsLookup(cleanHost, { all: true, verbatim: true }, (err, list) => {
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
    if (httpPinIsBlockedIpAddress(entry.address, allowLoopback)) {
      throw new HttpPinRefusalError(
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

const httpPinIncomingToStream = (
  res: httpPinHttp.IncomingMessage,
  req: httpPinHttp.ClientRequest,
  highWaterMark: number,
): ReadableStream<Uint8Array> => {
  let chunks: Uint8Array[] = []
  let head = 0
  let buffered = 0
  let ended = false
  let terminalError: unknown = undefined
  let paused = false
  let notify: (() => void) | undefined
  const lowWaterMark = Math.max(1024, highWaterMark >> 2)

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

const httpPinOpenPinned = async (
  initialMethod: string,
  initialUrl: string,
  initialBody: Uint8Array | string,
  header: Map<string, string> | undefined,
  follow: boolean,
  allowLoopback: boolean,
  signal: AbortSignal,
  highWaterMark: number,
): Promise<HttpPinResponse> => {
  let currentUrl = initialUrl
  let currentMethod = initialMethod.toUpperCase()
  let currentBody: Uint8Array | string = initialBody
  const outgoing = new Map<string, string>()
  if (header !== undefined && header !== null) {
    for (const [name, value] of header) {
      outgoing.set(name, value)
    }
  }

  for (let hop = 0; hop <= HTTP_PIN_MAX_REDIRECTS; hop += 1) {
    const parsed = httpPinValidateAndParseUrl(currentUrl, allowLoopback)
    const cleanHost = httpPinNormalizeHost(parsed.hostname)
    const pinnedList = await httpPinResolveOnce(cleanHost, allowLoopback, signal)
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
      typeof currentBody === 'string'
        ? currentBody.length > 0
          ? Buffer.from(currentBody, 'utf8')
          : undefined
        : currentBody.byteLength > 0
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
      req: httpPinHttp.ClientRequest
      res: httpPinHttp.IncomingMessage
    }>((resolve, reject) => {
      if (signal.aborted) {
        reject(signal.reason ?? new DOMException('request aborted', 'AbortError'))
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
        lookup: pinnedLookup as unknown as httpPinHttp.RequestOptions['lookup'],
      } as httpPinHttp.RequestOptions
      const req = isHttps
        ? httpPinHttps.request(
            {
              ...baseOptions,
              servername: httpPinIsIP(cleanHost) === 0 ? cleanHost : undefined,
            },
            res => {
              signal.removeEventListener('abort', onAbort)
              resolve({ req, res })
            },
          )
        : httpPinHttp.request(baseOptions, res => {
            signal.removeEventListener('abort', onAbort)
            resolve({ req, res })
          })

      const onAbort = (): void => {
        const reason = signal.reason ?? new DOMException('request aborted', 'AbortError')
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
      if (hop >= HTTP_PIN_MAX_REDIRECTS) {
        throw new Error('too many redirects')
      }
      let nextUrl: URL
      try {
        nextUrl = new URL(location, parsed.href)
      } catch {
        throw new HttpPinRefusalError(`SSRF blocked: invalid redirect location ${location}`)
      }
      if (nextUrl.origin !== parsed.origin) {
        for (const key of Array.from(outgoing.keys())) {
          if (HTTP_PIN_SENSITIVE_HEADERS.has(key.toLowerCase())) {
            outgoing.delete(key)
          }
        }
      }
      if (status === 303 || ((status === 301 || status === 302) && currentMethod === 'POST')) {
        currentMethod = 'GET'
        currentBody = ''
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
      stream: httpPinIncomingToStream(res, req, highWaterMark),
    }
  }

  throw new Error('too many redirects')
}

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
  if (problem instanceof HttpPinRefusalError) {
    return ['refused', problem.message]
  }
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
    const trimmed = url.trim()
    if (trimmed.toLowerCase().startsWith('data:')) {
      try {
        const response = await fetch(trimmed, {
          method,
          signal: AbortSignal.timeout(Math.max(0, timeout)),
        })
        const text = await response.text()
        const out = ['ok', String(response.status), text]
        response.headers.forEach((value, name) => {
          out.push(name.toLowerCase(), value)
        })
        return out
      } catch (error) {
        const name = (error as { name?: string }).name
        return [
          name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'outage',
          String(error),
        ]
      }
    }
    const allowLoopback = httpPinDefaultAllowLoopback(trimmed)
    return http.requestPinned(method, trimmed, body, header, timeout, allowLoopback)
  },

  requestPinned: async (
    method: string,
    url: string,
    body: string,
    header: Map<string, string>,
    timeout: number,
    allowLoopback = false,
  ): Promise<Array<string>> => {
    const limit = Math.max(0, timeout)
    const controller = new AbortController()
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      controller.abort(new DOMException(`timed out after ${limit} ms`, 'TimeoutError'))
    }, limit)

    try {
      const response = await httpPinOpenPinned(
        method,
        url,
        body,
        header,
        true,
        allowLoopback,
        controller.signal,
        65536,
      )
      const reader = response.stream.getReader()
      const parts: Uint8Array[] = []
      let total = 0
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        if (value !== undefined && value.byteLength > 0) {
          parts.push(value)
          total += value.byteLength
        }
      }
      const joined = new Uint8Array(total)
      let offset = 0
      for (const part of parts) {
        joined.set(part, offset)
        offset += part.byteLength
      }
      const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(joined)
      const out = ['ok', String(response.status), text]
      for (let i = 0; i + 1 < response.rawHeaders.length; i += 2) {
        out.push(response.rawHeaders[i]!.toLowerCase(), response.rawHeaders[i + 1]!)
      }
      return out
    } catch (error) {
      if (error instanceof HttpPinRefusalError) {
        return ['refused', error.message]
      }
      const name = (error as { name?: string } | null)?.name
      return [
        timedOut || name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'outage',
        String(error),
      ]
    } finally {
      clearTimeout(timer)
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
    allowLoopback?: boolean,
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

    const effectiveAllowLoopback =
      allowLoopback !== undefined ? allowLoopback : httpPinDefaultAllowLoopback(url)

    try {
      const response = await httpPinOpenPinned(
        method,
        url,
        body,
        header,
        follow,
        effectiveAllowLoopback,
        controller.signal,
        waterMark,
      )
      httpStreamNext += 1
      const ticket = httpStreamNext
      const held: HttpStreamHeld = {
        reader: response.stream.getReader(),
        rest: new Uint8Array(0),
        decoder: new TextDecoder('utf-8', { ignoreBOM: true }),
        highWaterMark: waterMark,
        deadline,
        timeout: limit,
        controller,
        overallTimer,
        timedOut,
        cancelled,
        ended: false,
        done: false,
        detachExternalAbort,
      }
      heldRef = held
      httpStreamsHeld.set(ticket, held)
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
      options.allowLoopback,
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
