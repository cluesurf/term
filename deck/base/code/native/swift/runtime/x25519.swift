// minimal-shim-ok: thin CryptoKit X25519 ECDH wrapper returning non-trapping outcomes
import Foundation
#if canImport(CryptoKit)
import CryptoKit
#elseif canImport(Crypto)
import Crypto
#endif

// X25519 ECDH over CryptoKit / swift-crypto. Zero try! or fatalError traps on untrusted keys.
enum x25519 {
    struct BytesOutcome {
        let failed: Bool
        let message: String
        let value: Data
        static func ok(_ value: Data) -> BytesOutcome { BytesOutcome(failed: false, message: "", value: value) }
        static func err(_ message: String) -> BytesOutcome { BytesOutcome(failed: true, message: message, value: Data()) }
    }
    static func isError(_ outcome: BytesOutcome) -> Bool { outcome.failed }
    static func errorMessage(_ outcome: BytesOutcome) -> String { outcome.message }
    static func unwrapBytes(_ outcome: BytesOutcome) -> Data { outcome.value }
    static func makeKeyPair() -> Data {
        #if canImport(CryptoKit) || canImport(Crypto)
        let secret = Curve25519.KeyAgreement.PrivateKey()
        return secret.rawRepresentation + secret.publicKey.rawRepresentation
        #else
        return Data()
        #endif
    }
    static func sharedSecret(_ privateKey: Data, _ publicKey: Data) -> BytesOutcome {
        #if canImport(CryptoKit) || canImport(Crypto)
        do {
            let secret = try Curve25519.KeyAgreement.PrivateKey(rawRepresentation: privateKey)
            let pub = try Curve25519.KeyAgreement.PublicKey(rawRepresentation: publicKey)
            let shared = try secret.sharedSecretFromKeyAgreement(with: pub)
            return .ok(shared.withUnsafeBytes { Data($0) })
        } catch {
            return .err("X25519 key agreement failed: \(error)")
        }
        #else
        return .err("X25519 requires CryptoKit or swift-crypto")
        #endif
    }
}
