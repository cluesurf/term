// minimal-shim-ok: thin JDK AES-256-GCM wrapper with explicit key/nonce/ciphertext length guards
// AES-256-GCM over javax.crypto (built into the JDK, no extra dependency). Key, nonce, plaintext, ciphertext and the
// additional authenticated data are raw bytes (ByteArray). doFinal on encrypt appends the 128-bit (16-byte)
// authentication tag, so the output is ciphertext || tag, matching the other platforms. Fully qualified (no top-level
// imports) so the file can be prepended as a runtime prelude. Reached only through the public cipher API.
object cipher {
    fun encrypt(key: ByteArray, nonce: ByteArray, plain: ByteArray, extra: ByteArray): ByteArray {
        if (key.size != 32) {
            throw IllegalArgumentException("AES-256-GCM key must be 32 bytes")
        }
        if (nonce.size != 12) {
            throw IllegalArgumentException("AES-256-GCM nonce must be 12 bytes")
        }
        val instance = javax.crypto.Cipher.getInstance("AES/GCM/NoPadding")
        instance.init(
            javax.crypto.Cipher.ENCRYPT_MODE,
            javax.crypto.spec.SecretKeySpec(key, "AES"),
            javax.crypto.spec.GCMParameterSpec(128, nonce),
        )
        if (extra.isNotEmpty()) {
            instance.updateAAD(extra)
        }
        return instance.doFinal(plain)
    }
    fun decrypt(key: ByteArray, nonce: ByteArray, sealed: ByteArray, extra: ByteArray): ByteArray {
        if (key.size != 32) {
            throw IllegalArgumentException("AES-256-GCM key must be 32 bytes")
        }
        if (nonce.size != 12) {
            throw IllegalArgumentException("AES-256-GCM nonce must be 12 bytes")
        }
        if (sealed.size < 16) {
            throw IllegalArgumentException("AES-256-GCM ciphertext too short")
        }
        val instance = javax.crypto.Cipher.getInstance("AES/GCM/NoPadding")
        instance.init(
            javax.crypto.Cipher.DECRYPT_MODE,
            javax.crypto.spec.SecretKeySpec(key, "AES"),
            javax.crypto.spec.GCMParameterSpec(128, nonce),
        )
        if (extra.isNotEmpty()) {
            instance.updateAAD(extra)
        }
        return instance.doFinal(sealed)
    }
    // whether the sealed value opens under this key, nonce and extra: `decrypt` in Term asks first and raises
    // `refusal` when it does not. Throwable, never a bare Exception, which the program's own `exception` form shadows
    fun opens(key: ByteArray, nonce: ByteArray, sealed: ByteArray, extra: ByteArray): Boolean =
        try {
            decrypt(key, nonce, sealed, extra)
            true
        } catch (cause: Throwable) {
            false
        }
}
