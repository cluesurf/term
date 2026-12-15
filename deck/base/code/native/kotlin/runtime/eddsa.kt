// Ed25519 signatures over java.security (Android-safe: avoids API-33-only java.security.interfaces.EdECPrivateKey).
// Extracts raw 32-byte keys directly from RFC 8410 PKCS#8 / X.509 DER encodings.
object eddsa {
    private const val PKCS8_PREFIX = "302e020100300506032b657004220420"
    private const val SPKI_PREFIX = "302a300506032b6570032100"
    private fun fromHex(hex: String): ByteArray = ByteArray(hex.length / 2) { hex.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
    fun makeKeyPair(): ByteArray {
        val pair = java.security.KeyPairGenerator.getInstance("Ed25519").generateKeyPair()
        val privEncoded = pair.private.encoded
        val seed = privEncoded.copyOfRange(privEncoded.size - 32, privEncoded.size)
        val pubEncoded = pair.public.encoded
        val publicKey = pubEncoded.copyOfRange(pubEncoded.size - 32, pubEncoded.size)
        return seed + publicKey
    }
    fun sign(privateKey: ByteArray, message: ByteArray): ByteArray {
        val key = java.security.KeyFactory.getInstance("Ed25519")
            .generatePrivate(java.security.spec.PKCS8EncodedKeySpec(fromHex(PKCS8_PREFIX) + privateKey))
        val signer = java.security.Signature.getInstance("Ed25519")
        signer.initSign(key)
        signer.update(message)
        return signer.sign()
    }
    fun verify(publicKey: ByteArray, message: ByteArray, signature: ByteArray): Boolean {
        val key = java.security.KeyFactory.getInstance("Ed25519")
            .generatePublic(java.security.spec.X509EncodedKeySpec(fromHex(SPKI_PREFIX) + publicKey))
        val verifier = java.security.Signature.getInstance("Ed25519")
        verifier.initVerify(key)
        verifier.update(message)
        return verifier.verify(signature)
    }
}
