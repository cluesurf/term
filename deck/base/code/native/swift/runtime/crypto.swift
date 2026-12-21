import Foundation
import CryptoKit
#if canImport(CommonCrypto)
import CommonCrypto
#endif
#if canImport(Darwin)
import Darwin
#endif

enum crypto {
    static func sha256(_ input: Data) -> Data { return Data(SHA256.hash(data: input)) }
    static func sha512(_ input: Data) -> Data { return Data(SHA512.hash(data: input)) }
    static func md5(_ input: Data) -> Data { return Data(Insecure.MD5.hash(data: input)) }
    // SHA-256 of a text's UTF-8 bytes as 64 lowercase hex digits (a Swift String holds no lone surrogate). Held to the
    // Term reference by test/compile/digest-text-native.ts
    static func sha256Text(_ input: String) -> String {
        return sha256BytesText(Data(input.utf8))
    }
    // SHA-256 of bytes as 64 lowercase hex digits. Held to the Term reference by deck/base/test/sha256-bytes.tree
    static func sha256BytesText(_ input: Data) -> String {
        let hex: [Character] = Array("0123456789abcdef")
        var out = ""
        out.reserveCapacity(64)
        for byte in SHA256.hash(data: input) {
            out.append(hex[Int(byte >> 4)])
            out.append(hex[Int(byte & 15)])
        }
        return out
    }
    static func hmacSha256(_ key: Data, _ data: Data) -> Data {
        let mac = HMAC<SHA256>.authenticationCode(for: data, using: SymmetricKey(data: key))
        return Data(mac)
    }
    static func hmacSha512(_ key: Data, _ data: Data) -> Data {
        let mac = HMAC<SHA512>.authenticationCode(for: data, using: SymmetricKey(data: key))
        return Data(mac)
    }
    static func randomBytes(_ size: Int) -> Data {
        var generator = SystemRandomNumberGenerator()
        var bytes = [UInt8]()
        for _ in 0..<size { bytes.append(UInt8.random(in: UInt8.min...UInt8.max, using: &generator)) }
        return Data(bytes)
    }
    static func pbkdf2Sha256(_ password: Data, _ salt: Data, _ iterations: Int, _ length: Int) -> Data {
        if length <= 0 {
            return Data()
        }
        #if canImport(CommonCrypto)
        var out = Data(count: length)
        let rounds = UInt32(max(iterations, 1))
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
        precondition(status == CommonCrypto.kCCSuccess, "PBKDF2-SHA256 derivation failed")
        return out
        #else
        fatalError("PBKDF2-SHA256 requires CommonCrypto on Darwin platforms")
        #endif
    }
    static func hkdfSha256(_ key: Data, _ salt: Data, _ info: Data, _ length: Int) -> Data {
        if length <= 0 {
            return Data()
        }
        precondition(length <= 255 * 32, "hkdfSha256: length exceeds RFC 5869 maximum")
        let ikm = CryptoKit.SymmetricKey(data: key)
        let derived = CryptoKit.HKDF<CryptoKit.SHA256>.deriveKey(
            inputKeyMaterial: ikm,
            salt: salt,
            info: info,
            outputByteCount: length
        )
        return derived.withUnsafeBytes { Data($0) }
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
