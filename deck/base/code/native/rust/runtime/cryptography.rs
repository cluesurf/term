// Extended cryptographic primitives over RustCrypto crates (aes-gcm, chacha20poly1305,
// aes, cbc, ctr, sha2, sha3, blake2, sha1, md5, hmac, scrypt, ed25519-dalek,
// x25519-dalek, p256, p384). Reached only through @term/base/cryptography/*.
mod cryptography {
    pub fn seal_aes_gcm(
        key: Vec<u8>,
        nonce: Vec<u8>,
        plaintext: Vec<u8>,
        associated_data: Vec<u8>,
    ) -> Vec<u8> {
        use aes_gcm::aead::{Aead, KeyInit, Payload};
        let payload = Payload { msg: plaintext.as_slice(), aad: associated_data.as_slice() };
        if key.len() == 16 {
            let cipher = aes_gcm::Aes128Gcm::new(aes_gcm::Key::<aes_gcm::Aes128Gcm>::from_slice(&key));
            cipher.encrypt(aes_gcm::Nonce::from_slice(&nonce), payload).expect("AES-128-GCM encrypt failed")
        } else {
            let cipher = aes_gcm::Aes256Gcm::new(aes_gcm::Key::<aes_gcm::Aes256Gcm>::from_slice(&key));
            cipher.encrypt(aes_gcm::Nonce::from_slice(&nonce), payload).expect("AES-256-GCM encrypt failed")
        }
    }

    pub fn open_aes_gcm(
        key: Vec<u8>,
        nonce: Vec<u8>,
        ciphertext: Vec<u8>,
        associated_data: Vec<u8>,
    ) -> Vec<u8> {
        use aes_gcm::aead::{Aead, KeyInit, Payload};
        let payload = Payload { msg: ciphertext.as_slice(), aad: associated_data.as_slice() };
        if key.len() == 16 {
            let cipher = aes_gcm::Aes128Gcm::new(aes_gcm::Key::<aes_gcm::Aes128Gcm>::from_slice(&key));
            cipher.decrypt(aes_gcm::Nonce::from_slice(&nonce), payload).expect("AES-128-GCM authentication failed")
        } else {
            let cipher = aes_gcm::Aes256Gcm::new(aes_gcm::Key::<aes_gcm::Aes256Gcm>::from_slice(&key));
            cipher.decrypt(aes_gcm::Nonce::from_slice(&nonce), payload).expect("AES-256-GCM authentication failed")
        }
    }

    pub fn seal_chacha20_poly1305(
        key: Vec<u8>,
        nonce: Vec<u8>,
        plaintext: Vec<u8>,
        associated_data: Vec<u8>,
    ) -> Vec<u8> {
        use chacha20poly1305::aead::{Aead, KeyInit, Payload};
        let cipher = chacha20poly1305::ChaCha20Poly1305::new(chacha20poly1305::Key::from_slice(&key));
        cipher
            .encrypt(
                chacha20poly1305::Nonce::from_slice(&nonce),
                Payload { msg: plaintext.as_slice(), aad: associated_data.as_slice() },
            )
            .expect("ChaCha20-Poly1305 encrypt failed")
    }

    pub fn open_chacha20_poly1305(
        key: Vec<u8>,
        nonce: Vec<u8>,
        ciphertext: Vec<u8>,
        associated_data: Vec<u8>,
    ) -> Vec<u8> {
        use chacha20poly1305::aead::{Aead, KeyInit, Payload};
        let cipher = chacha20poly1305::ChaCha20Poly1305::new(chacha20poly1305::Key::from_slice(&key));
        cipher
            .decrypt(
                chacha20poly1305::Nonce::from_slice(&nonce),
                Payload { msg: ciphertext.as_slice(), aad: associated_data.as_slice() },
            )
            .expect("ChaCha20-Poly1305 authentication failed")
    }

    pub fn encrypt_aes_cbc(
        key: Vec<u8>,
        initialization_vector: Vec<u8>,
        plaintext: Vec<u8>,
        use_padding: bool,
    ) -> Vec<u8> {
        use cbc::cipher::{BlockEncryptMut, KeyIvInit};
        if key.len() == 16 {
            let enc = cbc::Encryptor::<aes::Aes128>::new_from_slices(&key, &initialization_vector)
                .expect("invalid AES-128-CBC key/iv");
            if use_padding {
                enc.encrypt_padded_vec_mut::<cbc::cipher::block_padding::Pkcs7>(&plaintext)
            } else {
                enc.encrypt_padded_vec_mut::<cbc::cipher::block_padding::NoPadding>(&plaintext)
            }
        } else {
            let enc = cbc::Encryptor::<aes::Aes256>::new_from_slices(&key, &initialization_vector)
                .expect("invalid AES-256-CBC key/iv");
            if use_padding {
                enc.encrypt_padded_vec_mut::<cbc::cipher::block_padding::Pkcs7>(&plaintext)
            } else {
                enc.encrypt_padded_vec_mut::<cbc::cipher::block_padding::NoPadding>(&plaintext)
            }
        }
    }

    pub fn decrypt_aes_cbc(
        key: Vec<u8>,
        initialization_vector: Vec<u8>,
        ciphertext: Vec<u8>,
        use_padding: bool,
    ) -> Vec<u8> {
        use cbc::cipher::{BlockDecryptMut, KeyIvInit};
        if key.len() == 16 {
            let dec = cbc::Decryptor::<aes::Aes128>::new_from_slices(&key, &initialization_vector)
                .expect("invalid AES-128-CBC key/iv");
            if use_padding {
                dec.decrypt_padded_vec_mut::<cbc::cipher::block_padding::Pkcs7>(&ciphertext)
                    .expect("invalid PKCS#7 padding")
            } else {
                dec.decrypt_padded_vec_mut::<cbc::cipher::block_padding::NoPadding>(&ciphertext)
                    .expect("AES-128-CBC decrypt failed")
            }
        } else {
            let dec = cbc::Decryptor::<aes::Aes256>::new_from_slices(&key, &initialization_vector)
                .expect("invalid AES-256-CBC key/iv");
            if use_padding {
                dec.decrypt_padded_vec_mut::<cbc::cipher::block_padding::Pkcs7>(&ciphertext)
                    .expect("invalid PKCS#7 padding")
            } else {
                dec.decrypt_padded_vec_mut::<cbc::cipher::block_padding::NoPadding>(&ciphertext)
                    .expect("AES-256-CBC decrypt failed")
            }
        }
    }

    pub fn transform_aes_ctr(
        key: Vec<u8>,
        initialization_vector: Vec<u8>,
        mut input: Vec<u8>,
    ) -> Vec<u8> {
        use ctr::cipher::{KeyIvInit, StreamCipher};
        let mut cipher = ctr::Ctr128BE::<aes::Aes256>::new_from_slices(&key, &initialization_vector)
            .expect("invalid AES-256-CTR key/iv");
        cipher.apply_keystream(&mut input);
        input
    }

    pub fn digest_by_name(algorithm_name: String, input: Vec<u8>) -> Vec<u8> {
        use sha2::Digest as _;
        match algorithm_name.as_str() {
            "sha256" => sha2::Sha256::digest(&input).to_vec(),
            "sha384" => sha2::Sha384::digest(&input).to_vec(),
            "sha512" => sha2::Sha512::digest(&input).to_vec(),
            "sha3-256" => sha3::Sha3_256::digest(&input).to_vec(),
            "sha3-384" => sha3::Sha3_384::digest(&input).to_vec(),
            "sha3-512" => sha3::Sha3_512::digest(&input).to_vec(),
            "blake2b512" => blake2::Blake2b512::digest(&input).to_vec(),
            "blake2s256" => blake2::Blake2s256::digest(&input).to_vec(),
            "sha1" => sha1::Sha1::digest(&input).to_vec(),
            "md5" => ::md5::Md5::digest(&input).to_vec(),
            other => panic!("unsupported digest algorithm: {}", other),
        }
    }

    pub fn hmac_by_name(algorithm_name: String, key: Vec<u8>, data: Vec<u8>) -> Vec<u8> {
        use hmac::Mac as _;
        match algorithm_name.as_str() {
            "sha256" => {
                let mut mac = hmac::Hmac::<sha2::Sha256>::new_from_slice(&key).expect("HMAC-SHA256 key error");
                mac.update(&data);
                mac.finalize().into_bytes().to_vec()
            }
            "sha384" => {
                let mut mac = hmac::Hmac::<sha2::Sha384>::new_from_slice(&key).expect("HMAC-SHA384 key error");
                mac.update(&data);
                mac.finalize().into_bytes().to_vec()
            }
            "sha512" => {
                let mut mac = hmac::Hmac::<sha2::Sha512>::new_from_slice(&key).expect("HMAC-SHA512 key error");
                mac.update(&data);
                mac.finalize().into_bytes().to_vec()
            }
            "sha3-256" => {
                let mut mac = hmac::Hmac::<sha3::Sha3_256>::new_from_slice(&key).expect("HMAC-SHA3-256 key error");
                mac.update(&data);
                mac.finalize().into_bytes().to_vec()
            }
            "sha3-512" => {
                let mut mac = hmac::Hmac::<sha3::Sha3_512>::new_from_slice(&key).expect("HMAC-SHA3-512 key error");
                mac.update(&data);
                mac.finalize().into_bytes().to_vec()
            }
            other => panic!("unsupported HMAC algorithm: {}", other),
        }
    }

    fn hkdf_expand<D: sha2::Digest + hmac::digest::core_api::BlockSizeUser>(
        secret: &[u8],
        salt: &[u8],
        info: &[u8],
        out_len: usize,
    ) -> Vec<u8>
    where
        hmac::Hmac<D>: hmac::Mac + hmac::digest::KeyInit,
    {
        use hmac::Mac as _;
        let hash_len = <D as sha2::Digest>::output_size();
        assert!(out_len <= 255 * hash_len, "HKDF output length exceeds RFC 5869 maximum");
        let zero_salt = vec![0u8; hash_len];
        let effective_salt = if salt.is_empty() { zero_salt.as_slice() } else { salt };
        let mut extract = <hmac::Hmac<D> as hmac::digest::KeyInit>::new_from_slice(effective_salt).unwrap();
        extract.update(secret);
        let prk = extract.finalize().into_bytes();
        let mut out = Vec::with_capacity(out_len);
        let mut prev: Vec<u8> = Vec::new();
        let mut counter: u8 = 1;
        while out.len() < out_len {
            let mut expand = <hmac::Hmac<D> as hmac::digest::KeyInit>::new_from_slice(&prk).unwrap();
            expand.update(&prev);
            expand.update(info);
            expand.update(&[counter]);
            prev = expand.finalize().into_bytes().to_vec();
            out.extend_from_slice(&prev);
            counter = counter.wrapping_add(1);
        }
        out.truncate(out_len);
        out
    }

    pub fn hkdf_by_name(
        algorithm_name: String,
        secret: Vec<u8>,
        salt: Vec<u8>,
        context: Vec<u8>,
        length: i64,
    ) -> Vec<u8> {
        let out_len = length.max(0) as usize;
        match algorithm_name.as_str() {
            "sha256" => hkdf_expand::<sha2::Sha256>(&secret, &salt, &context, out_len),
            "sha384" => hkdf_expand::<sha2::Sha384>(&secret, &salt, &context, out_len),
            "sha512" => hkdf_expand::<sha2::Sha512>(&secret, &salt, &context, out_len),
            other => panic!("unsupported HKDF algorithm: {}", other),
        }
    }

    fn pbkdf2_expand<D: sha2::Digest + hmac::digest::core_api::BlockSizeUser>(
        password: &[u8],
        salt: &[u8],
        rounds: u32,
        out_len: usize,
    ) -> Vec<u8>
    where
        hmac::Hmac<D>: hmac::Mac + hmac::digest::KeyInit,
    {
        use hmac::Mac as _;
        let mut out = Vec::with_capacity(out_len);
        let mut block: u32 = 1;
        while out.len() < out_len {
            let mut mac = <hmac::Hmac<D> as hmac::digest::KeyInit>::new_from_slice(password).unwrap();
            mac.update(salt);
            mac.update(&block.to_be_bytes());
            let mut u = mac.finalize().into_bytes().to_vec();
            let mut t = u.clone();
            for _ in 1..rounds {
                let mut next = <hmac::Hmac<D> as hmac::digest::KeyInit>::new_from_slice(password).unwrap();
                next.update(&u);
                u = next.finalize().into_bytes().to_vec();
                for (a, b) in t.iter_mut().zip(u.iter()) {
                    *a ^= b;
                }
            }
            out.extend_from_slice(&t);
            block += 1;
        }
        out.truncate(out_len);
        out
    }

    pub fn pbkdf2_by_name(
        algorithm_name: String,
        password: Vec<u8>,
        salt: Vec<u8>,
        iterations: i64,
        length: i64,
    ) -> Vec<u8> {
        let rounds = iterations.max(1) as u32;
        let out_len = length.max(0) as usize;
        match algorithm_name.as_str() {
            "sha256" => pbkdf2_expand::<sha2::Sha256>(&password, &salt, rounds, out_len),
            "sha512" => pbkdf2_expand::<sha2::Sha512>(&password, &salt, rounds, out_len),
            other => panic!("unsupported PBKDF2 algorithm: {}", other),
        }
    }

    pub fn scrypt_derive(
        password: Vec<u8>,
        salt: Vec<u8>,
        cost: i64,
        block_size: i64,
        parallelism: i64,
        length: i64,
    ) -> Vec<u8> {
        let n = cost as u64;
        let log_n = n.trailing_zeros() as u8;
        let r = block_size as u32;
        let p = parallelism as u32;
        let out_len = length as usize;
        let params = scrypt::Params::new(log_n, r, p, out_len).expect("invalid scrypt parameters");
        let mut out = vec![0u8; out_len];
        scrypt::scrypt(&password, &salt, &params, &mut out).expect("scrypt derivation failed");
        out
    }

    pub fn zeroize_bytes(mut buffer: Vec<u8>) {
        for byte in buffer.iter_mut() {
            unsafe { std::ptr::write_volatile(byte, 0u8) };
        }
        std::sync::atomic::compiler_fence(std::sync::atomic::Ordering::SeqCst);
    }

    pub fn derive_ed25519_public_key(seed: Vec<u8>) -> Vec<u8> {
        let arr: [u8; 32] = seed.as_slice().try_into().expect("Ed25519 seed must be 32 bytes");
        let signing = ed25519_dalek::SigningKey::from_bytes(&arr);
        signing.verifying_key().to_bytes().to_vec()
    }

    pub fn derive_x25519_public_key(private_key: Vec<u8>) -> Vec<u8> {
        let arr: [u8; 32] = private_key.as_slice().try_into().expect("X25519 private key must be 32 bytes");
        let secret = x25519_dalek::StaticSecret::from(arr);
        x25519_dalek::PublicKey::from(&secret).to_bytes().to_vec()
    }

    pub fn ecdh_generate_private_pem(curve_name: String) -> String {
        if curve_name == "p384" {
            use p384::pkcs8::EncodePrivateKey;
            p384::SecretKey::random(&mut rand::rngs::OsRng)
                .to_pkcs8_pem(p384::pkcs8::LineEnding::LF)
                .map(|pem| pem.to_string())
                .expect("P-384 PKCS#8 encode failed")
        } else {
            use p256::pkcs8::EncodePrivateKey;
            p256::SecretKey::random(&mut rand::rngs::OsRng)
                .to_pkcs8_pem(p256::pkcs8::LineEnding::LF)
                .map(|pem| pem.to_string())
                .expect("P-256 PKCS#8 encode failed")
        }
    }

    pub fn ecdh_derive_public_pem(private_key_pem: String) -> String {
        if let Ok(secret) = <p256::SecretKey as p256::pkcs8::DecodePrivateKey>::from_pkcs8_pem(&private_key_pem) {
            <p256::PublicKey as p256::pkcs8::EncodePublicKey>::to_public_key_pem(
                &secret.public_key(),
                p256::pkcs8::LineEnding::LF,
            )
            .expect("P-256 SPKI encode failed")
        } else if let Ok(secret) = <p384::SecretKey as p384::pkcs8::DecodePrivateKey>::from_pkcs8_pem(&private_key_pem) {
            <p384::PublicKey as p384::pkcs8::EncodePublicKey>::to_public_key_pem(
                &secret.public_key(),
                p384::pkcs8::LineEnding::LF,
            )
            .expect("P-384 SPKI encode failed")
        } else {
            panic!("invalid ECDH private key PEM")
        }
    }

    pub fn ecdh_compute_shared_secret(private_key_pem: String, peer_public_key_pem: String) -> Vec<u8> {
        if let (Ok(priv_key), Ok(pub_key)) = (
            <p256::SecretKey as p256::pkcs8::DecodePrivateKey>::from_pkcs8_pem(&private_key_pem),
            <p256::PublicKey as p256::pkcs8::DecodePublicKey>::from_public_key_pem(&peer_public_key_pem),
        ) {
            let shared = p256::ecdh::diffie_hellman(priv_key.to_nonzero_scalar(), pub_key.as_affine());
            shared.raw_secret_bytes().to_vec()
        } else if let (Ok(priv_key), Ok(pub_key)) = (
            <p384::SecretKey as p384::pkcs8::DecodePrivateKey>::from_pkcs8_pem(&private_key_pem),
            <p384::PublicKey as p384::pkcs8::DecodePublicKey>::from_public_key_pem(&peer_public_key_pem),
        ) {
            let shared = p384::ecdh::diffie_hellman(priv_key.to_nonzero_scalar(), pub_key.as_affine());
            shared.raw_secret_bytes().to_vec()
        } else {
            panic!("ECDH key agreement failed or mismatched curves")
        }
    }
}
