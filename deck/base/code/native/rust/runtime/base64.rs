// Base64 text over rust, inlined rather than through the base64 crate, so a program builds with a bare rustc.
// Standard alphabet, canonical RFC 4648 section 4 padding and zero trailing-bit enforcement.
// Decoding malformed input, or bytes that are not UTF-8, gives empty text.
mod base64 {
    const ALPHABET: &[u8; 64] =
        b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

    fn decode_value(byte: u8) -> Option<u32> {
        match byte {
            b'A'..=b'Z' => Some((byte - b'A') as u32),
            b'a'..=b'z' => Some((byte - b'a' + 26) as u32),
            b'0'..=b'9' => Some((byte - b'0' + 52) as u32),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    }

    pub fn encode(input: String) -> String {
        let value = input.into_bytes();
        let mut out = String::with_capacity(value.len().div_ceil(3) * 4);
        for chunk in value.chunks(3) {
            let a = chunk[0] as u32;
            let b = *chunk.get(1).unwrap_or(&0) as u32;
            let c = *chunk.get(2).unwrap_or(&0) as u32;
            let joined = (a << 16) | (b << 8) | c;
            out.push(ALPHABET[(joined >> 18) as usize & 63] as char);
            out.push(ALPHABET[(joined >> 12) as usize & 63] as char);
            out.push(if chunk.len() > 1 {
                ALPHABET[(joined >> 6) as usize & 63] as char
            } else {
                '='
            });
            out.push(if chunk.len() > 2 {
                ALPHABET[joined as usize & 63] as char
            } else {
                '='
            });
        }
        out
    }

    pub fn decode(input: String) -> String {
        let raw = input.as_bytes();
        let len = raw.len();
        if len == 0 || (len & 3) != 0 {
            return String::new();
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
                decode_value(raw[base]),
                decode_value(raw[base + 1]),
                decode_value(raw[base + 2]),
                decode_value(raw[base + 3]),
            ) else {
                return String::new();
            };
            let joined = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
            out.push((joined >> 16) as u8);
            out.push(((joined >> 8) & 0xff) as u8);
            out.push((joined & 0xff) as u8);
        }
        if pad > 0 {
            let base = len - 4;
            let (Some(v0), Some(v1)) = (decode_value(raw[base]), decode_value(raw[base + 1])) else {
                return String::new();
            };
            if pad == 2 {
                if (v1 & 0x0f) != 0 {
                    return String::new();
                }
                out.push(((v0 << 2) | (v1 >> 4)) as u8);
            } else {
                let Some(v2) = decode_value(raw[base + 2]) else {
                    return String::new();
                };
                if (v2 & 0x03) != 0 {
                    return String::new();
                }
                let joined = (v0 << 12) | (v1 << 6) | v2;
                out.push(((joined >> 10) & 0xff) as u8);
                out.push(((joined >> 2) & 0xff) as u8);
            }
        }
        String::from_utf8(out).unwrap_or_default()
    }
}
