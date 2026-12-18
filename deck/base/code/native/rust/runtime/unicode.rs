// Unicode scalar counting, UTF-8 byte counting, normalization, and scalar conversion over Rust.
mod unicode {
    use unicode_normalization::UnicodeNormalization;

    pub fn rune_count(value: impl AsRef<str>) -> i64 {
        value.as_ref().chars().count() as i64
    }

    pub fn byte_count(value: impl AsRef<str>) -> i64 {
        value.as_ref().len() as i64
    }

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

    pub fn to_runes(value: impl AsRef<str>) -> Vec<i64> {
        value.as_ref().chars().map(|rune| rune as i64).collect()
    }

    pub fn rune_to_text(code: i64) -> String {
        if (0xD800..=0xDFFF).contains(&code) {
            return char::REPLACEMENT_CHARACTER.to_string();
        }
        if !(0..=0x10FFFF).contains(&code) {
            return String::new();
        }
        char::from_u32(code as u32)
            .map(|rune| rune.to_string())
            .unwrap_or_default()
    }
}
