// Runtime WebSocket client and server bridge for node.
// Reached only through `@term/base/websocket`.
type NodeWebSocketLike = {
  binaryType?: string
  readyState?: number
  send: (data: string | Uint8Array) => void
  close: (code?: number, reason?: string) => void
  addEventListener?: (event: string, listener: (ev: unknown) => void) => void
  on?: (event: string, listener: (...args: unknown[]) => void) => void
}

type NodeWebSocketServerLike = {
  address?: () => unknown
  clients?: Iterable<NodeWebSocketLike>
  once: (event: string, listener: (...args: unknown[]) => void) => void
  off: (event: string, listener: (...args: unknown[]) => void) => void
  on: (event: string, listener: (...args: unknown[]) => void) => void
  close: (callback: (err?: unknown) => void) => void
}

const websocketHost = {
  connect: (
    url: string,
    headers: Map<string, string>,
    protocols: string[],
  ): unknown => {
    const headerEntries =
      headers instanceof Map ? Object.fromEntries(headers.entries()) : {}
    const hasHeaders = Object.keys(headerEntries).length > 0
    const protos =
      Array.isArray(protocols) && protocols.length > 0 ? protocols : undefined
    if (!hasHeaders && typeof globalThis.WebSocket === 'function') {
      const sock = protos
        ? new globalThis.WebSocket(url, protos)
        : new globalThis.WebSocket(url)
      sock.binaryType = 'arraybuffer'
      return sock
    }
    const getBuiltin = (
      globalThis as unknown as {
        process?: {
          getBuiltinModule?: (name: string) => {
            createRequire: (base: string) => (specifier: string) => unknown
          }
        }
      }
    ).process?.getBuiltinModule
    if (typeof getBuiltin !== 'function') {
      throw new Error(
        "Custom WebSocket headers or older Node runtimes require the 'ws' package (install with: pnpm add ws)",
      )
    }
    const mod = getBuiltin('node:module')
    const req = mod.createRequire(import.meta.url)
    let wsPkg: unknown
    try {
      wsPkg = req('ws')
    } catch {
      throw new Error(
        "Custom WebSocket headers or older Node runtimes require the 'ws' package (install with: pnpm add ws)",
      )
    }
    const pkgRecord = wsPkg as {
      WebSocket?: new (
        url: string,
        protocols?: string[],
        options?: { headers?: Record<string, string> },
      ) => NodeWebSocketLike
      default?: new (
        url: string,
        protocols?: string[],
        options?: { headers?: Record<string, string> },
      ) => NodeWebSocketLike
    }
    const WsCtor =
      pkgRecord.WebSocket ??
      pkgRecord.default ??
      (wsPkg as new (
        url: string,
        protocols?: string[],
        options?: { headers?: Record<string, string> },
      ) => NodeWebSocketLike)
    const sock = new WsCtor(
      url,
      protos,
      hasHeaders ? { headers: headerEntries } : undefined,
    )
    sock.binaryType = 'arraybuffer'
    return sock
  },

  sendText: (dock: unknown, payload: string): void => {
    ;(dock as NodeWebSocketLike).send(payload)
  },

  sendBytes: (dock: unknown, payload: Uint8Array): void => {
    ;(dock as NodeWebSocketLike).send(payload)
  },

  onMessage: (
    dock: unknown,
    onText: (value: string) => void,
    onBinary: (value: Uint8Array) => void,
  ): void => {
    const socket = dock as NodeWebSocketLike
    const dispatch = (raw: unknown): void => {
      if (typeof raw === 'string') {
        onText(raw)
        return
      }
      if (raw instanceof ArrayBuffer) {
        onBinary(new Uint8Array(raw))
        return
      }
      if (ArrayBuffer.isView(raw)) {
        onBinary(new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength))
        return
      }
      if (typeof Blob !== 'undefined' && raw instanceof Blob) {
        raw.arrayBuffer().then(buf => onBinary(new Uint8Array(buf)))
        return
      }
      onText(String(raw))
    }
    if (typeof socket.addEventListener === 'function') {
      socket.addEventListener('message', ev => {
        dispatch((ev as { data?: unknown }).data)
      })
    } else if (typeof socket.on === 'function') {
      socket.on('message', (data, isBinary) => {
        if (isBinary) {
          dispatch(data)
        } else {
          if (typeof data === 'string') {
            onText(data)
          } else if (ArrayBuffer.isView(data)) {
            onText(
              new TextDecoder('utf-8').decode(
                new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
              ),
            )
          } else {
            onText(String(data))
          }
        }
      })
    }
  },

  onClose: (
    dock: unknown,
    handler: (code: number, reason: string) => void,
  ): void => {
    const socket = dock as NodeWebSocketLike
    if (typeof socket.addEventListener === 'function') {
      socket.addEventListener('close', ev => {
        const event = ev as { code?: unknown; reason?: unknown } | undefined
        handler(Number(event?.code ?? 1000), String(event?.reason ?? ''))
      })
    } else if (typeof socket.on === 'function') {
      socket.on('close', (code, reason) => {
        const text = ArrayBuffer.isView(reason)
          ? new TextDecoder('utf-8').decode(
              new Uint8Array(
                reason.buffer,
                reason.byteOffset,
                reason.byteLength,
              ),
            )
          : String(reason ?? '')
        handler(Number(code ?? 1000), text)
      })
    }
  },

  onError: (dock: unknown, handler: (message: string) => void): void => {
    const socket = dock as NodeWebSocketLike
    if (typeof socket.addEventListener === 'function') {
      socket.addEventListener('error', ev => {
        const event = ev as
          | { message?: unknown; error?: { message?: unknown } }
          | undefined
        handler(
          String(event?.message ?? event?.error?.message ?? 'websocket error'),
        )
      })
    } else if (typeof socket.on === 'function') {
      socket.on('error', err => {
        const record = err as { message?: unknown } | undefined
        handler(String(record?.message ?? err ?? 'websocket error'))
      })
    }
  },

  close: (dock: unknown, code: number, reason: string): void => {
    ;(dock as NodeWebSocketLike).close(code, reason)
  },

  isOpen: (dock: unknown): boolean =>
    (dock as NodeWebSocketLike | null | undefined)?.readyState === 1,

  listen: async (
    port: number,
    onRawConnection: (dock: unknown, remote: string) => void,
  ): Promise<unknown> => {
    const dynamicImport = new Function(
      'specifier',
      'return import(specifier)',
    ) as (specifier: string) => Promise<unknown>
    let wsMod: unknown
    try {
      wsMod = await dynamicImport('ws')
    } catch {
      throw new Error(
        "WebSocket server on Node requires the 'ws' package (install with: pnpm add ws)",
      )
    }
    const modRecord = wsMod as {
      WebSocketServer?: new (opts: { port: number }) => NodeWebSocketServerLike
      default?: {
        WebSocketServer?: new (opts: {
          port: number
        }) => NodeWebSocketServerLike
      }
    }
    const WebSocketServer =
      modRecord.WebSocketServer ?? modRecord.default?.WebSocketServer
    if (typeof WebSocketServer !== 'function') {
      throw new Error("The 'ws' package did not expose WebSocketServer")
    }
    return await new Promise<unknown>((resolve, reject) => {
      const wss = new WebSocketServer({ port })
      wss.once('error', reject)
      wss.once('listening', () => {
        wss.off('error', reject)
        wss.on('connection', (sock, req) => {
          const client = sock as NodeWebSocketLike
          client.binaryType = 'arraybuffer'
          const request = req as
            | { socket?: { remoteAddress?: unknown } }
            | undefined
          const addr = String(request?.socket?.remoteAddress ?? '')
          onRawConnection(client, addr)
        })
        resolve(wss)
      })
    })
  },

  serverPort: (dock: unknown, fallback: number): number => {
    const server = dock as NodeWebSocketServerLike | null | undefined
    const addr =
      typeof server?.address === 'function' ? server.address() : null
    if (addr && typeof addr === 'object') {
      const port = (addr as { port?: unknown }).port
      if (typeof port === 'number') {
        return port
      }
    }
    return fallback
  },

  broadcast: (dock: unknown, payload: string): void => {
    const server = dock as NodeWebSocketServerLike | null | undefined
    if (server?.clients) {
      for (const client of server.clients) {
        if (client.readyState === 1) {
          client.send(payload)
        }
      }
    }
  },

  closeServer: async (dock: unknown): Promise<void> => {
    const server = dock as NodeWebSocketServerLike | null | undefined
    await new Promise<void>((resolve, reject) => {
      if (!server || typeof server.close !== 'function') {
        resolve()
        return
      }
      server.close(err => (err ? reject(err) : resolve()))
    })
  },
}
