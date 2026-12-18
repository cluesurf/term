// Browser RSA runtime shim matching `@term/base/native/node/cryptography/rsa`
// plus async Web Crypto (`globalThis.crypto.subtle`) helpers for RSA-PSS,
// RSASSA-PKCS1-v1_5, and RSA-OAEP (SHA-256) with 2048-bit minimum modulus
// enforcement. Reached only through `@term/base/cryptography/rsa`.
const rsa = (() => {
  type BrowserRsaBridge = {
    generatePrivatePem?: (size: number) => string
    derivePublicPem?: (pem: string) => string
    signBytes?: (pem: string, message: Uint8Array, padding: string) => Uint8Array
    verifyBytes?: (
      pem: string,
      message: Uint8Array,
      signature: Uint8Array,
      padding: string,
    ) => boolean
    encryptBytes?: (pem: string, plain: Uint8Array, padding: string) => Uint8Array
    decryptBytes?: (pem: string, cipher: Uint8Array, padding: string) => Uint8Array
  }

  const getBridge = (): BrowserRsaBridge | undefined =>
    (globalThis as Record<string, unknown>).__termBrowserRsa as
      | BrowserRsaBridge
      | undefined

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
    generatePrivatePem: (modulusBits: number): string => {
      const bits = Math.trunc(modulusBits)
      if (bits < 2048) {
        throw new Error('RSA modulus must be at least 2048 bits')
      }
      const bridge = getBridge()
      if (bridge?.generatePrivatePem) {
        return bridge.generatePrivatePem(bits)
      }
      throw new Error(
        'Synchronous RSA key generation is unavailable in browser; use rsa-generate-private-pem-async with Web Crypto',
      )
    },

    derivePublicPem: (privateKeyPem: string): string => {
      const bridge = getBridge()
      if (bridge?.derivePublicPem) {
        return bridge.derivePublicPem(privateKeyPem)
      }
      throw new Error(
        'Synchronous RSA public key derivation is unavailable in browser; use rsa-derive-public-pem-async with Web Crypto',
      )
    },

    signBytes: (
      privateKeyPem: string,
      messageBytes: Uint8Array,
      paddingName: string,
    ): Uint8Array => {
      const bridge = getBridge()
      if (bridge?.signBytes) {
        return bridge.signBytes(privateKeyPem, messageBytes, paddingName)
      }
      throw new Error(
        `Synchronous RSA signing (${paddingName}) is unavailable in browser; use rsa-sign-bytes-async with Web Crypto`,
      )
    },

    verifyBytes: (
      publicKeyPem: string,
      messageBytes: Uint8Array,
      signatureBytes: Uint8Array,
      paddingName: string,
    ): boolean => {
      const bridge = getBridge()
      if (bridge?.verifyBytes) {
        return Boolean(
          bridge.verifyBytes(
            publicKeyPem,
            messageBytes,
            signatureBytes,
            paddingName,
          ),
        )
      }
      return false
    },

    encryptBytes: (
      publicKeyPem: string,
      plaintextBytes: Uint8Array,
      paddingName: string,
    ): Uint8Array => {
      const bridge = getBridge()
      if (bridge?.encryptBytes) {
        return bridge.encryptBytes(publicKeyPem, plaintextBytes, paddingName)
      }
      throw new Error(
        `Synchronous RSA encryption (${paddingName}) is unavailable in browser; use rsa-encrypt-bytes-async with Web Crypto`,
      )
    },

    decryptBytes: (
      privateKeyPem: string,
      ciphertextBytes: Uint8Array,
      paddingName: string,
    ): Uint8Array => {
      const bridge = getBridge()
      if (bridge?.decryptBytes) {
        return bridge.decryptBytes(privateKeyPem, ciphertextBytes, paddingName)
      }
      throw new Error(
        `Synchronous RSA decryption (${paddingName}) is unavailable in browser; use rsa-decrypt-bytes-async with Web Crypto`,
      )
    },

    generatePrivatePemAsync: async (modulusBits: number): Promise<string> => {
      const bits = Math.trunc(modulusBits)
      if (bits < 2048) {
        throw new Error('RSA modulus must be at least 2048 bits')
      }
      const pair = await globalThis.crypto.subtle.generateKey(
        {
          name: 'RSA-PSS',
          modulusLength: bits,
          publicExponent: new Uint8Array([0x01, 0x00, 0x01]),
          hash: 'SHA-256',
        },
        true,
        ['sign', 'verify'],
      )
      const pkcs8 = new Uint8Array(
        await globalThis.crypto.subtle.exportKey('pkcs8', pair.privateKey),
      )
      return encodeDerToPem('PRIVATE KEY', pkcs8)
    },

    derivePublicPemAsync: async (privateKeyPem: string): Promise<string> => {
      const der = decodePemToDer(privateKeyPem)
      const privateKey = await globalThis.crypto.subtle.importKey(
        'pkcs8',
        der as BufferSource,
        { name: 'RSA-PSS', hash: 'SHA-256' },
        true,
        ['sign'],
      )
      const jwk = await globalThis.crypto.subtle.exportKey('jwk', privateKey)
      const publicJwk: JsonWebKey = {
        kty: jwk.kty,
        n: jwk.n,
        e: jwk.e,
        ext: true,
      }
      const publicKey = await globalThis.crypto.subtle.importKey(
        'jwk',
        publicJwk,
        { name: 'RSA-PSS', hash: 'SHA-256' },
        true,
        ['verify'],
      )
      const spki = new Uint8Array(
        await globalThis.crypto.subtle.exportKey('spki', publicKey),
      )
      return encodeDerToPem('PUBLIC KEY', spki)
    },

    signBytesAsync: async (
      privateKeyPem: string,
      messageBytes: Uint8Array,
      paddingName: string,
    ): Promise<Uint8Array> => {
      const der = decodePemToDer(privateKeyPem)
      const algorithmName =
        paddingName === 'pkcs1' ? 'RSASSA-PKCS1-v1_5' : 'RSA-PSS'
      const privateKey = await globalThis.crypto.subtle.importKey(
        'pkcs8',
        der as BufferSource,
        { name: algorithmName, hash: 'SHA-256' },
        false,
        ['sign'],
      )
      const signAlgorithm =
        paddingName === 'pkcs1'
          ? { name: 'RSASSA-PKCS1-v1_5' }
          : { name: 'RSA-PSS', saltLength: 32 }
      const signed = await globalThis.crypto.subtle.sign(
        signAlgorithm,
        privateKey,
        messageBytes as BufferSource,
      )
      return new Uint8Array(signed)
    },

    verifyBytesAsync: async (
      publicKeyPem: string,
      messageBytes: Uint8Array,
      signatureBytes: Uint8Array,
      paddingName: string,
    ): Promise<boolean> => {
      try {
        const der = decodePemToDer(publicKeyPem)
        const algorithmName =
          paddingName === 'pkcs1' ? 'RSASSA-PKCS1-v1_5' : 'RSA-PSS'
        const publicKey = await globalThis.crypto.subtle.importKey(
          'spki',
          der as BufferSource,
          { name: algorithmName, hash: 'SHA-256' },
          false,
          ['verify'],
        )
        const verifyAlgorithm =
          paddingName === 'pkcs1'
            ? { name: 'RSASSA-PKCS1-v1_5' }
            : { name: 'RSA-PSS', saltLength: 32 }
        return await globalThis.crypto.subtle.verify(
          verifyAlgorithm,
          publicKey,
          signatureBytes as BufferSource,
          messageBytes as BufferSource,
        )
      } catch {
        return false
      }
    },

    encryptBytesAsync: async (
      publicKeyPem: string,
      plaintextBytes: Uint8Array,
      paddingName: string,
    ): Promise<Uint8Array> => {
      if (paddingName === 'pkcs1') {
        throw new Error(
          'Web Crypto does not expose RSAES-PKCS1-v1_5 encryption; use OAEP',
        )
      }
      const der = decodePemToDer(publicKeyPem)
      const publicKey = await globalThis.crypto.subtle.importKey(
        'spki',
        der as BufferSource,
        { name: 'RSA-OAEP', hash: 'SHA-256' },
        false,
        ['encrypt'],
      )
      const encrypted = await globalThis.crypto.subtle.encrypt(
        { name: 'RSA-OAEP' },
        publicKey,
        plaintextBytes as BufferSource,
      )
      return new Uint8Array(encrypted)
    },

    decryptBytesAsync: async (
      privateKeyPem: string,
      ciphertextBytes: Uint8Array,
      paddingName: string,
    ): Promise<Uint8Array> => {
      if (paddingName === 'pkcs1') {
        throw new Error(
          'Web Crypto does not expose RSAES-PKCS1-v1_5 decryption; use OAEP',
        )
      }
      const der = decodePemToDer(privateKeyPem)
      const privateKey = await globalThis.crypto.subtle.importKey(
        'pkcs8',
        der as BufferSource,
        { name: 'RSA-OAEP', hash: 'SHA-256' },
        false,
        ['decrypt'],
      )
      const decrypted = await globalThis.crypto.subtle.decrypt(
        { name: 'RSA-OAEP' },
        privateKey,
        ciphertextBytes as BufferSource,
      )
      return new Uint8Array(decrypted)
    },
  }
})()
