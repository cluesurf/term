// Cloudflare Workers extended cryptographic primitives shim.
// Reached only through `@term/base/native/cloudflare/cryptography/primitives`.
// Uses lazy `process.getBuiltinModule('node:crypto')` under `nodejs_compat`
// plus pure-JS SHA-256, HMAC-SHA256, and zeroization fallbacks so bare
// V8 isolates without `nodejs_compat` never fail to load.
const cloudflareCryptography = (() => {
  type NodeCryptoModule = typeof import('node:crypto')

  const loadNodeCrypto = (): NodeCryptoModule | undefined => {
    const runtimeProcess = (
      globalThis as {
        process?: { getBuiltinModule?: (moduleName: string) => unknown }
      }
    ).process
    if (typeof runtimeProcess?.getBuiltinModule === 'function') {
      try {
        return runtimeProcess.getBuiltinModule('node:crypto') as
          | NodeCryptoModule
          | undefined
      } catch {
        return undefined
      }
    }
    return undefined
  }

  const requireNodeCrypto = (operationName: string): NodeCryptoModule => {
    const loaded = loadNodeCrypto()
    if (!loaded) {
      throw new Error(
        `Cloudflare Workers synchronous cryptography primitive "${operationName}" requires nodejs_compat or the async Web Crypto API`,
      )
    }
    return loaded
  }

  const SHA256_CONSTANTS = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
    0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
    0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
    0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
    0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
    0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ])

  const rotateRight32 = (value: number, bits: number): number =>
    (value >>> bits) | (value << (32 - bits))

  const sha256Fallback = (input: Uint8Array): Uint8Array => {
    const bitLengthHigh = Math.floor((input.length * 8) / 0x100000000)
    const bitLengthLow = (input.length * 8) >>> 0
    const paddedLength = (((input.length + 9 + 63) >>> 6) << 6)
    const padded = new Uint8Array(paddedLength)
    padded.set(input)
    padded[input.length] = 0x80
    const view = new DataView(padded.buffer)
    view.setUint32(paddedLength - 8, bitLengthHigh, false)
    view.setUint32(paddedLength - 4, bitLengthLow, false)

    let h0 = 0x6a09e667
    let h1 = 0xbb67ae85
    let h2 = 0x3c6ef372
    let h3 = 0xa54ff53a
    let h4 = 0x510e527f
    let h5 = 0x9b05688c
    let h6 = 0x1f83d9ab
    let h7 = 0x5be0cd19
    const schedule = new Uint32Array(64)

    for (let offset = 0; offset < paddedLength; offset += 64) {
      for (let index = 0; index < 16; index++) {
        schedule[index] = view.getUint32(offset + index * 4, false)
      }
      for (let index = 16; index < 64; index++) {
        const w15 = schedule[index - 15]!
        const w2 = schedule[index - 2]!
        const s0 =
          rotateRight32(w15, 7) ^ rotateRight32(w15, 18) ^ (w15 >>> 3)
        const s1 =
          rotateRight32(w2, 17) ^ rotateRight32(w2, 19) ^ (w2 >>> 10)
        schedule[index] =
          (schedule[index - 16]! + s0 + schedule[index - 7]! + s1) >>> 0
      }

      let a = h0
      let b = h1
      let c = h2
      let d = h3
      let e = h4
      let f = h5
      let g = h6
      let h = h7

      for (let index = 0; index < 64; index++) {
        const s1 =
          rotateRight32(e, 6) ^ rotateRight32(e, 11) ^ rotateRight32(e, 25)
        const ch = (e & f) ^ (~e & g)
        const temp1 =
          (h + s1 + ch + SHA256_CONSTANTS[index]! + schedule[index]!) >>> 0
        const s0 =
          rotateRight32(a, 2) ^ rotateRight32(a, 13) ^ rotateRight32(a, 22)
        const maj = (a & b) ^ (a & c) ^ (b & c)
        const temp2 = (s0 + maj) >>> 0
        h = g
        g = f
        f = e
        e = (d + temp1) >>> 0
        d = c
        c = b
        b = a
        a = (temp1 + temp2) >>> 0
      }

      h0 = (h0 + a) >>> 0
      h1 = (h1 + b) >>> 0
      h2 = (h2 + c) >>> 0
      h3 = (h3 + d) >>> 0
      h4 = (h4 + e) >>> 0
      h5 = (h5 + f) >>> 0
      h6 = (h6 + g) >>> 0
      h7 = (h7 + h) >>> 0
    }

    const digest = new Uint8Array(32)
    const digestView = new DataView(digest.buffer)
    digestView.setUint32(0, h0, false)
    digestView.setUint32(4, h1, false)
    digestView.setUint32(8, h2, false)
    digestView.setUint32(12, h3, false)
    digestView.setUint32(16, h4, false)
    digestView.setUint32(20, h5, false)
    digestView.setUint32(24, h6, false)
    digestView.setUint32(28, h7, false)
    return digest
  }

  const hmacSha256Fallback = (
    keyBytes: Uint8Array,
    dataBytes: Uint8Array,
  ): Uint8Array => {
    const normalizedKey =
      keyBytes.length > 64 ? sha256Fallback(keyBytes) : keyBytes
    const blockKey = new Uint8Array(64)
    blockKey.set(normalizedKey)
    const innerInput = new Uint8Array(64 + dataBytes.length)
    const outerInput = new Uint8Array(64 + 32)
    for (let index = 0; index < 64; index++) {
      const keyByte = blockKey[index]!
      innerInput[index] = keyByte ^ 0x36
      outerInput[index] = keyByte ^ 0x5c
    }
    innerInput.set(dataBytes, 64)
    outerInput.set(sha256Fallback(innerInput), 64)
    return sha256Fallback(outerInput)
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
      const nodeCrypto = loadNodeCrypto()
      if (nodeCrypto) {
        const hash = nodeCrypto.createHash(algorithmName)
        hash.update(data)
        const out = hash.digest()
        return new Uint8Array(out.buffer, out.byteOffset, out.byteLength)
      }
      if (algorithmName.toLowerCase() === 'sha256') {
        return sha256Fallback(data)
      }
      throw new Error(
        `Cloudflare Workers synchronous digest "${algorithmName}" requires nodejs_compat or async Web Crypto API`,
      )
    },

    hmacByName: (
      algorithmName: string,
      keyBytes: Uint8Array,
      dataBytes: Uint8Array,
    ): Uint8Array => {
      const nodeCrypto = loadNodeCrypto()
      if (nodeCrypto) {
        const mac = nodeCrypto.createHmac(algorithmName, keyBytes)
        mac.update(dataBytes)
        const out = mac.digest()
        return new Uint8Array(out.buffer, out.byteOffset, out.byteLength)
      }
      if (algorithmName.toLowerCase() === 'sha256') {
        return hmacSha256Fallback(keyBytes, dataBytes)
      }
      throw new Error(
        `Cloudflare Workers synchronous HMAC "${algorithmName}" requires nodejs_compat or async Web Crypto API`,
      )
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
