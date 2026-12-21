// Minimal Swift locale text formatting and casing shim.
// Code-point counting runs in pure Term (`@term/base/text/unicode`).
import Foundation

enum text {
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
