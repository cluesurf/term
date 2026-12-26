// X.509 DER certificate inspection and chain verification over node:crypto.X509Certificate.
// Reached only through @fate/base/cryptography/certificate.
import * as certificateNodeCrypto from 'node:crypto'

const certificate = (() => {
  const parseCertificate = (der: Uint8Array): certificateNodeCrypto.X509Certificate | null => {
    if (der.byteLength === 0 || der[0] !== 0x30) return null
    try {
      return new certificateNodeCrypto.X509Certificate(Buffer.from(der.buffer, der.byteOffset, der.byteLength))
    } catch {
      return null
    }
  }
  return {
    isValidDer: (der: Uint8Array): boolean => parseCertificate(der) !== null,
    subject: (der: Uint8Array): string => String(parseCertificate(der)?.subject ?? ''),
    issuer: (der: Uint8Array): string => String(parseCertificate(der)?.issuer ?? ''),
    serialNumber: (der: Uint8Array): string => String(parseCertificate(der)?.serialNumber ?? ''),
    validFromMilliseconds: (der: Uint8Array): number => {
      const parsed = parseCertificate(der)
      const timestamp = parsed ? Date.parse(parsed.validFrom) : Number.NaN
      return Number.isFinite(timestamp) ? timestamp : 0
    },
    validToMilliseconds: (der: Uint8Array): number => {
      const parsed = parseCertificate(der)
      const timestamp = parsed ? Date.parse(parsed.validTo) : Number.NaN
      return Number.isFinite(timestamp) ? timestamp : 0
    },
    validFromText: (der: Uint8Array): string => String(parseCertificate(der)?.validFrom ?? ''),
    validToText: (der: Uint8Array): string => String(parseCertificate(der)?.validTo ?? ''),
    isCertificateAuthority: (der: Uint8Array): boolean => Boolean(parseCertificate(der)?.ca),
    subjectAlternativeNames: (der: Uint8Array): Array<string> => {
      const altName = parseCertificate(der)?.subjectAltName
      if (!altName || typeof altName !== 'string') return []
      return altName
        .split(',')
        .map(entry => entry.trim())
        .filter(entry => entry.length > 0)
    },
    verifyIssuedBy: (subjectDer: Uint8Array, issuerDer: Uint8Array): boolean => {
      const subjectCert = parseCertificate(subjectDer)
      const issuerCert = parseCertificate(issuerDer)
      if (!subjectCert || !issuerCert || !subjectCert.checkIssued(issuerCert)) return false
      try {
        return Boolean(subjectCert.verify(issuerCert.publicKey))
      } catch {
        return false
      }
    },
  }
})()
