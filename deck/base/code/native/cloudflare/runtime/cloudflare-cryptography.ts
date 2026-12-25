// minimal-shim-ok: Cloudflare Workers dual-mode wrapper over bare Web Crypto (globalThis.crypto.subtle) plus optional nodejs_compat node:crypto
// Reached only through `@fate/base/native/cloudflare/cryptography/*`.
// Async portable operations run natively on bare Workers Web Crypto with ZERO
// `nodejs_compat`; extended/synchronous operations delegate to `node:crypto`
// via `process.getBuiltinModule('node:crypto')` when `nodejs_compat` is active
// and fail closed with an explicit error otherwise. Never hand-rolls crypto.
const cloudflareCryptography = (() => {
  type NodeCryptoModule = typeof import('node:crypto')

  const tryNodeCrypto = (): NodeCryptoModule | undefined => {
    const runtimeProcess = (
      globalThis as {
        process?: { getBuiltinModule?: (moduleName: string) => unknown }
      }
    ).process
    if (typeof runtimeProcess?.getBuiltinModule === 'function') {
      const loaded = runtimeProcess.getBuiltinModule('node:crypto') as
        | NodeCryptoModule
        | undefined
      if (loaded) return loaded
    }
    return undefined
  }

  const requireNodeCrypto = (operationName: string): NodeCryptoModule => {
    const loaded = tryNodeCrypto()
    if (loaded) return loaded
    throw new Error(
      `Cloudflare Workers cryptography primitive "${operationName}" requires nodejs_compat (standard node:crypto) or the async Web Crypto API`,
    )
  }

  const subtle = (): SubtleCrypto => globalThis.crypto.subtle

  const WEB_DIGESTS: Record<string, string> = {
    sha256: 'SHA-256',
    sha384: 'SHA-384',
    sha512: 'SHA-512',
    sha1: 'SHA-1',
  }

  const HASH_LENGTHS: Record<string, number> = {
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

  const concatBytes = (first: Uint8Array, second: Uint8Array): Uint8Array => {
    const combined = new Uint8Array(first.length + second.length)
    combined.set(first, 0)
    combined.set(second, first.length)
    return combined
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

  const ecdsaNamedCurve = (curveName: string): string =>
    curveName === 'p384'
      ? 'secp384r1'
      : curveName === 'p521'
        ? 'secp521r1'
        : curveName === 'secp256k1'
          ? 'secp256k1'
          : 'prime256v1'

  const ecdsaDigestFor = (curveName: string): string =>
    curveName === 'p384' ? 'sha384' : curveName === 'p521' ? 'sha512' : 'sha256'

  const rsaSignOptions = (nodeCrypto: NodeCryptoModule, key: string, padding: string) =>
    padding === 'pkcs1'
      ? { key, padding: nodeCrypto.constants.RSA_PKCS1_PADDING }
      : {
          key,
          padding: nodeCrypto.constants.RSA_PKCS1_PSS_PADDING,
          saltLength: nodeCrypto.constants.RSA_PSS_SALTLEN_DIGEST,
        }

  const rsaCryptOptions = (nodeCrypto: NodeCryptoModule, key: string, padding: string) =>
    padding === 'pkcs1'
      ? { key, padding: nodeCrypto.constants.RSA_PKCS1_PADDING }
      : { key, padding: nodeCrypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }

  const self = {
    sealAesGcm: (
      keyBytes: Uint8Array,
      nonceBytes: Uint8Array,
      plainBytes: Uint8Array,
      aadBytes: Uint8Array,
    ): Uint8Array => {
      if (keyBytes.length !== 16 && keyBytes.length !== 32) {
        throw new Error('AES-GCM key must be 16 or 32 bytes')
      }
      if (nonceBytes.length !== 12) {
        throw new Error('AES-GCM nonce must be 12 bytes')
      }
      const nodeCrypto = requireNodeCrypto('seal-aes-gcm')
      const algorithm = keyBytes.length === 16 ? 'aes-128-gcm' : 'aes-256-gcm'
      const cipher = nodeCrypto.createCipheriv(
        algorithm,
        keyBytes,
        nonceBytes,
        { authTagLength: 16 },
      )
      if (aadBytes.length > 0) cipher.setAAD(aadBytes)
      const head = cipher.update(plainBytes)
      const tail = cipher.final()
      const tag = cipher.getAuthTag()
      return concatBytes(concatBytes(new Uint8Array(head), new Uint8Array(tail)), new Uint8Array(tag))
    },

    openAesGcm: (
      keyBytes: Uint8Array,
      nonceBytes: Uint8Array,
      cipherBytes: Uint8Array,
      aadBytes: Uint8Array,
    ): Uint8Array => {
      if (keyBytes.length !== 16 && keyBytes.length !== 32) {
        throw new Error('AES-GCM key must be 16 or 32 bytes')
      }
      if (nonceBytes.length !== 12) {
        throw new Error('AES-GCM nonce must be 12 bytes')
      }
      if (cipherBytes.length < 16) throw new Error('ciphertext too short')
      const nodeCrypto = requireNodeCrypto('open-aes-gcm')
      const body = cipherBytes.subarray(0, cipherBytes.length - 16)
      const tag = cipherBytes.subarray(cipherBytes.length - 16)
      const algorithm = keyBytes.length === 16 ? 'aes-128-gcm' : 'aes-256-gcm'
      const decipher = nodeCrypto.createDecipheriv(
        algorithm,
        keyBytes,
        nonceBytes,
        { authTagLength: 16 },
      )
      if (aadBytes.length > 0) decipher.setAAD(aadBytes)
      decipher.setAuthTag(tag)
      return concatBytes(new Uint8Array(decipher.update(body)), new Uint8Array(decipher.final()))
    },

    sealAesGcmAsync: async (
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
      const key = await subtle().importKey('raw', keyBytes as BufferSource, { name: 'AES-GCM' }, false, ['encrypt'])
      const params: AesGcmParams =
        aadBytes.length > 0
          ? { name: 'AES-GCM', iv: nonceBytes as BufferSource, additionalData: aadBytes as BufferSource, tagLength: 128 }
          : { name: 'AES-GCM', iv: nonceBytes as BufferSource, tagLength: 128 }
      return new Uint8Array(await subtle().encrypt(params, key, plainBytes as BufferSource))
    },

    openAesGcmAsync: async (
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
      const key = await subtle().importKey('raw', keyBytes as BufferSource, { name: 'AES-GCM' }, false, ['decrypt'])
      const params: AesGcmParams =
        aadBytes.length > 0
          ? { name: 'AES-GCM', iv: nonceBytes as BufferSource, additionalData: aadBytes as BufferSource, tagLength: 128 }
          : { name: 'AES-GCM', iv: nonceBytes as BufferSource, tagLength: 128 }
      return new Uint8Array(await subtle().decrypt(params, key, cipherBytes as BufferSource))
    },

    sealChacha20Poly1305: (
      keyBytes: Uint8Array,
      nonceBytes: Uint8Array,
      plainBytes: Uint8Array,
      aadBytes: Uint8Array,
    ): Uint8Array => {
      const nodeCrypto = requireNodeCrypto('seal-chacha20-poly1305')
      const cipher = nodeCrypto.createCipheriv(
        'chacha20-poly1305',
        keyBytes,
        nonceBytes,
        { authTagLength: 16 },
      )
      if (aadBytes.length > 0) cipher.setAAD(aadBytes)
      const head = cipher.update(plainBytes)
      const tail = cipher.final()
      const tag = cipher.getAuthTag()
      return concatBytes(concatBytes(new Uint8Array(head), new Uint8Array(tail)), new Uint8Array(tag))
    },

    openChacha20Poly1305: (
      keyBytes: Uint8Array,
      nonceBytes: Uint8Array,
      cipherBytes: Uint8Array,
      aadBytes: Uint8Array,
    ): Uint8Array => {
      if (cipherBytes.length < 16) throw new Error('ciphertext too short')
      const nodeCrypto = requireNodeCrypto('open-chacha20-poly1305')
      const body = cipherBytes.subarray(0, cipherBytes.length - 16)
      const tag = cipherBytes.subarray(cipherBytes.length - 16)
      const decipher = nodeCrypto.createDecipheriv(
        'chacha20-poly1305',
        keyBytes,
        nonceBytes,
        { authTagLength: 16 },
      )
      if (aadBytes.length > 0) decipher.setAAD(aadBytes)
      decipher.setAuthTag(tag)
      return concatBytes(new Uint8Array(decipher.update(body)), new Uint8Array(decipher.final()))
    },

    encryptAesCbc: (
      keyBytes: Uint8Array,
      ivBytes: Uint8Array,
      plainBytes: Uint8Array,
      usePadding: boolean,
    ): Uint8Array => {
      const nodeCrypto = requireNodeCrypto('encrypt-aes-cbc')
      const algorithm = keyBytes.length === 16 ? 'aes-128-cbc' : 'aes-256-cbc'
      const cipher = nodeCrypto.createCipheriv(algorithm, keyBytes, ivBytes)
      cipher.setAutoPadding(usePadding)
      return concatBytes(new Uint8Array(cipher.update(plainBytes)), new Uint8Array(cipher.final()))
    },

    decryptAesCbc: (
      keyBytes: Uint8Array,
      ivBytes: Uint8Array,
      cipherBytes: Uint8Array,
      usePadding: boolean,
    ): Uint8Array => {
      const nodeCrypto = requireNodeCrypto('decrypt-aes-cbc')
      const algorithm = keyBytes.length === 16 ? 'aes-128-cbc' : 'aes-256-cbc'
      const decipher = nodeCrypto.createDecipheriv(algorithm, keyBytes, ivBytes)
      decipher.setAutoPadding(usePadding)
      return concatBytes(new Uint8Array(decipher.update(cipherBytes)), new Uint8Array(decipher.final()))
    },

    encryptAesCbcAsync: async (
      keyBytes: Uint8Array,
      ivBytes: Uint8Array,
      plainBytes: Uint8Array,
      usePadding: boolean,
    ): Promise<Uint8Array> => {
      if (!usePadding) {
        return self.encryptAesCbc(keyBytes, ivBytes, plainBytes, false)
      }
      const key = await subtle().importKey('raw', keyBytes as BufferSource, { name: 'AES-CBC' }, false, ['encrypt'])
      return new Uint8Array(
        await subtle().encrypt({ name: 'AES-CBC', iv: ivBytes as BufferSource }, key, plainBytes as BufferSource),
      )
    },

    decryptAesCbcAsync: async (
      keyBytes: Uint8Array,
      ivBytes: Uint8Array,
      cipherBytes: Uint8Array,
      usePadding: boolean,
    ): Promise<Uint8Array> => {
      if (!usePadding) {
        return self.decryptAesCbc(keyBytes, ivBytes, cipherBytes, false)
      }
      const key = await subtle().importKey('raw', keyBytes as BufferSource, { name: 'AES-CBC' }, false, ['decrypt'])
      return new Uint8Array(
        await subtle().decrypt({ name: 'AES-CBC', iv: ivBytes as BufferSource }, key, cipherBytes as BufferSource),
      )
    },

    transformAesCtr: (
      keyBytes: Uint8Array,
      ivBytes: Uint8Array,
      dataBytes: Uint8Array,
    ): Uint8Array => {
      const nodeCrypto = requireNodeCrypto('transform-aes-ctr')
      const cipher = nodeCrypto.createCipheriv('aes-256-ctr', keyBytes, ivBytes)
      return concatBytes(new Uint8Array(cipher.update(dataBytes)), new Uint8Array(cipher.final()))
    },

    transformAesCtrAsync: async (
      keyBytes: Uint8Array,
      ivBytes: Uint8Array,
      dataBytes: Uint8Array,
    ): Promise<Uint8Array> => {
      const key = await subtle().importKey('raw', keyBytes as BufferSource, { name: 'AES-CTR' }, false, ['encrypt'])
      return new Uint8Array(
        await subtle().encrypt(
          { name: 'AES-CTR', counter: ivBytes as BufferSource, length: 128 },
          key,
          dataBytes as BufferSource,
        ),
      )
    },

    digestByName: (algorithmName: string, data: Uint8Array): Uint8Array => {
      const nodeCrypto = requireNodeCrypto(`digest-by-name(${algorithmName})`)
      const hash = nodeCrypto.createHash(algorithmName)
      hash.update(data)
      const out = hash.digest()
      return new Uint8Array(out.buffer, out.byteOffset, out.byteLength)
    },

    digestByNameAsync: async (algorithmName: string, data: Uint8Array): Promise<Uint8Array> => {
      const webName = WEB_DIGESTS[algorithmName]
      if (webName) {
        return new Uint8Array(await subtle().digest(webName, data as BufferSource))
      }
      return self.digestByName(algorithmName, data)
    },

    hmacByName: (
      algorithmName: string,
      keyBytes: Uint8Array,
      dataBytes: Uint8Array,
    ): Uint8Array => {
      const nodeCrypto = requireNodeCrypto(`hmac-by-name(${algorithmName})`)
      const mac = nodeCrypto.createHmac(algorithmName, keyBytes)
      mac.update(dataBytes)
      const out = mac.digest()
      return new Uint8Array(out.buffer, out.byteOffset, out.byteLength)
    },

    hmacByNameAsync: async (
      algorithmName: string,
      keyBytes: Uint8Array,
      dataBytes: Uint8Array,
    ): Promise<Uint8Array> => {
      if (algorithmName === 'sha256' || algorithmName === 'sha384' || algorithmName === 'sha512') {
        const webName = WEB_DIGESTS[algorithmName]
        const effectiveKey = keyBytes.length > 0 ? keyBytes : new Uint8Array(1)
        const key = await subtle().importKey(
          'raw',
          effectiveKey as BufferSource,
          { name: 'HMAC', hash: webName },
          false,
          ['sign'],
        )
        return new Uint8Array(await subtle().sign('HMAC', key, dataBytes as BufferSource))
      }
      return self.hmacByName(algorithmName, keyBytes, dataBytes)
    },

    hkdfByName: (
      algorithmName: string,
      secretBytes: Uint8Array,
      saltBytes: Uint8Array,
      contextBytes: Uint8Array,
      outLen: number,
    ): Uint8Array => {
      const nodeCrypto = requireNodeCrypto('hkdf-by-name')
      const derived = nodeCrypto.hkdfSync(
        algorithmName,
        secretBytes,
        saltBytes,
        contextBytes,
        Math.trunc(outLen),
      )
      return new Uint8Array(derived)
    },

    hkdfByNameAsync: async (
      algorithmName: string,
      secretBytes: Uint8Array,
      saltBytes: Uint8Array,
      contextBytes: Uint8Array,
      outLen: number,
    ): Promise<Uint8Array> => {
      if (algorithmName === 'sha256' || algorithmName === 'sha384' || algorithmName === 'sha512') {
        const webName = WEB_DIGESTS[algorithmName]
        const hashLen = HASH_LENGTHS[webName] ?? 32
        const length = Math.trunc(outLen)
        if (length < 1 || length > 255 * hashLen) {
          throw new Error(`HKDF output length must be between 1 and ${255 * hashLen} bytes`)
        }
        const key = await subtle().importKey('raw', secretBytes as BufferSource, 'HKDF', false, ['deriveBits'])
        const effectiveSalt = saltBytes.length > 0 ? saltBytes : new Uint8Array(hashLen)
        return new Uint8Array(
          await subtle().deriveBits(
            { name: 'HKDF', hash: webName, salt: effectiveSalt as BufferSource, info: contextBytes as BufferSource },
            key,
            length * 8,
          ),
        )
      }
      return self.hkdfByName(algorithmName, secretBytes, saltBytes, contextBytes, outLen)
    },

    pbkdf2ByName: (
      algorithmName: string,
      passwordBytes: Uint8Array,
      saltBytes: Uint8Array,
      rounds: number,
      outLen: number,
    ): Uint8Array => {
      const nodeCrypto = requireNodeCrypto('pbkdf2-by-name')
      const derived = nodeCrypto.pbkdf2Sync(
        passwordBytes,
        saltBytes,
        Math.trunc(rounds),
        Math.trunc(outLen),
        algorithmName,
      )
      return new Uint8Array(
        derived.buffer,
        derived.byteOffset,
        derived.byteLength,
      )
    },

    pbkdf2ByNameAsync: async (
      algorithmName: string,
      passwordBytes: Uint8Array,
      saltBytes: Uint8Array,
      rounds: number,
      outLen: number,
    ): Promise<Uint8Array> => {
      const webName = WEB_DIGESTS[algorithmName]
      if (webName) {
        const length = Math.trunc(outLen)
        if (length < 1) return new Uint8Array(0)
        const key = await subtle().importKey('raw', passwordBytes as BufferSource, 'PBKDF2', false, ['deriveBits'])
        return new Uint8Array(
          await subtle().deriveBits(
            { name: 'PBKDF2', hash: webName, salt: saltBytes as BufferSource, iterations: Math.max(1, Math.trunc(rounds)) },
            key,
            length * 8,
          ),
        )
      }
      return self.pbkdf2ByName(algorithmName, passwordBytes, saltBytes, rounds, outLen)
    },

    scryptDerive: (
      passwordBytes: Uint8Array,
      saltBytes: Uint8Array,
      costN: number,
      blockR: number,
      parallelP: number,
      outLen: number,
    ): Uint8Array => {
      const nodeCrypto = requireNodeCrypto('scrypt-derive')
      const nVal = Math.trunc(costN)
      const rVal = Math.trunc(blockR)
      const pVal = Math.trunc(parallelP)
      const maxmem = Math.max(64 * 1024 * 1024, 256 * nVal * rVal)
      const derived = nodeCrypto.scryptSync(
        passwordBytes,
        saltBytes,
        Math.trunc(outLen),
        { N: nVal, r: rVal, p: pVal, maxmem },
      )
      return new Uint8Array(
        derived.buffer,
        derived.byteOffset,
        derived.byteLength,
      )
    },

    zeroizeBytes: (target: Uint8Array): Uint8Array => {
      target.fill(0); return target
    },

    deriveEd25519PublicKey: (seedBytes: Uint8Array): Uint8Array => {
      const nodeCrypto = requireNodeCrypto('derive-ed25519-public-key')
      const pkcs8 = concatBytes(ED25519_PKCS8_PREFIX, seedBytes)
      const privateKey = nodeCrypto.createPrivateKey({
        key: pkcs8 as unknown as Buffer,
        format: 'der',
        type: 'pkcs8',
      })
      const publicKey = nodeCrypto.createPublicKey(privateKey)
      const spki = publicKey.export({ format: 'der', type: 'spki' }) as Uint8Array
      return new Uint8Array(spki.subarray(spki.length - 32))
    },

    deriveEd25519PublicKeyAsync: async (seedBytes: Uint8Array): Promise<Uint8Array> => {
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

    deriveX25519PublicKey: (privateBytes: Uint8Array): Uint8Array => {
      const nodeCrypto = requireNodeCrypto('derive-x25519-public-key')
      const pkcs8 = concatBytes(X25519_PKCS8_PREFIX, privateBytes)
      const privateKey = nodeCrypto.createPrivateKey({
        key: pkcs8 as unknown as Buffer,
        format: 'der',
        type: 'pkcs8',
      })
      const publicKey = nodeCrypto.createPublicKey(privateKey)
      const spki = publicKey.export({ format: 'der', type: 'spki' }) as Uint8Array
      return new Uint8Array(spki.subarray(spki.length - 32))
    },

    deriveX25519PublicKeyAsync: async (privateBytes: Uint8Array): Promise<Uint8Array> => {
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
      const pub = await subtle().importKey('raw', basePoint as BufferSource, { name: 'X25519' }, false, [])
      return new Uint8Array(await subtle().deriveBits({ name: 'X25519', public: pub }, priv, 256))
    },

    ecdhGeneratePrivatePem: (curveName: string): string => {
      const nodeCrypto = requireNodeCrypto('ecdh-generate-private-pem')
      const namedCurve = curveName === 'p384' ? 'secp384r1' : 'prime256v1'
      const pair = nodeCrypto.generateKeyPairSync('ec', {
        namedCurve,
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
        publicKeyEncoding: { type: 'spki', format: 'pem' },
      })
      return String(pair.privateKey)
    },

    ecdhGenerateKeypairPems: (curveName: string): string[] => {
      const nodeCrypto = requireNodeCrypto('ecdh-generate-keypair-pems')
      const namedCurve = curveName === 'p384' ? 'secp384r1' : 'prime256v1'
      const pair = nodeCrypto.generateKeyPairSync('ec', {
        namedCurve,
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
        publicKeyEncoding: { type: 'spki', format: 'pem' },
      })
      return [String(pair.privateKey), String(pair.publicKey)]
    },

    ecdhDerivePublicPem: (privateKeyPem: string): string => {
      const nodeCrypto = requireNodeCrypto('ecdh-derive-public-pem')
      const publicKey = nodeCrypto.createPublicKey(privateKeyPem)
      return String(publicKey.export({ type: 'spki', format: 'pem' }))
    },

    ecdhComputeSharedSecret: (
      privateKeyPem: string,
      peerPublicKeyPem: string,
    ): Uint8Array => {
      const nodeCrypto = requireNodeCrypto('ecdh-compute-shared-secret')
      const privateKey = nodeCrypto.createPrivateKey(privateKeyPem)
      const publicKey = nodeCrypto.createPublicKey(peerPublicKeyPem)
      const secret = nodeCrypto.diffieHellman({ privateKey, publicKey })
      return new Uint8Array(
        secret.buffer,
        secret.byteOffset,
        secret.byteLength,
      )
    },

    ecdsaGeneratePrivatePem: (curveName: string): string => {
      const nodeCrypto = requireNodeCrypto('ecdsa-generate-private-pem')
      const pair = nodeCrypto.generateKeyPairSync('ec', {
        namedCurve: ecdsaNamedCurve(curveName),
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
        publicKeyEncoding: { type: 'spki', format: 'pem' },
      })
      return String(pair.privateKey)
    },

    ecdsaGenerateKeypairPems: (curveName: string): string[] => {
      const nodeCrypto = requireNodeCrypto('ecdsa-generate-keypair-pems')
      const pair = nodeCrypto.generateKeyPairSync('ec', {
        namedCurve: ecdsaNamedCurve(curveName),
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
        publicKeyEncoding: { type: 'spki', format: 'pem' },
      })
      return [String(pair.privateKey), String(pair.publicKey)]
    },

    ecdsaDerivePublicPem: (privateKeyPem: string): string => {
      const nodeCrypto = requireNodeCrypto('ecdsa-derive-public-pem')
      const publicKey = nodeCrypto.createPublicKey(privateKeyPem)
      return String(publicKey.export({ type: 'spki', format: 'pem' }))
    },

    ecdsaSignBytes: (curveName: string, privateKeyPem: string, message: Uint8Array): Uint8Array => {
      const nodeCrypto = requireNodeCrypto('ecdsa-sign-bytes')
      const sig = nodeCrypto.sign(ecdsaDigestFor(curveName), message, privateKeyPem)
      return new Uint8Array(sig.buffer, sig.byteOffset, sig.byteLength)
    },

    ecdsaVerifyBytes: (
      curveName: string,
      publicKeyPem: string,
      message: Uint8Array,
      signature: Uint8Array,
    ): boolean => {
      try {
        const nodeCrypto = requireNodeCrypto('ecdsa-verify-bytes')
        return Boolean(nodeCrypto.verify(ecdsaDigestFor(curveName), message, publicKeyPem, signature))
      } catch {
        return false
      }
    },

    rsaGeneratePrivatePem: (modulusBits: number): string => {
      const bits = Math.trunc(modulusBits)
      if (bits < 2048) throw new Error('RSA modulus must be at least 2048 bits')
      const nodeCrypto = requireNodeCrypto('rsa-generate-private-pem')
      const pair = nodeCrypto.generateKeyPairSync('rsa', {
        modulusLength: bits,
        publicExponent: 65537,
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
        publicKeyEncoding: { type: 'spki', format: 'pem' },
      })
      return String(pair.privateKey)
    },

    rsaDerivePublicPem: (privateKeyPem: string): string => {
      const nodeCrypto = requireNodeCrypto('rsa-derive-public-pem')
      const publicKey = nodeCrypto.createPublicKey(privateKeyPem)
      return String(publicKey.export({ type: 'spki', format: 'pem' }))
    },

    rsaSignBytes: (privateKeyPem: string, message: Uint8Array, padding: string): Uint8Array => {
      const nodeCrypto = requireNodeCrypto('rsa-sign-bytes')
      const sig = nodeCrypto.sign('sha256', message, rsaSignOptions(nodeCrypto, privateKeyPem, padding))
      return new Uint8Array(sig.buffer, sig.byteOffset, sig.byteLength)
    },

    rsaVerifyBytes: (
      publicKeyPem: string,
      message: Uint8Array,
      signature: Uint8Array,
      padding: string,
    ): boolean => {
      try {
        const nodeCrypto = requireNodeCrypto('rsa-verify-bytes')
        return Boolean(nodeCrypto.verify('sha256', message, rsaSignOptions(nodeCrypto, publicKeyPem, padding), signature))
      } catch {
        return false
      }
    },

    rsaEncryptBytes: (publicKeyPem: string, plaintext: Uint8Array, padding: string): Uint8Array => {
      const nodeCrypto = requireNodeCrypto('rsa-encrypt-bytes')
      const out = nodeCrypto.publicEncrypt(rsaCryptOptions(nodeCrypto, publicKeyPem, padding), plaintext)
      return new Uint8Array(out.buffer, out.byteOffset, out.byteLength)
    },

    rsaDecryptBytes: (privateKeyPem: string, ciphertext: Uint8Array, padding: string): Uint8Array => {
      const nodeCrypto = requireNodeCrypto('rsa-decrypt-bytes')
      const out = nodeCrypto.privateDecrypt(rsaCryptOptions(nodeCrypto, privateKeyPem, padding), ciphertext)
      return new Uint8Array(out.buffer, out.byteOffset, out.byteLength)
    },
  }

  return self
})()
