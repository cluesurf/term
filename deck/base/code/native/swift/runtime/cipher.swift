// minimal-shim-ok: thin CryptoKit AES-256-GCM wrapper returning non-trapping outcomes
import Foundation
#if canImport(CryptoKit)
import CryptoKit
#elseif canImport(Crypto)
import Crypto
#endif

// AES-256-GCM over CryptoKit / swift-crypto. Key, nonce, plaintext, ciphertext and the
// additional authenticated data are raw bytes (Data). Concatenates ciphertext || tag to
// match the other platforms. Zero try! or precondition traps on untrusted inputs.
enum cipher {
    struct BytesOutcome {
        let failed: Bool
        let message: String
        let value: Data

        static func ok(_ value: Data) -> BytesOutcome {
            return BytesOutcome(failed: false, message: "", value: value)
        }

        static func err(_ message: String) -> BytesOutcome {
            return BytesOutcome(failed: true, message: message, value: Data())
        }
    }

    static func isError(_ outcome: BytesOutcome) -> Bool { return outcome.failed }
    static func errorMessage(_ outcome: BytesOutcome) -> String { return outcome.message }
    static func unwrapBytes(_ outcome: BytesOutcome) -> Data { return outcome.value }

    static func encrypt(_ key: Data, _ nonce: Data, _ plain: Data, _ extra: Data) -> BytesOutcome {
        guard key.count == 32 else {
            return .err("AES-256-GCM key must be 32 bytes")
        }
        guard nonce.count == 12 else {
            return .err("AES-256-GCM nonce must be 12 bytes")
        }
        #if canImport(CryptoKit) || canImport(Crypto)
        do {
            let symmetricKey = SymmetricKey(data: key)
            let gcmNonce = try AES.GCM.Nonce(data: nonce)
            let sealed = try AES.GCM.seal(plain, using: symmetricKey, nonce: gcmNonce, authenticating: extra)
            return .ok(sealed.ciphertext + sealed.tag)
        } catch {
            return .err("AES-256-GCM encryption failed: \(error)")
        }
        #else
        return .err("AES-256-GCM requires CryptoKit or swift-crypto")
        #endif
    }

    static func decrypt(_ key: Data, _ nonce: Data, _ sealed: Data, _ extra: Data) -> BytesOutcome {
        guard key.count == 32 else {
            return .err("AES-256-GCM key must be 32 bytes")
        }
        guard nonce.count == 12 else {
            return .err("AES-256-GCM nonce must be 12 bytes")
        }
        guard sealed.count >= 16 else {
            return .err("AES-256-GCM ciphertext too short")
        }
        #if canImport(CryptoKit) || canImport(Crypto)
        do {
            let symmetricKey = SymmetricKey(data: key)
            let gcmNonce = try AES.GCM.Nonce(data: nonce)
            let cipherText = sealed.prefix(sealed.count - 16)
            let tag = sealed.suffix(16)
            let box = try AES.GCM.SealedBox(nonce: gcmNonce, ciphertext: cipherText, tag: tag)
            let opened = try AES.GCM.open(box, using: symmetricKey, authenticating: extra)
            return .ok(opened)
        } catch {
            return .err("AES-256-GCM authentication failed: \(error)")
        }
        #else
        return .err("AES-256-GCM requires CryptoKit or swift-crypto")
        #endif
    }

    static func opens(_ key: Data, _ nonce: Data, _ sealed: Data, _ extra: Data) -> Bool {
        return !decrypt(key, nonce, sealed, extra).failed
    }
}
