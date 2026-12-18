import Foundation

// Base-10 decimal text parsing and formatting helpers over Swift.
enum decimal {
    static func mantissa(_ value: String) -> String {
        return value.replacingOccurrences(of: ".", with: "")
    }

    static func scale(_ value: String) -> Int {
        return value.split(separator: ".", maxSplits: 1, omittingEmptySubsequences: false)
            .dropFirst()
            .first?
            .count ?? 0
    }

    static func format(_ digits: String, _ scale: Int) -> String {
        if scale <= 0 {
            return digits
        }
        let negative = digits.hasPrefix("-")
        var padded = negative ? String(digits.dropFirst()) : digits
        if padded.count < scale + 1 {
            padded = String(repeating: "0", count: scale + 1 - padded.count) + padded
        }
        let split = padded.index(padded.endIndex, offsetBy: -scale)
        let out = String(padded[..<split]) + "." + String(padded[split...])
        return negative ? "-" + out : out
    }
}
