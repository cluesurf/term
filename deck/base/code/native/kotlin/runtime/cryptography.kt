// Cryptography runtime over javax.crypto and java.security (built into the JDK).
// Fully qualified (no top-level imports) so the file can be prepended as a runtime prelude.
// Reached only through @term/base/cryptography/*.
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

    fun pbkdf2ByName(
        algorithmName: String,
        password: ByteArray,
        salt: ByteArray,
        iterations: Long,
        length: Long,
    ): ByteArray {
        val jcaName = when (algorithmName) {
            "sha256" -> "HmacSHA256"
            "sha512" -> "HmacSHA512"
            else -> throw IllegalArgumentException("unsupported PBKDF2 algorithm: $algorithmName")
        }
        val keySpec = javax.crypto.spec.SecretKeySpec(if (password.isEmpty()) ByteArray(1) else password, jcaName)
        fun mac(vararg parts: ByteArray): ByteArray {
            val m = javax.crypto.Mac.getInstance(jcaName)
            m.init(keySpec)
            for (p in parts) m.update(p)
            return m.doFinal()
        }
        val outLen = length.toInt()
        val rounds = iterations.toInt()
        val out = java.io.ByteArrayOutputStream()
        var block = 1
        while (out.size() < outLen) {
            val idx = kotlin.byteArrayOf(
                (block ushr 24).toByte(),
                (block ushr 16).toByte(),
                (block ushr 8).toByte(),
                block.toByte(),
            )
            var u = mac(salt, idx)
            val t = u.copyOf()
            for (r in 1 until rounds) {
                u = mac(u)
                for (k in t.indices) t[k] = (t[k].toInt() xor u[k].toInt()).toByte()
            }
            out.write(t)
            block += 1
        }
        return out.toByteArray().copyOf(outLen)
    }

    fun scryptDerive(
        password: ByteArray,
        salt: ByteArray,
        cost: Long,
        blockSize: Long,
        parallelism: Long,
        length: Long,
    ): ByteArray {
        throw UnsupportedOperationException("scrypt is not provided by standard JDK JCA; use PBKDF2 or register BouncyCastle")
    }

    fun zeroizeBytes(buffer: ByteArray) {
        java.util.Arrays.fill(buffer, 0.toByte())
    }

    fun deriveEd25519PublicKey(seed: ByteArray): ByteArray {
        val keySpec = java.security.spec.EdECPrivateKeySpec(
            java.security.spec.NamedParameterSpec.ED25519,
            seed,
        )
        val gen = java.security.KeyFactory.getInstance("Ed25519")
        val edPriv = gen.generatePrivate(keySpec)
        val pub = edPriv.javaClass.getMethod("getPublicKey").invoke(edPriv) as? java.security.PublicKey
        if (pub != null) {
            val spki = pub.encoded
            return spki.copyOfRange(spki.size - 32, spki.size)
        }
        throw UnsupportedOperationException("JDK Ed25519 public key derivation requires JDK 17+")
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
        val body = privateKeyPem.lines().filter { !it.startsWith("-----") && it.isNotBlank() }.joinToString("")
        val der = java.util.Base64.getDecoder().decode(body)
        val factory = java.security.KeyFactory.getInstance("EC")
        val privateKey = factory.generatePrivate(
            java.security.spec.PKCS8EncodedKeySpec(der)
        ) as java.security.interfaces.ECPrivateKey
        val params = privateKey.params
        val curve = params.curve
        val field = curve.field as java.security.spec.ECFieldFp
        val p = field.p
        val a = curve.a
        val three = java.math.BigInteger.valueOf(3)
        val two = java.math.BigInteger.valueOf(2)

        fun addPoints(
            p1: java.security.spec.ECPoint,
            p2: java.security.spec.ECPoint,
        ): java.security.spec.ECPoint {
            if (p1 == java.security.spec.ECPoint.POINT_INFINITY) return p2
            if (p2 == java.security.spec.ECPoint.POINT_INFINITY) return p1
            if (p1.affineX == p2.affineX) {
                if (p1.affineY != p2.affineY || p1.affineY == java.math.BigInteger.ZERO) {
                    return java.security.spec.ECPoint.POINT_INFINITY
                }
                val lam = three.multiply(p1.affineX.multiply(p1.affineX)).add(a).mod(p)
                    .multiply(two.multiply(p1.affineY).modInverse(p)).mod(p)
                val xr = lam.multiply(lam).subtract(two.multiply(p1.affineX)).mod(p)
                val yr = lam.multiply(p1.affineX.subtract(xr)).subtract(p1.affineY).mod(p)
                return java.security.spec.ECPoint(xr, yr)
            }
            val lam = p2.affineY.subtract(p1.affineY).mod(p)
                .multiply(p2.affineX.subtract(p1.affineX).mod(p).modInverse(p)).mod(p)
            val xr = lam.multiply(lam).subtract(p1.affineX).subtract(p2.affineX).mod(p)
            val yr = lam.multiply(p1.affineX.subtract(xr)).subtract(p1.affineY).mod(p)
            return java.security.spec.ECPoint(xr, yr)
        }

        var result = java.security.spec.ECPoint.POINT_INFINITY
        var addend = params.generator
        var k = privateKey.s
        while (k.signum() > 0) {
            if (k.testBit(0)) result = addPoints(result, addend)
            addend = addPoints(addend, addend)
            k = k.shiftRight(1)
        }
        val publicKey = factory.generatePublic(java.security.spec.ECPublicKeySpec(result, params))
        val encoded = java.util.Base64.getMimeEncoder(64, "\n".toByteArray()).encodeToString(publicKey.encoded)
        return "-----BEGIN PUBLIC KEY-----\n$encoded\n-----END PUBLIC KEY-----\n"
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
