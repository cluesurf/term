// minimal-shim-ok: thin CryptoKit/CommonCrypto digest/HMAC/KDF/CSPRNG wrapper with zero traps and Linux guards
import Foundation
#if canImport(CryptoKit)
import CryptoKit
#elseif canImport(Crypto)
import Crypto
#endif
#if canImport(CommonCrypto)
import CommonCrypto
#endif
#if canImport(Darwin)
import Darwin
#endif

enum crypto {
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

    static func sha256(_ input: Data) -> Data {
        #if canImport(CryptoKit) || canImport(Crypto)
        return Data(SHA256.hash(data: input))
        #else
        return Data()
        #endif
    }

    static func sha384(_ input: Data) -> Data {
        #if canImport(CryptoKit) || canImport(Crypto)
        return Data(SHA384.hash(data: input))
        #else
        return Data()
        #endif
    }

    static func sha512(_ input: Data) -> Data {
        #if canImport(CryptoKit) || canImport(Crypto)
        return Data(SHA512.hash(data: input))
        #else
        return Data()
        #endif
    }

    static func md5(_ input: Data) -> Data {
        #if canImport(CryptoKit) || canImport(Crypto)
        return Data(Insecure.MD5.hash(data: input))
        #else
        return Data()
        #endif
    }

    // SHA-256 of a text's UTF-8 bytes as 64 lowercase hex digits (a Swift String holds no lone surrogate).
    static func sha256Text(_ input: String) -> String {
        return sha256BytesText(Data(input.utf8))
    }

    // SHA-256 of bytes as 64 lowercase hex digits.
    static func sha256BytesText(_ input: Data) -> String {
        let hex: [Character] = Array("0123456789abcdef")
        var out = ""
        out.reserveCapacity(64)
        for byte in sha256(input) {
            out.append(hex[Int(byte >> 4)])
            out.append(hex[Int(byte & 15)])
        }
        return out
    }

    static func hmacSha256(_ key: Data, _ data: Data) -> Data {
        #if canImport(CryptoKit) || canImport(Crypto)
        let mac = HMAC<SHA256>.authenticationCode(for: data, using: SymmetricKey(data: key))
        return Data(mac)
        #else
        return Data()
        #endif
    }

    static func hmacSha384(_ key: Data, _ data: Data) -> Data {
        #if canImport(CryptoKit) || canImport(Crypto)
        let mac = HMAC<SHA384>.authenticationCode(for: data, using: SymmetricKey(data: key))
        return Data(mac)
        #else
        return Data()
        #endif
    }

    static func hmacSha512(_ key: Data, _ data: Data) -> Data {
        #if canImport(CryptoKit) || canImport(Crypto)
        let mac = HMAC<SHA512>.authenticationCode(for: data, using: SymmetricKey(data: key))
        return Data(mac)
        #else
        return Data()
        #endif
    }

    static func randomBytes(_ size: Int) -> Data {
        if size <= 0 {
            return Data()
        }
        var generator = SystemRandomNumberGenerator()
        var bytes = [UInt8]()
        bytes.reserveCapacity(size)
        for _ in 0..<size {
            bytes.append(UInt8.random(in: UInt8.min...UInt8.max, using: &generator))
        }
        return Data(bytes)
    }

    static func pbkdf2Sha256(
        _ password: Data,
        _ salt: Data,
        _ iterations: Int,
        _ length: Int
    ) -> BytesOutcome {
        if iterations < 1 || iterations > Int(UInt32.max) {
            return .err("PBKDF2-SHA256 iterations must be between 1 and 2^32 - 1")
        }
        if length < 0 {
            return .err("PBKDF2-SHA256 length must be non-negative")
        }
        if length == 0 {
            return .ok(Data())
        }
        #if canImport(CommonCrypto)
        var out = Data(count: length)
        let rounds = UInt32(iterations)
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
                        CommonCrypto.CCPseudoRandomAlgorithm(CommonCrypto.kCCPRFHmacAlgSHA256),
                        rounds,
                        outPtr.bindMemory(to: UInt8.self).baseAddress, length
                    )
                }
            }
        }
        if status != CommonCrypto.kCCSuccess {
            return .err("PBKDF2-SHA256 derivation failed (status \(status))")
        }
        return .ok(out)
        #else
        return .err("PBKDF2-SHA256 requires CommonCrypto on Darwin platforms")
        #endif
    }

    static func hkdfSha256(
        _ key: Data,
        _ salt: Data,
        _ info: Data,
        _ length: Int
    ) -> BytesOutcome {
        if length < 0 {
            return .err("hkdfSha256: length must be non-negative")
        }
        if length == 0 {
            return .ok(Data())
        }
        if length > 255 * 32 {
            return .err("hkdfSha256: length exceeds RFC 5869 maximum")
        }
        #if canImport(CryptoKit) || canImport(Crypto)
        let ikm = SymmetricKey(data: key)
        let derived = HKDF<SHA256>.deriveKey(
            inputKeyMaterial: ikm,
            salt: salt,
            info: info,
            outputByteCount: length
        )
        return .ok(derived.withUnsafeBytes { Data($0) })
        #else
        return .err("HKDF-SHA256 requires CryptoKit or swift-crypto")
        #endif
    }

    static func equalSecret(_ a: Data, _ b: Data) -> Bool {
        if a.count != b.count { return false }
        if a.isEmpty { return true }
        #if canImport(Darwin)
        return a.withUnsafeBytes { aPtr in
            b.withUnsafeBytes { bPtr in
                Darwin.timingsafe_bcmp(aPtr.baseAddress, bPtr.baseAddress, a.count) == 0
            }
        }
        #else
        var diff: UInt8 = 0
        for (x, y) in zip(a, b) { diff |= x ^ y }
        return diff == 0
        #endif
    }
}
