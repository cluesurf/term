// RSA over the RustCrypto rsa crate (2048/3072/4096-bit keys; PSS, OAEP-SHA256, PKCS#1 v1.5).
// Enforces a 2048-bit minimum modulus fail-closed. Reached only through @term/base/cryptography/rsa.
mod rsa {
    pub fn generate_private_pem(modulus_bits: i64) -> String {
        use ::rsa::pkcs8::EncodePrivateKey;
        assert!(modulus_bits >= 2048, "RSA modulus must be at least 2048 bits");
        let private = ::rsa::RsaPrivateKey::new(&mut rand::rngs::OsRng, modulus_bits as usize)
            .expect("failed to generate RSA keypair");
        private
            .to_pkcs8_pem(::rsa::pkcs8::LineEnding::LF)
            .map(|pem| pem.to_string())
            .expect("RSA PKCS#8 encode failed")
    }

    pub fn derive_public_pem(private_key_pem: String) -> String {
        use ::rsa::pkcs8::{DecodePrivateKey, EncodePublicKey};
        let private = ::rsa::RsaPrivateKey::from_pkcs8_pem(&private_key_pem)
            .expect("invalid RSA private key PEM");
        let public = ::rsa::RsaPublicKey::from(&private);
        public
            .to_public_key_pem(::rsa::pkcs8::LineEnding::LF)
            .expect("RSA SPKI encode failed")
    }

    pub fn sign_bytes(private_key_pem: String, message: Vec<u8>, padding_name: String) -> Vec<u8> {
        use ::rsa::pkcs8::DecodePrivateKey;
        use ::rsa::signature::{RandomizedSigner, SignatureEncoding};
        let private = ::rsa::RsaPrivateKey::from_pkcs8_pem(&private_key_pem)
            .expect("invalid RSA private key PEM");
        if padding_name == "pkcs1" {
            let signer = ::rsa::pkcs1v15::SigningKey::<sha2::Sha256>::new(private);
            signer.sign_with_rng(&mut rand::rngs::OsRng, &message).to_vec()
        } else {
            let signer = ::rsa::pss::BlindedSigningKey::<sha2::Sha256>::new(private);
            signer.sign_with_rng(&mut rand::rngs::OsRng, &message).to_vec()
        }
    }

    pub fn verify_bytes(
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

    pub fn encrypt_bytes(public_key_pem: String, plaintext: Vec<u8>, padding_name: String) -> Vec<u8> {
        use ::rsa::pkcs8::DecodePublicKey;
        let public = ::rsa::RsaPublicKey::from_public_key_pem(&public_key_pem)
            .expect("invalid RSA public key PEM");
        if padding_name == "pkcs1" {
            public
                .encrypt(&mut rand::rngs::OsRng, ::rsa::Pkcs1v15Encrypt, &plaintext)
                .expect("RSA PKCS#1 encryption failed")
        } else {
            public
                .encrypt(&mut rand::rngs::OsRng, ::rsa::Oaep::new::<sha2::Sha256>(), &plaintext)
                .expect("RSA OAEP encryption failed")
        }
    }

    pub fn decrypt_bytes(private_key_pem: String, ciphertext: Vec<u8>, padding_name: String) -> Vec<u8> {
        use ::rsa::pkcs8::DecodePrivateKey;
        let private = ::rsa::RsaPrivateKey::from_pkcs8_pem(&private_key_pem)
            .expect("invalid RSA private key PEM");
        if padding_name == "pkcs1" {
            private
                .decrypt(::rsa::Pkcs1v15Encrypt, &ciphertext)
                .expect("RSA PKCS#1 decryption failed")
        } else {
            private
                .decrypt(::rsa::Oaep::new::<sha2::Sha256>(), &ciphertext)
                .expect("RSA OAEP decryption failed")
        }
    }
}
