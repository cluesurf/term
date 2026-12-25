// minimal-shim-ok: thin JDK javax.crypto/java.security bindings with explicit fail-closed algorithm guards and keypair generation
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
        else -> throw UnsupportedOperationException("unsupported digest algorithm: $algorithm")
    }

    private fun messageDigest(algorithm: String): java.security.MessageDigest {
        val jcaName = standardName(algorithm)
        return try {
            java.security.MessageDigest.getInstance(jcaName)
        } catch (cause: java.security.NoSuchAlgorithmException) {
            throw UnsupportedOperationException(
                "digest algorithm '$algorithm' ($jcaName) is not provided by the standard JDK; link BouncyCastle/Tink",
                cause,
            )
        }
    }

    private fun macInstance(algorithmName: String, jcaName: String): javax.crypto.Mac =
        try {
            javax.crypto.Mac.getInstance(jcaName)
        } catch (cause: java.security.NoSuchAlgorithmException) {
            throw UnsupportedOperationException(
                "HMAC algorithm '$algorithmName' ($jcaName) is not provided by the standard JDK; link BouncyCastle/Tink",
                cause,
            )
        }

    private fun cipherInstance(transformation: String): javax.crypto.Cipher =
        try {
            javax.crypto.Cipher.getInstance(transformation)
        } catch (cause: java.security.NoSuchAlgorithmException) {
            throw UnsupportedOperationException(
                "cipher '$transformation' is not provided by the standard JDK",
                cause,
            )
        }

    fun digest(algorithm: String, data: String): String {
        val digest = messageDigest(algorithm)
        val bytes = digest.digest(data.toByteArray(Charsets.UTF_8))
        return bytes.joinToString("") { "%02x".format(it) }
    }

    fun randomBytes(size: Long): ByteArray {
        val count = size.toInt()
        if (count <= 0) {
            return ByteArray(0)
        }
        val bytes = ByteArray(count)
        java.security.SecureRandom().nextBytes(bytes)
        return bytes
    }

    fun sealAesGcm(key: ByteArray, nonce: ByteArray, plaintext: ByteArray, associatedData: ByteArray): ByteArray {
        if (key.size != 16 && key.size != 32) {
            throw IllegalArgumentException("AES-GCM key must be 16 or 32 bytes")
        }
        if (nonce.size != 12) {
            throw IllegalArgumentException("AES-GCM nonce must be 12 bytes")
        }
        val cipher = cipherInstance("AES/GCM/NoPadding")
        cipher.init(
            javax.crypto.Cipher.ENCRYPT_MODE,
            javax.crypto.spec.SecretKeySpec(key, "AES"),
            javax.crypto.spec.GCMParameterSpec(128, nonce),
        )
        if (associatedData.isNotEmpty()) cipher.updateAAD(associatedData)
        return cipher.doFinal(plaintext)
    }

    fun openAesGcm(key: ByteArray, nonce: ByteArray, ciphertext: ByteArray, associatedData: ByteArray): ByteArray {
        if (key.size != 16 && key.size != 32) {
            throw IllegalArgumentException("AES-GCM key must be 16 or 32 bytes")
        }
        if (nonce.size != 12) {
            throw IllegalArgumentException("AES-GCM nonce must be 12 bytes")
        }
        if (ciphertext.size < 16) {
            throw IllegalArgumentException("AES-GCM ciphertext too short")
        }
        val cipher = cipherInstance("AES/GCM/NoPadding")
        cipher.init(
            javax.crypto.Cipher.DECRYPT_MODE,
            javax.crypto.spec.SecretKeySpec(key, "AES"),
            javax.crypto.spec.GCMParameterSpec(128, nonce),
        )
        if (associatedData.isNotEmpty()) cipher.updateAAD(associatedData)
        return cipher.doFinal(ciphertext)
    }

    fun sealChacha20Poly1305(key: ByteArray, nonce: ByteArray, plaintext: ByteArray, associatedData: ByteArray): ByteArray {
        if (key.size != 32) {
            throw IllegalArgumentException("ChaCha20-Poly1305 key must be 32 bytes")
        }
        if (nonce.size != 12) {
            throw IllegalArgumentException("ChaCha20-Poly1305 nonce must be 12 bytes")
        }
        val cipher = cipherInstance("ChaCha20-Poly1305")
        cipher.init(
            javax.crypto.Cipher.ENCRYPT_MODE,
            javax.crypto.spec.SecretKeySpec(key, "ChaCha20"),
            javax.crypto.spec.IvParameterSpec(nonce),
        )
        if (associatedData.isNotEmpty()) cipher.updateAAD(associatedData)
        return cipher.doFinal(plaintext)
    }

    fun openChacha20Poly1305(key: ByteArray, nonce: ByteArray, ciphertext: ByteArray, associatedData: ByteArray): ByteArray {
        if (key.size != 32) {
            throw IllegalArgumentException("ChaCha20-Poly1305 key must be 32 bytes")
        }
        if (nonce.size != 12) {
            throw IllegalArgumentException("ChaCha20-Poly1305 nonce must be 12 bytes")
        }
        if (ciphertext.size < 16) {
            throw IllegalArgumentException("ChaCha20-Poly1305 ciphertext too short")
        }
        val cipher = cipherInstance("ChaCha20-Poly1305")
        cipher.init(
            javax.crypto.Cipher.DECRYPT_MODE,
            javax.crypto.spec.SecretKeySpec(key, "ChaCha20"),
            javax.crypto.spec.IvParameterSpec(nonce),
        )
        if (associatedData.isNotEmpty()) cipher.updateAAD(associatedData)
        return cipher.doFinal(ciphertext)
    }

    fun encryptAesCbc(key: ByteArray, initializationVector: ByteArray, plaintext: ByteArray, usePadding: Boolean): ByteArray {
        if (key.size != 16 && key.size != 32) {
            throw IllegalArgumentException("AES-CBC key must be 16 or 32 bytes")
        }
        if (initializationVector.size != 16) {
            throw IllegalArgumentException("AES-CBC IV must be 16 bytes")
        }
        val transformation = if (usePadding) "AES/CBC/PKCS5Padding" else "AES/CBC/NoPadding"
        val cipher = cipherInstance(transformation)
        cipher.init(
            javax.crypto.Cipher.ENCRYPT_MODE,
            javax.crypto.spec.SecretKeySpec(key, "AES"),
            javax.crypto.spec.IvParameterSpec(initializationVector),
        )
        return cipher.doFinal(plaintext)
    }

    fun decryptAesCbc(key: ByteArray, initializationVector: ByteArray, ciphertext: ByteArray, usePadding: Boolean): ByteArray {
        if (key.size != 16 && key.size != 32) {
            throw IllegalArgumentException("AES-CBC key must be 16 or 32 bytes")
        }
        if (initializationVector.size != 16) {
            throw IllegalArgumentException("AES-CBC IV must be 16 bytes")
        }
        if (ciphertext.size % 16 != 0 || (usePadding && ciphertext.isEmpty())) {
            throw IllegalArgumentException("invalid AES-CBC ciphertext length")
        }
        val transformation = if (usePadding) "AES/CBC/PKCS5Padding" else "AES/CBC/NoPadding"
        val cipher = cipherInstance(transformation)
        cipher.init(
            javax.crypto.Cipher.DECRYPT_MODE,
            javax.crypto.spec.SecretKeySpec(key, "AES"),
            javax.crypto.spec.IvParameterSpec(initializationVector),
        )
        return cipher.doFinal(ciphertext)
    }

    fun transformAesCtr(key: ByteArray, initializationVector: ByteArray, input: ByteArray): ByteArray {
        if (key.size != 32) {
            throw IllegalArgumentException("AES-256-CTR key must be 32 bytes")
        }
        if (initializationVector.size != 16) {
            throw IllegalArgumentException("AES-256-CTR IV must be 16 bytes")
        }
        val cipher = cipherInstance("AES/CTR/NoPadding")
        cipher.init(
            javax.crypto.Cipher.ENCRYPT_MODE,
            javax.crypto.spec.SecretKeySpec(key, "AES"),
            javax.crypto.spec.IvParameterSpec(initializationVector),
        )
        return cipher.doFinal(input)
    }

    fun digestByName(algorithmName: String, input: ByteArray): ByteArray =
        messageDigest(algorithmName).digest(input)

    fun hmacByName(algorithmName: String, key: ByteArray, data: ByteArray): ByteArray {
        val jcaName = when (algorithmName) {
            "sha256" -> "HmacSHA256"
            "sha384" -> "HmacSHA384"
            "sha512" -> "HmacSHA512"
            "sha3-256" -> "HmacSHA3-256"
            "sha3-512" -> "HmacSHA3-512"
            else -> throw UnsupportedOperationException("unsupported HMAC algorithm: $algorithmName")
        }
        val keyBytes = if (key.isEmpty()) ByteArray(1) else key
        val mac = macInstance(algorithmName, jcaName)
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
            else -> throw UnsupportedOperationException("unsupported HKDF algorithm: $algorithmName")
        }
        val jcaName = pair.first
        val hashLen = pair.second
        val outLen = length.toInt()
        if (length < 0L || outLen > 255 * hashLen) {
            throw IllegalArgumentException("HKDF output length out of RFC 5869 bounds")
        }
        if (outLen == 0) {
            return ByteArray(0)
        }
        fun mac(key: ByteArray, vararg parts: ByteArray): ByteArray {
            val m = macInstance(algorithmName, jcaName)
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
            else -> throw UnsupportedOperationException("unsupported PBKDF2 algorithm: $algorithmName")
        }
        if (iterations < 1L || iterations > Int.MAX_VALUE.toLong()) {
            throw IllegalArgumentException("PBKDF2 iterations must be between 1 and 2^31 - 1")
        }
        if (length < 0L) {
            throw IllegalArgumentException("PBKDF2 output length must be non-negative")
        }
        val outLen = length.toInt()
        if (outLen == 0) {
            return ByteArray(0)
        }
        val rounds = iterations.toInt()
        val chars = decodeUtf8PasswordChars(password)
        val spec = javax.crypto.spec.PBEKeySpec(chars, salt, rounds, outLen * 8)
        try {
            val factory = try {
                javax.crypto.SecretKeyFactory.getInstance(jcaName)
            } catch (cause: java.security.NoSuchAlgorithmException) {
                throw UnsupportedOperationException(
                    "PBKDF2 algorithm '$algorithmName' ($jcaName) is not provided by the standard JDK",
                    cause,
                )
            }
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

    fun zeroizeBytes(buffer: ByteArray): ByteArray {
        java.util.Arrays.fill(buffer, 0.toByte()); return buffer
    }

    fun deriveEd25519PublicKey(seed: ByteArray): ByteArray {
        throw UnsupportedOperationException(
            "Deriving an Ed25519 public key from a raw seed is not provided by the standard JDK; use KeyPairGenerator or link BouncyCastle/Tink"
        )
    }

    fun deriveX25519PublicKey(privateKey: ByteArray): ByteArray {
        if (privateKey.size != 32) {
            throw IllegalArgumentException("X25519 private key must be 32 bytes")
        }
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

    private fun pemBlock(label: String, der: ByteArray): String {
        val body = java.util.Base64.getMimeEncoder(64, "\n".toByteArray()).encodeToString(der)
        return "-----BEGIN $label-----\n$body\n-----END $label-----\n"
    }

    fun ecdhGeneratePrivatePem(curveName: String): String {
        val stdName = when (curveName) {
            "p256" -> "secp256r1"
            "p384" -> "secp384r1"
            else -> throw UnsupportedOperationException("unsupported ECDH curve on standard JDK: $curveName")
        }
        val generator = java.security.KeyPairGenerator.getInstance("EC")
        generator.initialize(java.security.spec.ECGenParameterSpec(stdName))
        val pair = generator.generateKeyPair()
        return pemBlock("PRIVATE KEY", pair.private.encoded)
    }

    fun ecdhGenerateKeypairPems(curveName: String): MutableList<String> {
        val stdName = when (curveName) {
            "p256" -> "secp256r1"
            "p384" -> "secp384r1"
            else -> throw UnsupportedOperationException("unsupported ECDH curve on standard JDK: $curveName")
        }
        val generator = java.security.KeyPairGenerator.getInstance("EC")
        generator.initialize(java.security.spec.ECGenParameterSpec(stdName))
        val pair = generator.generateKeyPair()
        return mutableListOf(
            pemBlock("PRIVATE KEY", pair.private.encoded),
            pemBlock("PUBLIC KEY", pair.public.encoded),
        )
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

    fun ecdsaGenerateKeypairPems(curveName: String): MutableList<String> {
        val stdName = when (curveName) {
            "p256" -> "secp256r1"
            "p384" -> "secp384r1"
            "p521" -> "secp521r1"
            else -> throw UnsupportedOperationException("unsupported ECDSA curve on standard JDK: $curveName")
        }
        val generator = java.security.KeyPairGenerator.getInstance("EC")
        try {
            generator.initialize(java.security.spec.ECGenParameterSpec(stdName))
        } catch (cause: java.security.InvalidAlgorithmParameterException) {
            throw UnsupportedOperationException(
                "ECDSA curve '$curveName' ($stdName) is not supported by the standard JDK",
                cause,
            )
        }
        val pair = generator.generateKeyPair()
        return mutableListOf(
            pemBlock("PRIVATE KEY", pair.private.encoded),
            pemBlock("PUBLIC KEY", pair.public.encoded),
        )
    }
}
