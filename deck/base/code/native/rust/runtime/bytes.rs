// Raw byte buffers over rust. The currency value is Vec<u8>. Read-only operations accept
// `impl AsRef<[u8]>` / `impl AsRef<str>` so borrowed slices avoid cloning while owned calls remain
// compatible. Hex is inlined, base64 goes through the base64 crate.
mod bytes {
    use base64::Engine;
    pub fn from_text(text: impl AsRef<str>) -> Vec<u8> { text.as_ref().as_bytes().to_vec() }
    pub fn to_text(value: impl AsRef<[u8]>) -> String {
        String::from_utf8(value.as_ref().to_vec()).unwrap_or_default()
    }
    pub fn to_hex(value: impl AsRef<[u8]>) -> String {
        value.as_ref().iter().map(|byte| format!("{:02x}", byte)).collect()
    }
    pub fn from_hex(text: impl AsRef<str>) -> Vec<u8> {
        let s = text.as_ref();
        (0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap_or(0)).collect()
    }
    pub fn to_base64(value: impl AsRef<[u8]>) -> String {
        base64::engine::general_purpose::STANDARD.encode(value.as_ref())
    }
    pub fn from_base64(text: impl AsRef<str>) -> Vec<u8> {
        base64::engine::general_purpose::STANDARD.decode(text.as_ref()).unwrap_or_default()
    }
    pub fn length(value: impl AsRef<[u8]>) -> i64 { value.as_ref().len() as i64 }
    pub fn concat(left: impl AsRef<[u8]>, right: impl AsRef<[u8]>) -> Vec<u8> {
        let left_bytes = left.as_ref();
        let right_bytes = right.as_ref();
        let mut out = Vec::with_capacity(left_bytes.len() + right_bytes.len());
        out.extend_from_slice(left_bytes);
        out.extend_from_slice(right_bytes);
        out
    }
    pub fn slice(value: impl AsRef<[u8]>, start: i64, end: i64) -> Vec<u8> {
        value.as_ref()[start as usize..end as usize].to_vec()
    }
}
