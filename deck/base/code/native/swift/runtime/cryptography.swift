import Foundation
#if canImport(Darwin)
import Darwin
#elseif canImport(Glibc)
import Glibc
#endif
#if canImport(CryptoKit)
import CryptoKit
#elseif canImport(Crypto)
import Crypto
#endif
#if canImport(CommonCrypto)
import CommonCrypto
#endif
#if canImport(Security)
import Security
#endif

// Extended cryptographic primitives over CryptoKit, CommonCrypto, and Security (zero traps).
enum cryptography {
    struct BytesOutcome {
        let failed: Bool; let message: String; let value: Data
        static func ok(_ value: Data) -> BytesOutcome { BytesOutcome(failed: false, message: "", value: value) }
        static func err(_ message: String) -> BytesOutcome { BytesOutcome(failed: true, message: message, value: Data()) }
    }
    struct TextOutcome {
        let failed: Bool; let message: String; let value: String
        static func ok(_ value: String) -> TextOutcome { TextOutcome(failed: false, message: "", value: value) }
        static func err(_ message: String) -> TextOutcome { TextOutcome(failed: true, message: message, value: "") }
    }
    struct TextListOutcome {
        let failed: Bool; let message: String; let value: [String]
        static func ok(_ value: [String]) -> TextListOutcome { TextListOutcome(failed: false, message: "", value: value) }
        static func err(_ message: String) -> TextListOutcome { TextListOutcome(failed: true, message: message, value: []) }
    }

    static func isError(_ outcome: BytesOutcome) -> Bool { return outcome.failed }
    static func errorMessage(_ outcome: BytesOutcome) -> String { return outcome.message }
    static func unwrapBytes(_ outcome: BytesOutcome) -> Data { return outcome.value }

    static func isTextError(_ outcome: TextOutcome) -> Bool { return outcome.failed }
    static func textErrorMessage(_ outcome: TextOutcome) -> String { return outcome.message }
    static func unwrapText(_ outcome: TextOutcome) -> String { return outcome.value }

    static func isListError(_ outcome: TextListOutcome) -> Bool { return outcome.failed }
    static func listErrorMessage(_ outcome: TextListOutcome) -> String { return outcome.message }
    static func unwrapTextList(_ outcome: TextListOutcome) -> [String] { return outcome.value }

    static func sealAesGcm(
        _ key: Data,
        _ nonce: Data,
        _ plaintext: Data,
        _ associatedData: Data
    ) -> BytesOutcome {
        guard key.count == 16 || key.count == 32 else {
            return .err("AES-GCM key must be 16 or 32 bytes")
        }
        guard nonce.count == 12 else {
            return .err("AES-GCM nonce must be 12 bytes")
        }
        #if canImport(CryptoKit) || canImport(Crypto)
        do {
            let symKey = SymmetricKey(data: key)
            let gcmNonce = try AES.GCM.Nonce(data: nonce)
            let sealed = try AES.GCM.seal(plaintext, using: symKey, nonce: gcmNonce, authenticating: associatedData)
            return .ok(sealed.ciphertext + sealed.tag)
        } catch {
            return .err("AES-GCM encrypt failed: \(error)")
        }
        #else
        return .err("AES-GCM requires CryptoKit or swift-crypto")
        #endif
    }

    static func openAesGcm(
        _ key: Data,
        _ nonce: Data,
        _ ciphertext: Data,
        _ associatedData: Data
    ) -> BytesOutcome {
        guard key.count == 16 || key.count == 32 else {
            return .err("AES-GCM key must be 16 or 32 bytes")
        }
        guard nonce.count == 12 else {
            return .err("AES-GCM nonce must be 12 bytes")
        }
        guard ciphertext.count >= 16 else {
            return .err("AES-GCM ciphertext too short")
        }
        #if canImport(CryptoKit) || canImport(Crypto)
        do {
            let symKey = SymmetricKey(data: key)
            let gcmNonce = try AES.GCM.Nonce(data: nonce)
            let body = ciphertext.prefix(ciphertext.count - 16)
            let tag = ciphertext.suffix(16)
            let box = try AES.GCM.SealedBox(nonce: gcmNonce, ciphertext: body, tag: tag)
            let plain = try AES.GCM.open(box, using: symKey, authenticating: associatedData)
            return .ok(plain)
        } catch {
            return .err("AES-GCM authentication failed: \(error)")
        }
        #else
        return .err("AES-GCM requires CryptoKit or swift-crypto")
        #endif
    }

    static func sealChacha20Poly1305(
        _ key: Data,
        _ nonce: Data,
        _ plaintext: Data,
        _ associatedData: Data
    ) -> BytesOutcome {
        guard key.count == 32 else {
            return .err("ChaCha20-Poly1305 key must be 32 bytes")
        }
        guard nonce.count == 12 else {
            return .err("ChaCha20-Poly1305 nonce must be 12 bytes")
        }
        #if canImport(CryptoKit) || canImport(Crypto)
        do {
            let symKey = SymmetricKey(data: key)
            let ccNonce = try ChaChaPoly.Nonce(data: nonce)
            let sealed = try ChaChaPoly.seal(plaintext, using: symKey, nonce: ccNonce, authenticating: associatedData)
            return .ok(sealed.ciphertext + sealed.tag)
        } catch {
            return .err("ChaCha20-Poly1305 encrypt failed: \(error)")
        }
        #else
        return .err("ChaCha20-Poly1305 requires CryptoKit or swift-crypto")
        #endif
    }

    static func openChacha20Poly1305(
        _ key: Data,
        _ nonce: Data,
        _ ciphertext: Data,
        _ associatedData: Data
    ) -> BytesOutcome {
        guard key.count == 32 else {
            return .err("ChaCha20-Poly1305 key must be 32 bytes")
        }
        guard nonce.count == 12 else {
            return .err("ChaCha20-Poly1305 nonce must be 12 bytes")
        }
        guard ciphertext.count >= 16 else {
            return .err("ChaCha20-Poly1305 ciphertext too short")
        }
        #if canImport(CryptoKit) || canImport(Crypto)
        do {
            let symKey = SymmetricKey(data: key)
            let ccNonce = try ChaChaPoly.Nonce(data: nonce)
            let body = ciphertext.prefix(ciphertext.count - 16)
            let tag = ciphertext.suffix(16)
            let box = try ChaChaPoly.SealedBox(nonce: ccNonce, ciphertext: body, tag: tag)
            let plain = try ChaChaPoly.open(box, using: symKey, authenticating: associatedData)
            return .ok(plain)
        } catch {
            return .err("ChaCha20-Poly1305 authentication failed: \(error)")
        }
        #else
        return .err("ChaCha20-Poly1305 requires CryptoKit or swift-crypto")
        #endif
    }

    static func encryptAesCbc(
        _ key: Data,
        _ initializationVector: Data,
        _ plaintext: Data,
        _ usePadding: Bool
    ) -> BytesOutcome {
        guard key.count == 16 || key.count == 32 else {
            return .err("AES-CBC key must be 16 or 32 bytes")
        }
        guard initializationVector.count == 16 else {
            return .err("AES-CBC IV must be 16 bytes")
        }
        if !usePadding && plaintext.count % 16 != 0 {
            return .err("AES-CBC without padding requires block-aligned plaintext")
        }
        #if canImport(CommonCrypto)
        let options: CommonCrypto.CCOptions = usePadding
            ? CommonCrypto.CCOptions(CommonCrypto.kCCOptionPKCS7Padding)
            : 0
        var out = Data(count: plaintext.count + CommonCrypto.kCCBlockSizeAES128)
        var moved: Int = 0
        var emptyByte: UInt8 = 0
        let status = out.withUnsafeMutableBytes { outPtr in
            plaintext.withUnsafeBytes { plainPtr in
                initializationVector.withUnsafeBytes { ivPtr in
                    key.withUnsafeBytes { keyPtr in
                        let inBase = plainPtr.baseAddress ?? withUnsafePointer(to: &emptyByte) { UnsafeRawPointer($0) }
                        return CommonCrypto.CCCrypt(
                            CommonCrypto.CCOperation(CommonCrypto.kCCEncrypt),
                            CommonCrypto.CCAlgorithm(CommonCrypto.kCCAlgorithmAES),
                            options,
                            keyPtr.baseAddress, key.count,
                            ivPtr.baseAddress,
                            inBase, plaintext.count,
                            outPtr.baseAddress, outPtr.count,
                            &moved
                        )
                    }
                }
            }
        }
        if status != CommonCrypto.kCCSuccess {
            return .err("AES-CBC encrypt failed (status \(status))")
        }
        out.count = moved
        return .ok(out)
        #else
        return .err("AES-CBC requires CommonCrypto on Darwin platforms")
        #endif
    }

    static func decryptAesCbc(
        _ key: Data,
        _ initializationVector: Data,
        _ ciphertext: Data,
        _ usePadding: Bool
    ) -> BytesOutcome {
        guard key.count == 16 || key.count == 32 else {
            return .err("AES-CBC key must be 16 or 32 bytes")
        }
        guard initializationVector.count == 16 else {
            return .err("AES-CBC IV must be 16 bytes")
        }
        if ciphertext.count % 16 != 0 || (usePadding && ciphertext.isEmpty) {
            return .err("invalid AES-CBC ciphertext length")
        }
        #if canImport(CommonCrypto)
        let options: CommonCrypto.CCOptions = usePadding
            ? CommonCrypto.CCOptions(CommonCrypto.kCCOptionPKCS7Padding)
            : 0
        var out = Data(count: ciphertext.count + CommonCrypto.kCCBlockSizeAES128)
        var moved: Int = 0
        var emptyByte: UInt8 = 0
        let status = out.withUnsafeMutableBytes { outPtr in
            ciphertext.withUnsafeBytes { cipherPtr in
                initializationVector.withUnsafeBytes { ivPtr in
                    key.withUnsafeBytes { keyPtr in
                        let inBase = cipherPtr.baseAddress ?? withUnsafePointer(to: &emptyByte) { UnsafeRawPointer($0) }
                        return CommonCrypto.CCCrypt(
                            CommonCrypto.CCOperation(CommonCrypto.kCCDecrypt),
                            CommonCrypto.CCAlgorithm(CommonCrypto.kCCAlgorithmAES),
                            options,
                            keyPtr.baseAddress, key.count,
                            ivPtr.baseAddress,
                            inBase, ciphertext.count,
                            outPtr.baseAddress, outPtr.count,
                            &moved
                        )
                    }
                }
            }
        }
        if status != CommonCrypto.kCCSuccess {
            return .err("AES-CBC decrypt failed (invalid PKCS#7 padding or status \(status))")
        }
        out.count = moved
        return .ok(out)
        #else
        return .err("AES-CBC requires CommonCrypto on Darwin platforms")
        #endif
    }

    static func transformAesCtr(
        _ key: Data,
        _ initializationVector: Data,
        _ input: Data
    ) -> BytesOutcome {
        guard key.count == 32 else {
            return .err("AES-256-CTR key must be 32 bytes")
        }
        guard initializationVector.count == 16 else {
            return .err("AES-256-CTR IV must be 16 bytes")
        }
        if input.isEmpty {
            return .ok(Data())
        }
        #if canImport(CommonCrypto)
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
        guard createStatus == CommonCrypto.kCCSuccess, let activeCryptor = cryptor else {
            return .err("AES-256-CTR init failed (status \(createStatus))")
        }
        defer { CommonCrypto.CCCryptorRelease(activeCryptor) }
        var out = Data(count: input.count)
        var moved: Int = 0
        let updateStatus = out.withUnsafeMutableBytes { outPtr in
            input.withUnsafeBytes { inPtr in
                CommonCrypto.CCCryptorUpdate(
                    activeCryptor,
                    inPtr.baseAddress,
                    input.count,
                    outPtr.baseAddress,
                    outPtr.count,
                    &moved
                )
            }
        }
        if updateStatus != CommonCrypto.kCCSuccess {
            return .err("AES-256-CTR update failed (status \(updateStatus))")
        }
        out.count = moved
        return .ok(out)
        #else
        return .err("AES-256-CTR requires CommonCrypto on Darwin platforms")
        #endif
    }

    static func digestByName(_ algorithmName: String, _ input: Data) -> BytesOutcome {
        #if canImport(CryptoKit) || canImport(Crypto)
        switch algorithmName {
        case "sha256": return .ok(Data(SHA256.hash(data: input)))
        case "sha384": return .ok(Data(SHA384.hash(data: input)))
        case "sha512": return .ok(Data(SHA512.hash(data: input)))
        case "sha1": return .ok(Data(Insecure.SHA1.hash(data: input)))
        case "md5": return .ok(Data(Insecure.MD5.hash(data: input)))
        default: return .err("unsupported digest algorithm on Swift CryptoKit: \(algorithmName)")
        }
        #else
        return .err("digest requires CryptoKit or swift-crypto")
        #endif
    }

    static func hmacByName(_ algorithmName: String, _ key: Data, _ data: Data) -> BytesOutcome {
        #if canImport(CryptoKit) || canImport(Crypto)
        let symKey = SymmetricKey(data: key)
        switch algorithmName {
        case "sha256": return .ok(Data(HMAC<SHA256>.authenticationCode(for: data, using: symKey)))
        case "sha384": return .ok(Data(HMAC<SHA384>.authenticationCode(for: data, using: symKey)))
        case "sha512": return .ok(Data(HMAC<SHA512>.authenticationCode(for: data, using: symKey)))
        default: return .err("unsupported HMAC algorithm on Swift CryptoKit: \(algorithmName)")
        }
        #else
        return .err("HMAC requires CryptoKit or swift-crypto")
        #endif
    }

    static func hkdfByName(
        _ algorithmName: String,
        _ secret: Data,
        _ salt: Data,
        _ context: Data,
        _ length: Int
    ) -> BytesOutcome {
        if length < 0 {
            return .err("HKDF output length must be non-negative")
        }
        if length == 0 {
            return .ok(Data())
        }
        #if canImport(CryptoKit) || canImport(Crypto)
        let ikm = SymmetricKey(data: secret)
        switch algorithmName {
        case "sha256":
            if length > 255 * 32 {
                return .err("HKDF-SHA256 output length exceeds RFC 5869 maximum")
            }
            let key = HKDF<SHA256>.deriveKey(inputKeyMaterial: ikm, salt: salt, info: context, outputByteCount: length)
            return .ok(key.withUnsafeBytes { Data($0) })
        case "sha384":
            if length > 255 * 48 {
                return .err("HKDF-SHA384 output length exceeds RFC 5869 maximum")
            }
            let key = HKDF<SHA384>.deriveKey(inputKeyMaterial: ikm, salt: salt, info: context, outputByteCount: length)
            return .ok(key.withUnsafeBytes { Data($0) })
        case "sha512":
            if length > 255 * 64 {
                return .err("HKDF-SHA512 output length exceeds RFC 5869 maximum")
            }
            let key = HKDF<SHA512>.deriveKey(inputKeyMaterial: ikm, salt: salt, info: context, outputByteCount: length)
            return .ok(key.withUnsafeBytes { Data($0) })
        default:
            return .err("unsupported HKDF algorithm: \(algorithmName)")
        }
        #else
        return .err("HKDF requires CryptoKit or swift-crypto")
        #endif
    }

    static func pbkdf2ByName(
        _ algorithmName: String,
        _ password: Data,
        _ salt: Data,
        _ iterations: Int,
        _ length: Int
    ) -> BytesOutcome {
        if iterations < 1 || iterations > Int(UInt32.max) {
            return .err("PBKDF2 iterations must be between 1 and 2^32 - 1")
        }
        if length < 0 {
            return .err("PBKDF2 output length must be non-negative")
        }
        if length == 0 {
            return .ok(Data())
        }
        #if canImport(CommonCrypto)
        let prf: CommonCrypto.CCPseudoRandomAlgorithm
        switch algorithmName {
        case "sha256": prf = CommonCrypto.CCPseudoRandomAlgorithm(CommonCrypto.kCCPRFHmacAlgSHA256)
        case "sha512": prf = CommonCrypto.CCPseudoRandomAlgorithm(CommonCrypto.kCCPRFHmacAlgSHA512)
        default: return .err("unsupported PBKDF2 algorithm: \(algorithmName)")
        }
        var out = Data(count: length)
        var emptyPass: Int8 = 0
        var emptySalt: UInt8 = 0
        let status = out.withUnsafeMutableBytes { outPtr in
            salt.withUnsafeBytes { saltPtr in
                password.withUnsafeBytes { passPtr in
                    let passBase = passPtr.bindMemory(to: Int8.self).baseAddress ?? withUnsafePointer(to: &emptyPass) { $0 }
                    let saltBase = saltPtr.bindMemory(to: UInt8.self).baseAddress ?? withUnsafePointer(to: &emptySalt) { $0 }
                    return CommonCrypto.CCKeyDerivationPBKDF(
                        CommonCrypto.CCPBKDFAlgorithm(CommonCrypto.kCCPBKDF2),
                        passBase, password.count,
                        saltBase, salt.count,
                        prf,
                        UInt32(iterations),
                        outPtr.bindMemory(to: UInt8.self).baseAddress, length
                    )
                }
            }
        }
        if status != CommonCrypto.kCCSuccess {
            return .err("PBKDF2 derivation failed (status \(status))")
        }
        return .ok(out)
        #else
        return .err("PBKDF2 requires CommonCrypto on Darwin platforms")
        #endif
    }

    static func scryptDerive(
        _ password: Data,
        _ salt: Data,
        _ cost: Int,
        _ blockSize: Int,
        _ parallelism: Int,
        _ length: Int
    ) -> BytesOutcome {
        let _ = (password, salt, cost, blockSize, parallelism, length)
        return .err("scrypt is not provided by Apple CryptoKit/CommonCrypto; use PBKDF2 or link libscrypt")
    }

    static func zeroizeBytesInPlace(_ buffer: inout Data) {
        let count = buffer.count
        guard count > 0 else { return }
        buffer.withUnsafeMutableBytes { raw in
            guard let base = raw.baseAddress else { return }
            #if canImport(Darwin)
            _ = memset_s(base, count, 0, count)
            #elseif canImport(Glibc)
            explicit_bzero(base, count)
            #else
            base.initializeMemory(as: UInt8.self, repeating: 0, count: count)
            #endif
        }
    }

    static func zeroizeBytes(_ buffer: Data) -> Data {
        var target = buffer
        zeroizeBytesInPlace(&target)
        return target
    }

    static func deriveEd25519PublicKey(_ seed: Data) -> BytesOutcome {
        guard seed.count == 32 else {
            return .err("Ed25519 seed must be 32 bytes")
        }
        #if canImport(CryptoKit) || canImport(Crypto)
        do {
            let key = try Curve25519.Signing.PrivateKey(rawRepresentation: seed)
            return .ok(key.publicKey.rawRepresentation)
        } catch {
            return .err("Ed25519 key derivation failed: \(error)")
        }
        #else
        return .err("Ed25519 requires CryptoKit or swift-crypto")
        #endif
    }

    static func deriveX25519PublicKey(_ privateKey: Data) -> BytesOutcome {
        guard privateKey.count == 32 else {
            return .err("X25519 private key must be 32 bytes")
        }
        #if canImport(CryptoKit) || canImport(Crypto)
        do {
            let key = try Curve25519.KeyAgreement.PrivateKey(rawRepresentation: privateKey)
            return .ok(key.publicKey.rawRepresentation)
        } catch {
            return .err("X25519 key derivation failed: \(error)")
        }
        #else
        return .err("X25519 requires CryptoKit or swift-crypto")
        #endif
    }

    static func ecdhGeneratePrivatePem(_ curveName: String) -> TextOutcome {
        #if canImport(CryptoKit) || canImport(Crypto)
        switch curveName {
        case "p256": return .ok(P256.KeyAgreement.PrivateKey().pemRepresentation)
        case "p384": return .ok(P384.KeyAgreement.PrivateKey().pemRepresentation)
        default: return .err("unsupported ECDH curve on Swift CryptoKit: \(curveName)")
        }
        #else
        return .err("ECDH requires CryptoKit or swift-crypto")
        #endif
    }

    static func ecdhGenerateKeypairPems(_ curveName: String) -> TextListOutcome {
        #if canImport(CryptoKit) || canImport(Crypto)
        switch curveName {
        case "p256":
            let key = P256.KeyAgreement.PrivateKey()
            return .ok([key.pemRepresentation, key.publicKey.pemRepresentation])
        case "p384":
            let key = P384.KeyAgreement.PrivateKey()
            return .ok([key.pemRepresentation, key.publicKey.pemRepresentation])
        default:
            return .err("unsupported ECDH curve on Swift CryptoKit: \(curveName)")
        }
        #else
        return .err("ECDH requires CryptoKit or swift-crypto")
        #endif
    }

    static func ecdhDerivePublicPem(_ privateKeyPem: String) -> TextOutcome {
        #if canImport(CryptoKit) || canImport(Crypto)
        if let key = try? P256.KeyAgreement.PrivateKey(pemRepresentation: privateKeyPem) {
            return .ok(key.publicKey.pemRepresentation)
        }
        if let key = try? P384.KeyAgreement.PrivateKey(pemRepresentation: privateKeyPem) {
            return .ok(key.publicKey.pemRepresentation)
        }
        return .err("invalid ECDH private key PEM")
        #else
        return .err("ECDH requires CryptoKit or swift-crypto")
        #endif
    }

    static func ecdhComputeSharedSecret(_ privateKeyPem: String, _ peerPublicKeyPem: String) -> BytesOutcome {
        #if canImport(CryptoKit) || canImport(Crypto)
        if let priv = try? P256.KeyAgreement.PrivateKey(pemRepresentation: privateKeyPem),
           let pub = try? P256.KeyAgreement.PublicKey(pemRepresentation: peerPublicKeyPem) {
            do {
                let secret = try priv.sharedSecretFromKeyAgreement(with: pub)
                return .ok(secret.withUnsafeBytes { Data($0) })
            } catch {
                return .err("P-256 ECDH key agreement failed: \(error)")
            }
        }
        if let priv = try? P384.KeyAgreement.PrivateKey(pemRepresentation: privateKeyPem),
           let pub = try? P384.KeyAgreement.PublicKey(pemRepresentation: peerPublicKeyPem) {
            do {
                let secret = try priv.sharedSecretFromKeyAgreement(with: pub)
                return .ok(secret.withUnsafeBytes { Data($0) })
            } catch {
                return .err("P-384 ECDH key agreement failed: \(error)")
            }
        }
        return .err("ECDH key agreement failed or mismatched curves")
        #else
        return .err("ECDH requires CryptoKit or swift-crypto")
        #endif
    }

    static func ecdsaGeneratePrivatePem(_ curveName: String) -> TextOutcome {
        #if canImport(CryptoKit) || canImport(Crypto)
        switch curveName {
        case "p256": return .ok(P256.Signing.PrivateKey().pemRepresentation)
        case "p384": return .ok(P384.Signing.PrivateKey().pemRepresentation)
        case "p521": return .ok(P521.Signing.PrivateKey().pemRepresentation)
        default: return .err("unsupported ECDSA curve on Swift CryptoKit: \(curveName)")
        }
        #else
        return .err("ECDSA requires CryptoKit or swift-crypto")
        #endif
    }

    static func ecdsaGenerateKeypairPems(_ curveName: String) -> TextListOutcome {
        #if canImport(CryptoKit) || canImport(Crypto)
        switch curveName {
        case "p256":
            let key = P256.Signing.PrivateKey()
            return .ok([key.pemRepresentation, key.publicKey.pemRepresentation])
        case "p384":
            let key = P384.Signing.PrivateKey()
            return .ok([key.pemRepresentation, key.publicKey.pemRepresentation])
        case "p521":
            let key = P521.Signing.PrivateKey()
            return .ok([key.pemRepresentation, key.publicKey.pemRepresentation])
        default:
            return .err("unsupported ECDSA curve on Swift CryptoKit: \(curveName)")
        }
        #else
        return .err("ECDSA requires CryptoKit or swift-crypto")
        #endif
    }

    static func ecdsaDerivePublicPem(_ privateKeyPem: String) -> TextOutcome {
        #if canImport(CryptoKit) || canImport(Crypto)
        if let key = try? P256.Signing.PrivateKey(pemRepresentation: privateKeyPem) {
            return .ok(key.publicKey.pemRepresentation)
        }
        if let key = try? P384.Signing.PrivateKey(pemRepresentation: privateKeyPem) {
            return .ok(key.publicKey.pemRepresentation)
        }
        if let key = try? P521.Signing.PrivateKey(pemRepresentation: privateKeyPem) {
            return .ok(key.publicKey.pemRepresentation)
        }
        return .err("invalid ECDSA private key PEM")
        #else
        return .err("ECDSA requires CryptoKit or swift-crypto")
        #endif
    }

    static func ecdsaSignBytes(_ curveName: String, _ privateKeyPem: String, _ message: Data) -> BytesOutcome {
        #if canImport(CryptoKit) || canImport(Crypto)
        do {
            switch curveName {
            case "p256":
                let key = try P256.Signing.PrivateKey(pemRepresentation: privateKeyPem)
                return .ok(try key.signature(for: message).derRepresentation)
            case "p384":
                let key = try P384.Signing.PrivateKey(pemRepresentation: privateKeyPem)
                return .ok(try key.signature(for: message).derRepresentation)
            case "p521":
                let key = try P521.Signing.PrivateKey(pemRepresentation: privateKeyPem)
                return .ok(try key.signature(for: message).derRepresentation)
            default:
                return .err("unsupported ECDSA curve on Swift CryptoKit: \(curveName)")
            }
        } catch {
            return .err("ECDSA signing failed: \(error)")
        }
        #else
        return .err("ECDSA requires CryptoKit or swift-crypto")
        #endif
    }

    static func ecdsaVerifyBytes(
        _ curveName: String,
        _ publicKeyPem: String,
        _ message: Data,
        _ signature: Data
    ) -> Bool {
        #if canImport(CryptoKit) || canImport(Crypto)
        switch curveName {
        case "p256":
            guard let key = try? P256.Signing.PublicKey(pemRepresentation: publicKeyPem),
                  let sig = try? P256.Signing.ECDSASignature(derRepresentation: signature) else {
                return false
            }
            return key.isValidSignature(sig, for: message)
        case "p384":
            guard let key = try? P384.Signing.PublicKey(pemRepresentation: publicKeyPem),
                  let sig = try? P384.Signing.ECDSASignature(derRepresentation: signature) else {
                return false
            }
            return key.isValidSignature(sig, for: message)
        case "p521":
            guard let key = try? P521.Signing.PublicKey(pemRepresentation: publicKeyPem),
                  let sig = try? P521.Signing.ECDSASignature(derRepresentation: signature) else {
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

    #if canImport(Security)
    private static func decodePemBody(_ pem: String) -> Data? {
        let body = pem
            .components(separatedBy: .newlines)
            .filter { !$0.hasPrefix("-----") && !$0.isEmpty }
            .joined()
        return Data(base64Encoded: body)
    }

    private static func loadRsaKey(_ pem: String, isPrivate: Bool) -> SecKey? {
        guard let der = decodePemBody(pem) else { return nil }
        let attrs: [String: Any] = [
            kSecAttrKeyType as String: kSecAttrKeyTypeRSA,
            kSecAttrKeyClass as String: isPrivate ? kSecAttrKeyClassPrivate : kSecAttrKeyClassPublic,
        ]
        var error: Unmanaged<CFError>?
        return SecKeyCreateWithData(der as CFData, attrs as CFDictionary, &error)
    }
    #endif

    static func rsaGeneratePrivatePem(_ modulusBits: Int) -> TextOutcome {
        guard modulusBits >= 2048 && modulusBits <= 8192 else {
            return .err("RSA modulus must be between 2048 and 8192 bits")
        }
        #if canImport(Security)
        let attrs: [String: Any] = [
            kSecAttrKeyType as String: kSecAttrKeyTypeRSA,
            kSecAttrKeySizeInBits as String: modulusBits,
        ]
        var error: Unmanaged<CFError>?
        guard let key = SecKeyCreateRandomKey(attrs as CFDictionary, &error),
              let der = SecKeyCopyExternalRepresentation(key, &error) as Data? else {
            return .err("failed to generate RSA keypair")
        }
        let b64 = der.base64EncodedString(options: [.lineLength64Characters, .endLineWithLineFeed])
        return .ok("-----BEGIN RSA PRIVATE KEY-----\n\(b64)\n-----END RSA PRIVATE KEY-----\n")
        #else
        return .err("RSA requires Apple Security framework on Darwin platforms")
        #endif
    }

    static func rsaDerivePublicPem(_ privateKeyPem: String) -> TextOutcome {
        #if canImport(Security)
        var error: Unmanaged<CFError>?
        guard let privateKey = loadRsaKey(privateKeyPem, isPrivate: true),
              let publicKey = SecKeyCopyPublicKey(privateKey),
              let pubDer = SecKeyCopyExternalRepresentation(publicKey, &error) as Data? else {
            return .err("invalid RSA private key PEM")
        }
        let b64 = pubDer.base64EncodedString(options: [.lineLength64Characters, .endLineWithLineFeed])
        return .ok("-----BEGIN RSA PUBLIC KEY-----\n\(b64)\n-----END RSA PUBLIC KEY-----\n")
        #else
        return .err("RSA requires Apple Security framework on Darwin platforms")
        #endif
    }

    static func rsaSignBytes(_ privateKeyPem: String, _ message: Data, _ paddingName: String) -> BytesOutcome {
        #if canImport(Security)
        guard let key = loadRsaKey(privateKeyPem, isPrivate: true) else {
            return .err("invalid RSA private key PEM")
        }
        let alg: SecKeyAlgorithm = paddingName == "pkcs1"
            ? .rsaSignatureMessagePKCS1v15SHA256
            : .rsaSignatureMessagePSSSHA256
        var error: Unmanaged<CFError>?
        guard let sig = SecKeyCreateSignature(key, alg, message as CFData, &error) as Data? else {
            return .err("RSA signing failed")
        }
        return .ok(sig)
        #else
        return .err("RSA requires Apple Security framework on Darwin platforms")
        #endif
    }

    static func rsaVerifyBytes(
        _ publicKeyPem: String,
        _ message: Data,
        _ signature: Data,
        _ paddingName: String
    ) -> Bool {
        #if canImport(Security)
        guard let key = loadRsaKey(publicKeyPem, isPrivate: false) else { return false }
        let alg: SecKeyAlgorithm = paddingName == "pkcs1"
            ? .rsaSignatureMessagePKCS1v15SHA256
            : .rsaSignatureMessagePSSSHA256
        var error: Unmanaged<CFError>?
        return SecKeyVerifySignature(key, alg, message as CFData, signature as CFData, &error)
        #else
        return false
        #endif
    }

    static func rsaEncryptBytes(_ publicKeyPem: String, _ plaintext: Data, _ paddingName: String) -> BytesOutcome {
        #if canImport(Security)
        guard let key = loadRsaKey(publicKeyPem, isPrivate: false) else {
            return .err("invalid RSA public key PEM")
        }
        let alg: SecKeyAlgorithm = paddingName == "pkcs1"
            ? .rsaEncryptionPKCS1
            : .rsaEncryptionOAEPSHA256
        var error: Unmanaged<CFError>?
        guard let cipher = SecKeyCreateEncryptedData(key, alg, plaintext as CFData, &error) as Data? else {
            return .err("RSA encryption failed")
        }
        return .ok(cipher)
        #else
        return .err("RSA requires Apple Security framework on Darwin platforms")
        #endif
    }

    static func rsaDecryptBytes(_ privateKeyPem: String, _ ciphertext: Data, _ paddingName: String) -> BytesOutcome {
        #if canImport(Security)
        guard let key = loadRsaKey(privateKeyPem, isPrivate: true) else {
            return .err("invalid RSA private key PEM")
        }
        let alg: SecKeyAlgorithm = paddingName == "pkcs1"
            ? .rsaEncryptionPKCS1
            : .rsaEncryptionOAEPSHA256
        var error: Unmanaged<CFError>?
        guard let plain = SecKeyCreateDecryptedData(key, alg, ciphertext as CFData, &error) as Data? else {
            return .err("RSA decryption failed")
        }
        return .ok(plain)
        #else
        return .err("RSA requires Apple Security framework on Darwin platforms")
        #endif
    }
}
