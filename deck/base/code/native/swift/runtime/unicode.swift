import Foundation

// Thin Swift Unicode normalization shim for `@term/base/text/unicode`.
// Rune counting, byte counting, and scalar codecs run in pure Term.
enum unicode {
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
}
