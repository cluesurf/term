// minimal-shim-ok: thin Node.js node:zlib brotliCompressSync/brotliDecompressSync wrapper with maxOutputLength bomb guard
import zlib from 'node:zlib'

const brotli = (() => {
  const toUint8 = (buf: Buffer): Uint8Array =>
    new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)

  return {
    isSupported: (): boolean =>
      typeof zlib.brotliCompressSync === 'function' &&
      typeof zlib.brotliDecompressSync === 'function',
    compress: (data: Uint8Array, level: number): Uint8Array => {
      const quality = Math.max(0, Math.min(11, Math.trunc(level)))
      const out = zlib.brotliCompressSync(data, {
        params: { [zlib.constants.BROTLI_PARAM_QUALITY]: quality },
      })
      return toUint8(out)
    },
    decompress: (data: Uint8Array, maximumBytes: number): Uint8Array => {
      const limit = Math.max(0, Math.trunc(maximumBytes))
      try {
        const out = zlib.brotliDecompressSync(data, { maxOutputLength: limit })
        if (out.byteLength > limit) {
          throw new Error(`limit-exceeded:${limit}`)
        }
        return toUint8(out)
      } catch (err: unknown) {
        const code =
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code?: unknown }).code ?? '')
            : ''
        const message = err instanceof Error ? err.message : String(err)
        if (
          code === 'ERR_BUFFER_TOO_LARGE' ||
          message.includes('ERR_BUFFER_TOO_LARGE') ||
          message.includes('maxOutputLength') ||
          message.includes('Cannot create a Buffer larger than')
        ) {
          throw new Error(`limit-exceeded:${limit}`)
        }
        throw err
      }
    },
  }
})()
