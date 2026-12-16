// ECDSA over node:crypto (NIST P-256, P-384, P-521, and secp256k1).
// Reached only through @term/base/cryptography/ecdsa.
import * as ecdsaNodeCrypto from 'node:crypto'

const ecdsa = (() => {
  const namedCurveFor = (curveName: string): string =>
    curveName === 'p384'
      ? 'secp384r1'
      : curveName === 'p521'
        ? 'secp521r1'
        : curveName === 'secp256k1'
          ? 'secp256k1'
          : 'prime256v1'

  const digestFor = (curveName: string): string =>
    curveName === 'p384' ? 'sha384' : curveName === 'p521' ? 'sha512' : 'sha256'

  return {
    generatePrivatePem: (curveName: string): string => {
      const pair = ecdsaNodeCrypto.generateKeyPairSync('ec', {
        namedCurve: namedCurveFor(curveName),
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
        publicKeyEncoding: { type: 'spki', format: 'pem' },
      })
      return String(pair.privateKey)
    },
    derivePublicPem: (privateKeyPem: string): string => {
      const publicKey = ecdsaNodeCrypto.createPublicKey(privateKeyPem)
      return String(publicKey.export({ type: 'spki', format: 'pem' }))
    },
    signBytes: (
      curveName: string,
      privateKeyPem: string,
      message: Uint8Array,
    ): Uint8Array => {
      const signature = ecdsaNodeCrypto.sign(
        digestFor(curveName),
        Buffer.from(message),
        privateKeyPem,
      )
      return new Uint8Array(
        signature.buffer,
        signature.byteOffset,
        signature.byteLength,
      )
    },
    verifyBytes: (
      curveName: string,
      publicKeyPem: string,
      message: Uint8Array,
      signature: Uint8Array,
    ): boolean => {
      try {
        return Boolean(
          ecdsaNodeCrypto.verify(
            digestFor(curveName),
            Buffer.from(message),
            publicKeyPem,
            Buffer.from(signature),
          ),
        )
      } catch {
        return false
      }
    },
  }
})()
