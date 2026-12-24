// Thin Rust Unicode normalization shim for `@fate/base/text/unicode`.
// Rune counting, byte counting, and scalar codecs run in pure Term.
mod unicode {
    use unicode_normalization::UnicodeNormalization;

    pub fn to_nfc(value: impl AsRef<str>) -> String {
        String::from_iter(value.as_ref().nfc())
    }

    pub fn to_nfd(value: impl AsRef<str>) -> String {
        String::from_iter(value.as_ref().nfd())
    }

    pub fn to_nfkc(value: impl AsRef<str>) -> String {
        String::from_iter(value.as_ref().nfkc())
    }

    pub fn to_nfkd(value: impl AsRef<str>) -> String {
        String::from_iter(value.as_ref().nfkd())
    }
}
