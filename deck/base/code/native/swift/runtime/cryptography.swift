import Foundation
import CryptoKit
import CommonCrypto

// Extended cryptographic primitives over Apple CryptoKit and CommonCrypto.
// Reached only through @term/base/cryptography/*.
enum cryptography {
    static func sealAesGcm(_ key: Data, _ nonce: Data, _ plaintext: Data, _ associatedData: Data) -> Data {
        let symKey = CryptoKit.SymmetricKey(data: key)
        let gcmNonce = try! CryptoKit.AES.GCM.Nonce(data: nonce)
        let sealed = try! CryptoKit.AES.GCM.seal(plaintext, using: symKey, nonce: gcmNonce, authenticating: associatedData)
        return sealed.ciphertext + sealed.tag
    }

    static func openAesGcm(_ key: Data, _ nonce: Data, _ ciphertext: Data, _ associatedData: Data) -> Data {
        let symKey = CryptoKit.SymmetricKey(data: key)
        let gcmNonce = try! CryptoKit.AES.GCM.Nonce(data: nonce)
        let body = ciphertext.prefix(ciphertext.count - 16)
        let tag = ciphertext.suffix(16)
        let box = try! CryptoKit.AES.GCM.SealedBox(nonce: gcmNonce, ciphertext: body, tag: tag)
        return try! CryptoKit.AES.GCM.open(box, using: symKey, authenticating: associatedData)
    }

    static func sealChacha20Poly1305(_ key: Data, _ nonce: Data, _ plaintext: Data, _ associatedData: Data) -> Data {
        let symKey = CryptoKit.SymmetricKey(data: key)
        let ccNonce = try! CryptoKit.ChaChaPoly.Nonce(data: nonce)
        let sealed = try! CryptoKit.ChaChaPoly.seal(plaintext, using: symKey, nonce: ccNonce, authenticating: associatedData)
        return sealed.ciphertext + sealed.tag
    }

    static func openChacha20Poly1305(_ key: Data, _ nonce: Data, _ ciphertext: Data, _ associatedData: Data) -> Data {
        let symKey = CryptoKit.SymmetricKey(data: key)
        let ccNonce = try! CryptoKit.ChaChaPoly.Nonce(data: nonce)
        let body = ciphertext.prefix(ciphertext.count - 16)
        let tag = ciphertext.suffix(16)
        let box = try! CryptoKit.ChaChaPoly.SealedBox(nonce: ccNonce, ciphertext: body, tag: tag)
        return try! CryptoKit.ChaChaPoly.open(box, using: symKey, authenticating: associatedData)
    }

    static func encryptAesCbc(_ key: Data, _ initializationVector: Data, _ plaintext: Data, _ usePadding: Bool) -> Data {
        let options: CommonCrypto.CCOptions = usePadding ? CommonCrypto.CCOptions(CommonCrypto.kCCOptionPKCS7Padding) : 0
        var out = Data(count: plaintext.count + CommonCrypto.kCCBlockSizeAES128)
        var moved: Int = 0
        let status = out.withUnsafeMutableBytes { outPtr in
            plaintext.withUnsafeBytes { plainPtr in
                initializationVector.withUnsafeBytes { ivPtr in
                    key.withUnsafeBytes { keyPtr in
                        CommonCrypto.CCCrypt(
                            CommonCrypto.CCOperation(CommonCrypto.kCCEncrypt),
                            CommonCrypto.CCAlgorithm(CommonCrypto.kCCAlgorithmAES),
                            options,
                            keyPtr.baseAddress, key.count,
                            ivPtr.baseAddress,
                            plainPtr.baseAddress, plaintext.count,
                            outPtr.baseAddress, outPtr.count,
                            &moved
                        )
                    }
                }
            }
        }
        precondition(status == CommonCrypto.kCCSuccess, "AES-CBC encrypt failed")
        out.count = moved
        return out
    }

    static func decryptAesCbc(_ key: Data, _ initializationVector: Data, _ ciphertext: Data, _ usePadding: Bool) -> Data {
        let options: CommonCrypto.CCOptions = usePadding ? CommonCrypto.CCOptions(CommonCrypto.kCCOptionPKCS7Padding) : 0
        var out = Data(count: ciphertext.count + CommonCrypto.kCCBlockSizeAES128)
        var moved: Int = 0
        let status = out.withUnsafeMutableBytes { outPtr in
            ciphertext.withUnsafeBytes { cipherPtr in
                initializationVector.withUnsafeBytes { ivPtr in
                    key.withUnsafeBytes { keyPtr in
                        CommonCrypto.CCCrypt(
                            CommonCrypto.CCOperation(CommonCrypto.kCCDecrypt),
                            CommonCrypto.CCAlgorithm(CommonCrypto.kCCAlgorithmAES),
                            options,
                            keyPtr.baseAddress, key.count,
                            ivPtr.baseAddress,
                            cipherPtr.baseAddress, ciphertext.count,
                            outPtr.baseAddress, outPtr.count,
                            &moved
                        )
                    }
                }
            }
        }
        precondition(status == CommonCrypto.kCCSuccess, "invalid PKCS#7 padding")
        out.count = moved
        return out
    }

    static func transformAesCtr(_ key: Data, _ initializationVector: Data, _ input: Data) -> Data {
        var cryptor: CommonCrypto.CCCryptorRef?
        let createStatus = key.withUnsafeBytes { keyPtr in
            initializationVector.withUnsafeBytes { ivPtr in
                CommonCrypto.CCCryptorCreateWithMode(
                    CommonCrypto.CCOperation(CommonCrypto.kCCEncrypt),
                    CommonCrypto.CCMode(CommonCrypto.kCCModeCTR),
                    CommonCrypto.CCAlgorithm(CommonCrypto.kCCAlgorithmAES),
                    CommonCrypto.CCPadding(CommonCrypto.ccNoPadding),
                    ivPtr.baseAddress,
                    keyPtr.baseAddress, key.count,
                    nil, 0, 0,
                    CommonCrypto.CCModeOptions(CommonCrypto.kCCModeOptionCTR_BE),
                    &cryptor
                )
            }
        }
        precondition(createStatus == CommonCrypto.kCCSuccess && cryptor != nil, "AES-256-CTR init failed")
        defer { CommonCrypto.CCCryptorRelease(cryptor) }
        var out = Data(count: input.count)
        var moved: Int = 0
        let updateStatus = out.withUnsafeMutableBytes { outPtr in
            input.withUnsafeBytes { inPtr in
                CommonCrypto.CCCryptorUpdate(cryptor, inPtr.baseAddress, input.count, outPtr.baseAddress, outPtr.count, &moved)
            }
        }
        precondition(updateStatus == CommonCrypto.kCCSuccess, "AES-256-CTR update failed")
        out.count = moved
        return out
    }

    static func digestByName(_ algorithmName: String, _ input: Data) -> Data {
        switch algorithmName {
        case "sha256": return Data(CryptoKit.SHA256.hash(data: input))
        case "sha384": return Data(CryptoKit.SHA384.hash(data: input))
        case "sha512": return Data(CryptoKit.SHA512.hash(data: input))
        case "sha1": return Data(CryptoKit.Insecure.SHA1.hash(data: input))
        case "md5": return Data(CryptoKit.Insecure.MD5.hash(data: input))
        default: fatalError("unsupported digest algorithm on Swift CryptoKit: \(algorithmName)")
        }
    }

    static func hmacByName(_ algorithmName: String, _ key: Data, _ data: Data) -> Data {
        let symKey = CryptoKit.SymmetricKey(data: key)
        switch algorithmName {
        case "sha256": return Data(CryptoKit.HMAC<CryptoKit.SHA256>.authenticationCode(for: data, using: symKey))
        case "sha384": return Data(CryptoKit.HMAC<CryptoKit.SHA384>.authenticationCode(for: data, using: symKey))
        case "sha512": return Data(CryptoKit.HMAC<CryptoKit.SHA512>.authenticationCode(for: data, using: symKey))
        default: fatalError("unsupported HMAC algorithm on Swift CryptoKit: \(algorithmName)")
        }
    }

    static func hkdfByName(
        _ algorithmName: String,
        _ secret: Data,
        _ salt: Data,
        _ context: Data,
        _ length: Int
    ) -> Data {
        let ikm = CryptoKit.SymmetricKey(data: secret)
        switch algorithmName {
        case "sha256":
            let key = CryptoKit.HKDF<CryptoKit.SHA256>.deriveKey(inputKeyMaterial: ikm, salt: salt, info: context, outputByteCount: length)
            return key.withUnsafeBytes { Data($0) }
        case "sha384":
            let key = CryptoKit.HKDF<CryptoKit.SHA384>.deriveKey(inputKeyMaterial: ikm, salt: salt, info: context, outputByteCount: length)
            return key.withUnsafeBytes { Data($0) }
        case "sha512":
            let key = CryptoKit.HKDF<CryptoKit.SHA512>.deriveKey(inputKeyMaterial: ikm, salt: salt, info: context, outputByteCount: length)
            return key.withUnsafeBytes { Data($0) }
        default:
            fatalError("unsupported HKDF algorithm: \(algorithmName)")
        }
    }

    static func pbkdf2ByName(
        _ algorithmName: String,
        _ password: Data,
        _ salt: Data,
        _ iterations: Int,
        _ length: Int
    ) -> Data {
        let prf: CommonCrypto.CCPseudoRandomAlgorithm
        switch algorithmName {
        case "sha256": prf = CommonCrypto.CCPseudoRandomAlgorithm(CommonCrypto.kCCPRFHmacAlgSHA256)
        case "sha512": prf = CommonCrypto.CCPseudoRandomAlgorithm(CommonCrypto.kCCPRFHmacAlgSHA512)
        default: fatalError("unsupported PBKDF2 algorithm: \(algorithmName)")
        }
        var out = Data(count: length)
        let status = out.withUnsafeMutableBytes { outPtr in
            salt.withUnsafeBytes { saltPtr in
                password.withUnsafeBytes { passPtr in
                    CommonCrypto.CCKeyDerivationPBKDF(
                        CommonCrypto.CCPBKDFAlgorithm(CommonCrypto.kCCPBKDF2),
                        passPtr.bindMemory(to: Int8.self).baseAddress, password.count,
                        saltPtr.bindMemory(to: UInt8.self).baseAddress, salt.count,
                        prf,
                        UInt32(iterations),
                        outPtr.bindMemory(to: UInt8.self).baseAddress, length
                    )
                }
            }
        }
        precondition(status == CommonCrypto.kCCSuccess, "PBKDF2 derivation failed")
        return out
    }

    static func scryptDerive(
        _ password: Data,
        _ salt: Data,
        _ cost: Int,
        _ blockSize: Int,
        _ parallelism: Int,
        _ length: Int
    ) -> Data {
        let _ = (password, salt, cost, blockSize, parallelism, length)
        fatalError("scrypt is not provided by Apple CryptoKit/CommonCrypto; use PBKDF2 or link libscrypt")
    }

    static func zeroizeBytes(_ buffer: Data) {
        var target = buffer
        if !target.isEmpty {
            target.resetBytes(in: 0..<target.count)
        }
    }

    static func deriveEd25519PublicKey(_ seed: Data) -> Data {
        let key = try! CryptoKit.Curve25519.Signing.PrivateKey(rawRepresentation: seed)
        return key.publicKey.rawRepresentation
    }

    static func deriveX25519PublicKey(_ privateKey: Data) -> Data {
        let key = try! CryptoKit.Curve25519.KeyAgreement.PrivateKey(rawRepresentation: privateKey)
        return key.publicKey.rawRepresentation
    }

    static func ecdhGeneratePrivatePem(_ curveName: String) -> String {
        if curveName == "p384" {
            return CryptoKit.P384.KeyAgreement.PrivateKey().pemRepresentation
        }
        return CryptoKit.P256.KeyAgreement.PrivateKey().pemRepresentation
    }

    static func ecdhDerivePublicPem(_ privateKeyPem: String) -> String {
        if let key = try? CryptoKit.P256.KeyAgreement.PrivateKey(pemRepresentation: privateKeyPem) {
            return key.publicKey.pemRepresentation
        }
        if let key = try? CryptoKit.P384.KeyAgreement.PrivateKey(pemRepresentation: privateKeyPem) {
            return key.publicKey.pemRepresentation
        }
        fatalError("invalid ECDH private key PEM")
    }

    static func ecdhComputeSharedSecret(_ privateKeyPem: String, _ peerPublicKeyPem: String) -> Data {
        if let priv = try? CryptoKit.P256.KeyAgreement.PrivateKey(pemRepresentation: privateKeyPem),
           let pub = try? CryptoKit.P256.KeyAgreement.PublicKey(pemRepresentation: peerPublicKeyPem) {
            let secret = try! priv.sharedSecretFromKeyAgreement(with: pub)
            return secret.withUnsafeBytes { Data($0) }
        }
        if let priv = try? CryptoKit.P384.KeyAgreement.PrivateKey(pemRepresentation: privateKeyPem),
           let pub = try? CryptoKit.P384.KeyAgreement.PublicKey(pemRepresentation: peerPublicKeyPem) {
            let secret = try! priv.sharedSecretFromKeyAgreement(with: pub)
            return secret.withUnsafeBytes { Data($0) }
        }
        fatalError("ECDH key agreement failed or mismatched curves")
    }
}
