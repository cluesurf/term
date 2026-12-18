// Browser QUIC and HTTP/3 transport runtime. Wraps the browser `WebTransport`
// API and `fetch` (reporting the real negotiated protocol via Resource Timing
// when available, never hardcoding `h3`). Reached only through
// `@term/base/network/quic`.
type BrowserWebTransportConstructor = new (url: string) => {
  ready: Promise<void>
  close: (info?: { closeCode?: number; reason?: string }) => void
  createBidirectionalStream: () => Promise<unknown>
  createUnidirectionalStream: () => Promise<unknown>
}

type BrowserQuicEndpoint = {
  kind: string
  host: string
  port: number
  supported: boolean
}

type BrowserQuicConnection = {
  kind: string
  transport: InstanceType<BrowserWebTransportConstructor>
  host: string
  port: number
  protocol: string
}

type BrowserQuicStream = {
  kind: string
  connection: BrowserQuicConnection
  stream: unknown
  bidirectional: boolean
  open: boolean
}

const networkQuic = {
  makeEndpoint: (host: string, port: number): BrowserQuicEndpoint => {
    const scope = globalThis as { WebTransport?: unknown }
    return {
      kind: 'browser-webtransport-endpoint',
      host,
      port,
      supported: typeof scope.WebTransport === 'function',
    }
  },

  openConnection: async (
    remoteHost: string,
    remotePort: number,
    alpn: string,
    timeoutMilliseconds: number,
    _verifyPeer: boolean,
  ): Promise<BrowserQuicConnection> => {
    const scope = globalThis as {
      WebTransport?: BrowserWebTransportConstructor
    }
    const WebTransportConstructor = scope.WebTransport
    if (typeof WebTransportConstructor !== 'function') {
      throw new Error(
        'WebTransport API is not available in this browser runtime',
      )
    }

    const targetUrl = `https://${remoteHost}:${String(remotePort)}`
    const transport = new WebTransportConstructor(targetUrl)

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        try {
          transport.close({ closeCode: 0, reason: 'timeout' })
        } catch {
          // ignore close errors on timeout
        }
        reject(new Error('WebTransport QUIC connection timed out'))
      }, Math.max(100, Math.trunc(timeoutMilliseconds)))

      Promise.resolve(transport.ready).then(
        () => {
          clearTimeout(timer)
          resolve()
        },
        (problem: unknown) => {
          clearTimeout(timer)
          reject(problem)
        },
      )
    })

    return {
      kind: 'browser-webtransport-connection',
      transport,
      host: remoteHost,
      port: remotePort,
      protocol: alpn || 'h3',
    }
  },

  openStream: async (
    connection: BrowserQuicConnection,
    isBidirectional: boolean,
  ): Promise<BrowserQuicStream> => {
    if (!connection || !connection.transport) {
      throw new Error('WebTransport connection handle is not open')
    }
    const stream = isBidirectional
      ? await connection.transport.createBidirectionalStream()
      : await connection.transport.createUnidirectionalStream()

    return {
      kind: 'browser-webtransport-stream',
      connection,
      stream,
      bidirectional: isBidirectional,
      open: true,
    }
  },

  closeConnection: async (
    connection: BrowserQuicConnection,
    code: number,
    reasonText: string,
  ): Promise<void> => {
    if (
      connection &&
      connection.transport &&
      typeof connection.transport.close === 'function'
    ) {
      try {
        connection.transport.close({
          closeCode: Math.max(0, Math.trunc(code)),
          reason: reasonText,
        })
      } catch {
        // ignore close errors
      }
    }
  },

  http3Send: async (
    httpMethod: string,
    targetUrl: string,
    headersMap: Map<string, string>,
    payload: Uint8Array,
    timeoutMilliseconds: number,
    _verifyPeer: boolean,
  ): Promise<Array<string>> => {
    try {
      const headerRecord: Record<string, string> = {}
      for (const [key, value] of headersMap) {
        headerRecord[key] = value
      }

      const init: RequestInit = {
        method: httpMethod,
        headers: headerRecord,
        signal: AbortSignal.timeout(
          Math.max(100, Math.trunc(timeoutMilliseconds)),
        ),
      }

      if (
        payload.length > 0 &&
        httpMethod !== 'GET' &&
        httpMethod !== 'HEAD'
      ) {
        init.body = new Uint8Array(payload)
      }

      const response = await fetch(targetUrl, init)
      const rawBuffer = new Uint8Array(await response.arrayBuffer())
      let binary = ''
      for (let index = 0; index < rawBuffer.length; index += 1) {
        binary += String.fromCharCode(rawBuffer[index]!)
      }
      const bodyBase64 = btoa(binary)

      let negotiated = 'unknown'
      if (
        typeof performance !== 'undefined' &&
        typeof performance.getEntriesByName === 'function'
      ) {
        const entries = performance.getEntriesByName(targetUrl)
        const last =
          entries.length > 0
            ? (entries[entries.length - 1] as {
                nextHopProtocol?: unknown
              })
            : null
        if (
          last &&
          typeof last.nextHopProtocol === 'string' &&
          last.nextHopProtocol.length > 0
        ) {
          negotiated = last.nextHopProtocol
        }
      }

      const out: Array<string> = [
        'ok',
        String(response.status),
        negotiated,
        bodyBase64,
      ]
      response.headers.forEach((value, key) => {
        out.push(key.toLowerCase())
        out.push(value)
      })
      return out
    } catch (problem: unknown) {
      const message =
        problem instanceof Error ? problem.message : String(problem)
      return ['error', message]
    }
  },
}
