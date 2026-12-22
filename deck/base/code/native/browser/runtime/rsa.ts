// Thin Web Crypto (`globalThis.crypto.subtle`) DER wrapper for browser RSA.
// PEM/DER armor encoding and decoding live in pure Term (`@term/base/encoding/pem`).
// Reached only through `@term/base/cryptography/rsa`.
const rsa = (() => {
  type BrowserRsaBridge = {
    generatePrivatePem?: (size: number) => string
    derivePublicPem?: (pem: string) => string
    signBytes?: (pem: string, message: Uint8Array, padding: string) => Uint8Array
    verifyBytes?: (pem: string, message: Uint8Array, signature: Uint8Array, padding: string) => boolean
    encryptBytes?: (pem: string, plain: Uint8Array, padding: string) => Uint8Array
    decryptBytes?: (pem: string, cipher: Uint8Array, padding: string) => Uint8Array
  }

  const bridge = (): BrowserRsaBridge | undefined =>
    (globalThis as Record<string, unknown>).__termBrowserRsa as BrowserRsaBridge | undefined

  const subtle = () => globalThis.crypto.subtle

  const sigAlgName = (padding: string) =>
    padding === 'pkcs1' ? 'RSASSA-PKCS1-v1_5' : 'RSA-PSS'

  const sigParams = (padding: string) =>
    padding === 'pkcs1' ? { name: 'RSASSA-PKCS1-v1_5' } : { name: 'RSA-PSS', saltLength: 32 }

  const noSync = (op: string): never => {
    throw new Error(`Synchronous RSA ${op} is unavailable in browser; use the async Web Crypto helper`)
  }

  return {
    generatePrivatePem: (modulusBits: number): string => {
      const bits = Math.trunc(modulusBits)
      if (bits < 2048) throw new Error('RSA modulus must be at least 2048 bits')
      return bridge()?.generatePrivatePem?.(bits) ?? noSync('key generation')
    },
    derivePublicPem: (pem: string): string =>
      bridge()?.derivePublicPem?.(pem) ?? noSync('public key derivation'),
    signBytes: (pem: string, message: Uint8Array, padding: string): Uint8Array =>
      bridge()?.signBytes?.(pem, message, padding) ?? noSync(`signing (${padding})`),
    verifyBytes: (pem: string, message: Uint8Array, signature: Uint8Array, padding: string): boolean =>
      Boolean(bridge()?.verifyBytes?.(pem, message, signature, padding)),
    encryptBytes: (pem: string, plain: Uint8Array, padding: string): Uint8Array =>
      bridge()?.encryptBytes?.(pem, plain, padding) ?? noSync(`encryption (${padding})`),
    decryptBytes: (pem: string, cipher: Uint8Array, padding: string): Uint8Array =>
      bridge()?.decryptBytes?.(pem, cipher, padding) ?? noSync(`decryption (${padding})`),

    generatePrivateDerAsync: async (modulusBits: number): Promise<Uint8Array> => {
      const bits = Math.trunc(modulusBits)
      if (bits < 2048) throw new Error('RSA modulus must be at least 2048 bits')
      const pair = await subtle().generateKey(
        { name: 'RSA-PSS', modulusLength: bits, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
        true,
        ['sign', 'verify'],
      )
      return new Uint8Array(await subtle().exportKey('pkcs8', pair.privateKey))
    },

    derivePublicDerAsync: async (privateDer: Uint8Array): Promise<Uint8Array> => {
      const priv = await subtle().importKey('pkcs8', privateDer as BufferSource, { name: 'RSA-PSS', hash: 'SHA-256' }, true, ['sign'])
      const { kty, n, e } = await subtle().exportKey('jwk', priv)
      const pub = await subtle().importKey('jwk', { kty, n, e, ext: true }, { name: 'RSA-PSS', hash: 'SHA-256' }, true, ['verify'])
      return new Uint8Array(await subtle().exportKey('spki', pub))
    },

    signDerAsync: async (privateDer: Uint8Array, message: Uint8Array, padding: string): Promise<Uint8Array> => {
      const key = await subtle().importKey('pkcs8', privateDer as BufferSource, { name: sigAlgName(padding), hash: 'SHA-256' }, false, ['sign'])
      return new Uint8Array(await subtle().sign(sigParams(padding), key, message as BufferSource))
    },

    verifyDerAsync: async (publicDer: Uint8Array, message: Uint8Array, signature: Uint8Array, padding: string): Promise<boolean> => {
      try {
        const key = await subtle().importKey('spki', publicDer as BufferSource, { name: sigAlgName(padding), hash: 'SHA-256' }, false, ['verify'])
        return await subtle().verify(sigParams(padding), key, signature as BufferSource, message as BufferSource)
      } catch {
        return false
      }
    },

    encryptDerAsync: async (publicDer: Uint8Array, plain: Uint8Array, padding: string): Promise<Uint8Array> => {
      if (padding === 'pkcs1') throw new Error('Web Crypto does not expose RSAES-PKCS1-v1_5 encryption; use OAEP')
      const key = await subtle().importKey('spki', publicDer as BufferSource, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt'])
      return new Uint8Array(await subtle().encrypt({ name: 'RSA-OAEP' }, key, plain as BufferSource))
    },

    decryptDerAsync: async (privateDer: Uint8Array, cipher: Uint8Array, padding: string): Promise<Uint8Array> => {
      if (padding === 'pkcs1') throw new Error('Web Crypto does not expose RSAES-PKCS1-v1_5 decryption; use OAEP')
      const key = await subtle().importKey('pkcs8', privateDer as BufferSource, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['decrypt'])
      return new Uint8Array(await subtle().decrypt({ name: 'RSA-OAEP' }, key, cipher as BufferSource))
    },
  }
})()
