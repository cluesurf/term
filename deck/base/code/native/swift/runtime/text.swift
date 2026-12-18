// Runtime text helpers for Swift. Reached only through the public text API.
import Foundation

enum text {
    static func codePointCount(_ input: String) -> Int {
        return input.unicodeScalars.count
    }

    static func formatNumber(
        _ value: Double,
        _ language: String,
        _ fewest: Int,
        _ most: Int
    ) -> String {
        let formatter = NumberFormatter()
        formatter.locale = Locale(identifier: language)
        formatter.numberStyle = .decimal
        formatter.minimumFractionDigits = fewest
        formatter.maximumFractionDigits = most
        formatter.roundingMode = .halfEven
        return formatter.string(from: NSNumber(value: value)) ?? ""
    }

    static func formatCurrency(
        _ value: Double,
        _ currency: String,
        _ language: String
    ) -> String {
        let formatter = NumberFormatter()
        formatter.locale = Locale(identifier: language)
        formatter.numberStyle = .currency
        formatter.currencyCode = currency
        formatter.roundingMode = .halfEven
        return formatter.string(from: NSNumber(value: value)) ?? ""
    }

    static func upperCaseIn(_ value: String, _ language: String) -> String {
        return value.uppercased(with: Locale(identifier: language))
    }

    static func lowerCaseIn(_ value: String, _ language: String) -> String {
        return value.lowercased(with: Locale(identifier: language))
    }
}
