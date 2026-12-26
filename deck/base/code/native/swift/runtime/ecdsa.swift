// minimal-shim-ok: thin CryptoKit ECDSA wrapper with zero try! or fatalError traps
import Foundation
#if canImport(CryptoKit)
import CryptoKit
#elseif canImport(Crypto)
import Crypto
#endif

// ECDSA over Apple CryptoKit / swift-crypto (NIST P-256, P-384, P-521). Zero try! or fatalError traps.
enum ecdsa {
    static func generatePrivatePem(_ curveName: String) -> String {
        #if canImport(CryptoKit) || canImport(Crypto)
        switch curveName {
        case "p256": return CryptoKit.P256.Signing.PrivateKey().pemRepresentation
        case "p384": return CryptoKit.P384.Signing.PrivateKey().pemRepresentation
        case "p521": return CryptoKit.P521.Signing.PrivateKey().pemRepresentation
        default: return ""
        }
        #else
        return ""
        #endif
    }

    static func derivePublicPem(_ privateKeyPem: String) -> String {
        #if canImport(CryptoKit) || canImport(Crypto)
        if let key = try? CryptoKit.P256.Signing.PrivateKey(pemRepresentation: privateKeyPem) {
            return key.publicKey.pemRepresentation
        }
        if let key = try? CryptoKit.P384.Signing.PrivateKey(pemRepresentation: privateKeyPem) {
            return key.publicKey.pemRepresentation
        }
        if let key = try? CryptoKit.P521.Signing.PrivateKey(pemRepresentation: privateKeyPem) {
            return key.publicKey.pemRepresentation
        }
        #endif
        return ""
    }

    static func signBytes(_ curveName: String, _ privateKeyPem: String, _ message: Data) -> Data {
        #if canImport(CryptoKit) || canImport(Crypto)
        do {
            switch curveName {
            case "p256":
                let key = try CryptoKit.P256.Signing.PrivateKey(pemRepresentation: privateKeyPem)
                return try key.signature(for: message).derRepresentation
            case "p384":
                let key = try CryptoKit.P384.Signing.PrivateKey(pemRepresentation: privateKeyPem)
                return try key.signature(for: message).derRepresentation
            case "p521":
                let key = try CryptoKit.P521.Signing.PrivateKey(pemRepresentation: privateKeyPem)
                return try key.signature(for: message).derRepresentation
            default:
                return Data()
            }
        } catch {
            return Data()
        }
        #else
        return Data()
        #endif
    }

    static func verifyBytes(
        _ curveName: String,
        _ publicKeyPem: String,
        _ message: Data,
        _ signature: Data
    ) -> Bool {
        #if canImport(CryptoKit) || canImport(Crypto)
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
        #else
        return false
        #endif
    }
}
