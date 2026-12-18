// IEEE 754 float64 word-level bit extraction and reconstruction over Rust.
mod float_bits {
    pub fn high_word(value: f64) -> i64 {
        (value.to_bits() >> 32) as i64
    }

    pub fn low_word(value: f64) -> i64 {
        (value.to_bits() & 0xffff_ffff) as i64
    }

    pub fn from_words(high: i64, low: i64) -> f64 {
        let hi = (high as u64) & 0xffff_ffff;
        let lo = (low as u64) & 0xffff_ffff;
        f64::from_bits((hi << 32) | lo)
    }
}
