// Cryptography runtime over javax.crypto and java.security (built into the JDK).
// Fully qualified (no top-level imports) so the file can be prepended as a runtime prelude.
// Reached only through @fate/base/cryptography/*.
object cryptography {
    private fun standardName(algorithm: String): String = when (algorithm) {
        "sha256" -> "SHA-256"
        "sha384" -> "SHA-384"
        "sha512" -> "SHA-512"
        "sha3-256" -> "SHA3-256"
        "sha3-384" -> "SHA3-384"
        "sha3-512" -> "SHA3-512"
        "blake2b512" -> "BLAKE2B-512"
        "blake2s256" -> "BLAKE2S-256"
        "md5" -> "MD5"
        "sha1" -> "SHA-1"
        else -> throw IllegalArgumentException("unsupported digest algorithm: $algorithm")
    }

    fun digest(algorithm: String, data: String): String {
        val digest = java.security.MessageDigest.getInstance(standardName(algorithm))
        val bytes = digest.digest(data.toByteArray(Charsets.UTF_8))
        return bytes.joinToString("") { "%02x".format(it) }
    }

    fun randomBytes(size: Long): ByteArray {
        val bytes = ByteArray(size.toInt())
        java.security.SecureRandom().nextBytes(bytes)
        return bytes
    }

    fun sealAesGcm(key: ByteArray, nonce: ByteArray, plaintext: ByteArray, associatedData: ByteArray): ByteArray {
        val cipher = javax.crypto.Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(
            javax.crypto.Cipher.ENCRYPT_MODE,
            javax.crypto.spec.SecretKeySpec(key, "AES"),
            javax.crypto.spec.GCMParameterSpec(128, nonce),
        )
        if (associatedData.isNotEmpty()) cipher.updateAAD(associatedData)
        return cipher.doFinal(plaintext)
    }

    fun openAesGcm(key: ByteArray, nonce: ByteArray, ciphertext: ByteArray, associatedData: ByteArray): ByteArray {
        val cipher = javax.crypto.Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(
            javax.crypto.Cipher.DECRYPT_MODE,
            javax.crypto.spec.SecretKeySpec(key, "AES"),
            javax.crypto.spec.GCMParameterSpec(128, nonce),
        )
        if (associatedData.isNotEmpty()) cipher.updateAAD(associatedData)
        return cipher.doFinal(ciphertext)
    }

    fun sealChacha20Poly1305(key: ByteArray, nonce: ByteArray, plaintext: ByteArray, associatedData: ByteArray): ByteArray {
        val cipher = javax.crypto.Cipher.getInstance("ChaCha20-Poly1305")
        cipher.init(
            javax.crypto.Cipher.ENCRYPT_MODE,
            javax.crypto.spec.SecretKeySpec(key, "ChaCha20"),
            javax.crypto.spec.IvParameterSpec(nonce),
        )
        if (associatedData.isNotEmpty()) cipher.updateAAD(associatedData)
        return cipher.doFinal(plaintext)
    }

    fun openChacha20Poly1305(key: ByteArray, nonce: ByteArray, ciphertext: ByteArray, associatedData: ByteArray): ByteArray {
        val cipher = javax.crypto.Cipher.getInstance("ChaCha20-Poly1305")
        cipher.init(
            javax.crypto.Cipher.DECRYPT_MODE,
            javax.crypto.spec.SecretKeySpec(key, "ChaCha20"),
            javax.crypto.spec.IvParameterSpec(nonce),
        )
        if (associatedData.isNotEmpty()) cipher.updateAAD(associatedData)
        return cipher.doFinal(ciphertext)
    }

    fun encryptAesCbc(key: ByteArray, initializationVector: ByteArray, plaintext: ByteArray, usePadding: Boolean): ByteArray {
        val transformation = if (usePadding) "AES/CBC/PKCS5Padding" else "AES/CBC/NoPadding"
        val cipher = javax.crypto.Cipher.getInstance(transformation)
        cipher.init(
            javax.crypto.Cipher.ENCRYPT_MODE,
            javax.crypto.spec.SecretKeySpec(key, "AES"),
            javax.crypto.spec.IvParameterSpec(initializationVector),
        )
        return cipher.doFinal(plaintext)
    }

    fun decryptAesCbc(key: ByteArray, initializationVector: ByteArray, ciphertext: ByteArray, usePadding: Boolean): ByteArray {
        val transformation = if (usePadding) "AES/CBC/PKCS5Padding" else "AES/CBC/NoPadding"
        val cipher = javax.crypto.Cipher.getInstance(transformation)
        cipher.init(
            javax.crypto.Cipher.DECRYPT_MODE,
            javax.crypto.spec.SecretKeySpec(key, "AES"),
            javax.crypto.spec.IvParameterSpec(initializationVector),
        )
        return cipher.doFinal(ciphertext)
    }

    fun transformAesCtr(key: ByteArray, initializationVector: ByteArray, input: ByteArray): ByteArray {
        val cipher = javax.crypto.Cipher.getInstance("AES/CTR/NoPadding")
        cipher.init(
            javax.crypto.Cipher.ENCRYPT_MODE,
            javax.crypto.spec.SecretKeySpec(key, "AES"),
            javax.crypto.spec.IvParameterSpec(initializationVector),
        )
        return cipher.doFinal(input)
    }

    fun digestByName(algorithmName: String, input: ByteArray): ByteArray =
        java.security.MessageDigest.getInstance(standardName(algorithmName)).digest(input)

    fun hmacByName(algorithmName: String, key: ByteArray, data: ByteArray): ByteArray {
        val jcaName = when (algorithmName) {
            "sha256" -> "HmacSHA256"
            "sha384" -> "HmacSHA384"
            "sha512" -> "HmacSHA512"
            "sha3-256" -> "HmacSHA3-256"
            "sha3-512" -> "HmacSHA3-512"
            else -> throw IllegalArgumentException("unsupported HMAC algorithm: $algorithmName")
        }
        val keyBytes = if (key.isEmpty()) ByteArray(1) else key
        val mac = javax.crypto.Mac.getInstance(jcaName)
        mac.init(javax.crypto.spec.SecretKeySpec(keyBytes, jcaName))
        return mac.doFinal(data)
    }

    fun hkdfByName(
        algorithmName: String,
        secret: ByteArray,
        salt: ByteArray,
        context: ByteArray,
        length: Long,
    ): ByteArray {
        val pair = when (algorithmName) {
            "sha256" -> Pair("HmacSHA256", 32)
            "sha384" -> Pair("HmacSHA384", 48)
            "sha512" -> Pair("HmacSHA512", 64)
            else -> throw IllegalArgumentException("unsupported HKDF algorithm: $algorithmName")
        }
        val jcaName = pair.first
        val hashLen = pair.second
        val outLen = length.toInt()
        if (outLen <= 0 || outLen > 255 * hashLen) {
            throw IllegalArgumentException("HKDF output length out of RFC 5869 bounds")
        }
        fun mac(key: ByteArray, vararg parts: ByteArray): ByteArray {
            val m = javax.crypto.Mac.getInstance(jcaName)
            m.init(javax.crypto.spec.SecretKeySpec(if (key.isEmpty()) ByteArray(1) else key, jcaName))
            for (p in parts) m.update(p)
            return m.doFinal()
        }
        val effectiveSalt = if (salt.isEmpty()) ByteArray(hashLen) else salt
        val prk = mac(effectiveSalt, secret)
        val out = java.io.ByteArrayOutputStream()
        var t = ByteArray(0)
        var i = 1
        while (out.size() < outLen) {
            t = mac(prk, t, context, kotlin.byteArrayOf(i.toByte()))
            out.write(t)
            i += 1
        }
        return out.toByteArray().copyOf(outLen)
    }

    private fun decodeUtf8PasswordChars(password: ByteArray): CharArray {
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
        return chars
    }

    fun pbkdf2ByName(
        algorithmName: String,
        password: ByteArray,
        salt: ByteArray,
        iterations: Long,
        length: Long,
    ): ByteArray {
        val jcaName = when (algorithmName) {
            "sha256" -> "PBKDF2WithHmacSHA256"
            "sha512" -> "PBKDF2WithHmacSHA512"
            "sha1" -> "PBKDF2WithHmacSHA1"
            else -> throw IllegalArgumentException("unsupported PBKDF2 algorithm: $algorithmName")
        }
        val outLen = length.toInt()
        if (outLen <= 0) {
            return ByteArray(0)
        }
        val rounds = kotlin.comparisons.maxOf(iterations, 1L).toInt()
        val chars = decodeUtf8PasswordChars(password)
        val spec = javax.crypto.spec.PBEKeySpec(chars, salt, rounds, outLen * 8)
        try {
            val factory = javax.crypto.SecretKeyFactory.getInstance(jcaName)
            return factory.generateSecret(spec).encoded
        } finally {
            spec.clearPassword()
            java.util.Arrays.fill(chars, '\u0000')
        }
    }

    fun scryptDerive(
        password: ByteArray,
        salt: ByteArray,
        cost: Long,
        blockSize: Long,
        parallelism: Long,
        length: Long,
    ): ByteArray {
        throw UnsupportedOperationException(
            "scrypt is not provided by the standard JDK; use PBKDF2 or link BouncyCastle/Tink"
        )
    }

    fun zeroizeBytes(buffer: ByteArray) {
        java.util.Arrays.fill(buffer, 0.toByte())
    }

    fun deriveEd25519PublicKey(seed: ByteArray): ByteArray {
        throw UnsupportedOperationException(
            "Deriving an Ed25519 public key from a raw seed is not provided by the standard JDK; use KeyPairGenerator or link BouncyCastle/Tink"
        )
    }

    fun deriveX25519PublicKey(privateKey: ByteArray): ByteArray {
        val pkcs8Prefix = "302e020100300506032b656e04220420"
        val spkiPrefix = "302a300506032b656e032100"
        fun fromHex(hex: String): ByteArray = ByteArray(hex.length / 2) { hex.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
        val basePoint = ByteArray(32)
        basePoint[0] = 9
        val factory = java.security.KeyFactory.getInstance("X25519")
        val priv = factory.generatePrivate(java.security.spec.PKCS8EncodedKeySpec(fromHex(pkcs8Prefix) + privateKey))
        val pub = factory.generatePublic(java.security.spec.X509EncodedKeySpec(fromHex(spkiPrefix) + basePoint))
        val agreement = javax.crypto.KeyAgreement.getInstance("X25519")
        agreement.init(priv)
        agreement.doPhase(pub, true)
        return agreement.generateSecret()
    }

    fun ecdhGeneratePrivatePem(curveName: String): String {
        val stdName = if (curveName == "p384") "secp384r1" else "secp256r1"
        val generator = java.security.KeyPairGenerator.getInstance("EC")
        generator.initialize(java.security.spec.ECGenParameterSpec(stdName))
        val pair = generator.generateKeyPair()
        val body = java.util.Base64.getMimeEncoder(64, "\n".toByteArray()).encodeToString(pair.private.encoded)
        return "-----BEGIN PRIVATE KEY-----\n$body\n-----END PRIVATE KEY-----\n"
    }

    fun ecdhDerivePublicPem(privateKeyPem: String): String {
        throw UnsupportedOperationException(
            "Deriving an EC public key from a private key PEM is not provided by the standard JDK; keep the PublicKey from generateKeyPair or link BouncyCastle/Tink"
        )
    }

    fun ecdhComputeSharedSecret(privateKeyPem: String, peerPublicKeyPem: String): ByteArray {
        val privBody = privateKeyPem.lines().filter { !it.startsWith("-----") && it.isNotBlank() }.joinToString("")
        val pubBody = peerPublicKeyPem.lines().filter { !it.startsWith("-----") && it.isNotBlank() }.joinToString("")
        val factory = java.security.KeyFactory.getInstance("EC")
        val privateKey = factory.generatePrivate(
            java.security.spec.PKCS8EncodedKeySpec(java.util.Base64.getDecoder().decode(privBody))
        )
        val publicKey = factory.generatePublic(
            java.security.spec.X509EncodedKeySpec(java.util.Base64.getDecoder().decode(pubBody))
        )
        val agreement = javax.crypto.KeyAgreement.getInstance("ECDH")
        agreement.init(privateKey)
        agreement.doPhase(publicKey, true)
        return agreement.generateSecret()
    }
}
