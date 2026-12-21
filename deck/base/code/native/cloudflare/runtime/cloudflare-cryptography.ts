// Cloudflare Workers extended cryptographic primitives shim.
// Reached only through `@term/base/native/cloudflare/cryptography/primitives`.
// Wraps standard `node:crypto` via `process.getBuiltinModule('node:crypto')`
// under Cloudflare Workers `nodejs_compat`. Never hand-rolls cryptography;
// bare isolates without `nodejs_compat` use the async Web Crypto API
// (`globalThis.crypto.subtle`) exposed by `@term/base/cryptography/*`.
const cloudflareCryptography = (() => {
  type NodeCryptoModule = typeof import('node:crypto')

  const requireNodeCrypto = (operationName: string): NodeCryptoModule => {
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
    throw new Error(
      `Cloudflare Workers synchronous cryptography primitive "${operationName}" requires nodejs_compat (standard node:crypto) or the async Web Crypto API`,
    )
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

  return {
    sealAesGcm: (
      keyBytes: Uint8Array,
      nonceBytes: Uint8Array,
      plainBytes: Uint8Array,
      aadBytes: Uint8Array,
    ): Uint8Array => {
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

    transformAesCtr: (
      keyBytes: Uint8Array,
      ivBytes: Uint8Array,
      dataBytes: Uint8Array,
    ): Uint8Array => {
      const nodeCrypto = requireNodeCrypto('transform-aes-ctr')
      const cipher = nodeCrypto.createCipheriv('aes-256-ctr', keyBytes, ivBytes)
      return concatBytes(new Uint8Array(cipher.update(dataBytes)), new Uint8Array(cipher.final()))
    },

    digestByName: (algorithmName: string, data: Uint8Array): Uint8Array => {
      const nodeCrypto = requireNodeCrypto(`digest-by-name(${algorithmName})`)
      const hash = nodeCrypto.createHash(algorithmName)
      hash.update(data)
      const out = hash.digest()
      return new Uint8Array(out.buffer, out.byteOffset, out.byteLength)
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

    zeroizeBytes: (target: Uint8Array): void => {
      target.fill(0)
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
  }
})()
