// Cloudflare Workers KV Namespace runtime shim (`KVNamespace`).
// Reached only through `@term/base/native/cloudflare/kv`.
const cloudflareKv = {
  getText: async (dock: unknown, key: string): Promise<unknown> => {
    const namespace = dock as {
      get(entryKey: string, type?: string): Promise<string | null>
    }
    return await namespace.get(key, 'text')
  },

  getBytes: async (dock: unknown, key: string): Promise<unknown> => {
    const namespace = dock as {
      get(
        entryKey: string,
        type?: string,
      ): Promise<ArrayBuffer | Uint8Array | null>
    }
    const raw = await namespace.get(key, 'arrayBuffer')
    if (raw == null) {
      return null
    }
    return raw instanceof Uint8Array ? raw : new Uint8Array(raw)
  },

  putEntry: async (
    dock: unknown,
    key: string,
    value: unknown,
    expirationSeconds: number,
    expirationTimestamp: number,
  ): Promise<void> => {
    const namespace = dock as {
      put(
        entryKey: string,
        entryValue: unknown,
        options?: Record<string, number>,
      ): Promise<void>
    }
    const options: Record<string, number> = {}
    if (expirationSeconds > 0) {
      options.expirationTtl = expirationSeconds
    }
    if (expirationTimestamp > 0) {
      options.expiration = expirationTimestamp
    }
    if (Object.keys(options).length > 0) {
      await namespace.put(key, value, options)
    } else {
      await namespace.put(key, value)
    }
  },

  deleteEntry: async (dock: unknown, key: string): Promise<void> => {
    const namespace = dock as { delete(entryKey: string): Promise<void> }
    await namespace.delete(key)
  },

  listEntries: async (
    dock: unknown,
    prefix: string,
    limit: number,
    cursor: string,
  ): Promise<unknown> => {
    const namespace = dock as {
      list(options?: Record<string, unknown>): Promise<unknown>
    }
    const options: Record<string, unknown> = {}
    if (prefix.length > 0) {
      options.prefix = prefix
    }
    if (limit > 0) {
      options.limit = limit
    }
    if (cursor.length > 0) {
      options.cursor = cursor
    }
    return await namespace.list(options)
  },

  isPresent: (value: unknown): boolean =>
    value !== null && value !== undefined,

  asText: (value: unknown): string => String(value),

  asBytes: (value: unknown): Uint8Array =>
    value instanceof Uint8Array ? value : new Uint8Array(),

  boxText: (value: string): unknown => value,

  boxBytes: (value: Uint8Array): unknown => value,

  listKeys: (raw: unknown): Array<string> => {
    const record = raw as { keys?: Array<{ name?: string }> } | null | undefined
    return Array.isArray(record?.keys)
      ? record.keys.map(entry => String(entry?.name ?? ''))
      : []
  },

  listComplete: (raw: unknown): boolean => {
    const record = raw as { list_complete?: boolean } | null | undefined
    return Boolean(record?.list_complete ?? true)
  },

  listCursor: (raw: unknown): unknown => {
    const record = raw as { cursor?: unknown } | null | undefined
    return record?.cursor ?? null
  },
}
