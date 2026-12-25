// minimal-shim-ok: thin Web Crypto (globalThis.crypto.subtle) wrapper shared by browser and Cloudflare Workers
// Reached only through @fate/base/cryptography/*. Never hand-rolls cryptography;
// unsupported algorithms (MD5, SHA-3, BLAKE2, scrypt, ChaCha20-Poly1305, unpadded CBC) fail closed explicitly.
const cryptography = (() => {
  const names: Record<string, string> = {
    sha256: 'SHA-256',
    sha384: 'SHA-384',
    sha512: 'SHA-512',
    sha1: 'SHA-1',
  }

  const hashByteLengths: Record<string, number> = {
    'SHA-256': 32,
    'SHA-384': 48,
    'SHA-512': 64,
    'SHA-1': 20,
  }

  const ED25519_PKCS8_PREFIX = new Uint8Array([
    0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06,
    0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20,
  ])

  const X25519_PKCS8_PREFIX = new Uint8Array([
    0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06,
    0x03, 0x2b, 0x65, 0x6e, 0x04, 0x22, 0x04, 0x20,
  ])

  const subtle = (): SubtleCrypto => globalThis.crypto.subtle

  const concatBytes = (first: Uint8Array, second: Uint8Array): Uint8Array => {
    const out = new Uint8Array(first.length + second.length)
    out.set(first, 0)
    out.set(second, first.length)
    return out
  }

  const decodeBase64Url = (encoded: string): Uint8Array => {
    const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/')
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
    const binary = globalThis.atob(padded)
    const out = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index++) {
      out[index] = binary.charCodeAt(index)
    }
    return out
  }

  const digestName = (algorithm: string): string =>
    names[algorithm] ?? algorithm.toUpperCase()

  const requireWebDigest = (algorithm: string): string => {
    const webName = names[algorithm]
    if (!webName) {
      throw new Error(
        `Web Crypto does not support digest algorithm "${algorithm}"; use sha256, sha384, or sha512`,
      )
    }
    return webName
  }

  const requireWebHmacDigest = (algorithm: string): string => {
    if (algorithm === 'sha256' || algorithm === 'sha384' || algorithm === 'sha512') {
      return names[algorithm]
    }
    throw new Error(
      `Web Crypto does not support HMAC algorithm "${algorithm}"; use sha256, sha384, or sha512`,
    )
  }

  const ecdhBitsFor = (namedCurve: string): number =>
    namedCurve === 'P-384' ? 384 : 256

  const rsaSigAlgName = (padding: string): string =>
    padding === 'pkcs1' ? 'RSASSA-PKCS1-v1_5' : 'RSA-PSS'

  const rsaSigParams = (padding: string): AlgorithmIdentifier | RsaPssParams =>
    padding === 'pkcs1'
      ? { name: 'RSASSA-PKCS1-v1_5' }
      : { name: 'RSA-PSS', saltLength: 32 }

  return {
    digestName,

    digest: async (algorithm: string, data: string): Promise<string> => {
      const encoded = new TextEncoder().encode(data)
      const hash = await subtle().digest(requireWebDigest(algorithm), encoded)
      return Array.from(new Uint8Array(hash))
        .map(byte => byte.toString(16).padStart(2, '0'))
        .join('')
    },

    randomBytes: (size: number): Uint8Array => {
      const total = Math.max(0, Math.trunc(size))
      const out = new Uint8Array(total)
      for (let offset = 0; offset < total; offset += 65536) {
        globalThis.crypto.getRandomValues(
          out.subarray(offset, Math.min(offset + 65536, total)),
        )
      }
      return out
    },

    equalSecret: (left: Uint8Array, right: Uint8Array): boolean => {
      if (left.length !== right.length) return false
      let diff = 0
      for (let index = 0; index < left.length; index++) {
        diff |= (left[index] ^ right[index]) & 0xff
      }
      return diff === 0
    },

    zeroizeBytes: (target: Uint8Array): Uint8Array => {
      target.fill(0); return target
    },

    digestByName: async (
      algorithmName: string,
      input: Uint8Array,
    ): Promise<Uint8Array> => {
      const webName = requireWebDigest(algorithmName)
      return new Uint8Array(await subtle().digest(webName, input as BufferSource))
    },

    hmacByName: async (
      algorithmName: string,
      keyBytes: Uint8Array,
      dataBytes: Uint8Array,
    ): Promise<Uint8Array> => {
      const webName = requireWebHmacDigest(algorithmName)
      const effectiveKey = keyBytes.length > 0 ? keyBytes : new Uint8Array(1)
      const cryptoKey = await subtle().importKey(
        'raw',
        effectiveKey as BufferSource,
        { name: 'HMAC', hash: webName },
        false,
        ['sign'],
      )
      return new Uint8Array(
        await subtle().sign('HMAC', cryptoKey, dataBytes as BufferSource),
      )
    },

    sealAesGcm: async (
      keyBytes: Uint8Array,
      nonceBytes: Uint8Array,
      plainBytes: Uint8Array,
      aadBytes: Uint8Array,
    ): Promise<Uint8Array> => {
      if (keyBytes.length !== 16 && keyBytes.length !== 32) {
        throw new Error('AES-GCM key must be 16 or 32 bytes')
      }
      if (nonceBytes.length !== 12) {
        throw new Error('AES-GCM nonce must be 12 bytes')
      }
      const cryptoKey = await subtle().importKey(
        'raw',
        keyBytes as BufferSource,
        { name: 'AES-GCM' },
        false,
        ['encrypt'],
      )
      const params: AesGcmParams =
        aadBytes.length > 0
          ? { name: 'AES-GCM', iv: nonceBytes as BufferSource, additionalData: aadBytes as BufferSource, tagLength: 128 }
          : { name: 'AES-GCM', iv: nonceBytes as BufferSource, tagLength: 128 }
      return new Uint8Array(
        await subtle().encrypt(params, cryptoKey, plainBytes as BufferSource),
      )
    },

    openAesGcm: async (
      keyBytes: Uint8Array,
      nonceBytes: Uint8Array,
      cipherBytes: Uint8Array,
      aadBytes: Uint8Array,
    ): Promise<Uint8Array> => {
      if (keyBytes.length !== 16 && keyBytes.length !== 32) {
        throw new Error('AES-GCM key must be 16 or 32 bytes')
      }
      if (nonceBytes.length !== 12) {
        throw new Error('AES-GCM nonce must be 12 bytes')
      }
      if (cipherBytes.length < 16) {
        throw new Error('ciphertext shorter than 16-byte authentication tag')
      }
      const cryptoKey = await subtle().importKey(
        'raw',
        keyBytes as BufferSource,
        { name: 'AES-GCM' },
        false,
        ['decrypt'],
      )
      const params: AesGcmParams =
        aadBytes.length > 0
          ? { name: 'AES-GCM', iv: nonceBytes as BufferSource, additionalData: aadBytes as BufferSource, tagLength: 128 }
          : { name: 'AES-GCM', iv: nonceBytes as BufferSource, tagLength: 128 }
      return new Uint8Array(
        await subtle().decrypt(params, cryptoKey, cipherBytes as BufferSource),
      )
    },

    encryptAesCbc: async (
      keyBytes: Uint8Array,
      ivBytes: Uint8Array,
      plainBytes: Uint8Array,
      usePadding: boolean,
    ): Promise<Uint8Array> => {
      if (!usePadding) {
        throw new Error('Web Crypto AES-CBC requires PKCS#7 padding (use-padding = true)')
      }
      if (keyBytes.length !== 16 && keyBytes.length !== 32) {
        throw new Error('AES-CBC key must be 16 or 32 bytes')
      }
      if (ivBytes.length !== 16) {
        throw new Error('AES-CBC initialization vector must be 16 bytes')
      }
      const cryptoKey = await subtle().importKey(
        'raw',
        keyBytes as BufferSource,
        { name: 'AES-CBC' },
        false,
        ['encrypt'],
      )
      return new Uint8Array(
        await subtle().encrypt(
          { name: 'AES-CBC', iv: ivBytes as BufferSource },
          cryptoKey,
          plainBytes as BufferSource,
        ),
      )
    },

    decryptAesCbc: async (
      keyBytes: Uint8Array,
      ivBytes: Uint8Array,
      cipherBytes: Uint8Array,
      usePadding: boolean,
    ): Promise<Uint8Array> => {
      if (!usePadding) {
        throw new Error('Web Crypto AES-CBC requires PKCS#7 padding (use-padding = true)')
      }
      if (keyBytes.length !== 16 && keyBytes.length !== 32) {
        throw new Error('AES-CBC key must be 16 or 32 bytes')
      }
      if (ivBytes.length !== 16) {
        throw new Error('AES-CBC initialization vector must be 16 bytes')
      }
      if (cipherBytes.length === 0 || cipherBytes.length % 16 !== 0) {
        throw new Error('AES-CBC ciphertext must be a non-empty multiple of 16 bytes')
      }
      const cryptoKey = await subtle().importKey(
        'raw',
        keyBytes as BufferSource,
        { name: 'AES-CBC' },
        false,
        ['decrypt'],
      )
      return new Uint8Array(
        await subtle().decrypt(
          { name: 'AES-CBC', iv: ivBytes as BufferSource },
          cryptoKey,
          cipherBytes as BufferSource,
        ),
      )
    },

    transformAesCtr: async (
      keyBytes: Uint8Array,
      ivBytes: Uint8Array,
      dataBytes: Uint8Array,
    ): Promise<Uint8Array> => {
      if (keyBytes.length !== 16 && keyBytes.length !== 32) {
        throw new Error('AES-CTR key must be 16 or 32 bytes')
      }
      if (ivBytes.length !== 16) {
        throw new Error('AES-CTR counter block must be 16 bytes')
      }
      const cryptoKey = await subtle().importKey(
        'raw',
        keyBytes as BufferSource,
        { name: 'AES-CTR' },
        false,
        ['encrypt'],
      )
      return new Uint8Array(
        await subtle().encrypt(
          { name: 'AES-CTR', counter: ivBytes as BufferSource, length: 128 },
          cryptoKey,
          dataBytes as BufferSource,
        ),
      )
    },

    hkdfByName: async (
      algorithmName: string,
      secretBytes: Uint8Array,
      saltBytes: Uint8Array,
      contextBytes: Uint8Array,
      outputLength: number,
    ): Promise<Uint8Array> => {
      const webName = requireWebHmacDigest(algorithmName)
      const hashLen = hashByteLengths[webName] ?? 32
      const outLen = Math.trunc(outputLength)
      if (outLen < 1 || outLen > 255 * hashLen) {
        throw new Error(`HKDF output length must be between 1 and ${255 * hashLen} bytes`)
      }
      const key = await subtle().importKey(
        'raw',
        secretBytes as BufferSource,
        'HKDF',
        false,
        ['deriveBits'],
      )
      const effectiveSalt = saltBytes.length > 0 ? saltBytes : new Uint8Array(hashLen)
      return new Uint8Array(
        await subtle().deriveBits(
          {
            name: 'HKDF',
            hash: webName,
            salt: effectiveSalt as BufferSource,
            info: contextBytes as BufferSource,
          },
          key,
          outLen * 8,
        ),
      )
    },

    pbkdf2ByName: async (
      algorithmName: string,
      passwordBytes: Uint8Array,
      saltBytes: Uint8Array,
      iterations: number,
      outputLength: number,
    ): Promise<Uint8Array> => {
      const webName = requireWebDigest(algorithmName)
      const rounds = Math.trunc(iterations)
      const outLen = Math.trunc(outputLength)
      if (rounds < 1) {
        throw new Error('PBKDF2 iterations must be at least 1')
      }
      if (outLen < 1) {
        return new Uint8Array(0)
      }
      const key = await subtle().importKey(
        'raw',
        passwordBytes as BufferSource,
        'PBKDF2',
        false,
        ['deriveBits'],
      )
      return new Uint8Array(
        await subtle().deriveBits(
          {
            name: 'PBKDF2',
            hash: webName,
            salt: saltBytes as BufferSource,
            iterations: rounds,
          },
          key,
          outLen * 8,
        ),
      )
    },

    deriveEd25519PublicKey: async (seedBytes: Uint8Array): Promise<Uint8Array> => {
      if (seedBytes.length !== 32) {
        throw new Error('Ed25519 seed must be exactly 32 bytes')
      }
      const key = await subtle().importKey(
        'pkcs8',
        concatBytes(ED25519_PKCS8_PREFIX, seedBytes) as BufferSource,
        { name: 'Ed25519' },
        true,
        ['sign'],
      )
      const jwk = await subtle().exportKey('jwk', key)
      if (!jwk.x) {
        throw new Error('Web Crypto Ed25519 JWK export missing public coordinate')
      }
      return decodeBase64Url(jwk.x)
    },

    deriveX25519PublicKey: async (privateBytes: Uint8Array): Promise<Uint8Array> => {
      if (privateBytes.length !== 32) {
        throw new Error('X25519 private key must be exactly 32 bytes')
      }
      const priv = await subtle().importKey(
        'pkcs8',
        concatBytes(X25519_PKCS8_PREFIX, privateBytes) as BufferSource,
        { name: 'X25519' },
        false,
        ['deriveBits'],
      )
      const basePoint = new Uint8Array(32)
      basePoint[0] = 9
      const pub = await subtle().importKey(
        'raw',
        basePoint as BufferSource,
        { name: 'X25519' },
        false,
        [],
      )
      return new Uint8Array(
        await subtle().deriveBits({ name: 'X25519', public: pub }, priv, 256),
      )
    },

    ecdhGeneratePrivateDer: async (namedCurve: string): Promise<Uint8Array> => {
      const pair = await subtle().generateKey(
        { name: 'ECDH', namedCurve },
        true,
        ['deriveBits'],
      )
      return new Uint8Array(
        await subtle().exportKey('pkcs8', (pair as CryptoKeyPair).privateKey),
      )
    },

    ecdhDerivePublicDer: async (
      namedCurve: string,
      privateDer: Uint8Array,
    ): Promise<Uint8Array> => {
      const priv = await subtle().importKey(
        'pkcs8',
        privateDer as BufferSource,
        { name: 'ECDH', namedCurve },
        true,
        ['deriveBits'],
      )
      const { kty, crv, x, y } = await subtle().exportKey('jwk', priv)
      const pub = await subtle().importKey(
        'jwk',
        { kty, crv, x, y, ext: true },
        { name: 'ECDH', namedCurve },
        true,
        [],
      )
      return new Uint8Array(await subtle().exportKey('spki', pub))
    },

    ecdhComputeSharedSecret: async (
      namedCurve: string,
      privateDer: Uint8Array,
      peerPublicDer: Uint8Array,
    ): Promise<Uint8Array> => {
      const priv = await subtle().importKey(
        'pkcs8',
        privateDer as BufferSource,
        { name: 'ECDH', namedCurve },
        false,
        ['deriveBits'],
      )
      const pub = await subtle().importKey(
        'spki',
        peerPublicDer as BufferSource,
        { name: 'ECDH', namedCurve },
        false,
        [],
      )
      return new Uint8Array(
        await subtle().deriveBits(
          { name: 'ECDH', public: pub },
          priv,
          ecdhBitsFor(namedCurve),
        ),
      )
    },

    ecdsaGeneratePrivateDer: async (namedCurve: string): Promise<Uint8Array> => {
      const pair = await subtle().generateKey(
        { name: 'ECDSA', namedCurve },
        true,
        ['sign', 'verify'],
      )
      return new Uint8Array(
        await subtle().exportKey('pkcs8', (pair as CryptoKeyPair).privateKey),
      )
    },

    ecdsaDerivePublicDer: async (
      namedCurve: string,
      privateDer: Uint8Array,
    ): Promise<Uint8Array> => {
      const priv = await subtle().importKey(
        'pkcs8',
        privateDer as BufferSource,
        { name: 'ECDSA', namedCurve },
        true,
        ['sign'],
      )
      const { kty, crv, x, y } = await subtle().exportKey('jwk', priv)
      const pub = await subtle().importKey(
        'jwk',
        { kty, crv, x, y, ext: true },
        { name: 'ECDSA', namedCurve },
        true,
        ['verify'],
      )
      return new Uint8Array(await subtle().exportKey('spki', pub))
    },

    ecdsaSignDer: async (
      namedCurve: string,
      hash: string,
      privateDer: Uint8Array,
      message: Uint8Array,
    ): Promise<Uint8Array> => {
      const key = await subtle().importKey(
        'pkcs8',
        privateDer as BufferSource,
        { name: 'ECDSA', namedCurve },
        false,
        ['sign'],
      )
      return new Uint8Array(
        await subtle().sign({ name: 'ECDSA', hash }, key, message as BufferSource),
      )
    },

    ecdsaVerifyDer: async (
      namedCurve: string,
      hash: string,
      publicDer: Uint8Array,
      message: Uint8Array,
      signature: Uint8Array,
    ): Promise<boolean> => {
      try {
        const key = await subtle().importKey(
          'spki',
          publicDer as BufferSource,
          { name: 'ECDSA', namedCurve },
          false,
          ['verify'],
        )
        return await subtle().verify(
          { name: 'ECDSA', hash },
          key,
          signature as BufferSource,
          message as BufferSource,
        )
      } catch {
        return false
      }
    },

    rsaGeneratePrivateDer: async (modulusBits: number): Promise<Uint8Array> => {
      const bits = Math.trunc(modulusBits)
      if (bits < 2048) {
        throw new Error('RSA modulus must be at least 2048 bits')
      }
      const pair = await subtle().generateKey(
        {
          name: 'RSA-PSS',
          modulusLength: bits,
          publicExponent: new Uint8Array([1, 0, 1]),
          hash: 'SHA-256',
        },
        true,
        ['sign', 'verify'],
      )
      return new Uint8Array(
        await subtle().exportKey('pkcs8', (pair as CryptoKeyPair).privateKey),
      )
    },

    rsaDerivePublicDer: async (privateDer: Uint8Array): Promise<Uint8Array> => {
      const priv = await subtle().importKey(
        'pkcs8',
        privateDer as BufferSource,
        { name: 'RSA-PSS', hash: 'SHA-256' },
        true,
        ['sign'],
      )
      const { kty, n, e } = await subtle().exportKey('jwk', priv)
      const pub = await subtle().importKey(
        'jwk',
        { kty, n, e, ext: true },
        { name: 'RSA-PSS', hash: 'SHA-256' },
        true,
        ['verify'],
      )
      return new Uint8Array(await subtle().exportKey('spki', pub))
    },

    rsaSignDer: async (
      privateDer: Uint8Array,
      message: Uint8Array,
      padding: string,
    ): Promise<Uint8Array> => {
      const key = await subtle().importKey(
        'pkcs8',
        privateDer as BufferSource,
        { name: rsaSigAlgName(padding), hash: 'SHA-256' },
        false,
        ['sign'],
      )
      return new Uint8Array(
        await subtle().sign(rsaSigParams(padding), key, message as BufferSource),
      )
    },

    rsaVerifyDer: async (
      publicDer: Uint8Array,
      message: Uint8Array,
      signature: Uint8Array,
      padding: string,
    ): Promise<boolean> => {
      try {
        const key = await subtle().importKey(
          'spki',
          publicDer as BufferSource,
          { name: rsaSigAlgName(padding), hash: 'SHA-256' },
          false,
          ['verify'],
        )
        return await subtle().verify(
          rsaSigParams(padding),
          key,
          signature as BufferSource,
          message as BufferSource,
        )
      } catch {
        return false
      }
    },

    rsaEncryptDer: async (
      publicDer: Uint8Array,
      plain: Uint8Array,
      padding: string,
    ): Promise<Uint8Array> => {
      if (padding === 'pkcs1') {
        throw new Error('Web Crypto does not expose RSAES-PKCS1-v1_5 encryption; use OAEP')
      }
      const key = await subtle().importKey(
        'spki',
        publicDer as BufferSource,
        { name: 'RSA-OAEP', hash: 'SHA-256' },
        false,
        ['encrypt'],
      )
      return new Uint8Array(
        await subtle().encrypt({ name: 'RSA-OAEP' }, key, plain as BufferSource),
      )
    },

    rsaDecryptDer: async (
      privateDer: Uint8Array,
      cipher: Uint8Array,
      padding: string,
    ): Promise<Uint8Array> => {
      if (padding === 'pkcs1') {
        throw new Error('Web Crypto does not expose RSAES-PKCS1-v1_5 decryption; use OAEP')
      }
      const key = await subtle().importKey(
        'pkcs8',
        privateDer as BufferSource,
        { name: 'RSA-OAEP', hash: 'SHA-256' },
        false,
        ['decrypt'],
      )
      return new Uint8Array(
        await subtle().decrypt({ name: 'RSA-OAEP' }, key, cipher as BufferSource),
      )
    },
  }
})()
