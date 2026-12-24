// Minimal raw byte buffer wrapper over Rust (`Vec<u8>`).
// Hex and Base64 codecs live once in pure Term (`@fate/base/encoding/{hex,base64}`).
mod bytes {
    pub fn from_text(text: impl AsRef<str>) -> Vec<u8> {
        text.as_ref().as_bytes().to_vec()
    }

    pub fn to_text(value: impl AsRef<[u8]>) -> String {
        String::from_utf8_lossy(value.as_ref()).into_owned()
    }

    pub fn length(value: impl AsRef<[u8]>) -> i64 {
        value.as_ref().len() as i64
    }

    pub fn concat(left: impl AsRef<[u8]>, right: impl AsRef<[u8]>) -> Vec<u8> {
        let left_bytes = left.as_ref();
        let right_bytes = right.as_ref();
        let mut out = Vec::with_capacity(left_bytes.len() + right_bytes.len());
        out.extend_from_slice(left_bytes);
        out.extend_from_slice(right_bytes);
        out
    }

    pub fn slice(value: impl AsRef<[u8]>, start: i64, end: i64) -> Vec<u8> {
        let raw = value.as_ref();
        let len = raw.len();
        let lo = if start <= 0 { 0usize } else { (start as usize).min(len) };
        let hi = if end <= 0 { 0usize } else { (end as usize).min(len) };
        if lo >= hi {
            return Vec::new();
        }
        raw[lo..hi].to_vec()
    }
}
