// Runtime WebSocket client bridge for browser environments.
// Reached only through `@term/base/websocket`.
const websocketHost = {
  connect: (
    url: string,
    _headers: Map<string, string>,
    protocols: string[],
  ): unknown => {
    const protos =
      Array.isArray(protocols) && protocols.length > 0 ? protocols : undefined
    const sock = protos
      ? new globalThis.WebSocket(url, protos)
      : new globalThis.WebSocket(url)
    sock.binaryType = 'arraybuffer'
    return sock
  },

  sendText: (dock: unknown, payload: string): void => {
    ;(dock as WebSocket).send(payload)
  },

  sendBytes: (dock: unknown, payload: Uint8Array): void => {
    ;(dock as WebSocket).send(new Uint8Array(payload))
  },

  onMessage: (
    dock: unknown,
    onText: (value: string) => void,
    onBinary: (value: Uint8Array) => void,
  ): void => {
    ;(dock as WebSocket).addEventListener('message', ev => {
      const raw: unknown = ev.data
      if (typeof raw === 'string') {
        onText(raw)
        return
      }
      if (raw instanceof ArrayBuffer) {
        onBinary(new Uint8Array(raw))
        return
      }
      if (typeof Blob !== 'undefined' && raw instanceof Blob) {
        raw.arrayBuffer().then(buf => onBinary(new Uint8Array(buf)))
        return
      }
      onText(String(raw))
    })
  },

  onClose: (
    dock: unknown,
    handler: (code: number, reason: string) => void,
  ): void => {
    ;(dock as WebSocket).addEventListener('close', ev => {
      handler(Number(ev.code ?? 1000), String(ev.reason ?? ''))
    })
  },

  onError: (dock: unknown, handler: (message: string) => void): void => {
    ;(dock as WebSocket).addEventListener('error', ev => {
      const record = ev as { message?: unknown } | undefined
      handler(String(record?.message ?? 'websocket error'))
    })
  },

  close: (dock: unknown, code: number, reason: string): void => {
    ;(dock as WebSocket).close(code, reason)
  },

  isOpen: (dock: unknown): boolean =>
    (dock as WebSocket | null | undefined)?.readyState === 1,

  listen: async (
    _port: number,
    _onRawConnection: (dock: unknown, remote: string) => void,
  ): Promise<unknown> => {
    throw new Error(
      'WebSocket server listening is not available in a browser runtime',
    )
  },

  serverPort: (_dock: unknown, fallback: number): number => fallback,

  broadcast: (_dock: unknown, _payload: string): void => {
    throw new Error(
      'WebSocket server broadcast is not available in a browser runtime',
    )
  },

  closeServer: async (_dock: unknown): Promise<void> => {
    throw new Error(
      'WebSocket server close is not available in a browser runtime',
    )
  },
}
