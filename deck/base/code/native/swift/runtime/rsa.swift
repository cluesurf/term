import Foundation
import Security

// RSA over Apple Security framework (2048/3072/4096-bit keys; PSS, OAEP-SHA256, PKCS#1 v1.5).
// Enforces a 2048-bit minimum modulus fail-closed. Reached only through @term/base/cryptography/rsa.
enum rsa {
    private static func decodePemBody(_ pem: String) -> Data? {
        let body = pem
            .components(separatedBy: .newlines)
            .filter { !$0.hasPrefix("-----") && !$0.isEmpty }
            .joined()
        return Data(base64Encoded: body)
    }

    private static func loadKey(_ pem: String, isPrivate: Bool) -> SecKey? {
        guard let der = decodePemBody(pem) else { return nil }
        let attrs: [String: Any] = [
            kSecAttrKeyType as String: kSecAttrKeyTypeRSA,
            kSecAttrKeyClass as String: isPrivate ? kSecAttrKeyClassPrivate : kSecAttrKeyClassPublic,
        ]
        var error: Unmanaged<CFError>?
        return SecKeyCreateWithData(der as CFData, attrs as CFDictionary, &error)
    }

    static func generatePrivatePem(_ modulusBits: Int) -> String {
        precondition(modulusBits >= 2048, "RSA modulus must be at least 2048 bits")
        let attrs: [String: Any] = [
            kSecAttrKeyType as String: kSecAttrKeyTypeRSA,
            kSecAttrKeySizeInBits as String: modulusBits,
        ]
        var error: Unmanaged<CFError>?
        guard let key = SecKeyCreateRandomKey(attrs as CFDictionary, &error),
              let der = SecKeyCopyExternalRepresentation(key, &error) as Data? else {
            fatalError("failed to generate RSA keypair")
        }
        let b64 = der.base64EncodedString(options: [.lineLength64Characters, .endLineWithLineFeed])
        return "-----BEGIN RSA PRIVATE KEY-----\n\(b64)\n-----END RSA PRIVATE KEY-----\n"
    }

    static func derivePublicPem(_ privateKeyPem: String) -> String {
        var error: Unmanaged<CFError>?
        guard let privateKey = loadKey(privateKeyPem, isPrivate: true),
              let publicKey = SecKeyCopyPublicKey(privateKey),
              let pubDer = SecKeyCopyExternalRepresentation(publicKey, &error) as Data? else {
            fatalError("invalid RSA private key PEM")
        }
        let b64 = pubDer.base64EncodedString(options: [.lineLength64Characters, .endLineWithLineFeed])
        return "-----BEGIN RSA PUBLIC KEY-----\n\(b64)\n-----END RSA PUBLIC KEY-----\n"
    }

    static func signBytes(_ privateKeyPem: String, _ message: Data, _ paddingName: String) -> Data {
        guard let key = loadKey(privateKeyPem, isPrivate: true) else {
            fatalError("invalid RSA private key PEM")
        }
        let alg: SecKeyAlgorithm = paddingName == "pkcs1"
            ? .rsaSignatureMessagePKCS1v15SHA256
            : .rsaSignatureMessagePSSSHA256
        var error: Unmanaged<CFError>?
        guard let sig = SecKeyCreateSignature(key, alg, message as CFData, &error) as Data? else {
            fatalError("RSA signing failed")
        }
        return sig
    }

    static func verifyBytes(
        _ publicKeyPem: String,
        _ message: Data,
        _ signature: Data,
        _ paddingName: String
    ) -> Bool {
        guard let key = loadKey(publicKeyPem, isPrivate: false) else { return false }
        let alg: SecKeyAlgorithm = paddingName == "pkcs1"
            ? .rsaSignatureMessagePKCS1v15SHA256
            : .rsaSignatureMessagePSSSHA256
        var error: Unmanaged<CFError>?
        return SecKeyVerifySignature(key, alg, message as CFData, signature as CFData, &error)
    }

    static func encryptBytes(_ publicKeyPem: String, _ plaintext: Data, _ paddingName: String) -> Data {
        guard let key = loadKey(publicKeyPem, isPrivate: false) else {
            fatalError("invalid RSA public key PEM")
        }
        let alg: SecKeyAlgorithm = paddingName == "pkcs1"
            ? .rsaEncryptionPKCS1
            : .rsaEncryptionOAEPSHA256
        var error: Unmanaged<CFError>?
        guard let cipher = SecKeyCreateEncryptedData(key, alg, plaintext as CFData, &error) as Data? else {
            fatalError("RSA encryption failed")
        }
        return cipher
    }

    static func decryptBytes(_ privateKeyPem: String, _ ciphertext: Data, _ paddingName: String) -> Data {
        guard let key = loadKey(privateKeyPem, isPrivate: true) else {
            fatalError("invalid RSA private key PEM")
        }
        let alg: SecKeyAlgorithm = paddingName == "pkcs1"
            ? .rsaEncryptionPKCS1
            : .rsaEncryptionOAEPSHA256
        var error: Unmanaged<CFError>?
        guard let plain = SecKeyCreateDecryptedData(key, alg, ciphertext as CFData, &error) as Data? else {
            fatalError("RSA decryption failed")
        }
        return plain
    }
}
