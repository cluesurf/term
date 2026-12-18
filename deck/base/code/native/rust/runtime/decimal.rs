// Base-10 decimal text parsing and formatting helpers over Rust.
mod decimal {
    pub fn mantissa(value: impl AsRef<str>) -> String {
        value.as_ref().replace('.', "")
    }

    pub fn scale(value: impl AsRef<str>) -> i64 {
        value
            .as_ref()
            .split('.')
            .nth(1)
            .map(|fraction| fraction.len() as i64)
            .unwrap_or(0)
    }

    pub fn format(digits: impl AsRef<str>, scale: i64) -> String {
        let text = digits.as_ref();
        if scale <= 0 {
            return text.to_string();
        }
        let count = scale as usize;
        let negative = text.starts_with('-');
        let raw = if negative { &text[1..] } else { text };
        let mut padded = String::with_capacity(raw.len().max(count + 1));
        if raw.len() < count + 1 {
            for _ in 0..(count + 1 - raw.len()) {
                padded.push('0');
            }
        }
        padded.push_str(raw);
        let split = padded.len() - count;
        let mut out = String::with_capacity(padded.len() + 2);
        if negative {
            out.push('-');
        }
        out.push_str(&padded[..split]);
        out.push('.');
        out.push_str(&padded[split..]);
        out
    }
}
