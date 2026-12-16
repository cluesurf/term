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

    private fun rotl32(value: Int, shift: Int): Int =
        (value shl shift) or (value ushr (32 - shift))

    private fun salsa208Core(block: IntArray) {
        val x = block.copyOf()
        for (round in 0 until 4) {
            x[4] = x[4] xor rotl32(x[0] + x[12], 7)
            x[8] = x[8] xor rotl32(x[4] + x[0], 9)
            x[12] = x[12] xor rotl32(x[8] + x[4], 13)
            x[0] = x[0] xor rotl32(x[12] + x[8], 18)

            x[9] = x[9] xor rotl32(x[5] + x[1], 7)
            x[13] = x[13] xor rotl32(x[9] + x[5], 9)
            x[1] = x[1] xor rotl32(x[13] + x[9], 13)
            x[5] = x[5] xor rotl32(x[1] + x[13], 18)

            x[14] = x[14] xor rotl32(x[10] + x[6], 7)
            x[2] = x[2] xor rotl32(x[14] + x[10], 9)
            x[6] = x[6] xor rotl32(x[2] + x[14], 13)
            x[10] = x[10] xor rotl32(x[6] + x[2], 18)

            x[3] = x[3] xor rotl32(x[15] + x[11], 7)
            x[7] = x[7] xor rotl32(x[3] + x[15], 9)
            x[11] = x[11] xor rotl32(x[7] + x[3], 13)
            x[15] = x[15] xor rotl32(x[11] + x[7], 18)

            x[1] = x[1] xor rotl32(x[0] + x[3], 7)
            x[2] = x[2] xor rotl32(x[1] + x[0], 9)
            x[3] = x[3] xor rotl32(x[2] + x[1], 13)
            x[0] = x[0] xor rotl32(x[3] + x[2], 18)

            x[6] = x[6] xor rotl32(x[5] + x[4], 7)
            x[7] = x[7] xor rotl32(x[6] + x[5], 9)
            x[4] = x[4] xor rotl32(x[7] + x[6], 13)
            x[5] = x[5] xor rotl32(x[4] + x[7], 18)

            x[11] = x[11] xor rotl32(x[10] + x[9], 7)
            x[8] = x[8] xor rotl32(x[11] + x[10], 9)
            x[9] = x[9] xor rotl32(x[8] + x[11], 13)
            x[10] = x[10] xor rotl32(x[9] + x[8], 18)

            x[12] = x[12] xor rotl32(x[15] + x[14], 7)
            x[13] = x[13] xor rotl32(x[12] + x[15], 9)
            x[14] = x[14] xor rotl32(x[13] + x[12], 13)
            x[15] = x[15] xor rotl32(x[14] + x[13], 18)
        }
        for (i in 0 until 16) {
            block[i] = block[i] + x[i]
        }
    }

    private fun scryptBlockMix(input: IntArray, output: IntArray, r: Int, scratch: IntArray) {
        val lastOffset = (2 * r - 1) * 16
        java.lang.System.arraycopy(input, lastOffset, scratch, 0, 16)
        for (i in 0 until 2 * r) {
            val blockOffset = i * 16
            for (k in 0 until 16) {
                scratch[k] = scratch[k] xor input[blockOffset + k]
            }
            salsa208Core(scratch)
            val destOffset = if ((i and 1) == 0) (i ushr 1) * 16 else (r + (i ushr 1)) * 16
            java.lang.System.arraycopy(scratch, 0, output, destOffset, 16)
        }
    }

    private fun scryptRoMix(buffer: ByteArray, offset: Int, n: Int, r: Int) {
        val wordsPerBlock = 32 * r
        var x = IntArray(wordsPerBlock)
        var y = IntArray(wordsPerBlock)
        val scratch = IntArray(16)
        for (i in 0 until wordsPerBlock) {
            val bi = offset + i * 4
            x[i] = (buffer[bi].toInt() and 0xff) or
                ((buffer[bi + 1].toInt() and 0xff) shl 8) or
                ((buffer[bi + 2].toInt() and 0xff) shl 16) or
                ((buffer[bi + 3].toInt() and 0xff) shl 24)
        }
        val v = IntArray(n * wordsPerBlock)
        for (i in 0 until n) {
            java.lang.System.arraycopy(x, 0, v, i * wordsPerBlock, wordsPerBlock)
            scryptBlockMix(x, y, r, scratch)
            val swap = x
            x = y
            y = swap
        }
        val mask = n - 1
        val integerifyIndex = (2 * r - 1) * 16
        for (i in 0 until n) {
            val j = x[integerifyIndex] and mask
            val vOffset = j * wordsPerBlock
            for (k in 0 until wordsPerBlock) {
                x[k] = x[k] xor v[vOffset + k]
            }
            scryptBlockMix(x, y, r, scratch)
            val swap = x
            x = y
            y = swap
        }
        for (i in 0 until wordsPerBlock) {
            val bi = offset + i * 4
            val w = x[i]
            buffer[bi] = (w and 0xff).toByte()
            buffer[bi + 1] = ((w ushr 8) and 0xff).toByte()
            buffer[bi + 2] = ((w ushr 16) and 0xff).toByte()
            buffer[bi + 3] = ((w ushr 24) and 0xff).toByte()
        }
        java.util.Arrays.fill(v, 0)
        java.util.Arrays.fill(x, 0)
        java.util.Arrays.fill(y, 0)
        java.util.Arrays.fill(scratch, 0)
    }

    fun scryptDerive(
        password: ByteArray,
        salt: ByteArray,
        cost: Long,
        blockSize: Long,
        parallelism: Long,
        length: Long,
    ): ByteArray {
        if (cost <= 1L || (cost and (cost - 1L)) != 0L || cost > Int.MAX_VALUE.toLong()) {
            throw IllegalArgumentException("scrypt cost N must be a power of 2 greater than 1")
        }
        if (blockSize <= 0L || parallelism <= 0L || length <= 0L) {
            throw IllegalArgumentException("scrypt blockSize, parallelism, and length must be positive")
        }
        if (blockSize > Int.MAX_VALUE.toLong() / 128L || parallelism > Int.MAX_VALUE.toLong() / (128L * blockSize)) {
            throw IllegalArgumentException("scrypt parameters overflow buffer bounds")
        }
        if (cost > Int.MAX_VALUE.toLong() / (32L * blockSize)) {
            throw IllegalArgumentException("scrypt memory allocation exceeds JVM array bounds")
        }
        val n = cost.toInt()
        val r = blockSize.toInt()
        val p = parallelism.toInt()
        val blockBytes = 128 * r
        val b = pbkdf2ByName("sha256", password, salt, 1L, p.toLong() * blockBytes.toLong())
        try {
            for (i in 0 until p) {
                scryptRoMix(b, i * blockBytes, n, r)
            }
            return pbkdf2ByName("sha256", password, b, 1L, length)
        } finally {
            java.util.Arrays.fill(b, 0.toByte())
        }
    }

    fun zeroizeBytes(buffer: ByteArray) {
        java.util.Arrays.fill(buffer, 0.toByte())
    }

    fun deriveEd25519PublicKey(seed: ByteArray): ByteArray {
        if (seed.size != 32) {
            throw IllegalArgumentException("Ed25519 seed must be 32 bytes")
        }
        val hash = java.security.MessageDigest.getInstance("SHA-512").digest(seed)
        val clamped = hash.copyOf(32)
        clamped[0] = (clamped[0].toInt() and 248).toByte()
        clamped[31] = (clamped[31].toInt() and 127).toByte()
        clamped[31] = (clamped[31].toInt() or 64).toByte()
        val reversed = ByteArray(32) { clamped[31 - it] }
        var scalar = java.math.BigInteger(1, reversed)

        val p = java.math.BigInteger.ONE.shiftLeft(255).subtract(java.math.BigInteger.valueOf(19L))
        val d = java.math.BigInteger.valueOf(-121665L)
            .multiply(java.math.BigInteger.valueOf(121666L).modInverse(p))
            .mod(p)
        val baseX = java.math.BigInteger(
            "15112221349535400772501151409588531511454012693041857206046113283949847762202"
        )
        val baseY = java.math.BigInteger.valueOf(4L)
            .multiply(java.math.BigInteger.valueOf(5L).modInverse(p))
            .mod(p)

        fun edAdd(
            a: Pair<java.math.BigInteger, java.math.BigInteger>,
            b: Pair<java.math.BigInteger, java.math.BigInteger>,
        ): Pair<java.math.BigInteger, java.math.BigInteger> {
            val x1 = a.first
            val y1 = a.second
            val x2 = b.first
            val y2 = b.second
            val dxy = d.multiply(x1).mod(p).multiply(x2).mod(p).multiply(y1).mod(p).multiply(y2).mod(p)
            val xNum = x1.multiply(y2).add(x2.multiply(y1)).mod(p)
            val xDen = java.math.BigInteger.ONE.add(dxy).mod(p).modInverse(p)
            val yNum = y1.multiply(y2).add(x1.multiply(x2)).mod(p)
            val yDen = java.math.BigInteger.ONE.subtract(dxy).mod(p).modInverse(p)
            return Pair(xNum.multiply(xDen).mod(p), yNum.multiply(yDen).mod(p))
        }

        var acc = Pair(java.math.BigInteger.ZERO, java.math.BigInteger.ONE)
        var addend = Pair(baseX, baseY)
        while (scalar.signum() > 0) {
            if (scalar.testBit(0)) {
                acc = edAdd(acc, addend)
            }
            addend = edAdd(addend, addend)
            scalar = scalar.shiftRight(1)
        }

        val yBig = acc.second.toByteArray()
        val out = ByteArray(32)
        var dst = 0
        var src = yBig.size - 1
        while (src >= 0 && dst < 32) {
            out[dst] = yBig[src]
            dst += 1
            src -= 1
        }
        if (acc.first.testBit(0)) {
            out[31] = (out[31].toInt() or 0x80).toByte()
        }
        java.util.Arrays.fill(hash, 0.toByte())
        java.util.Arrays.fill(clamped, 0.toByte())
        java.util.Arrays.fill(reversed, 0.toByte())
        return out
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
