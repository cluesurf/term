// Raw byte buffers over rust. The currency value is Vec<u8>. Read-only operations accept
// `impl AsRef<[u8]>` / `impl AsRef<str>` so borrowed slices avoid cloning while owned calls remain
// compatible. Standard RFC 4648 padded base64 and strict ASCII hex codecs with lookup tables,
// lossy U+FFFD UTF-8 decoding, clamped slicing, single-allocation join, and SeedByteBuilder.
mod octets {
    use std::any::Any;
    use std::cell::RefCell;
    use std::rc::Rc;

    const HEX_LOWER: &[u8; 16] = b"0123456789abcdef";
    const BASE64_ALPHABET: &[u8; 64] =
        b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

    const fn make_hex_decode_table() -> [u8; 256] {
        let mut table = [0xFFu8; 256];
        let mut i = 0usize;
        while i < 10 {
            table[(b'0' as usize) + i] = i as u8;
            i += 1;
        }
        let mut j = 0usize;
        while j < 6 {
            table[(b'A' as usize) + j] = (10 + j) as u8;
            table[(b'a' as usize) + j] = (10 + j) as u8;
            j += 1;
        }
        table
    }

    const fn make_base64_decode_table() -> [u8; 256] {
        let mut table = [0xFFu8; 256];
        let mut i = 0usize;
        while i < 64 {
            table[BASE64_ALPHABET[i] as usize] = i as u8;
            i += 1;
        }
        table[b'=' as usize] = 0xFE;
        table
    }

    const HEX_DECODE: [u8; 256] = make_hex_decode_table();
    const BASE64_DECODE: [u8; 256] = make_base64_decode_table();

    #[derive(Clone)]
    pub struct SeedByteBuilder {
        data: Rc<RefCell<Vec<u8>>>,
    }

    pub fn from_text(text: impl AsRef<str>) -> Vec<u8> {
        text.as_ref().as_bytes().to_vec()
    }

    pub fn to_text(value: impl AsRef<[u8]>) -> String {
        String::from_utf8_lossy(value.as_ref()).into_owned()
    }

    pub fn is_valid_text(value: impl AsRef<[u8]>) -> bool {
        std::str::from_utf8(value.as_ref()).is_ok()
    }

    pub fn try_decode_utf8(value: impl AsRef<[u8]>) -> Option<String> {
        std::str::from_utf8(value.as_ref()).ok().map(|text| text.to_owned())
    }

    pub fn to_hex(value: impl AsRef<[u8]>) -> String {
        let bytes = value.as_ref();
        let mut out = Vec::with_capacity(bytes.len() * 2);
        for &byte in bytes {
            out.push(HEX_LOWER[(byte >> 4) as usize]);
            out.push(HEX_LOWER[(byte & 0x0f) as usize]);
        }
        // Safe because HEX_LOWER contains only ASCII bytes
        String::from_utf8(out).unwrap()
    }

    fn is_valid_hex_bytes(bytes: &[u8]) -> bool {
        if (bytes.len() & 1) != 0 {
            return false;
        }
        for &byte in bytes {
            if HEX_DECODE[byte as usize] == 0xFF {
                return false;
            }
        }
        true
    }

    pub fn is_valid_hex(text: impl AsRef<str>) -> bool {
        is_valid_hex_bytes(text.as_ref().as_bytes())
    }

    pub fn try_from_hex(text: impl AsRef<str>) -> Option<Vec<u8>> {
        let bytes = text.as_ref().as_bytes();
        if bytes.is_empty() {
            return Some(Vec::new());
        }
        if !is_valid_hex_bytes(bytes) {
            return None;
        }
        let mut out = Vec::with_capacity(bytes.len() / 2);
        let mut i = 0usize;
        while i < bytes.len() {
            let hi = HEX_DECODE[bytes[i] as usize];
            let lo = HEX_DECODE[bytes[i + 1] as usize];
            out.push((hi << 4) | lo);
            i += 2;
        }
        Some(out)
    }

    pub fn from_hex(text: impl AsRef<str>) -> Vec<u8> {
        try_from_hex(text).unwrap_or_default()
    }

    pub fn to_base64(value: impl AsRef<[u8]>) -> String {
        let bytes = value.as_ref();
        let mut out = Vec::with_capacity(bytes.len().div_ceil(3) * 4);
        for chunk in bytes.chunks(3) {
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

    fn is_valid_base64_bytes(bytes: &[u8]) -> bool {
        let len = bytes.len();
        if len == 0 {
            return true;
        }
        if (len & 3) != 0 {
            return false;
        }
        let pad = if bytes[len - 1] == b'=' {
            if bytes[len - 2] == b'=' { 2 } else { 1 }
        } else {
            0
        };
        let data_end = len - pad;
        for &byte in &bytes[..data_end] {
            let val = BASE64_DECODE[byte as usize];
            if val >= 64 {
                return false;
            }
        }
        if pad == 2 {
            let v1 = BASE64_DECODE[bytes[len - 3] as usize];
            if (v1 & 0x0f) != 0 {
                return false;
            }
        } else if pad == 1 {
            let v2 = BASE64_DECODE[bytes[len - 2] as usize];
            if (v2 & 0x03) != 0 {
                return false;
            }
        }
        true
    }

    pub fn is_valid_base64(text: impl AsRef<str>) -> bool {
        is_valid_base64_bytes(text.as_ref().as_bytes())
    }

    pub fn try_from_base64(text: impl AsRef<str>) -> Option<Vec<u8>> {
        let bytes = text.as_ref().as_bytes();
        let len = bytes.len();
        if len == 0 {
            return Some(Vec::new());
        }
        if !is_valid_base64_bytes(bytes) {
            return None;
        }
        let pad = if bytes[len - 1] == b'=' {
            if bytes[len - 2] == b'=' { 2 } else { 1 }
        } else {
            0
        };
        let mut out = Vec::with_capacity((len / 4) * 3 - pad);
        let full_groups = (len / 4) - if pad > 0 { 1 } else { 0 };
        for group in 0..full_groups {
            let base = group * 4;
            let v0 = BASE64_DECODE[bytes[base] as usize] as u32;
            let v1 = BASE64_DECODE[bytes[base + 1] as usize] as u32;
            let v2 = BASE64_DECODE[bytes[base + 2] as usize] as u32;
            let v3 = BASE64_DECODE[bytes[base + 3] as usize] as u32;
            let joined = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
            out.push((joined >> 16) as u8);
            out.push(((joined >> 8) & 0xff) as u8);
            out.push((joined & 0xff) as u8);
        }
        if pad > 0 {
            let base = len - 4;
            let v0 = BASE64_DECODE[bytes[base] as usize] as u32;
            let v1 = BASE64_DECODE[bytes[base + 1] as usize] as u32;
            if pad == 2 {
                out.push(((v0 << 2) | (v1 >> 4)) as u8);
            } else {
                let v2 = BASE64_DECODE[bytes[base + 2] as usize] as u32;
                let joined = (v0 << 12) | (v1 << 6) | v2;
                out.push(((joined >> 10) & 0xff) as u8);
                out.push(((joined >> 2) & 0xff) as u8);
            }
        }
        Some(out)
    }

    pub fn from_base64(text: impl AsRef<str>) -> Vec<u8> {
        try_from_base64(text).unwrap_or_default()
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

    pub fn join(chunks: Rc<RefCell<Vec<Vec<u8>>>>) -> Vec<u8> {
        let list = chunks.borrow();
        let total: usize = list.iter().map(|chunk| chunk.len()).sum();
        let mut out = Vec::with_capacity(total);
        for chunk in list.iter() {
            out.extend_from_slice(chunk);
        }
        out
    }

    pub fn slice(value: impl AsRef<[u8]>, start: i64, end: i64) -> Vec<u8> {
        let bytes = value.as_ref();
        let len = bytes.len();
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
        bytes[lo..hi].to_vec()
    }

    pub fn builder_make() -> SeedByteBuilder {
        SeedByteBuilder {
            data: Rc::new(RefCell::new(Vec::with_capacity(256))),
        }
    }

    pub fn builder_reserve(handle: SeedByteBuilder, additional: i64) {
        if additional > 0 {
            handle.data.borrow_mut().reserve(additional as usize);
        }
    }

    pub fn builder_append(handle: SeedByteBuilder, chunk: impl AsRef<[u8]>) {
        handle.data.borrow_mut().extend_from_slice(chunk.as_ref());
    }

    pub fn builder_append_byte(handle: SeedByteBuilder, byte: i64) {
        handle.data.borrow_mut().push((byte & 0xff) as u8);
    }

    pub fn builder_set_byte(handle: SeedByteBuilder, offset: i64, byte: i64) {
        if offset >= 0 {
            let mut data = handle.data.borrow_mut();
            let index = offset as usize;
            if index < data.len() {
                data[index] = (byte & 0xff) as u8;
            }
        }
    }

    pub fn builder_append_text(handle: SeedByteBuilder, text: impl AsRef<str>) {
        handle
            .data
            .borrow_mut()
            .extend_from_slice(text.as_ref().as_bytes());
    }

    pub fn builder_length(handle: SeedByteBuilder) -> i64 {
        handle.data.borrow().len() as i64
    }

    pub fn builder_clear(handle: SeedByteBuilder) {
        handle.data.borrow_mut().clear();
    }

    pub fn builder_finish(handle: SeedByteBuilder) -> Vec<u8> {
        match Rc::try_unwrap(handle.data) {
            Ok(cell) => cell.into_inner(),
            Err(shared) => shared.borrow().clone(),
        }
    }

    pub fn try_decode_text_box(value: impl AsRef<[u8]>) -> Rc<dyn Any> {
        match try_decode_utf8(value) {
            Some(decoded) => Rc::new(decoded),
            None => Rc::new(()),
        }
    }

    pub fn try_from_hex_box(text: impl AsRef<str>) -> Rc<dyn Any> {
        match try_from_hex(text) {
            Some(decoded) => Rc::new(decoded),
            None => Rc::new(()),
        }
    }

    pub fn try_from_base64_box(text: impl AsRef<str>) -> Rc<dyn Any> {
        match try_from_base64(text) {
            Some(decoded) => Rc::new(decoded),
            None => Rc::new(()),
        }
    }

    pub fn try_is_present(value: Rc<dyn Any>) -> bool {
        value.downcast_ref::<()>().is_none()
    }

    pub fn try_as_text(value: Rc<dyn Any>) -> String {
        match value.downcast_ref::<String>() {
            Some(text) => text.clone(),
            None => String::new(),
        }
    }

    pub fn try_as_bytes(value: Rc<dyn Any>) -> Vec<u8> {
        match value.downcast_ref::<Vec<u8>>() {
            Some(raw) => raw.clone(),
            None => Vec::new(),
        }
    }

    pub fn allocate(count: i64) -> Vec<u8> {
        vec![0_u8; if count <= 0 { 0 } else { count as usize }]
    }

    pub fn byte_at(value: impl AsRef<[u8]>, index: i64) -> i64 {
        let bytes = value.as_ref();
        if index < 0 || (index as usize) >= bytes.len() {
            -1
        } else {
            bytes[index as usize] as i64
        }
    }

    pub fn to_byte_list(value: impl AsRef<[u8]>) -> Vec<i64> {
        value.as_ref().iter().map(|octet| *octet as i64).collect()
    }

    pub fn from_byte_list(values: Rc<RefCell<Vec<i64>>>) -> Vec<u8> {
        values
            .borrow()
            .iter()
            .map(|item| (*item & 255) as u8)
            .collect()
    }

    pub fn utf8_byte_length(value: impl AsRef<str>) -> i64 {
        value.as_ref().len() as i64
    }
}
