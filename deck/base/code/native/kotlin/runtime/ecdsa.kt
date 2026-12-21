// ECDSA over java.security (NIST P-256, P-384, P-521, and secp256k1).
// Fully qualified (no top-level imports) so the file can be prepended as a runtime prelude.
// Reached only through @term/base/cryptography/ecdsa.
object ecdsa {
    private fun decodePem(pem: String): ByteArray {
        val body = pem.lines().filter { !it.startsWith("-----") && it.isNotBlank() }.joinToString("")
        return java.util.Base64.getDecoder().decode(body)
    }

    private fun encodePem(label: String, der: ByteArray): String {
        val body = java.util.Base64.getMimeEncoder(64, "\n".toByteArray()).encodeToString(der)
        return "-----BEGIN $label-----\n$body\n-----END $label-----\n"
    }

    private fun signatureAlgorithm(curveName: String): String = when (curveName) {
        "p384" -> "SHA384withECDSA"
        "p521" -> "SHA512withECDSA"
        else -> "SHA256withECDSA"
    }

    fun generatePrivatePem(curveName: String): String {
        val stdName = when (curveName) {
            "p384" -> "secp384r1"
            "p521" -> "secp521r1"
            "secp256k1" -> "secp256k1"
            else -> "secp256r1"
        }
        val generator = java.security.KeyPairGenerator.getInstance("EC")
        generator.initialize(java.security.spec.ECGenParameterSpec(stdName))
        val pair = generator.generateKeyPair()
        return encodePem("PRIVATE KEY", pair.private.encoded)
    }

    fun derivePublicPem(privateKeyPem: String): String {
        throw UnsupportedOperationException(
            "Deriving an ECDSA public key from a private key PEM is not provided by the standard JDK; keep the PublicKey from generateKeyPair or link BouncyCastle/Tink"
        )
    }

    fun signBytes(curveName: String, privateKeyPem: String, message: ByteArray): ByteArray {
        val factory = java.security.KeyFactory.getInstance("EC")
        val privateKey = factory.generatePrivate(
            java.security.spec.PKCS8EncodedKeySpec(decodePem(privateKeyPem))
        )
        val signer = java.security.Signature.getInstance(signatureAlgorithm(curveName))
        signer.initSign(privateKey)
        signer.update(message)
        return signer.sign()
    }

    fun verifyBytes(
        curveName: String,
        publicKeyPem: String,
        message: ByteArray,
        signature: ByteArray,
    ): Boolean = try {
        val factory = java.security.KeyFactory.getInstance("EC")
        val publicKey = factory.generatePublic(
            java.security.spec.X509EncodedKeySpec(decodePem(publicKeyPem))
        )
        val verifier = java.security.Signature.getInstance(signatureAlgorithm(curveName))
        verifier.initVerify(publicKey)
        verifier.update(message)
        verifier.verify(signature)
    } catch (_: Throwable) {
        false
    }
}
