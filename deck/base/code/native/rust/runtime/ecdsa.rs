// ECDSA over RustCrypto p256, p384, p521, and k256 crates.
// Reached only through @term/base/cryptography/ecdsa.
mod ecdsa {
    pub fn generate_private_pem(curve_name: String) -> String {
        match curve_name.as_str() {
            "p384" => {
                use p384::pkcs8::EncodePrivateKey;
                p384::SecretKey::random(&mut rand::rngs::OsRng)
                    .to_pkcs8_pem(p384::pkcs8::LineEnding::LF)
                    .map(|pem| pem.to_string())
                    .expect("P-384 PKCS#8 encode failed")
            }
            "p521" => {
                use p521::pkcs8::EncodePrivateKey;
                p521::SecretKey::random(&mut rand::rngs::OsRng)
                    .to_pkcs8_pem(p521::pkcs8::LineEnding::LF)
                    .map(|pem| pem.to_string())
                    .expect("P-521 PKCS#8 encode failed")
            }
            "secp256k1" => {
                use k256::pkcs8::EncodePrivateKey;
                k256::SecretKey::random(&mut rand::rngs::OsRng)
                    .to_pkcs8_pem(k256::pkcs8::LineEnding::LF)
                    .map(|pem| pem.to_string())
                    .expect("secp256k1 PKCS#8 encode failed")
            }
            _ => {
                use p256::pkcs8::EncodePrivateKey;
                p256::SecretKey::random(&mut rand::rngs::OsRng)
                    .to_pkcs8_pem(p256::pkcs8::LineEnding::LF)
                    .map(|pem| pem.to_string())
                    .expect("P-256 PKCS#8 encode failed")
            }
        }
    }

    pub fn derive_public_pem(private_key_pem: String) -> String {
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
        } else if let Ok(secret) = <p521::SecretKey as p521::pkcs8::DecodePrivateKey>::from_pkcs8_pem(&private_key_pem) {
            <p521::PublicKey as p521::pkcs8::EncodePublicKey>::to_public_key_pem(
                &secret.public_key(),
                p521::pkcs8::LineEnding::LF,
            )
            .expect("P-521 SPKI encode failed")
        } else if let Ok(secret) = <k256::SecretKey as k256::pkcs8::DecodePrivateKey>::from_pkcs8_pem(&private_key_pem) {
            <k256::PublicKey as k256::pkcs8::EncodePublicKey>::to_public_key_pem(
                &secret.public_key(),
                k256::pkcs8::LineEnding::LF,
            )
            .expect("secp256k1 SPKI encode failed")
        } else {
            panic!("invalid ECDSA private key PEM")
        }
    }

    pub fn sign_bytes(curve_name: String, private_key_pem: String, message: Vec<u8>) -> Vec<u8> {
        match curve_name.as_str() {
            "p384" => {
                use p384::ecdsa::signature::Signer;
                let secret = <p384::SecretKey as p384::pkcs8::DecodePrivateKey>::from_pkcs8_pem(&private_key_pem)
                    .expect("invalid P-384 private key PEM");
                let signer = p384::ecdsa::SigningKey::from(secret);
                let signature: p384::ecdsa::DerSignature = signer.sign(&message);
                signature.as_bytes().to_vec()
            }
            "p521" => {
                use p521::ecdsa::signature::Signer;
                let secret = <p521::SecretKey as p521::pkcs8::DecodePrivateKey>::from_pkcs8_pem(&private_key_pem)
                    .expect("invalid P-521 private key PEM");
                let signer = p521::ecdsa::SigningKey::from(secret);
                let signature: p521::ecdsa::DerSignature = signer.sign(&message);
                signature.as_bytes().to_vec()
            }
            "secp256k1" => {
                use k256::ecdsa::signature::Signer;
                let secret = <k256::SecretKey as k256::pkcs8::DecodePrivateKey>::from_pkcs8_pem(&private_key_pem)
                    .expect("invalid secp256k1 private key PEM");
                let signer = k256::ecdsa::SigningKey::from(secret);
                let signature: k256::ecdsa::DerSignature = signer.sign(&message);
                signature.as_bytes().to_vec()
            }
            _ => {
                use p256::ecdsa::signature::Signer;
                let secret = <p256::SecretKey as p256::pkcs8::DecodePrivateKey>::from_pkcs8_pem(&private_key_pem)
                    .expect("invalid P-256 private key PEM");
                let signer = p256::ecdsa::SigningKey::from(secret);
                let signature: p256::ecdsa::DerSignature = signer.sign(&message);
                signature.as_bytes().to_vec()
            }
        }
    }

    pub fn verify_bytes(
        curve_name: String,
        public_key_pem: String,
        message: Vec<u8>,
        signature: Vec<u8>,
    ) -> bool {
        match curve_name.as_str() {
            "p384" => {
                use p384::ecdsa::signature::Verifier;
                match (
                    <p384::PublicKey as p384::pkcs8::DecodePublicKey>::from_public_key_pem(&public_key_pem),
                    p384::ecdsa::DerSignature::try_from(signature.as_slice()),
                ) {
                    (Ok(key), Ok(sig)) => p384::ecdsa::VerifyingKey::from(key).verify(&message, &sig).is_ok(),
                    _ => false,
                }
            }
            "p521" => {
                use p521::ecdsa::signature::Verifier;
                match (
                    <p521::PublicKey as p521::pkcs8::DecodePublicKey>::from_public_key_pem(&public_key_pem),
                    p521::ecdsa::DerSignature::try_from(signature.as_slice()),
                ) {
                    (Ok(key), Ok(sig)) => p521::ecdsa::VerifyingKey::from(key).verify(&message, &sig).is_ok(),
                    _ => false,
                }
            }
            "secp256k1" => {
                use k256::ecdsa::signature::Verifier;
                match (
                    <k256::PublicKey as k256::pkcs8::DecodePublicKey>::from_public_key_pem(&public_key_pem),
                    k256::ecdsa::DerSignature::try_from(signature.as_slice()),
                ) {
                    (Ok(key), Ok(sig)) => k256::ecdsa::VerifyingKey::from(key).verify(&message, &sig).is_ok(),
                    _ => false,
                }
            }
            _ => {
                use p256::ecdsa::signature::Verifier;
                match (
                    <p256::PublicKey as p256::pkcs8::DecodePublicKey>::from_public_key_pem(&public_key_pem),
                    p256::ecdsa::DerSignature::try_from(signature.as_slice()),
                ) {
                    (Ok(key), Ok(sig)) => p256::ecdsa::VerifyingKey::from(key).verify(&message, &sig).is_ok(),
                    _ => false,
                }
            }
        }
    }
}
