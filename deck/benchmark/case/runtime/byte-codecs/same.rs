// Byte codec round-trip benchmark over 64 KiB buffers.
// Mirrors deck/benchmark/case/runtime/byte-codecs/term.term using pure Rust lookup-table codecs.

const MODULUS: i64 = 1_000_000_007;
const HEX_LOWER: &[u8; 16] = b"0123456789abcdef";
const BASE64_ALPHABET: &[u8; 64] =
    b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

const fn make_hex_decode_table() -> [u8; 256] {
    let mut table = [0xFFu8; 256];
    let mut index = 0usize;
    while index < 10 {
        table[(b'0' as usize) + index] = index as u8;
        index += 1;
    }
    let mut letter = 0usize;
    while letter < 6 {
        table[(b'A' as usize) + letter] = (10 + letter) as u8;
        table[(b'a' as usize) + letter] = (10 + letter) as u8;
        letter += 1;
    }
    table
}

const fn make_base64_decode_table() -> [u8; 256] {
    let mut table = [0xFFu8; 256];
    let mut index = 0usize;
    while index < 64 {
        table[BASE64_ALPHABET[index] as usize] = index as u8;
        index += 1;
    }
    table[b'=' as usize] = 0xFE;
    table
}

const HEX_DECODE: [u8; 256] = make_hex_decode_table();
const BASE64_DECODE: [u8; 256] = make_base64_decode_table();

fn to_hex(bytes: &[u8]) -> String {
    let mut output = Vec::with_capacity(bytes.len() * 2);
    for &byte in bytes {
        output.push(HEX_LOWER[(byte >> 4) as usize]);
        output.push(HEX_LOWER[(byte & 0x0f) as usize]);
    }
    String::from_utf8(output).unwrap()
}

fn from_hex(text: &str) -> Vec<u8> {
    let bytes = text.as_bytes();
    if bytes.is_empty() || (bytes.len() & 1) != 0 {
        return Vec::new();
    }
    let mut output = Vec::with_capacity(bytes.len() / 2);
    let mut index = 0usize;
    while index < bytes.len() {
        let high = HEX_DECODE[bytes[index] as usize];
        let low = HEX_DECODE[bytes[index + 1] as usize];
        if high == 0xFF || low == 0xFF {
            return Vec::new();
        }
        output.push((high << 4) | low);
        index += 2;
    }
    output
}

fn to_base64(bytes: &[u8]) -> String {
    let mut output = Vec::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let first = chunk[0] as u32;
        let second = *chunk.get(1).unwrap_or(&0) as u32;
        let third = *chunk.get(2).unwrap_or(&0) as u32;
        let joined = (first << 16) | (second << 8) | third;
        output.push(BASE64_ALPHABET[((joined >> 18) as usize) & 63]);
        output.push(BASE64_ALPHABET[((joined >> 12) as usize) & 63]);
        output.push(if chunk.len() > 1 {
            BASE64_ALPHABET[((joined >> 6) as usize) & 63]
        } else {
            b'='
        });
        output.push(if chunk.len() > 2 {
            BASE64_ALPHABET[(joined as usize) & 63]
        } else {
            b'='
        });
    }
    String::from_utf8(output).unwrap()
}

fn from_base64(text: &str) -> Vec<u8> {
    let bytes = text.as_bytes();
    let length = bytes.len();
    if length == 0 || (length & 3) != 0 {
        return Vec::new();
    }
    let padding = if bytes[length - 1] == b'=' {
        if bytes[length - 2] == b'=' { 2 } else { 1 }
    } else {
        0
    };
    let mut output = Vec::with_capacity((length / 4) * 3 - padding);
    let mut index = 0usize;
    while index < length {
        let a = BASE64_DECODE[bytes[index] as usize];
        let b = BASE64_DECODE[bytes[index + 1] as usize];
        let c = BASE64_DECODE[bytes[index + 2] as usize];
        let d = BASE64_DECODE[bytes[index + 3] as usize];
        if a >= 64 || b >= 64 {
            return Vec::new();
        }
        output.push((a << 2) | (b >> 4));
        if c < 64 {
            output.push((b << 4) | (c >> 2));
            if d < 64 {
                output.push((c << 6) | d);
            }
        }
        index += 4;
    }
    output
}

fn build_binary_payload() -> Vec<u8> {
    let mut chunks: Vec<Vec<u8>> = Vec::with_capacity(64);
    let mut total_length = 0usize;

    for chunk_index in 0..64i64 {
        let mut chunk = Vec::with_capacity(1024);
        for offset in 0..1024i64 {
            let value = ((chunk_index * 131 + offset * 17 + 29) % 256) as u8;
            chunk.push(value);
        }
        total_length += chunk.len();
        chunks.push(chunk);
    }

    let mut joined = Vec::with_capacity(total_length);
    for chunk in &chunks {
        joined.extend_from_slice(chunk);
    }
    joined
}

fn build_utf8_document() -> String {
    let sample = "Hello café नमस्ते བཀྲ་ཤིས 𝄞🚀\n";
    let mut output = String::with_capacity(sample.len() * 1058);
    for _ in 0..1058 {
        output.push_str(sample);
    }
    output
}

fn run(size: i64) -> String {
    let payload = build_binary_payload();
    let utf8_source = build_utf8_document();
    let mut checksum: i64 = 0;
    let mut total_encoded_bytes: i64 = 0;

    for round in 0..size {
        let hex_text = to_hex(&payload);
        let from_hex_bytes = from_hex(&hex_text);
        let base64_text = to_base64(&from_hex_bytes);
        let decoded_bytes = from_base64(&base64_text);

        let encoded_utf8 = utf8_source.as_bytes().to_vec();
        let restored_utf8 = String::from_utf8_lossy(&encoded_utf8).into_owned();
        let reencoded_utf8 = restored_utf8.as_bytes().to_vec();
        let end = reencoded_utf8.len().min(65000);
        let start = end.min(128);
        let sliced_utf8 = reencoded_utf8[start..end].to_vec();

        let window_start = ((round * 997) % 65504) as usize;
        let window_bytes = &decoded_bytes[window_start..window_start + 32];
        for &byte_value in window_bytes {
            checksum = (checksum * 131 + (byte_value as i64)) % MODULUS;
        }

        let round_metric = (from_hex_bytes.len() as i64)
            + (decoded_bytes.len() as i64)
            + (sliced_utf8.len() as i64)
            + (restored_utf8.chars().count() as i64);
        checksum = (checksum * 31 + round_metric) % MODULUS;
        total_encoded_bytes += decoded_bytes.len() as i64;
    }

    format!("{}:{}", total_encoded_bytes, checksum)
}

fn main() {
    let size: i64 = std::env::args()
        .nth(1)
        .and_then(|value| value.parse().ok())
        .unwrap_or(40);
    println!("{}", run(size));
}
