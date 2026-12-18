// Cloudflare Workers R2 Object Storage runtime shim (`R2Bucket`).
// Reached only through `@term/base/native/cloudflare/r2`.
const cloudflareR2 = {
  getObject: async (dock: unknown, key: string): Promise<unknown> => {
    const bucket = dock as {
      get(objectKey: string): Promise<{
        key?: string
        size?: number
        etag?: string
        httpMetadata?: { contentType?: string }
        arrayBuffer(): Promise<ArrayBuffer>
      } | null>
    }
    const entry = await bucket.get(key)
    if (entry == null) {
      return null
    }
    const buffer = await entry.arrayBuffer()
    return {
      key: String(entry.key ?? key),
      size: Number(entry.size ?? buffer.byteLength),
      etag: String(entry.etag ?? ''),
      contentType: entry.httpMetadata?.contentType ?? null,
      body: new Uint8Array(buffer),
    }
  },

  headObject: async (dock: unknown, key: string): Promise<unknown> => {
    const bucket = dock as {
      head(objectKey: string): Promise<{
        key?: string
        size?: number
        etag?: string
        httpMetadata?: { contentType?: string }
      } | null>
    }
    const entry = await bucket.head(key)
    if (entry == null) {
      return null
    }
    return {
      key: String(entry.key ?? key),
      size: Number(entry.size ?? 0),
      etag: String(entry.etag ?? ''),
      contentType: entry.httpMetadata?.contentType ?? null,
    }
  },

  putObject: async (
    dock: unknown,
    key: string,
    value: unknown,
    contentType: string,
    cacheControl: string,
  ): Promise<unknown> => {
    const bucket = dock as {
      put(
        objectKey: string,
        objectValue: unknown,
        options?: { httpMetadata?: Record<string, string> },
      ): Promise<{
        key?: string
        size?: number
        etag?: string
        httpMetadata?: { contentType?: string }
      } | null>
    }
    const httpMetadata: Record<string, string> = {}
    if (contentType.length > 0) {
      httpMetadata.contentType = contentType
    }
    if (cacheControl.length > 0) {
      httpMetadata.cacheControl = cacheControl
    }
    const options =
      Object.keys(httpMetadata).length > 0 ? { httpMetadata } : undefined
    const entry = options
      ? await bucket.put(key, value, options)
      : await bucket.put(key, value)
    return {
      key: String(entry?.key ?? key),
      size: Number(entry?.size ?? 0),
      etag: String(entry?.etag ?? ''),
      contentType:
        entry?.httpMetadata?.contentType ??
        (contentType.length > 0 ? contentType : null),
    }
  },

  deleteObject: async (dock: unknown, key: string): Promise<void> => {
    const bucket = dock as { delete(objectKey: string): Promise<void> }
    await bucket.delete(key)
  },

  listObjects: async (
    dock: unknown,
    prefix: string,
    limit: number,
    cursor: string,
  ): Promise<unknown> => {
    const bucket = dock as {
      list(options: Record<string, unknown>): Promise<{
        objects?: Array<{
          key?: string
          size?: number
          etag?: string
          httpMetadata?: { contentType?: string }
        }>
        truncated?: boolean
        cursor?: string | null
      } | null>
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
    const result = await bucket.list(options)
    const items = Array.isArray(result?.objects)
      ? result.objects.map(entry => ({
          key: String(entry?.key ?? ''),
          size: Number(entry?.size ?? 0),
          etag: String(entry?.etag ?? ''),
          contentType: entry?.httpMetadata?.contentType ?? null,
        }))
      : []
    return {
      objects: items,
      truncated: Boolean(result?.truncated ?? false),
      cursor: result?.cursor ?? null,
    }
  },

  isPresent: (value: unknown): boolean =>
    value !== null && value !== undefined,

  fieldText: (record: unknown, field: string): string => {
    const map = record as Record<string, unknown> | null | undefined
    return String(map?.[field] ?? '')
  },

  fieldNumber: (record: unknown, field: string): number => {
    const map = record as Record<string, unknown> | null | undefined
    return Number(map?.[field] ?? 0)
  },

  fieldRaw: (record: unknown, field: string): unknown => {
    const map = record as Record<string, unknown> | null | undefined
    return map?.[field] ?? null
  },

  fieldBytes: (record: unknown, field: string): Uint8Array => {
    const map = record as Record<string, unknown> | null | undefined
    const candidate = map?.[field]
    return candidate instanceof Uint8Array ? candidate : new Uint8Array()
  },

  fieldBoolean: (record: unknown, field: string): boolean => {
    const map = record as Record<string, unknown> | null | undefined
    return Boolean(map?.[field] ?? false)
  },

  fieldList: (record: unknown, field: string): Array<unknown> => {
    const map = record as Record<string, unknown> | null | undefined
    const candidate = map?.[field]
    return Array.isArray(candidate) ? candidate : []
  },

  boxText: (value: string): unknown => value,

  boxBytes: (value: Uint8Array): unknown => value,

  asText: (value: unknown): string => String(value),
}
