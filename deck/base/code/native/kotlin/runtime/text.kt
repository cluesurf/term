// Minimal Kotlin locale text formatting and casing shim.
// Code-point counting runs in pure Term (`@fate/base/text/unicode`).
object text {
    fun formatNumber(
        value: Double,
        language: String,
        fewest: Long,
        most: Long,
    ): String {
        val formatter = java.text.NumberFormat.getNumberInstance(
            java.util.Locale.forLanguageTag(language),
        )
        formatter.minimumFractionDigits = fewest.toInt()
        formatter.maximumFractionDigits = most.toInt()
        formatter.roundingMode = java.math.RoundingMode.HALF_EVEN
        return formatter.format(value)
    }

    fun formatCurrency(
        value: Double,
        currency: String,
        language: String,
    ): String {
        val formatter = java.text.NumberFormat.getCurrencyInstance(
            java.util.Locale.forLanguageTag(language),
        )
        formatter.currency = java.util.Currency.getInstance(currency)
        formatter.roundingMode = java.math.RoundingMode.HALF_EVEN
        return formatter.format(value)
    }

    fun upperCaseIn(value: String, language: String): String =
        value.uppercase(java.util.Locale.forLanguageTag(language))

    fun lowerCaseIn(value: String, language: String): String =
        value.lowercase(java.util.Locale.forLanguageTag(language))
}
