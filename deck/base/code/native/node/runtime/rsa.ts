// RSA over node:crypto (2048/3072/4096-bit keys; RSA-PSS, RSA-OAEP-SHA256, PKCS#1 v1.5).
// Enforces a 2048-bit minimum modulus fail-closed. Reached only through @term/base/cryptography/rsa.
import * as rsaNodeCrypto from 'node:crypto'

const rsa = (() => {
  const signKeyOptions = (key: string, paddingName: string) =>
    paddingName === 'pkcs1'
      ? {
          key,
          padding: rsaNodeCrypto.constants.RSA_PKCS1_PADDING,
        }
      : {
          key,
          padding: rsaNodeCrypto.constants.RSA_PKCS1_PSS_PADDING,
          saltLength: rsaNodeCrypto.constants.RSA_PSS_SALTLEN_DIGEST,
        }

  const cryptKeyOptions = (key: string, paddingName: string) =>
    paddingName === 'pkcs1'
      ? {
          key,
          padding: rsaNodeCrypto.constants.RSA_PKCS1_PADDING,
        }
      : {
          key,
          padding: rsaNodeCrypto.constants.RSA_PKCS1_OAEP_PADDING,
          oaepHash: 'sha256',
        }

  return {
    generatePrivatePem: (modulusBits: number): string => {
      const bits = Math.trunc(modulusBits)
      if (bits < 2048) {
        throw new Error('RSA modulus must be at least 2048 bits')
      }
      const pair = rsaNodeCrypto.generateKeyPairSync('rsa', {
        modulusLength: bits,
        publicExponent: 65537,
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
        publicKeyEncoding: { type: 'spki', format: 'pem' },
      })
      return String(pair.privateKey)
    },
    derivePublicPem: (privateKeyPem: string): string => {
      const publicKey = rsaNodeCrypto.createPublicKey(privateKeyPem)
      return String(publicKey.export({ type: 'spki', format: 'pem' }))
    },
    signBytes: (
      privateKeyPem: string,
      message: Uint8Array,
      paddingName: string,
    ): Uint8Array => {
      const signature = rsaNodeCrypto.sign(
        'sha256',
        Buffer.from(message),
        signKeyOptions(privateKeyPem, paddingName),
      )
      return new Uint8Array(
        signature.buffer,
        signature.byteOffset,
        signature.byteLength,
      )
    },
    verifyBytes: (
      publicKeyPem: string,
      message: Uint8Array,
      signature: Uint8Array,
      paddingName: string,
    ): boolean => {
      try {
        return Boolean(
          rsaNodeCrypto.verify(
            'sha256',
            Buffer.from(message),
            signKeyOptions(publicKeyPem, paddingName),
            Buffer.from(signature),
          ),
        )
      } catch {
        return false
      }
    },
    encryptBytes: (
      publicKeyPem: string,
      plaintext: Uint8Array,
      paddingName: string,
    ): Uint8Array => {
      const encrypted = rsaNodeCrypto.publicEncrypt(
        cryptKeyOptions(publicKeyPem, paddingName),
        Buffer.from(plaintext),
      )
      return new Uint8Array(
        encrypted.buffer,
        encrypted.byteOffset,
        encrypted.byteLength,
      )
    },
    decryptBytes: (
      privateKeyPem: string,
      ciphertext: Uint8Array,
      paddingName: string,
    ): Uint8Array => {
      const decrypted = rsaNodeCrypto.privateDecrypt(
        cryptKeyOptions(privateKeyPem, paddingName),
        Buffer.from(ciphertext),
      )
      return new Uint8Array(
        decrypted.buffer,
        decrypted.byteOffset,
        decrypted.byteLength,
      )
    },
  }
})()
