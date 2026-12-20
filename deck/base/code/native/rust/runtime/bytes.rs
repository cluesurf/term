// Raw byte buffers over rust. The currency value is Vec<u8>. Read-only operations accept
// `impl AsRef<[u8]>` / `impl AsRef<str>` so borrowed slices avoid cloning while owned calls remain
// compatible. Panic-free across odd-length/non-ASCII hex, malformed base64, invalid UTF-8
// (U+FFFD lossy replacement), and out-of-range/reversed slice bounds with zero external crates.
mod bytes {
    const HEX_LOWER: &[u8; 16] = b"0123456789abcdef";
    const BASE64_ALPHABET: &[u8; 64] =
        b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

    fn hex_nibble(byte: u8) -> Option<u8> {
        match byte {
            b'0'..=b'9' => Some(byte - b'0'),
            b'A'..=b'F' => Some(byte - b'A' + 10),
            b'a'..=b'f' => Some(byte - b'a' + 10),
            _ => None,
        }
    }

    fn base64_value(byte: u8) -> Option<u8> {
        match byte {
            b'A'..=b'Z' => Some(byte - b'A'),
            b'a'..=b'z' => Some(byte - b'a' + 26),
            b'0'..=b'9' => Some(byte - b'0' + 52),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    }

    pub fn from_text(text: impl AsRef<str>) -> Vec<u8> {
        text.as_ref().as_bytes().to_vec()
    }

    pub fn to_text(value: impl AsRef<[u8]>) -> String {
        String::from_utf8_lossy(value.as_ref()).into_owned()
    }

    pub fn to_hex(value: impl AsRef<[u8]>) -> String {
        let raw = value.as_ref();
        let mut out = Vec::with_capacity(raw.len() * 2);
        for &byte in raw {
            out.push(HEX_LOWER[(byte >> 4) as usize]);
            out.push(HEX_LOWER[(byte & 0x0f) as usize]);
        }
        String::from_utf8(out).unwrap()
    }

    pub fn from_hex(text: impl AsRef<str>) -> Vec<u8> {
        let raw = text.as_ref().as_bytes();
        if raw.is_empty() || (raw.len() & 1) != 0 {
            return Vec::new();
        }
        let mut out = Vec::with_capacity(raw.len() / 2);
        let mut index = 0usize;
        while index < raw.len() {
            let Some(high) = hex_nibble(raw[index]) else {
                return Vec::new();
            };
            let Some(low) = hex_nibble(raw[index + 1]) else {
                return Vec::new();
            };
            out.push((high << 4) | low);
            index += 2;
        }
        out
    }

    pub fn to_base64(value: impl AsRef<[u8]>) -> String {
        let raw = value.as_ref();
        let mut out = Vec::with_capacity(raw.len().div_ceil(3) * 4);
        for chunk in raw.chunks(3) {
            let a = chunk[0] as u32;
            let b = *chunk.get(1).unwrap_or(&0) as u32;
            let c = *chunk.get(2).unwrap_or(&0) as u32;
            let joined = (a << 16) | (b << 8) | c;
            out.push(BASE64_ALPHABET[((joined >> 18) as usize) & 63]);
            out.push(BASE64_ALPHABET[((joined >> 12) as usize) & 63]);
            out.push(if chunk.len() > 1 {
                BASE64_ALPHABET[((joined >> 6) as usize) & 63]
            } else {
                b'='
            });
            out.push(if chunk.len() > 2 {
                BASE64_ALPHABET[(joined as usize) & 63]
            } else {
                b'='
            });
        }
        String::from_utf8(out).unwrap()
    }

    pub fn from_base64(text: impl AsRef<str>) -> Vec<u8> {
        let raw = text.as_ref().as_bytes();
        let len = raw.len();
        if len == 0 || (len & 3) != 0 {
            return Vec::new();
        }
        let pad = if raw[len - 1] == b'=' {
            if raw[len - 2] == b'=' { 2 } else { 1 }
        } else {
            0
        };
        let mut out = Vec::with_capacity((len / 4) * 3 - pad);
        let full_groups = (len / 4) - if pad > 0 { 1 } else { 0 };
        for group in 0..full_groups {
            let base = group * 4;
            let (Some(v0), Some(v1), Some(v2), Some(v3)) = (
                base64_value(raw[base]),
                base64_value(raw[base + 1]),
                base64_value(raw[base + 2]),
                base64_value(raw[base + 3]),
            ) else {
                return Vec::new();
            };
            let joined = ((v0 as u32) << 18)
                | ((v1 as u32) << 12)
                | ((v2 as u32) << 6)
                | (v3 as u32);
            out.push((joined >> 16) as u8);
            out.push(((joined >> 8) & 0xff) as u8);
            out.push((joined & 0xff) as u8);
        }
        if pad > 0 {
            let base = len - 4;
            let (Some(v0), Some(v1)) = (base64_value(raw[base]), base64_value(raw[base + 1])) else {
                return Vec::new();
            };
            if pad == 2 {
                if (v1 & 0x0f) != 0 {
                    return Vec::new();
                }
                out.push((v0 << 2) | (v1 >> 4));
            } else {
                let Some(v2) = base64_value(raw[base + 2]) else {
                    return Vec::new();
                };
                if (v2 & 0x03) != 0 {
                    return Vec::new();
                }
                let joined = ((v0 as u32) << 12) | ((v1 as u32) << 6) | (v2 as u32);
                out.push(((joined >> 10) & 0xff) as u8);
                out.push(((joined >> 2) & 0xff) as u8);
            }
        }
        out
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
        let lo = if start <= 0 {
            0usize
        } else {
            (start as usize).min(len)
        };
        let hi = if end <= 0 {
            0usize
        } else {
            (end as usize).min(len)
        };
        if lo >= hi {
            return Vec::new();
        }
        raw[lo..hi].to_vec()
    }
}
