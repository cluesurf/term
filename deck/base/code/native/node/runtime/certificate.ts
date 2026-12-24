// X.509 certificate inspection and chain verification over node:crypto.X509Certificate.
// Reached only through @fate/base/cryptography/certificate.
import * as certificateNodeCrypto from 'node:crypto'

const certificate = {
  isValidPem: (pemText: string): boolean => {
    try {
      new certificateNodeCrypto.X509Certificate(pemText)
      return true
    } catch {
      return false
    }
  },
  subject: (pemText: string): string => {
    const parsed = new certificateNodeCrypto.X509Certificate(pemText)
    return String(parsed.subject ?? '')
  },
  issuer: (pemText: string): string => {
    const parsed = new certificateNodeCrypto.X509Certificate(pemText)
    return String(parsed.issuer ?? '')
  },
  serialNumber: (pemText: string): string => {
    const parsed = new certificateNodeCrypto.X509Certificate(pemText)
    return String(parsed.serialNumber ?? '')
  },
  validFromMilliseconds: (pemText: string): number => {
    const parsed = new certificateNodeCrypto.X509Certificate(pemText)
    const timestamp = Date.parse(parsed.validFrom)
    return Number.isFinite(timestamp) ? timestamp : 0
  },
  validToMilliseconds: (pemText: string): number => {
    const parsed = new certificateNodeCrypto.X509Certificate(pemText)
    const timestamp = Date.parse(parsed.validTo)
    return Number.isFinite(timestamp) ? timestamp : 0
  },
  validFromText: (pemText: string): string => {
    const parsed = new certificateNodeCrypto.X509Certificate(pemText)
    return String(parsed.validFrom ?? '')
  },
  validToText: (pemText: string): string => {
    const parsed = new certificateNodeCrypto.X509Certificate(pemText)
    return String(parsed.validTo ?? '')
  },
  isCertificateAuthority: (pemText: string): boolean => {
    const parsed = new certificateNodeCrypto.X509Certificate(pemText)
    return Boolean(parsed.ca)
  },
  subjectAlternativeNames: (pemText: string): Array<string> => {
    const parsed = new certificateNodeCrypto.X509Certificate(pemText)
    const altName = parsed.subjectAltName
    if (!altName || typeof altName !== 'string') return []
    return altName
      .split(',')
      .map(entry => entry.trim())
      .filter(entry => entry.length > 0)
  },
  rawDer: (pemText: string): Uint8Array => {
    const parsed = new certificateNodeCrypto.X509Certificate(pemText)
    const raw = parsed.raw
    return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)
  },
  verifyIssuedBy: (subjectPem: string, issuerPem: string): boolean => {
    try {
      const subjectCert = new certificateNodeCrypto.X509Certificate(subjectPem)
      const issuerCert = new certificateNodeCrypto.X509Certificate(issuerPem)
      if (!subjectCert.checkIssued(issuerCert)) {
        return false
      }
      return Boolean(subjectCert.verify(issuerCert.publicKey))
    } catch {
      return false
    }
  },
}
