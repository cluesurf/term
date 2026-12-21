const crypto = (() => {
  // digest / hmac take and return raw bytes (Uint8Array), the crypto currency
  const digest = async (algorithm, input) =>
    new Uint8Array(
      await globalThis.crypto.subtle.digest(algorithm, input),
    )
  const mac = async (algorithm, key, data) => {
    const cryptoKey = await globalThis.crypto.subtle.importKey(
      'raw',
      key,
      { name: 'HMAC', hash: algorithm },
      false,
      ['sign'],
    )
    return new Uint8Array(
      await globalThis.crypto.subtle.sign('HMAC', cryptoKey, data),
    )
  }
  return {
    sha256: input => digest('SHA-256', input),
    sha512: input => digest('SHA-512', input),
    md5: () => {
      throw new Error(
        'MD5 is cryptographically broken and not provided by Web Crypto',
      )
    },
    // `uuid.tree` and Web Crypto callers reach `crypto` too, and find THIS shim beside them rather than the platform
    // global, since a shim shadows the global of the same name. Forward the platform's own surface intact so shadowing
    // never breaks `globalThis.crypto`.
    randomUUID: () => globalThis.crypto.randomUUID(),
    getRandomValues: target => globalThis.crypto.getRandomValues(target),
    get subtle() {
      return globalThis.crypto.subtle
    },
    hmacSha256: (key, data) => mac('SHA-256', key, data),
    hmacSha512: (key, data) => mac('SHA-512', key, data),
    // Web Crypto fills at most 65,536 bytes per call, so a larger draw is filled in chunks: the same size works here
    // as on every other backend
    randomBytes: size => {
      const out = new Uint8Array(size)
      for (let at = 0; at < size; at += 65536) {
        globalThis.crypto.getRandomValues(
          out.subarray(at, Math.min(at + 65536, size)),
        )
      }
      return out
    },
    // PBKDF2 and HKDF over HMAC-SHA256, through Web Crypto's deriveBits (asynchronous, as every Web Crypto call is)
    pbkdf2Sha256: async (password, salt, iterations, length) => {
      const key = await globalThis.crypto.subtle.importKey(
        'raw',
        password,
        'PBKDF2',
        false,
        ['deriveBits'],
      )
      return new Uint8Array(
        await globalThis.crypto.subtle.deriveBits(
          {
            name: 'PBKDF2',
            hash: 'SHA-256',
            salt,
            iterations: Math.max(iterations, 1),
          },
          key,
          length * 8,
        ),
      )
    },
    hkdfSha256: async (secret, salt, info, length) => {
      const key = await globalThis.crypto.subtle.importKey(
        'raw',
        secret,
        'HKDF',
        false,
        ['deriveBits'],
      )
      return new Uint8Array(
        await globalThis.crypto.subtle.deriveBits(
          {
            name: 'HKDF',
            hash: 'SHA-256',
            salt: salt.length ? salt : new Uint8Array(32),
            info,
          },
          key,
          length * 8,
        ),
      )
    },
    // Synchronous Web Crypto provides no `timingSafeEqual` primitive; compare every byte
    // via XOR accumulation without early exit once equal length is established (matching
    // `subtle::ConstantTimeEq` and `java.security.MessageDigest.isEqual`).
    equalSecret: (a, b) => {
      if (a.length !== b.length) return false
      let diff = 0
      for (let i = 0; i < a.length; i++) diff |= (a[i] ^ b[i]) & 0xff
      return diff === 0
    },
  }
})()
