// Browser ECDSA runtime shim matching `@term/base/native/node/cryptography/ecdsa`
// plus async Web Crypto (`globalThis.crypto.subtle`) helpers for NIST P-256,
// P-384, and P-521 with PKCS#8 and SPKI PEM encoding.
// Reached only through `@term/base/cryptography/ecdsa`.
const ecdsa = (() => {
  type BrowserEcdsaBridge = {
    generatePrivatePem?: (curve: string) => string
    derivePublicPem?: (pem: string) => string
    signBytes?: (curve: string, pem: string, message: Uint8Array) => Uint8Array
    verifyBytes?: (
      curve: string,
      pem: string,
      message: Uint8Array,
      signature: Uint8Array,
    ) => boolean
  }

  const getBridge = (): BrowserEcdsaBridge | undefined =>
    (globalThis as Record<string, unknown>).__termBrowserEcdsa as
      | BrowserEcdsaBridge
      | undefined

  const namedCurveFor = (curveName: string): string =>
    curveName === 'p384' ? 'P-384' : curveName === 'p521' ? 'P-521' : 'P-256'

  const hashFor = (curveName: string): string =>
    curveName === 'p384'
      ? 'SHA-384'
      : curveName === 'p521'
        ? 'SHA-512'
        : 'SHA-256'

  const decodePemToDer = (pemText: string): Uint8Array => {
    const body = pemText
      .replace(/-----BEGIN [^-]+-----/g, '')
      .replace(/-----END [^-]+-----/g, '')
      .replace(/\s+/g, '')
    const raw = atob(body)
    const der = new Uint8Array(raw.length)
    for (let index = 0; index < raw.length; index++) {
      der[index] = raw.charCodeAt(index)
    }
    return der
  }

  const encodeDerToPem = (label: string, der: Uint8Array): string => {
    let binary = ''
    for (let index = 0; index < der.length; index++) {
      binary += String.fromCharCode(der[index] ?? 0)
    }
    const encoded = btoa(binary)
    const lines: Array<string> = []
    for (let offset = 0; offset < encoded.length; offset += 64) {
      lines.push(encoded.slice(offset, offset + 64))
    }
    return `-----BEGIN ${label}-----\n${lines.join('\n')}\n-----END ${label}-----\n`
  }

  return {
    generatePrivatePem: (curveName: string): string => {
      const bridge = getBridge()
      if (bridge?.generatePrivatePem) {
        return bridge.generatePrivatePem(curveName)
      }
      throw new Error(
        `Synchronous ECDSA key generation for ${curveName} is unavailable in browser; use ecdsa-generate-private-pem-async with Web Crypto`,
      )
    },

    derivePublicPem: (privateKeyPem: string): string => {
      const bridge = getBridge()
      if (bridge?.derivePublicPem) {
        return bridge.derivePublicPem(privateKeyPem)
      }
      throw new Error(
        'Synchronous ECDSA public key derivation is unavailable in browser; use ecdsa-derive-public-pem-async with Web Crypto',
      )
    },

    signBytes: (
      curveName: string,
      privateKeyPem: string,
      messageBytes: Uint8Array,
    ): Uint8Array => {
      const bridge = getBridge()
      if (bridge?.signBytes) {
        return bridge.signBytes(curveName, privateKeyPem, messageBytes)
      }
      throw new Error(
        `Synchronous ECDSA signing for ${curveName} is unavailable in browser; use ecdsa-sign-bytes-async with Web Crypto`,
      )
    },

    verifyBytes: (
      curveName: string,
      publicKeyPem: string,
      messageBytes: Uint8Array,
      signatureBytes: Uint8Array,
    ): boolean => {
      const bridge = getBridge()
      if (bridge?.verifyBytes) {
        return Boolean(
          bridge.verifyBytes(
            curveName,
            publicKeyPem,
            messageBytes,
            signatureBytes,
          ),
        )
      }
      return false
    },

    generatePrivatePemAsync: async (curveName: string): Promise<string> => {
      const namedCurve = namedCurveFor(curveName)
      const pair = await globalThis.crypto.subtle.generateKey(
        { name: 'ECDSA', namedCurve },
        true,
        ['sign', 'verify'],
      )
      const pkcs8 = new Uint8Array(
        await globalThis.crypto.subtle.exportKey('pkcs8', pair.privateKey),
      )
      return encodeDerToPem('PRIVATE KEY', pkcs8)
    },

    derivePublicPemAsync: async (
      curveName: string,
      privateKeyPem: string,
    ): Promise<string> => {
      const namedCurve = namedCurveFor(curveName)
      const der = decodePemToDer(privateKeyPem)
      const privateKey = await globalThis.crypto.subtle.importKey(
        'pkcs8',
        der as BufferSource,
        { name: 'ECDSA', namedCurve },
        true,
        ['sign'],
      )
      const jwk = await globalThis.crypto.subtle.exportKey('jwk', privateKey)
      const publicJwk: JsonWebKey = {
        kty: jwk.kty,
        crv: jwk.crv,
        x: jwk.x,
        y: jwk.y,
        ext: true,
      }
      const publicKey = await globalThis.crypto.subtle.importKey(
        'jwk',
        publicJwk,
        { name: 'ECDSA', namedCurve },
        true,
        ['verify'],
      )
      const spki = new Uint8Array(
        await globalThis.crypto.subtle.exportKey('spki', publicKey),
      )
      return encodeDerToPem('PUBLIC KEY', spki)
    },

    signBytesAsync: async (
      curveName: string,
      privateKeyPem: string,
      messageBytes: Uint8Array,
    ): Promise<Uint8Array> => {
      const namedCurve = namedCurveFor(curveName)
      const hash = hashFor(curveName)
      const der = decodePemToDer(privateKeyPem)
      const privateKey = await globalThis.crypto.subtle.importKey(
        'pkcs8',
        der as BufferSource,
        { name: 'ECDSA', namedCurve },
        false,
        ['sign'],
      )
      const signed = await globalThis.crypto.subtle.sign(
        { name: 'ECDSA', hash },
        privateKey,
        messageBytes as BufferSource,
      )
      return new Uint8Array(signed)
    },

    verifyBytesAsync: async (
      curveName: string,
      publicKeyPem: string,
      messageBytes: Uint8Array,
      signatureBytes: Uint8Array,
    ): Promise<boolean> => {
      try {
        const namedCurve = namedCurveFor(curveName)
        const hash = hashFor(curveName)
        const der = decodePemToDer(publicKeyPem)
        const publicKey = await globalThis.crypto.subtle.importKey(
          'spki',
          der as BufferSource,
          { name: 'ECDSA', namedCurve },
          false,
          ['verify'],
        )
        return await globalThis.crypto.subtle.verify(
          { name: 'ECDSA', hash },
          publicKey,
          signatureBytes as BufferSource,
          messageBytes as BufferSource,
        )
      } catch {
        return false
      }
    },
  }
})()
