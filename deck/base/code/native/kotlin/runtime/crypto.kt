// minimal-shim-ok: thin JDK java.security/javax.crypto digest, HMAC, PBKDF2, HKDF, and CSPRNG bindings
// Digests, HMAC, and secure random over java.security / javax.crypto (built into the JDK). All inputs and outputs are
// raw bytes (ByteArray). Fully qualified (no top-level imports) so the file can be prepended as a runtime prelude.
// Reached only through the public digest / hmac / random APIs.
object crypto {
    private fun digestBytes(algorithm: String, input: ByteArray): ByteArray =
        java.security.MessageDigest.getInstance(algorithm).digest(input)
    fun sha256(input: ByteArray): ByteArray = digestBytes("SHA-256", input)
    fun sha384(input: ByteArray): ByteArray = digestBytes("SHA-384", input)
    fun sha512(input: ByteArray): ByteArray = digestBytes("SHA-512", input)
    fun md5(input: ByteArray): ByteArray = digestBytes("MD5", input)
    // SHA-256 of a text's UTF-8 bytes as 64 lowercase hex digits. A Kotlin String is UTF-16 and may hold a lone
    // surrogate, which WHATWG UTF-8 encodes as U+FFFD (EF BF BD), as TextEncoder and node do: String.toByteArray would
    // write `?`, so the encoder replaces malformed input with those three bytes.
    fun sha256Text(input: String): String {
        val encoder = Charsets.UTF_8.newEncoder()
            .onMalformedInput(java.nio.charset.CodingErrorAction.REPLACE)
            .onUnmappableCharacter(java.nio.charset.CodingErrorAction.REPLACE)
            .replaceWith(kotlin.byteArrayOf(0xEF.toByte(), 0xBF.toByte(), 0xBD.toByte()))
        val encoded = encoder.encode(java.nio.CharBuffer.wrap(input))
        val bytes = ByteArray(encoded.remaining())
        encoded.get(bytes)
        return sha256BytesText(bytes)
    }
    // SHA-256 of bytes as 64 lowercase hex digits.
    fun sha256BytesText(input: ByteArray): String {
        val digest = digestBytes("SHA-256", input)
        val hex = "0123456789abcdef"
        val out = StringBuilder(64)
        for (byte in digest) {
            val value = byte.toInt() and 0xff
            out.append(hex[value ushr 4])
            out.append(hex[value and 15])
        }
        return out.toString()
    }
    private fun mac(algorithm: String, key: ByteArray, data: ByteArray): ByteArray {
        val keyBytes = if (key.isEmpty()) ByteArray(1) else key
        val instance = javax.crypto.Mac.getInstance(algorithm)
        instance.init(javax.crypto.spec.SecretKeySpec(keyBytes, algorithm))
        return instance.doFinal(data)
    }
    fun hmacSha256(key: ByteArray, data: ByteArray): ByteArray = mac("HmacSHA256", key, data)
    fun hmacSha384(key: ByteArray, data: ByteArray): ByteArray = mac("HmacSHA384", key, data)
    fun hmacSha512(key: ByteArray, data: ByteArray): ByteArray = mac("HmacSHA512", key, data)
    fun randomBytes(size: Long): ByteArray {
        val count = size.toInt()
        if (count <= 0) {
            return ByteArray(0)
        }
        val bytes = ByteArray(count)
        java.security.SecureRandom().nextBytes(bytes)
        return bytes
    }
    // equal without leaking where they differ: the JDK's MessageDigest.isEqual reads every byte (since 6u17). A length
    // difference answers at once
    fun equalSecret(a: ByteArray, b: ByteArray): Boolean = java.security.MessageDigest.isEqual(a, b)

    // HMAC-SHA256 over the parts in order. HMAC pads its key with zero bytes, so an empty key is the one zero byte
    // SecretKeySpec will accept (it refuses an empty array)
    private fun hmac256(key: ByteArray, vararg parts: ByteArray): ByteArray {
        val instance = javax.crypto.Mac.getInstance("HmacSHA256")
        instance.init(javax.crypto.spec.SecretKeySpec(if (key.isEmpty()) ByteArray(1) else key, "HmacSHA256"))
        for (part in parts) instance.update(part)
        return instance.doFinal()
    }

    // PBKDF2 over HMAC-SHA256 via standard JDK SecretKeyFactory ("PBKDF2WithHmacSHA256").
    // Fails closed if password bytes are not valid UTF-8, since PBEKeySpec accepts CharArray.
    fun pbkdf2Sha256(password: ByteArray, salt: ByteArray, iterations: Long, length: Long): ByteArray {
        if (iterations < 1L || iterations > Int.MAX_VALUE.toLong()) {
            throw IllegalArgumentException("PBKDF2-SHA256 iterations must be between 1 and 2^31 - 1")
        }
        if (length < 0L) {
            throw IllegalArgumentException("PBKDF2-SHA256 output length must be non-negative")
        }
        val outLen = length.toInt()
        if (outLen == 0) {
            return ByteArray(0)
        }
        val decoder = Charsets.UTF_8.newDecoder()
            .onMalformedInput(java.nio.charset.CodingErrorAction.REPORT)
            .onUnmappableCharacter(java.nio.charset.CodingErrorAction.REPORT)
        val decoded = try {
            decoder.decode(java.nio.ByteBuffer.wrap(password))
        } catch (cause: java.nio.charset.CharacterCodingException) {
            throw UnsupportedOperationException(
                "Standard JDK PBKDF2 (PBEKeySpec) requires valid UTF-8 password bytes; link BouncyCastle/Tink for arbitrary binary PBKDF2 keys",
                cause,
            )
        }
        val chars = CharArray(decoded.remaining())
        decoded.get(chars)
        val rounds = iterations.toInt()
        val spec = javax.crypto.spec.PBEKeySpec(chars, salt, rounds, outLen * 8)
        try {
            val factory = javax.crypto.SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
            return factory.generateSecret(spec).encoded
        } finally {
            spec.clearPassword()
            java.util.Arrays.fill(chars, '\u0000')
        }
    }

    // HKDF over HMAC-SHA256 (RFC 5869) delegating to JDK javax.crypto.Mac (JDK 21 has no javax.crypto.KDF)
    fun hkdfSha256(key: ByteArray, salt: ByteArray, info: ByteArray, length: Long): ByteArray {
        val outLen = length.toInt()
        if (length < 0L || outLen > 255 * 32) {
            throw IllegalArgumentException("HKDF output length out of RFC 5869 bounds")
        }
        if (outLen == 0) {
            return ByteArray(0)
        }
        val prk = hmac256(if (salt.isEmpty()) ByteArray(32) else salt, key)
        val out = java.io.ByteArrayOutputStream()
        var t = ByteArray(0)
        var i = 1
        while (out.size() < outLen) {
            t = hmac256(prk, t, info, kotlin.byteArrayOf(i.toByte()))
            out.write(t)
            i += 1
        }
        return out.toByteArray().copyOf(outLen)
    }
}
