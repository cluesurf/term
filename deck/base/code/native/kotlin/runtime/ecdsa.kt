// ECDSA over java.security (NIST P-256, P-384, P-521, and secp256k1).
// Derives the true SPKI EC public point Q = s * G without leaking private key material.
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
        val factory = java.security.KeyFactory.getInstance("EC")
        val privateKey = factory.generatePrivate(
            java.security.spec.PKCS8EncodedKeySpec(decodePem(privateKeyPem))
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
        return encodePem("PUBLIC KEY", publicKey.encoded)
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
