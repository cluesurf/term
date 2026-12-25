// minimal-shim-ok: thin Cloudflare Workers nodejs_compat node:zlib Brotli wrapper with fail-closed unsupported error
const cloudflareBrotli = (() => {
  type NodeZlib = typeof import('node:zlib')

  const tryZlib = (): NodeZlib | undefined => {
    const runtimeProcess = (
      globalThis as { process?: { getBuiltinModule?: (name: string) => unknown } }
    ).process
    if (typeof runtimeProcess?.getBuiltinModule === 'function') {
      return runtimeProcess.getBuiltinModule('node:zlib') as NodeZlib | undefined
    }
    return undefined
  }

  return {
    isSupported: (): boolean => {
      const zlib = tryZlib()
      return Boolean(
        zlib &&
          typeof zlib.brotliCompressSync === 'function' &&
          typeof zlib.brotliDecompressSync === 'function',
      )
    },
    compress: (data: Uint8Array, level: number): Uint8Array => {
      const zlib = tryZlib()
      if (!zlib || typeof zlib.brotliCompressSync !== 'function') {
        throw new Error('unsupported:Brotli requires nodejs_compat on Cloudflare Workers')
      }
      const quality = Math.max(0, Math.min(11, Math.trunc(level)))
      const out = zlib.brotliCompressSync(data, {
        params: { [zlib.constants.BROTLI_PARAM_QUALITY]: quality },
      })
      return new Uint8Array(out.buffer, out.byteOffset, out.byteLength)
    },
    decompress: (data: Uint8Array, maximumBytes: number): Uint8Array => {
      const zlib = tryZlib()
      if (!zlib || typeof zlib.brotliDecompressSync !== 'function') {
        throw new Error('unsupported:Brotli requires nodejs_compat on Cloudflare Workers')
      }
      const limit = Math.max(0, Math.trunc(maximumBytes))
      try {
        const out = zlib.brotliDecompressSync(data, { maxOutputLength: limit })
        if (out.byteLength > limit) {
          throw new Error(`limit-exceeded:${limit}`)
        }
        return new Uint8Array(out.buffer, out.byteOffset, out.byteLength)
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
