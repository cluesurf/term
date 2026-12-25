// minimal-shim-ok: thin node:crypto wrapper for extended symmetric, KDF, ECDH, and ECDSA primitives
// Extended cryptographic primitives over node:crypto (AEAD, interop AES-CBC/CTR,
// SHA-2/SHA-3/BLAKE2/legacy digests, HMAC, HKDF, PBKDF2, scrypt, zeroize,
// Ed25519/X25519 public derivation, and NIST ECDH/ECDSA).
// Reached only through @fate/base/cryptography/*.
import * as cryptographyNodeCrypto from 'node:crypto'

const cryptography = (() => {
  const ED25519_PKCS8_PREFIX = Buffer.from([
    0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06,
    0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20,
  ])
  const X25519_PKCS8_PREFIX = Buffer.from([
    0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06,
    0x03, 0x2b, 0x65, 0x6e, 0x04, 0x22, 0x04, 0x20,
  ])

  return {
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
      const algorithm = keyBytes.length === 16 ? 'aes-128-gcm' : 'aes-256-gcm'
      const cipher = cryptographyNodeCrypto.createCipheriv(
        algorithm,
        keyBytes,
        nonceBytes,
        { authTagLength: 16 },
      )
      if (aadBytes.length > 0) cipher.setAAD(aadBytes)
      const encrypted = Buffer.concat([cipher.update(plainBytes), cipher.final()])
      const tag = cipher.getAuthTag()
      return new Uint8Array(Buffer.concat([encrypted, tag]))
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
      const body = cipherBytes.subarray(0, cipherBytes.length - 16)
      const tag = cipherBytes.subarray(cipherBytes.length - 16)
      const algorithm = keyBytes.length === 16 ? 'aes-128-gcm' : 'aes-256-gcm'
      const decipher = cryptographyNodeCrypto.createDecipheriv(
        algorithm,
        keyBytes,
        nonceBytes,
        { authTagLength: 16 },
      )
      if (aadBytes.length > 0) decipher.setAAD(aadBytes)
      decipher.setAuthTag(tag)
      return new Uint8Array(Buffer.concat([decipher.update(body), decipher.final()]))
    },
    sealChacha20Poly1305: (
      keyBytes: Uint8Array,
      nonceBytes: Uint8Array,
      plainBytes: Uint8Array,
      aadBytes: Uint8Array,
    ): Uint8Array => {
      if (keyBytes.length !== 32) {
        throw new Error('ChaCha20-Poly1305 key must be 32 bytes')
      }
      if (nonceBytes.length !== 12) {
        throw new Error('ChaCha20-Poly1305 nonce must be 12 bytes')
      }
      const cipher = cryptographyNodeCrypto.createCipheriv(
        'chacha20-poly1305',
        keyBytes,
        nonceBytes,
        { authTagLength: 16 },
      )
      if (aadBytes.length > 0) cipher.setAAD(aadBytes)
      const encrypted = Buffer.concat([cipher.update(plainBytes), cipher.final()])
      const tag = cipher.getAuthTag()
      return new Uint8Array(Buffer.concat([encrypted, tag]))
    },
    openChacha20Poly1305: (
      keyBytes: Uint8Array,
      nonceBytes: Uint8Array,
      cipherBytes: Uint8Array,
      aadBytes: Uint8Array,
    ): Uint8Array => {
      if (keyBytes.length !== 32) {
        throw new Error('ChaCha20-Poly1305 key must be 32 bytes')
      }
      if (nonceBytes.length !== 12) {
        throw new Error('ChaCha20-Poly1305 nonce must be 12 bytes')
      }
      if (cipherBytes.length < 16) throw new Error('ciphertext too short')
      const body = cipherBytes.subarray(0, cipherBytes.length - 16)
      const tag = cipherBytes.subarray(cipherBytes.length - 16)
      const decipher = cryptographyNodeCrypto.createDecipheriv(
        'chacha20-poly1305',
        keyBytes,
        nonceBytes,
        { authTagLength: 16 },
      )
      if (aadBytes.length > 0) decipher.setAAD(aadBytes)
      decipher.setAuthTag(tag)
      return new Uint8Array(Buffer.concat([decipher.update(body), decipher.final()]))
    },
    encryptAesCbc: (
      keyBytes: Uint8Array,
      ivBytes: Uint8Array,
      plainBytes: Uint8Array,
      usePadding: boolean,
    ): Uint8Array => {
      if (keyBytes.length !== 16 && keyBytes.length !== 32) {
        throw new Error('AES-CBC key must be 16 or 32 bytes')
      }
      if (ivBytes.length !== 16) {
        throw new Error('AES-CBC IV must be 16 bytes')
      }
      const algorithm = keyBytes.length === 16 ? 'aes-128-cbc' : 'aes-256-cbc'
      const cipher = cryptographyNodeCrypto.createCipheriv(algorithm, keyBytes, ivBytes)
      cipher.setAutoPadding(usePadding)
      return new Uint8Array(Buffer.concat([cipher.update(plainBytes), cipher.final()]))
    },
    decryptAesCbc: (
      keyBytes: Uint8Array,
      ivBytes: Uint8Array,
      cipherBytes: Uint8Array,
      usePadding: boolean,
    ): Uint8Array => {
      if (keyBytes.length !== 16 && keyBytes.length !== 32) {
        throw new Error('AES-CBC key must be 16 or 32 bytes')
      }
      if (ivBytes.length !== 16) {
        throw new Error('AES-CBC IV must be 16 bytes')
      }
      const algorithm = keyBytes.length === 16 ? 'aes-128-cbc' : 'aes-256-cbc'
      const decipher = cryptographyNodeCrypto.createDecipheriv(algorithm, keyBytes, ivBytes)
      decipher.setAutoPadding(usePadding)
      return new Uint8Array(Buffer.concat([decipher.update(cipherBytes), decipher.final()]))
    },
    transformAesCtr: (
      keyBytes: Uint8Array,
      ivBytes: Uint8Array,
      dataBytes: Uint8Array,
    ): Uint8Array => {
      if (keyBytes.length !== 32) {
        throw new Error('AES-256-CTR key must be 32 bytes')
      }
      if (ivBytes.length !== 16) {
        throw new Error('AES-256-CTR IV must be 16 bytes')
      }
      const cipher = cryptographyNodeCrypto.createCipheriv('aes-256-ctr', keyBytes, ivBytes)
      return new Uint8Array(Buffer.concat([cipher.update(dataBytes), cipher.final()]))
    },
    digestByName: (algorithmName: string, data: Uint8Array): Uint8Array => {
      const hash = cryptographyNodeCrypto.createHash(algorithmName)
      hash.update(data)
      const out = hash.digest()
      return new Uint8Array(out.buffer, out.byteOffset, out.byteLength)
    },
    hmacByName: (
      algorithmName: string,
      keyBytes: Uint8Array,
      dataBytes: Uint8Array,
    ): Uint8Array => {
      const mac = cryptographyNodeCrypto.createHmac(algorithmName, keyBytes)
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
      const derived = cryptographyNodeCrypto.hkdfSync(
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
      const derived = cryptographyNodeCrypto.pbkdf2Sync(
        passwordBytes,
        saltBytes,
        Math.trunc(rounds),
        Math.trunc(outLen),
        algorithmName,
      )
      return new Uint8Array(derived.buffer, derived.byteOffset, derived.byteLength)
    },
    scryptDerive: (
      passwordBytes: Uint8Array,
      saltBytes: Uint8Array,
      costN: number,
      blockR: number,
      parallelP: number,
      outLen: number,
    ): Uint8Array => {
      const nVal = Math.trunc(costN)
      const rVal = Math.trunc(blockR)
      const pVal = Math.trunc(parallelP)
      const maxmem = Math.max(64 * 1024 * 1024, 256 * nVal * rVal)
      const derived = cryptographyNodeCrypto.scryptSync(
        passwordBytes,
        saltBytes,
        Math.trunc(outLen),
        { N: nVal, r: rVal, p: pVal, maxmem },
      )
      return new Uint8Array(derived.buffer, derived.byteOffset, derived.byteLength)
    },
    zeroizeBytes: (target: Uint8Array): Uint8Array => {
      target.fill(0); return target
    },
    deriveEd25519PublicKey: (seedBytes: Uint8Array): Uint8Array => {
      if (seedBytes.length !== 32) {
        throw new Error('Ed25519 seed must be 32 bytes')
      }
      const pkcs8 = Buffer.concat([ED25519_PKCS8_PREFIX, Buffer.from(seedBytes)])
      const privateKey = cryptographyNodeCrypto.createPrivateKey({
        key: pkcs8,
        format: 'der',
        type: 'pkcs8',
      })
      const publicKey = cryptographyNodeCrypto.createPublicKey(privateKey)
      const spki = publicKey.export({ format: 'der', type: 'spki' }) as Buffer
      return new Uint8Array(spki.subarray(spki.length - 32))
    },
    deriveX25519PublicKey: (privateBytes: Uint8Array): Uint8Array => {
      if (privateBytes.length !== 32) {
        throw new Error('X25519 private key must be 32 bytes')
      }
      const pkcs8 = Buffer.concat([X25519_PKCS8_PREFIX, Buffer.from(privateBytes)])
      const privateKey = cryptographyNodeCrypto.createPrivateKey({
        key: pkcs8,
        format: 'der',
        type: 'pkcs8',
      })
      const publicKey = cryptographyNodeCrypto.createPublicKey(privateKey)
      const spki = publicKey.export({ format: 'der', type: 'spki' }) as Buffer
      return new Uint8Array(spki.subarray(spki.length - 32))
    },
    ecdhGeneratePrivatePem: (curveName: string): string => {
      if (curveName !== 'p256' && curveName !== 'p384') {
        throw new Error(`unsupported ECDH curve: ${curveName}`)
      }
      const namedCurve = curveName === 'p384' ? 'secp384r1' : 'prime256v1'
      const pair = cryptographyNodeCrypto.generateKeyPairSync('ec', {
        namedCurve,
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
        publicKeyEncoding: { type: 'spki', format: 'pem' },
      })
      return String(pair.privateKey)
    },
    ecdhGenerateKeypairPems: (curveName: string): string[] => {
      if (curveName !== 'p256' && curveName !== 'p384') {
        throw new Error(`unsupported ECDH curve: ${curveName}`)
      }
      const namedCurve = curveName === 'p384' ? 'secp384r1' : 'prime256v1'
      const pair = cryptographyNodeCrypto.generateKeyPairSync('ec', {
        namedCurve,
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
        publicKeyEncoding: { type: 'spki', format: 'pem' },
      })
      return [String(pair.privateKey), String(pair.publicKey)]
    },
    ecdhDerivePublicPem: (privateKeyPem: string): string => {
      const publicKey = cryptographyNodeCrypto.createPublicKey(privateKeyPem)
      return String(publicKey.export({ type: 'spki', format: 'pem' }))
    },
    ecdhComputeSharedSecret: (
      privateKeyPem: string,
      peerPublicKeyPem: string,
    ): Uint8Array => {
      const privateKey = cryptographyNodeCrypto.createPrivateKey(privateKeyPem)
      const publicKey = cryptographyNodeCrypto.createPublicKey(peerPublicKeyPem)
      const secret = cryptographyNodeCrypto.diffieHellman({ privateKey, publicKey })
      return new Uint8Array(secret.buffer, secret.byteOffset, secret.byteLength)
    },
    ecdsaGenerateKeypairPems: (curveName: string): string[] => {
      const curveMap: Record<string, string> = {
        p256: 'prime256v1',
        p384: 'secp384r1',
        p521: 'secp521r1',
        secp256k1: 'secp256k1',
      }
      const namedCurve = curveMap[curveName]
      if (!namedCurve) {
        throw new Error(`unsupported ECDSA curve: ${curveName}`)
      }
      const pair = cryptographyNodeCrypto.generateKeyPairSync('ec', {
        namedCurve,
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
        publicKeyEncoding: { type: 'spki', format: 'pem' },
      })
      return [String(pair.privateKey), String(pair.publicKey)]
    },
  }
})()
