import Foundation

// Unicode scalar counting, UTF-8 byte counting, normalization, and scalar conversion over Swift.
enum unicode {
    static func runeCount(_ value: String) -> Int {
        return value.unicodeScalars.count
    }

    static func byteCount(_ value: String) -> Int {
        return value.utf8.count
    }

    static func toNfc(_ value: String) -> String {
        return value.precomposedStringWithCanonicalMapping
    }

    static func toNfd(_ value: String) -> String {
        return value.decomposedStringWithCanonicalMapping
    }

    static func toNfkc(_ value: String) -> String {
        return value.precomposedStringWithCompatibilityMapping
    }

    static func toNfkd(_ value: String) -> String {
        return value.decomposedStringWithCompatibilityMapping
    }

    static func toRunes(_ value: String) -> [Int] {
        return value.unicodeScalars.map { Int($0.value) }
    }

    static func runeToText(_ code: Int) -> String {
        if code >= 0xD800 && code <= 0xDFFF {
            return "\u{FFFD}"
        }
        guard code >= 0 && code <= 0x10FFFF, let scalar = UnicodeScalar(code) else {
            return ""
        }
        return String(scalar)
    }
}
