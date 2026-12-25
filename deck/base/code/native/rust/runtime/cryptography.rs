// minimal-shim-ok: thin RustCrypto bindings returning fallible Result outcomes with zero panics on untrusted input
// Extended cryptographic primitives over RustCrypto crates (aes-gcm, chacha20poly1305,
// aes, cbc, ctr, sha2, sha3, blake2, sha1, md5, hmac, hkdf, pbkdf2, scrypt, zeroize,
// ed25519-dalek, x25519-dalek, p256, p384, p521, k256, rsa). Reached only through
// @fate/base/cryptography/*.
mod cryptography {
    pub fn is_error<T>(outcome: Result<T, String>) -> bool {
        outcome.is_err()
    }

    pub fn error_message<T>(outcome: Result<T, String>) -> String {
        outcome.err().unwrap_or_default()
    }

    pub fn unwrap_bytes(outcome: Result<Vec<u8>, String>) -> Vec<u8> {
        outcome.unwrap_or_default()
    }

    pub fn unwrap_text(outcome: Result<String, String>) -> String {
        outcome.unwrap_or_default()
    }

    pub fn unwrap_text_list(outcome: Result<Vec<String>, String>) -> Vec<String> {
        outcome.unwrap_or_default()
    }

    pub fn seal_aes_gcm(
        key: Vec<u8>,
        nonce: Vec<u8>,
        plaintext: Vec<u8>,
        associated_data: Vec<u8>,
    ) -> Result<Vec<u8>, String> {
        use aes_gcm::aead::{Aead, KeyInit, Payload};
        if nonce.len() != 12 {
            return Err("AES-GCM nonce must be 12 bytes".to_string());
        }
        let payload = Payload { msg: plaintext.as_slice(), aad: associated_data.as_slice() };
        match key.len() {
            16 => {
                let cipher = aes_gcm::Aes128Gcm::new_from_slice(&key)
                    .map_err(|_| "invalid AES-128-GCM key length".to_string())?;
                cipher
                    .encrypt(aes_gcm::Nonce::from_slice(&nonce), payload)
                    .map_err(|_| "AES-128-GCM encrypt failed".to_string())
            }
            32 => {
                let cipher = aes_gcm::Aes256Gcm::new_from_slice(&key)
                    .map_err(|_| "invalid AES-256-GCM key length".to_string())?;
                cipher
                    .encrypt(aes_gcm::Nonce::from_slice(&nonce), payload)
                    .map_err(|_| "AES-256-GCM encrypt failed".to_string())
            }
            _ => Err("AES-GCM key must be 16 or 32 bytes".to_string()),
        }
    }

    pub fn open_aes_gcm(
        key: Vec<u8>,
        nonce: Vec<u8>,
        ciphertext: Vec<u8>,
        associated_data: Vec<u8>,
    ) -> Result<Vec<u8>, String> {
        use aes_gcm::aead::{Aead, KeyInit, Payload};
        if nonce.len() != 12 {
            return Err("AES-GCM nonce must be 12 bytes".to_string());
        }
        if ciphertext.len() < 16 {
            return Err("AES-GCM ciphertext too short".to_string());
        }
        let payload = Payload { msg: ciphertext.as_slice(), aad: associated_data.as_slice() };
        match key.len() {
            16 => {
                let cipher = aes_gcm::Aes128Gcm::new_from_slice(&key)
                    .map_err(|_| "invalid AES-128-GCM key length".to_string())?;
                cipher
                    .decrypt(aes_gcm::Nonce::from_slice(&nonce), payload)
                    .map_err(|_| "AES-128-GCM authentication failed".to_string())
            }
            32 => {
                let cipher = aes_gcm::Aes256Gcm::new_from_slice(&key)
                    .map_err(|_| "invalid AES-256-GCM key length".to_string())?;
                cipher
                    .decrypt(aes_gcm::Nonce::from_slice(&nonce), payload)
                    .map_err(|_| "AES-256-GCM authentication failed".to_string())
            }
            _ => Err("AES-GCM key must be 16 or 32 bytes".to_string()),
        }
    }

    pub fn seal_chacha20_poly1305(
        key: Vec<u8>,
        nonce: Vec<u8>,
        plaintext: Vec<u8>,
        associated_data: Vec<u8>,
    ) -> Result<Vec<u8>, String> {
        use chacha20poly1305::aead::{Aead, KeyInit, Payload};
        if key.len() != 32 {
            return Err("ChaCha20-Poly1305 key must be 32 bytes".to_string());
        }
        if nonce.len() != 12 {
            return Err("ChaCha20-Poly1305 nonce must be 12 bytes".to_string());
        }
        let cipher = chacha20poly1305::ChaCha20Poly1305::new_from_slice(&key)
            .map_err(|_| "invalid ChaCha20-Poly1305 key length".to_string())?;
        cipher
            .encrypt(
                chacha20poly1305::Nonce::from_slice(&nonce),
                Payload { msg: plaintext.as_slice(), aad: associated_data.as_slice() },
            )
            .map_err(|_| "ChaCha20-Poly1305 encrypt failed".to_string())
    }

    pub fn open_chacha20_poly1305(
        key: Vec<u8>,
        nonce: Vec<u8>,
        ciphertext: Vec<u8>,
        associated_data: Vec<u8>,
    ) -> Result<Vec<u8>, String> {
        use chacha20poly1305::aead::{Aead, KeyInit, Payload};
        if key.len() != 32 {
            return Err("ChaCha20-Poly1305 key must be 32 bytes".to_string());
        }
        if nonce.len() != 12 {
            return Err("ChaCha20-Poly1305 nonce must be 12 bytes".to_string());
        }
        if ciphertext.len() < 16 {
            return Err("ChaCha20-Poly1305 ciphertext too short".to_string());
        }
        let cipher = chacha20poly1305::ChaCha20Poly1305::new_from_slice(&key)
            .map_err(|_| "invalid ChaCha20-Poly1305 key length".to_string())?;
        cipher
            .decrypt(
                chacha20poly1305::Nonce::from_slice(&nonce),
                Payload { msg: ciphertext.as_slice(), aad: associated_data.as_slice() },
            )
            .map_err(|_| "ChaCha20-Poly1305 authentication failed".to_string())
    }

    pub fn encrypt_aes_cbc(
        key: Vec<u8>,
        initialization_vector: Vec<u8>,
        plaintext: Vec<u8>,
        use_padding: bool,
    ) -> Result<Vec<u8>, String> {
        use cbc::cipher::{BlockEncryptMut, KeyIvInit};
        if initialization_vector.len() != 16 {
            return Err("AES-CBC IV must be 16 bytes".to_string());
        }
        if !use_padding && plaintext.len() % 16 != 0 {
            return Err("AES-CBC without padding requires block-aligned plaintext".to_string());
        }
        match key.len() {
            16 => {
                let enc = cbc::Encryptor::<aes::Aes128>::new_from_slices(&key, &initialization_vector)
                    .map_err(|_| "invalid AES-128-CBC key/iv".to_string())?;
                if use_padding {
                    Ok(enc.encrypt_padded_vec_mut::<cbc::cipher::block_padding::Pkcs7>(&plaintext))
                } else {
                    Ok(enc.encrypt_padded_vec_mut::<cbc::cipher::block_padding::NoPadding>(&plaintext))
                }
            }
            32 => {
                let enc = cbc::Encryptor::<aes::Aes256>::new_from_slices(&key, &initialization_vector)
                    .map_err(|_| "invalid AES-256-CBC key/iv".to_string())?;
                if use_padding {
                    Ok(enc.encrypt_padded_vec_mut::<cbc::cipher::block_padding::Pkcs7>(&plaintext))
                } else {
                    Ok(enc.encrypt_padded_vec_mut::<cbc::cipher::block_padding::NoPadding>(&plaintext))
                }
            }
            _ => Err("AES-CBC key must be 16 or 32 bytes".to_string()),
        }
    }

    pub fn decrypt_aes_cbc(
        key: Vec<u8>,
        initialization_vector: Vec<u8>,
        ciphertext: Vec<u8>,
        use_padding: bool,
    ) -> Result<Vec<u8>, String> {
        use cbc::cipher::{BlockDecryptMut, KeyIvInit};
        if initialization_vector.len() != 16 {
            return Err("AES-CBC IV must be 16 bytes".to_string());
        }
        if ciphertext.len() % 16 != 0 || (use_padding && ciphertext.is_empty()) {
            return Err("invalid AES-CBC ciphertext length".to_string());
        }
        match key.len() {
            16 => {
                let dec = cbc::Decryptor::<aes::Aes128>::new_from_slices(&key, &initialization_vector)
                    .map_err(|_| "invalid AES-128-CBC key/iv".to_string())?;
                if use_padding {
                    dec.decrypt_padded_vec_mut::<cbc::cipher::block_padding::Pkcs7>(&ciphertext)
                        .map_err(|_| "invalid PKCS#7 padding".to_string())
                } else {
                    dec.decrypt_padded_vec_mut::<cbc::cipher::block_padding::NoPadding>(&ciphertext)
                        .map_err(|_| "AES-128-CBC decrypt failed".to_string())
                }
            }
            32 => {
                let dec = cbc::Decryptor::<aes::Aes256>::new_from_slices(&key, &initialization_vector)
                    .map_err(|_| "invalid AES-256-CBC key/iv".to_string())?;
                if use_padding {
                    dec.decrypt_padded_vec_mut::<cbc::cipher::block_padding::Pkcs7>(&ciphertext)
                        .map_err(|_| "invalid PKCS#7 padding".to_string())
                } else {
                    dec.decrypt_padded_vec_mut::<cbc::cipher::block_padding::NoPadding>(&ciphertext)
                        .map_err(|_| "AES-256-CBC decrypt failed".to_string())
                }
            }
            _ => Err("AES-CBC key must be 16 or 32 bytes".to_string()),
        }
    }

    pub fn transform_aes_ctr(
        key: Vec<u8>,
        initialization_vector: Vec<u8>,
        mut input: Vec<u8>,
    ) -> Result<Vec<u8>, String> {
        use ctr::cipher::{KeyIvInit, StreamCipher};
        if key.len() != 32 || initialization_vector.len() != 16 {
            return Err("invalid AES-256-CTR key/iv".to_string());
        }
        let mut cipher = ctr::Ctr128BE::<aes::Aes256>::new_from_slices(&key, &initialization_vector)
            .map_err(|_| "invalid AES-256-CTR key/iv".to_string())?;
        cipher.apply_keystream(&mut input);
        Ok(input)
    }

    pub fn digest_by_name(algorithm_name: String, input: Vec<u8>) -> Result<Vec<u8>, String> {
        use sha2::Digest as _;
        match algorithm_name.as_str() {
            "sha256" => Ok(sha2::Sha256::digest(&input).to_vec()),
            "sha384" => Ok(sha2::Sha384::digest(&input).to_vec()),
            "sha512" => Ok(sha2::Sha512::digest(&input).to_vec()),
            "sha3-256" => Ok(sha3::Sha3_256::digest(&input).to_vec()),
            "sha3-384" => Ok(sha3::Sha3_384::digest(&input).to_vec()),
            "sha3-512" => Ok(sha3::Sha3_512::digest(&input).to_vec()),
            "blake2b512" => Ok(blake2::Blake2b512::digest(&input).to_vec()),
            "blake2s256" => Ok(blake2::Blake2s256::digest(&input).to_vec()),
            "sha1" => Ok(sha1::Sha1::digest(&input).to_vec()),
            "md5" => Ok(::md5::Md5::digest(&input).to_vec()),
            other => Err(format!("unsupported digest algorithm: {}", other)),
        }
    }

    pub fn hmac_by_name(
        algorithm_name: String,
        key: Vec<u8>,
        data: Vec<u8>,
    ) -> Result<Vec<u8>, String> {
        use hmac::Mac as _;
        match algorithm_name.as_str() {
            "sha256" => {
                let mut mac = hmac::Hmac::<sha2::Sha256>::new_from_slice(&key)
                    .map_err(|_| "HMAC-SHA256 key error".to_string())?;
                mac.update(&data);
                Ok(mac.finalize().into_bytes().to_vec())
            }
            "sha384" => {
                let mut mac = hmac::Hmac::<sha2::Sha384>::new_from_slice(&key)
                    .map_err(|_| "HMAC-SHA384 key error".to_string())?;
                mac.update(&data);
                Ok(mac.finalize().into_bytes().to_vec())
            }
            "sha512" => {
                let mut mac = hmac::Hmac::<sha2::Sha512>::new_from_slice(&key)
                    .map_err(|_| "HMAC-SHA512 key error".to_string())?;
                mac.update(&data);
                Ok(mac.finalize().into_bytes().to_vec())
            }
            "sha3-256" => {
                let mut mac = hmac::Hmac::<sha3::Sha3_256>::new_from_slice(&key)
                    .map_err(|_| "HMAC-SHA3-256 key error".to_string())?;
                mac.update(&data);
                Ok(mac.finalize().into_bytes().to_vec())
            }
            "sha3-512" => {
                let mut mac = hmac::Hmac::<sha3::Sha3_512>::new_from_slice(&key)
                    .map_err(|_| "HMAC-SHA3-512 key error".to_string())?;
                mac.update(&data);
                Ok(mac.finalize().into_bytes().to_vec())
            }
            other => Err(format!("unsupported HMAC algorithm: {}", other)),
        }
    }

    pub fn hkdf_by_name(
        algorithm_name: String,
        secret: Vec<u8>,
        salt: Vec<u8>,
        context: Vec<u8>,
        length: i64,
    ) -> Result<Vec<u8>, String> {
        if length < 0 {
            return Err("HKDF output length must be non-negative".to_string());
        }
        if length == 0 {
            return Ok(Vec::new());
        }
        let max_len: i64 = match algorithm_name.as_str() {
            "sha256" => 255 * 32,
            "sha384" => 255 * 48,
            "sha512" => 255 * 64,
            other => return Err(format!("unsupported HKDF algorithm: {}", other)),
        };
        if length > max_len {
            return Err("HKDF output length exceeds RFC 5869 maximum".to_string());
        }
        let out_len = length as usize;
        let salt_opt = if salt.is_empty() { None } else { Some(salt.as_slice()) };
        let mut out = vec![0u8; out_len];
        match algorithm_name.as_str() {
            "sha256" => {
                let hk = hkdf::Hkdf::<sha2::Sha256>::new(salt_opt, &secret);
                hk.expand(&context, &mut out)
                    .map_err(|_| "HKDF output length exceeds RFC 5869 maximum".to_string())?;
            }
            "sha384" => {
                let hk = hkdf::Hkdf::<sha2::Sha384>::new(salt_opt, &secret);
                hk.expand(&context, &mut out)
                    .map_err(|_| "HKDF output length exceeds RFC 5869 maximum".to_string())?;
            }
            "sha512" => {
                let hk = hkdf::Hkdf::<sha2::Sha512>::new(salt_opt, &secret);
                hk.expand(&context, &mut out)
                    .map_err(|_| "HKDF output length exceeds RFC 5869 maximum".to_string())?;
            }
            other => return Err(format!("unsupported HKDF algorithm: {}", other)),
        }
        Ok(out)
    }

    pub fn pbkdf2_by_name(
        algorithm_name: String,
        password: Vec<u8>,
        salt: Vec<u8>,
        iterations: i64,
        length: i64,
    ) -> Result<Vec<u8>, String> {
        if iterations < 1 || iterations > (u32::MAX as i64) {
            return Err("PBKDF2 iterations must be between 1 and 2^32 - 1".to_string());
        }
        if length < 0 {
            return Err("PBKDF2 output length must be non-negative".to_string());
        }
        if length == 0 {
            return Ok(Vec::new());
        }
        let rounds = iterations as u32;
        let mut out = vec![0u8; length as usize];
        match algorithm_name.as_str() {
            "sha256" => pbkdf2::pbkdf2_hmac::<sha2::Sha256>(&password, &salt, rounds, &mut out),
            "sha512" => pbkdf2::pbkdf2_hmac::<sha2::Sha512>(&password, &salt, rounds, &mut out),
            other => return Err(format!("unsupported PBKDF2 algorithm: {}", other)),
        }
        Ok(out)
    }

    pub fn scrypt_derive(
        password: Vec<u8>,
        salt: Vec<u8>,
        cost: i64,
        block_size: i64,
        parallelism: i64,
        length: i64,
    ) -> Result<Vec<u8>, String> {
        if cost < 2 || (cost & (cost - 1)) != 0 {
            return Err("scrypt cost N must be a power of two >= 2".to_string());
        }
        if block_size < 1 || parallelism < 1 || length <= 0 {
            return Err("invalid scrypt parameters".to_string());
        }
        let n = cost as u64;
        let log_n = n.trailing_zeros() as u8;
        let r = block_size as u32;
        let p = parallelism as u32;
        let out_len = length as usize;
        let params = scrypt::Params::new(log_n, r, p, out_len)
            .map_err(|_| "invalid scrypt parameters".to_string())?;
        let mut out = vec![0u8; out_len];
        scrypt::scrypt(&password, &salt, &params, &mut out)
            .map_err(|_| "scrypt derivation failed".to_string())?;
        Ok(out)
    }

    pub fn zeroize_bytes(mut buffer: Vec<u8>) -> Vec<u8> {
        use zeroize::Zeroize as _;
        buffer.as_mut_slice().zeroize(); buffer
    }

    pub fn derive_ed25519_public_key(seed: Vec<u8>) -> Result<Vec<u8>, String> {
        let arr: [u8; 32] = seed
            .as_slice()
            .try_into()
            .map_err(|_| "Ed25519 seed must be 32 bytes".to_string())?;
        let signing = ed25519_dalek::SigningKey::from_bytes(&arr);
        Ok(signing.verifying_key().to_bytes().to_vec())
    }

    pub fn derive_x25519_public_key(private_key: Vec<u8>) -> Result<Vec<u8>, String> {
        let arr: [u8; 32] = private_key
            .as_slice()
            .try_into()
            .map_err(|_| "X25519 private key must be 32 bytes".to_string())?;
        let secret = x25519_dalek::StaticSecret::from(arr);
        Ok(x25519_dalek::PublicKey::from(&secret).to_bytes().to_vec())
    }

    pub fn ecdh_generate_private_pem(curve_name: String) -> Result<String, String> {
        match curve_name.as_str() {
            "p256" => {
                use p256::pkcs8::EncodePrivateKey;
                p256::SecretKey::random(&mut rand::rngs::OsRng)
                    .to_pkcs8_pem(p256::pkcs8::LineEnding::LF)
                    .map(|pem| pem.to_string())
                    .map_err(|_| "P-256 PKCS#8 encode failed".to_string())
            }
            "p384" => {
                use p384::pkcs8::EncodePrivateKey;
                p384::SecretKey::random(&mut rand::rngs::OsRng)
                    .to_pkcs8_pem(p384::pkcs8::LineEnding::LF)
                    .map(|pem| pem.to_string())
                    .map_err(|_| "P-384 PKCS#8 encode failed".to_string())
            }
            other => Err(format!("unsupported ECDH curve: {}", other)),
        }
    }

    pub fn ecdh_generate_keypair_pems(curve_name: String) -> Result<Vec<String>, String> {
        let private_pem = ecdh_generate_private_pem(curve_name)?;
        let public_pem = ecdh_derive_public_pem(private_pem.clone())?;
        Ok(vec![private_pem, public_pem])
    }

    pub fn ecdh_derive_public_pem(private_key_pem: String) -> Result<String, String> {
        if let Ok(secret) =
            <p256::SecretKey as p256::pkcs8::DecodePrivateKey>::from_pkcs8_pem(&private_key_pem)
        {
            return <p256::PublicKey as p256::pkcs8::EncodePublicKey>::to_public_key_pem(
                &secret.public_key(),
                p256::pkcs8::LineEnding::LF,
            )
            .map_err(|_| "P-256 SPKI encode failed".to_string());
        }
        if let Ok(secret) =
            <p384::SecretKey as p384::pkcs8::DecodePrivateKey>::from_pkcs8_pem(&private_key_pem)
        {
            return <p384::PublicKey as p384::pkcs8::EncodePublicKey>::to_public_key_pem(
                &secret.public_key(),
                p384::pkcs8::LineEnding::LF,
            )
            .map_err(|_| "P-384 SPKI encode failed".to_string());
        }
        Err("invalid ECDH private key PEM".to_string())
    }

    pub fn ecdh_compute_shared_secret(
        private_key_pem: String,
        peer_public_key_pem: String,
    ) -> Result<Vec<u8>, String> {
        if let (Ok(priv_key), Ok(pub_key)) = (
            <p256::SecretKey as p256::pkcs8::DecodePrivateKey>::from_pkcs8_pem(&private_key_pem),
            <p256::PublicKey as p256::pkcs8::DecodePublicKey>::from_public_key_pem(
                &peer_public_key_pem,
            ),
        ) {
            let shared = p256::ecdh::diffie_hellman(priv_key.to_nonzero_scalar(), pub_key.as_affine());
            return Ok(shared.raw_secret_bytes().to_vec());
        }
        if let (Ok(priv_key), Ok(pub_key)) = (
            <p384::SecretKey as p384::pkcs8::DecodePrivateKey>::from_pkcs8_pem(&private_key_pem),
            <p384::PublicKey as p384::pkcs8::DecodePublicKey>::from_public_key_pem(
                &peer_public_key_pem,
            ),
        ) {
            let shared = p384::ecdh::diffie_hellman(priv_key.to_nonzero_scalar(), pub_key.as_affine());
            return Ok(shared.raw_secret_bytes().to_vec());
        }
        Err("ECDH key agreement failed or mismatched curves".to_string())
    }

    pub fn ecdsa_generate_private_pem(curve_name: String) -> Result<String, String> {
        match curve_name.as_str() {
            "p256" => {
                use p256::pkcs8::EncodePrivateKey;
                p256::SecretKey::random(&mut rand::rngs::OsRng)
                    .to_pkcs8_pem(p256::pkcs8::LineEnding::LF)
                    .map(|pem| pem.to_string())
                    .map_err(|_| "P-256 PKCS#8 encode failed".to_string())
            }
            "p384" => {
                use p384::pkcs8::EncodePrivateKey;
                p384::SecretKey::random(&mut rand::rngs::OsRng)
                    .to_pkcs8_pem(p384::pkcs8::LineEnding::LF)
                    .map(|pem| pem.to_string())
                    .map_err(|_| "P-384 PKCS#8 encode failed".to_string())
            }
            "p521" => {
                use p521::pkcs8::EncodePrivateKey;
                p521::SecretKey::random(&mut rand::rngs::OsRng)
                    .to_pkcs8_pem(p521::pkcs8::LineEnding::LF)
                    .map(|pem| pem.to_string())
                    .map_err(|_| "P-521 PKCS#8 encode failed".to_string())
            }
            "secp256k1" => {
                use k256::pkcs8::EncodePrivateKey;
                k256::SecretKey::random(&mut rand::rngs::OsRng)
                    .to_pkcs8_pem(k256::pkcs8::LineEnding::LF)
                    .map(|pem| pem.to_string())
                    .map_err(|_| "secp256k1 PKCS#8 encode failed".to_string())
            }
            other => Err(format!("unsupported ECDSA curve: {}", other)),
        }
    }

    pub fn ecdsa_generate_keypair_pems(curve_name: String) -> Result<Vec<String>, String> {
        let private_pem = ecdsa_generate_private_pem(curve_name)?;
        let public_pem = ecdsa_derive_public_pem(private_pem.clone())?;
        Ok(vec![private_pem, public_pem])
    }

    pub fn ecdsa_derive_public_pem(private_key_pem: String) -> Result<String, String> {
        if let Ok(secret) =
            <p256::SecretKey as p256::pkcs8::DecodePrivateKey>::from_pkcs8_pem(&private_key_pem)
        {
            return <p256::PublicKey as p256::pkcs8::EncodePublicKey>::to_public_key_pem(
                &secret.public_key(),
                p256::pkcs8::LineEnding::LF,
            )
            .map_err(|_| "P-256 SPKI encode failed".to_string());
        }
        if let Ok(secret) =
            <p384::SecretKey as p384::pkcs8::DecodePrivateKey>::from_pkcs8_pem(&private_key_pem)
        {
            return <p384::PublicKey as p384::pkcs8::EncodePublicKey>::to_public_key_pem(
                &secret.public_key(),
                p384::pkcs8::LineEnding::LF,
            )
            .map_err(|_| "P-384 SPKI encode failed".to_string());
        }
        if let Ok(secret) =
            <p521::SecretKey as p521::pkcs8::DecodePrivateKey>::from_pkcs8_pem(&private_key_pem)
        {
            return <p521::PublicKey as p521::pkcs8::EncodePublicKey>::to_public_key_pem(
                &secret.public_key(),
                p521::pkcs8::LineEnding::LF,
            )
            .map_err(|_| "P-521 SPKI encode failed".to_string());
        }
        if let Ok(secret) =
            <k256::SecretKey as k256::pkcs8::DecodePrivateKey>::from_pkcs8_pem(&private_key_pem)
        {
            return <k256::PublicKey as k256::pkcs8::EncodePublicKey>::to_public_key_pem(
                &secret.public_key(),
                k256::pkcs8::LineEnding::LF,
            )
            .map_err(|_| "secp256k1 SPKI encode failed".to_string());
        }
        Err("invalid ECDSA private key PEM".to_string())
    }

    pub fn ecdsa_sign_bytes(
        curve_name: String,
        private_key_pem: String,
        message: Vec<u8>,
    ) -> Result<Vec<u8>, String> {
        match curve_name.as_str() {
            "p256" => {
                use p256::ecdsa::signature::Signer;
                let secret = <p256::SecretKey as p256::pkcs8::DecodePrivateKey>::from_pkcs8_pem(
                    &private_key_pem,
                )
                .map_err(|_| "invalid P-256 private key PEM".to_string())?;
                let signer = p256::ecdsa::SigningKey::from(secret);
                let signature: p256::ecdsa::DerSignature = signer.sign(&message);
                Ok(signature.as_bytes().to_vec())
            }
            "p384" => {
                use p384::ecdsa::signature::Signer;
                let secret = <p384::SecretKey as p384::pkcs8::DecodePrivateKey>::from_pkcs8_pem(
                    &private_key_pem,
                )
                .map_err(|_| "invalid P-384 private key PEM".to_string())?;
                let signer = p384::ecdsa::SigningKey::from(secret);
                let signature: p384::ecdsa::DerSignature = signer.sign(&message);
                Ok(signature.as_bytes().to_vec())
            }
            "p521" => {
                use p521::ecdsa::signature::Signer;
                let secret = <p521::SecretKey as p521::pkcs8::DecodePrivateKey>::from_pkcs8_pem(
                    &private_key_pem,
                )
                .map_err(|_| "invalid P-521 private key PEM".to_string())?;
                let signer = p521::ecdsa::SigningKey::from_bytes(&secret.to_bytes())
                    .map_err(|_| "invalid P-521 signing scalar".to_string())?;
                let signature: p521::ecdsa::Signature = signer.sign(&message);
                Ok(signature.to_der().as_bytes().to_vec())
            }
            "secp256k1" => {
                use k256::ecdsa::signature::Signer;
                let secret = <k256::SecretKey as k256::pkcs8::DecodePrivateKey>::from_pkcs8_pem(
                    &private_key_pem,
                )
                .map_err(|_| "invalid secp256k1 private key PEM".to_string())?;
                let signer = k256::ecdsa::SigningKey::from(secret);
                let signature: k256::ecdsa::DerSignature = signer.sign(&message);
                Ok(signature.as_bytes().to_vec())
            }
            other => Err(format!("unsupported ECDSA curve: {}", other)),
        }
    }

    pub fn ecdsa_verify_bytes(
        curve_name: String,
        public_key_pem: String,
        message: Vec<u8>,
        signature: Vec<u8>,
    ) -> bool {
        match curve_name.as_str() {
            "p256" => {
                use p256::ecdsa::signature::Verifier;
                match (
                    <p256::PublicKey as p256::pkcs8::DecodePublicKey>::from_public_key_pem(
                        &public_key_pem,
                    ),
                    p256::ecdsa::DerSignature::try_from(signature.as_slice()),
                ) {
                    (Ok(key), Ok(sig)) => {
                        p256::ecdsa::VerifyingKey::from(key).verify(&message, &sig).is_ok()
                    }
                    _ => false,
                }
            }
            "p384" => {
                use p384::ecdsa::signature::Verifier;
                match (
                    <p384::PublicKey as p384::pkcs8::DecodePublicKey>::from_public_key_pem(
                        &public_key_pem,
                    ),
                    p384::ecdsa::DerSignature::try_from(signature.as_slice()),
                ) {
                    (Ok(key), Ok(sig)) => {
                        p384::ecdsa::VerifyingKey::from(key).verify(&message, &sig).is_ok()
                    }
                    _ => false,
                }
            }
            "p521" => {
                use p521::ecdsa::signature::Verifier;
                match (
                    <p521::PublicKey as p521::pkcs8::DecodePublicKey>::from_public_key_pem(
                        &public_key_pem,
                    ),
                    p521::ecdsa::Signature::from_der(signature.as_slice()),
                ) {
                    (Ok(key), Ok(sig)) => {
                        p521::ecdsa::VerifyingKey::from_affine(*key.as_affine())
                            .map(|verifier| verifier.verify(&message, &sig).is_ok())
                            .unwrap_or(false)
                    }
                    _ => false,
                }
            }
            "secp256k1" => {
                use k256::ecdsa::signature::Verifier;
                match (
                    <k256::PublicKey as k256::pkcs8::DecodePublicKey>::from_public_key_pem(
                        &public_key_pem,
                    ),
                    k256::ecdsa::DerSignature::try_from(signature.as_slice()),
                ) {
                    (Ok(key), Ok(sig)) => {
                        k256::ecdsa::VerifyingKey::from(key).verify(&message, &sig).is_ok()
                    }
                    _ => false,
                }
            }
            _ => false,
        }
    }

    pub fn rsa_generate_private_pem(modulus_bits: i64) -> Result<String, String> {
        use ::rsa::pkcs8::EncodePrivateKey;
        if modulus_bits < 2048 || modulus_bits > 8192 {
            return Err("RSA modulus must be between 2048 and 8192 bits".to_string());
        }
        let private = ::rsa::RsaPrivateKey::new(&mut rand::rngs::OsRng, modulus_bits as usize)
            .map_err(|_| "failed to generate RSA keypair".to_string())?;
        private
            .to_pkcs8_pem(::rsa::pkcs8::LineEnding::LF)
            .map(|pem| pem.to_string())
            .map_err(|_| "RSA PKCS#8 encode failed".to_string())
    }

    pub fn rsa_derive_public_pem(private_key_pem: String) -> Result<String, String> {
        use ::rsa::pkcs8::{DecodePrivateKey, EncodePublicKey};
        let private = ::rsa::RsaPrivateKey::from_pkcs8_pem(&private_key_pem)
            .map_err(|_| "invalid RSA private key PEM".to_string())?;
        let public = ::rsa::RsaPublicKey::from(&private);
        public
            .to_public_key_pem(::rsa::pkcs8::LineEnding::LF)
            .map_err(|_| "RSA SPKI encode failed".to_string())
    }

    pub fn rsa_sign_bytes(
        private_key_pem: String,
        message: Vec<u8>,
        padding_name: String,
    ) -> Result<Vec<u8>, String> {
        use ::rsa::pkcs8::DecodePrivateKey;
        use ::rsa::signature::{RandomizedSigner, SignatureEncoding};
        let private = ::rsa::RsaPrivateKey::from_pkcs8_pem(&private_key_pem)
            .map_err(|_| "invalid RSA private key PEM".to_string())?;
        if padding_name == "pkcs1" {
            let signer = ::rsa::pkcs1v15::SigningKey::<sha2::Sha256>::new(private);
            Ok(signer.sign_with_rng(&mut rand::rngs::OsRng, &message).to_vec())
        } else {
            let signer = ::rsa::pss::BlindedSigningKey::<sha2::Sha256>::new(private);
            Ok(signer.sign_with_rng(&mut rand::rngs::OsRng, &message).to_vec())
        }
    }

    pub fn rsa_verify_bytes(
        public_key_pem: String,
        message: Vec<u8>,
        signature: Vec<u8>,
        padding_name: String,
    ) -> bool {
        use ::rsa::pkcs8::DecodePublicKey;
        use ::rsa::signature::Verifier;
        let public = match ::rsa::RsaPublicKey::from_public_key_pem(&public_key_pem) {
            Ok(key) => key,
            Err(_) => return false,
        };
        if padding_name == "pkcs1" {
            let verifier = ::rsa::pkcs1v15::VerifyingKey::<sha2::Sha256>::new(public);
            match ::rsa::pkcs1v15::Signature::try_from(signature.as_slice()) {
                Ok(sig) => verifier.verify(&message, &sig).is_ok(),
                Err(_) => false,
            }
        } else {
            let verifier = ::rsa::pss::VerifyingKey::<sha2::Sha256>::new(public);
            match ::rsa::pss::Signature::try_from(signature.as_slice()) {
                Ok(sig) => verifier.verify(&message, &sig).is_ok(),
                Err(_) => false,
            }
        }
    }

    pub fn rsa_encrypt_bytes(
        public_key_pem: String,
        plaintext: Vec<u8>,
        padding_name: String,
    ) -> Result<Vec<u8>, String> {
        use ::rsa::pkcs8::DecodePublicKey;
        let public = ::rsa::RsaPublicKey::from_public_key_pem(&public_key_pem)
            .map_err(|_| "invalid RSA public key PEM".to_string())?;
        if padding_name == "pkcs1" {
            public
                .encrypt(&mut rand::rngs::OsRng, ::rsa::Pkcs1v15Encrypt, &plaintext)
                .map_err(|_| "RSA PKCS#1 encryption failed".to_string())
        } else {
            public
                .encrypt(&mut rand::rngs::OsRng, ::rsa::Oaep::new::<sha2::Sha256>(), &plaintext)
                .map_err(|_| "RSA OAEP encryption failed".to_string())
        }
    }

    pub fn rsa_decrypt_bytes(
        private_key_pem: String,
        ciphertext: Vec<u8>,
        padding_name: String,
    ) -> Result<Vec<u8>, String> {
        use ::rsa::pkcs8::DecodePrivateKey;
        let private = ::rsa::RsaPrivateKey::from_pkcs8_pem(&private_key_pem)
            .map_err(|_| "invalid RSA private key PEM".to_string())?;
        if padding_name == "pkcs1" {
            private
                .decrypt(::rsa::Pkcs1v15Encrypt, &ciphertext)
                .map_err(|_| "RSA PKCS#1 decryption failed".to_string())
        } else {
            private
                .decrypt(::rsa::Oaep::new::<sha2::Sha256>(), &ciphertext)
                .map_err(|_| "RSA OAEP decryption failed".to_string())
        }
    }
}
