// Thin Web Crypto (`globalThis.crypto.subtle`) DER wrapper for browser ECDSA.
// PEM/DER armor encoding, decoding, and curve mapping live in pure Term
// (`@term/base/encoding/pem` and `native/browser/cryptography/ecdsa.term`).
// Reached only through `@term/base/cryptography/ecdsa`.
const ecdsa = (() => {
  type BrowserEcdsaBridge = {
    generatePrivatePem?: (curve: string) => string
    derivePublicPem?: (pem: string) => string
    signBytes?: (curve: string, pem: string, message: Uint8Array) => Uint8Array
    verifyBytes?: (curve: string, pem: string, message: Uint8Array, signature: Uint8Array) => boolean
  }

  const bridge = (): BrowserEcdsaBridge | undefined =>
    (globalThis as Record<string, unknown>).__termBrowserEcdsa as BrowserEcdsaBridge | undefined

  const subtle = () => globalThis.crypto.subtle

  const noSync = (op: string): never => {
    throw new Error(`Synchronous ECDSA ${op} is unavailable in browser; use the async Web Crypto helper`)
  }

  return {
    generatePrivatePem: (curve: string): string =>
      bridge()?.generatePrivatePem?.(curve) ?? noSync(`key generation (${curve})`),
    derivePublicPem: (pem: string): string =>
      bridge()?.derivePublicPem?.(pem) ?? noSync('public key derivation'),
    signBytes: (curve: string, pem: string, message: Uint8Array): Uint8Array =>
      bridge()?.signBytes?.(curve, pem, message) ?? noSync(`signing (${curve})`),
    verifyBytes: (curve: string, pem: string, message: Uint8Array, signature: Uint8Array): boolean =>
      Boolean(bridge()?.verifyBytes?.(curve, pem, message, signature)),

    generatePrivateDerAsync: async (namedCurve: string): Promise<Uint8Array> => {
      const pair = await subtle().generateKey({ name: 'ECDSA', namedCurve }, true, ['sign', 'verify'])
      return new Uint8Array(await subtle().exportKey('pkcs8', pair.privateKey))
    },

    derivePublicDerAsync: async (namedCurve: string, privateDer: Uint8Array): Promise<Uint8Array> => {
      const priv = await subtle().importKey('pkcs8', privateDer as BufferSource, { name: 'ECDSA', namedCurve }, true, ['sign'])
      const { kty, crv, x, y } = await subtle().exportKey('jwk', priv)
      const pub = await subtle().importKey('jwk', { kty, crv, x, y, ext: true }, { name: 'ECDSA', namedCurve }, true, ['verify'])
      return new Uint8Array(await subtle().exportKey('spki', pub))
    },

    signDerAsync: async (namedCurve: string, hash: string, privateDer: Uint8Array, message: Uint8Array): Promise<Uint8Array> => {
      const key = await subtle().importKey('pkcs8', privateDer as BufferSource, { name: 'ECDSA', namedCurve }, false, ['sign'])
      return new Uint8Array(await subtle().sign({ name: 'ECDSA', hash }, key, message as BufferSource))
    },

    verifyDerAsync: async (namedCurve: string, hash: string, publicDer: Uint8Array, message: Uint8Array, signature: Uint8Array): Promise<boolean> => {
      try {
        const key = await subtle().importKey('spki', publicDer as BufferSource, { name: 'ECDSA', namedCurve }, false, ['verify'])
        return await subtle().verify({ name: 'ECDSA', hash }, key, signature as BufferSource, message as BufferSource)
      } catch {
        return false
      }
    },
  }
})()
