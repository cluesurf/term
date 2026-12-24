// Thin Kotlin Unicode normalization shim for `@fate/base/text/unicode`.
// Rune counting, byte counting, and scalar codecs run in pure Term.
object unicode {
    fun toNfc(value: String): String =
        java.text.Normalizer.normalize(value, java.text.Normalizer.Form.NFC)

    fun toNfd(value: String): String =
        java.text.Normalizer.normalize(value, java.text.Normalizer.Form.NFD)

    fun toNfkc(value: String): String =
        java.text.Normalizer.normalize(value, java.text.Normalizer.Form.NFKC)

    fun toNfkd(value: String): String =
        java.text.Normalizer.normalize(value, java.text.Normalizer.Form.NFKD)
}
