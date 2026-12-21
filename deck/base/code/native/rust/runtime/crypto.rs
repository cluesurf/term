mod crypto {
    use sha2::{Sha256, Sha512, Digest};
    use hmac::{Hmac, Mac};
    pub fn sha256(input: Vec<u8>) -> Vec<u8> { Sha256::digest(&input).to_vec() }
    pub fn sha512(input: Vec<u8>) -> Vec<u8> { Sha512::digest(&input).to_vec() }
    pub fn md5(input: Vec<u8>) -> Vec<u8> { ::md5::Md5::digest(&input).to_vec() }
    // SHA-256 of a text's UTF-8 bytes as 64 lowercase hex digits (a Rust text is valid UTF-8, so it never holds a lone
    // surrogate). Held to the Term reference by test/compile/digest-text-native.ts
    pub fn sha256_text(input: String) -> String {
        sha256_bytes_text(input.into_bytes())
    }
    // SHA-256 of bytes as 64 lowercase hex digits. Held to the Term reference by deck/base/test/sha256-bytes.tree
    pub fn sha256_bytes_text(input: Vec<u8>) -> String {
        const HEX: &[u8; 16] = b"0123456789abcdef";
        let digest = Sha256::digest(&input);
        let mut out = String::with_capacity(64);
        for byte in digest.iter() {
            out.push(HEX[(byte >> 4) as usize] as char);
            out.push(HEX[(byte & 15) as usize] as char);
        }
        out
    }
    pub fn hmac_sha256(key: Vec<u8>, data: Vec<u8>) -> Vec<u8> {
        let mut mac = Hmac::<Sha256>::new_from_slice(&key).unwrap();
        mac.update(&data);
        mac.finalize().into_bytes().to_vec()
    }
    pub fn hmac_sha512(key: Vec<u8>, data: Vec<u8>) -> Vec<u8> {
        let mut mac = Hmac::<Sha512>::new_from_slice(&key).unwrap();
        mac.update(&data);
        mac.finalize().into_bytes().to_vec()
    }
    pub fn random_bytes(size: i64) -> Vec<u8> {
        if size <= 0 {
            return Vec::new();
        }
        use ::rand::RngCore;
        use ::rand::rngs::OsRng;
        let mut buffer = vec![0u8; size as usize];
        OsRng.fill_bytes(&mut buffer);
        buffer
    }
    pub fn pbkdf2_sha256(password: Vec<u8>, salt: Vec<u8>, iterations: i64, length: i64) -> Vec<u8> {
        if length <= 0 {
            return Vec::new();
        }
        let rounds = iterations.max(1) as u32;
        let mut out = vec![0u8; length as usize];
        pbkdf2::pbkdf2_hmac::<Sha256>(&password, &salt, rounds, &mut out);
        out
    }
    pub fn hkdf_sha256(key: Vec<u8>, salt: Vec<u8>, info: Vec<u8>, length: i64) -> Vec<u8> {
        if length <= 0 {
            return Vec::new();
        }
        let salt_opt = if salt.is_empty() { None } else { Some(salt.as_slice()) };
        let hk = hkdf::Hkdf::<Sha256>::new(salt_opt, &key);
        let mut out = vec![0u8; length as usize];
        hk.expand(&info, &mut out)
            .expect("hkdf_sha256: output length exceeds RFC 5869 maximum");
        out
    }
    pub fn equal_secret(a: Vec<u8>, b: Vec<u8>) -> bool {
        use subtle::ConstantTimeEq as _;
        a.as_slice().ct_eq(b.as_slice()).into()
    }
}
