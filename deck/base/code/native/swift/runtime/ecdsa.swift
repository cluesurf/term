import Foundation
import CryptoKit

// ECDSA over Apple CryptoKit (NIST P-256, P-384, P-521). Refuses unsupported curves fail-closed.
// Reached only through @fate/base/cryptography/ecdsa.
enum ecdsa {
    static func generatePrivatePem(_ curveName: String) -> String {
        switch curveName {
        case "p256": return CryptoKit.P256.Signing.PrivateKey().pemRepresentation
        case "p384": return CryptoKit.P384.Signing.PrivateKey().pemRepresentation
        case "p521": return CryptoKit.P521.Signing.PrivateKey().pemRepresentation
        default: fatalError("unsupported ECDSA curve on Swift CryptoKit: \(curveName)")
        }
    }

    static func derivePublicPem(_ privateKeyPem: String) -> String {
        if let key = try? CryptoKit.P256.Signing.PrivateKey(pemRepresentation: privateKeyPem) {
            return key.publicKey.pemRepresentation
        }
        if let key = try? CryptoKit.P384.Signing.PrivateKey(pemRepresentation: privateKeyPem) {
            return key.publicKey.pemRepresentation
        }
        if let key = try? CryptoKit.P521.Signing.PrivateKey(pemRepresentation: privateKeyPem) {
            return key.publicKey.pemRepresentation
        }
        fatalError("invalid ECDSA private key PEM")
    }

    static func signBytes(_ curveName: String, _ privateKeyPem: String, _ message: Data) -> Data {
        switch curveName {
        case "p256":
            let key = try! CryptoKit.P256.Signing.PrivateKey(pemRepresentation: privateKeyPem)
            return try! key.signature(for: message).derRepresentation
        case "p384":
            let key = try! CryptoKit.P384.Signing.PrivateKey(pemRepresentation: privateKeyPem)
            return try! key.signature(for: message).derRepresentation
        case "p521":
            let key = try! CryptoKit.P521.Signing.PrivateKey(pemRepresentation: privateKeyPem)
            return try! key.signature(for: message).derRepresentation
        default:
            fatalError("unsupported ECDSA curve on Swift CryptoKit: \(curveName)")
        }
    }

    static func verifyBytes(
        _ curveName: String,
        _ publicKeyPem: String,
        _ message: Data,
        _ signature: Data
    ) -> Bool {
        switch curveName {
        case "p256":
            guard let key = try? CryptoKit.P256.Signing.PublicKey(pemRepresentation: publicKeyPem),
                  let sig = try? CryptoKit.P256.Signing.ECDSASignature(derRepresentation: signature) else {
                return false
            }
            return key.isValidSignature(sig, for: message)
        case "p384":
            guard let key = try? CryptoKit.P384.Signing.PublicKey(pemRepresentation: publicKeyPem),
                  let sig = try? CryptoKit.P384.Signing.ECDSASignature(derRepresentation: signature) else {
                return false
            }
            return key.isValidSignature(sig, for: message)
        case "p521":
            guard let key = try? CryptoKit.P521.Signing.PublicKey(pemRepresentation: publicKeyPem),
                  let sig = try? CryptoKit.P521.Signing.ECDSASignature(derRepresentation: signature) else {
                return false
            }
            return key.isValidSignature(sig, for: message)
        default:
            return false
        }
    }
}
