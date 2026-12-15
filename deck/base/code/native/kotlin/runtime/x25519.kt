// X25519 ECDH over java.security (Android-safe: avoids API-33-only java.security.interfaces.XECPrivateKey).
// Extracts raw 32-byte keys directly from RFC 8410 PKCS#8 / X.509 DER encodings.
object x25519 {
    private const val PKCS8_PREFIX = "302e020100300506032b656e04220420"
    private const val SPKI_PREFIX = "302a300506032b656e032100"
    private fun fromHex(hex: String): ByteArray = ByteArray(hex.length / 2) { hex.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
    fun makeKeyPair(): ByteArray {
        val pair = java.security.KeyPairGenerator.getInstance("X25519").generateKeyPair()
        val privEncoded = pair.private.encoded
        val scalar = privEncoded.copyOfRange(privEncoded.size - 32, privEncoded.size)
        val pubEncoded = pair.public.encoded
        val publicKey = pubEncoded.copyOfRange(pubEncoded.size - 32, pubEncoded.size)
        return scalar + publicKey
    }
    fun sharedSecret(privateKey: ByteArray, publicKey: ByteArray): ByteArray {
        val priv = java.security.KeyFactory.getInstance("X25519")
            .generatePrivate(java.security.spec.PKCS8EncodedKeySpec(fromHex(PKCS8_PREFIX) + privateKey))
        val pub = java.security.KeyFactory.getInstance("X25519")
            .generatePublic(java.security.spec.X509EncodedKeySpec(fromHex(SPKI_PREFIX) + publicKey))
        val agreement = javax.crypto.KeyAgreement.getInstance("X25519")
        agreement.init(priv)
        agreement.doPhase(pub, true)
        return agreement.generateSecret()
    }
}
