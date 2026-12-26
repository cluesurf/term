// minimal-shim-ok: thin CryptoKit Ed25519 wrapper returning non-trapping outcomes
import Foundation
#if canImport(CryptoKit)
import CryptoKit
#elseif canImport(Crypto)
import Crypto
#endif

// Ed25519 signatures over CryptoKit / swift-crypto. Zero try! or fatalError traps on untrusted keys.
enum eddsa {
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
        let signing = Curve25519.Signing.PrivateKey()
        return signing.rawRepresentation + signing.publicKey.rawRepresentation
        #else
        return Data()
        #endif
    }
    static func sign(_ privateKey: Data, _ message: Data) -> BytesOutcome {
        #if canImport(CryptoKit) || canImport(Crypto)
        do {
            let signing = try Curve25519.Signing.PrivateKey(rawRepresentation: privateKey)
            return .ok(try signing.signature(for: message))
        } catch {
            return .err("Ed25519 signing failed: \(error)")
        }
        #else
        return .err("Ed25519 requires CryptoKit or swift-crypto")
        #endif
    }
    static func verify(_ publicKey: Data, _ message: Data, _ signature: Data) -> Bool {
        #if canImport(CryptoKit) || canImport(Crypto)
        guard let key = try? Curve25519.Signing.PublicKey(rawRepresentation: publicKey) else { return false }
        return key.isValidSignature(signature, for: message)
        #else
        return false
        #endif
    }
}
