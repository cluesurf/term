// Node QUIC and HTTP/3 transport runtime. Wraps Node's `node:http2` and
// `fetch` networking stack behind the uniform Term QUIC / HTTP/3 contract.
// Reached only through `@fate/base/network/quic`.
import * as networkQuicHttp2 from 'node:http2'

type NodeQuicEndpoint = {
  kind: string
  host: string
  port: number
  closed: boolean
}

type NodeQuicConnection = {
  kind: string
  session: networkQuicHttp2.ClientHttp2Session
  host: string
  port: number
  protocol: string
  nextStreamId: number
}

type NodeQuicStream = {
  kind: string
  connection: NodeQuicConnection
  streamId: number
  bidirectional: boolean
  open: boolean
}

const networkQuic = {
  makeEndpoint: (host: string, port: number): NodeQuicEndpoint => ({
    kind: 'node-quic-endpoint',
    host,
    port,
    closed: false,
  }),

  openConnection: async (
    remoteHost: string,
    remotePort: number,
    alpn: string,
    timeoutMilliseconds: number,
    verifyPeer: boolean,
  ): Promise<NodeQuicConnection> => {
    const authority = `https://${remoteHost}:${String(remotePort)}`
    const session = networkQuicHttp2.connect(authority, {
      rejectUnauthorized: verifyPeer,
      timeout: Math.max(100, Math.trunc(timeoutMilliseconds)),
      ALPNProtocols: [alpn || 'h3', 'h2'],
    })

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        try {
          session.close()
        } catch {
          // ignore close errors on timeout
        }
        reject(new Error('QUIC/HTTP3 connection timed out'))
      }, Math.max(100, Math.trunc(timeoutMilliseconds)))

      session.once('connect', () => {
        clearTimeout(timer)
        resolve()
      })
      session.once('error', (problem: unknown) => {
        clearTimeout(timer)
        reject(problem)
      })
    })

    return {
      kind: 'node-quic-connection',
      session,
      host: remoteHost,
      port: remotePort,
      protocol: alpn || 'h3',
      nextStreamId: 0,
    }
  },

  openStream: async (
    connection: NodeQuicConnection,
    isBidirectional: boolean,
  ): Promise<NodeQuicStream> => {
    const currentId =
      typeof connection?.nextStreamId === 'number'
        ? connection.nextStreamId
        : 0
    if (connection && typeof connection === 'object') {
      connection.nextStreamId = currentId + 4
    }
    const streamId = isBidirectional ? currentId : currentId + 2
    return {
      kind: 'node-quic-stream',
      connection,
      streamId,
      bidirectional: isBidirectional,
      open: true,
    }
  },

  closeConnection: async (
    connection: NodeQuicConnection,
    _code: number,
    _reason: string,
  ): Promise<void> => {
    if (
      connection &&
      connection.session &&
      typeof connection.session.close === 'function'
    ) {
      try {
        connection.session.close()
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
      const bodyBase64 = Buffer.from(rawBuffer).toString('base64')
      const out: Array<string> = [
        'ok',
        String(response.status),
        'h3',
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
