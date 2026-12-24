// Cloudflare Workers Durable Objects runtime shim
// (`DurableObjectNamespace`, `DurableObjectStub`, `DurableObjectStorage`).
// Reached only through `@fate/base/native/cloudflare/durable`.
const cloudflareDurable = {
  idFromName: (dock: unknown, name: string): unknown => {
    const namespace = dock as { idFromName(value: string): unknown }
    return namespace.idFromName(name)
  },

  idFromString: (dock: unknown, idText: string): unknown => {
    const namespace = dock as { idFromString(value: string): unknown }
    return namespace.idFromString(idText)
  },

  newUniqueId: (dock: unknown): unknown => {
    const namespace = dock as { newUniqueId(): unknown }
    return namespace.newUniqueId()
  },

  idText: (idDock: unknown): string => {
    const handle = idDock as { toString?: () => string } | null | undefined
    return String(handle?.toString ? handle.toString() : idDock)
  },

  getStub: (dock: unknown, idDock: unknown): unknown => {
    const namespace = dock as { get(id: unknown): unknown }
    return namespace.get(idDock)
  },

  fetchStub: async (
    stubDock: unknown,
    path: string,
    method: string,
    body: string,
    headers: Map<string, string>,
  ): Promise<unknown> => {
    const stub = stubDock as {
      fetch(
        input: string,
        init?: RequestInit,
      ): Promise<{
        status?: number
        text(): Promise<string>
        headers?: { forEach?: (callback: (value: string, key: string) => void) => void }
      }>
    }
    const url = /^https?:\/\//.test(path)
      ? path
      : `https://durable.internal${path.startsWith('/') ? path : `/${path}`}`
    const requestHeaders = new Headers()
    for (const [key, value] of headers) {
      requestHeaders.set(key, value)
    }
    const init: RequestInit = { method, headers: requestHeaders }
    if (method !== 'GET' && method !== 'HEAD' && body.length > 0) {
      init.body = body
    }
    const response = await stub.fetch(url, init)
    const responseText = await response.text()
    const outHeaders = new Map<string, string>()
    if (response.headers && typeof response.headers.forEach === 'function') {
      response.headers.forEach((value: string, key: string) => {
        outHeaders.set(key.toLowerCase(), value)
      })
    }
    return {
      status: Number(response.status ?? 200),
      body: responseText,
      headers: outHeaders,
    }
  },

  responseStatus: (raw: unknown): number => {
    const record = raw as { status?: number } | null | undefined
    return Number(record?.status ?? 200)
  },

  responseBody: (raw: unknown): string => {
    const record = raw as { body?: string } | null | undefined
    return String(record?.body ?? '')
  },

  responseHeaders: (raw: unknown): Map<string, string> => {
    const record = raw as { headers?: unknown } | null | undefined
    return record?.headers instanceof Map
      ? (record.headers as Map<string, string>)
      : new Map<string, string>()
  },

  storageGet: async (dock: unknown, key: string): Promise<unknown> => {
    const storage = dock as { get(entryKey: string): Promise<unknown> }
    return await storage.get(key)
  },

  storagePut: async (
    dock: unknown,
    key: string,
    value: string,
  ): Promise<void> => {
    const storage = dock as {
      put(entryKey: string, entryValue: string): Promise<void>
    }
    await storage.put(key, value)
  },

  storageDelete: async (dock: unknown, key: string): Promise<boolean> => {
    const storage = dock as { delete(entryKey: string): Promise<boolean> }
    return Boolean(await storage.delete(key))
  },

  storageAlarm: async (
    dock: unknown,
    timestampMilliseconds: number,
  ): Promise<void> => {
    const storage = dock as { setAlarm(timestamp: number): Promise<void> }
    await storage.setAlarm(timestampMilliseconds)
  },

  isPresent: (value: unknown): boolean =>
    value !== null && value !== undefined,

  asText: (value: unknown): string => String(value),
}
