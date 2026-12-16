// RSA over java.security and javax.crypto (2048/3072/4096-bit keys; RSASSA-PSS, OAEP-SHA256, PKCS#1 v1.5).
// Enforces a 2048-bit minimum modulus fail-closed. Fully qualified (no top-level imports).
// Reached only through @term/base/cryptography/rsa.
object rsa {
    private fun decodePem(pem: String): ByteArray {
        val body = pem.lines().filter { !it.startsWith("-----") && it.isNotBlank() }.joinToString("")
        return java.util.Base64.getDecoder().decode(body)
    }

    private fun encodePem(label: String, der: ByteArray): String {
        val body = java.util.Base64.getMimeEncoder(64, "\n".toByteArray()).encodeToString(der)
        return "-----BEGIN $label-----\n$body\n-----END $label-----\n"
    }

    private fun makeSignature(paddingName: String): java.security.Signature =
        if (paddingName == "pkcs1") {
            java.security.Signature.getInstance("SHA256withRSA")
        } else {
            val pss = java.security.Signature.getInstance("RSASSA-PSS")
            pss.setParameter(
                java.security.spec.PSSParameterSpec(
                    "SHA-256",
                    "MGF1",
                    java.security.spec.MGF1ParameterSpec.SHA256,
                    32,
                    1,
                )
            )
            pss
        }

    private fun cipherTransformation(paddingName: String): String =
        if (paddingName == "pkcs1") "RSA/ECB/PKCS1Padding" else "RSA/ECB/OAEPWithSHA-256AndMGF1Padding"

    fun generatePrivatePem(modulusBits: Long): String {
        val bits = modulusBits.toInt()
        if (bits < 2048) {
            throw IllegalArgumentException("RSA modulus must be at least 2048 bits")
        }
        val generator = java.security.KeyPairGenerator.getInstance("RSA")
        generator.initialize(bits)
        val pair = generator.generateKeyPair()
        return encodePem("PRIVATE KEY", pair.private.encoded)
    }

    fun derivePublicPem(privateKeyPem: String): String {
        val factory = java.security.KeyFactory.getInstance("RSA")
        val privateKey = factory.generatePrivate(
            java.security.spec.PKCS8EncodedKeySpec(decodePem(privateKeyPem))
        ) as java.security.interfaces.RSAPrivateCrtKey
        val publicKey = factory.generatePublic(
            java.security.spec.RSAPublicKeySpec(privateKey.modulus, privateKey.publicExponent)
        )
        return encodePem("PUBLIC KEY", publicKey.encoded)
    }

    fun signBytes(privateKeyPem: String, message: ByteArray, paddingName: String): ByteArray {
        val factory = java.security.KeyFactory.getInstance("RSA")
        val privateKey = factory.generatePrivate(
            java.security.spec.PKCS8EncodedKeySpec(decodePem(privateKeyPem))
        )
        val signer = makeSignature(paddingName)
        signer.initSign(privateKey)
        signer.update(message)
        return signer.sign()
    }

    fun verifyBytes(
        publicKeyPem: String,
        message: ByteArray,
        signature: ByteArray,
        paddingName: String,
    ): Boolean = try {
        val factory = java.security.KeyFactory.getInstance("RSA")
        val publicKey = factory.generatePublic(
            java.security.spec.X509EncodedKeySpec(decodePem(publicKeyPem))
        )
        val verifier = makeSignature(paddingName)
        verifier.initVerify(publicKey)
        verifier.update(message)
        verifier.verify(signature)
    } catch (_: Throwable) {
        false
    }

    fun encryptBytes(publicKeyPem: String, plaintext: ByteArray, paddingName: String): ByteArray {
        val factory = java.security.KeyFactory.getInstance("RSA")
        val publicKey = factory.generatePublic(
            java.security.spec.X509EncodedKeySpec(decodePem(publicKeyPem))
        )
        val cipher = javax.crypto.Cipher.getInstance(cipherTransformation(paddingName))
        cipher.init(javax.crypto.Cipher.ENCRYPT_MODE, publicKey)
        return cipher.doFinal(plaintext)
    }

    fun decryptBytes(privateKeyPem: String, ciphertext: ByteArray, paddingName: String): ByteArray {
        val factory = java.security.KeyFactory.getInstance("RSA")
        val privateKey = factory.generatePrivate(
            java.security.spec.PKCS8EncodedKeySpec(decodePem(privateKeyPem))
        )
        val cipher = javax.crypto.Cipher.getInstance(cipherTransformation(paddingName))
        cipher.init(javax.crypto.Cipher.DECRYPT_MODE, privateKey)
        return cipher.doFinal(ciphertext)
    }
}
