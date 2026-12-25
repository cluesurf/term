// minimal-shim-ok: thin aes-gcm crate wrapper returning fallible Result outcomes with zero panics
// AES-256-GCM over the aes-gcm crate. Key, nonce, plaintext, ciphertext and the additional authenticated data are raw
// bytes; the ciphertext carries the 16-byte GCM tag appended. Reached only through the public cipher API.
mod cipher {
    use aes_gcm::{Aes256Gcm, Nonce};
    use aes_gcm::aead::{Aead, KeyInit, Payload};

    pub fn is_error<T>(outcome: Result<T, String>) -> bool {
        outcome.is_err()
    }

    pub fn error_message<T>(outcome: Result<T, String>) -> String {
        outcome.err().unwrap_or_default()
    }

    pub fn unwrap_bytes(outcome: Result<Vec<u8>, String>) -> Vec<u8> {
        outcome.unwrap_or_default()
    }

    pub fn encrypt(
        key: Vec<u8>,
        nonce: Vec<u8>,
        plain: Vec<u8>,
        extra: Vec<u8>,
    ) -> Result<Vec<u8>, String> {
        if key.len() != 32 {
            return Err("AES-256-GCM key must be 32 bytes".to_string());
        }
        if nonce.len() != 12 {
            return Err("AES-256-GCM nonce must be 12 bytes".to_string());
        }
        let gcm = Aes256Gcm::new_from_slice(&key)
            .map_err(|_| "invalid AES-256-GCM key length".to_string())?;
        let nonce = Nonce::from_slice(&nonce);
        gcm.encrypt(nonce, Payload { msg: plain.as_ref(), aad: extra.as_ref() })
            .map_err(|_| "AES-256-GCM encryption failed".to_string())
    }

    pub fn decrypt(
        key: Vec<u8>,
        nonce: Vec<u8>,
        sealed: Vec<u8>,
        extra: Vec<u8>,
    ) -> Result<Vec<u8>, String> {
        if key.len() != 32 {
            return Err("AES-256-GCM key must be 32 bytes".to_string());
        }
        if nonce.len() != 12 {
            return Err("AES-256-GCM nonce must be 12 bytes".to_string());
        }
        if sealed.len() < 16 {
            return Err("AES-256-GCM ciphertext too short".to_string());
        }
        let gcm = Aes256Gcm::new_from_slice(&key)
            .map_err(|_| "invalid AES-256-GCM key length".to_string())?;
        let nonce = Nonce::from_slice(&nonce);
        gcm.decrypt(nonce, Payload { msg: sealed.as_ref(), aad: extra.as_ref() })
            .map_err(|_| "AES-256-GCM authentication failed".to_string())
    }

    pub fn opens(key: Vec<u8>, nonce: Vec<u8>, sealed: Vec<u8>, extra: Vec<u8>) -> bool {
        decrypt(key, nonce, sealed, extra).is_ok()
    }
}
