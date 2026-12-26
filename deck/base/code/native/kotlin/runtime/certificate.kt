// X.509 DER certificate inspection and chain verification over java.security.cert.
// Fully qualified (no top-level imports) so the file can be prepended as a runtime prelude.
// Reached only through @fate/base/cryptography/certificate.
object certificate {
    private fun parseCert(der: ByteArray): java.security.cert.X509Certificate? {
        if (der.isEmpty() || der[0] != 0x30.toByte()) return null
        return try {
            val factory = java.security.cert.CertificateFactory.getInstance("X.509")
            factory.generateCertificate(java.io.ByteArrayInputStream(der)) as? java.security.cert.X509Certificate
        } catch (_: Throwable) {
            null
        }
    }

    fun isValidDer(der: ByteArray): Boolean = parseCert(der) != null

    fun subject(der: ByteArray): String = parseCert(der)?.subjectX500Principal?.name ?: ""

    fun issuer(der: ByteArray): String = parseCert(der)?.issuerX500Principal?.name ?: ""

    fun serialNumber(der: ByteArray): String = parseCert(der)?.serialNumber?.toString(16)?.uppercase() ?: ""

    fun validFromMilliseconds(der: ByteArray): Long = parseCert(der)?.notBefore?.time ?: 0L

    fun validToMilliseconds(der: ByteArray): Long = parseCert(der)?.notAfter?.time ?: 0L

    fun validFromText(der: ByteArray): String = parseCert(der)?.notBefore?.toInstant()?.toString() ?: ""

    fun validToText(der: ByteArray): String = parseCert(der)?.notAfter?.toInstant()?.toString() ?: ""

    fun isCertificateAuthority(der: ByteArray): Boolean = (parseCert(der)?.basicConstraints ?: -1) >= 0

    fun subjectAlternativeNames(der: ByteArray): MutableList<String> {
        val out = mutableListOf<String>()
        val altNames = parseCert(der)?.subjectAlternativeNames ?: return out
        for (entry in altNames) {
            if (entry.size >= 2) out.add(entry[1].toString())
        }
        return out
    }

    fun verifyIssuedBy(subjectDer: ByteArray, issuerDer: ByteArray): Boolean = try {
        val subject = parseCert(subjectDer)
        val issuer = parseCert(issuerDer)
        if (subject == null || issuer == null || subject.issuerX500Principal != issuer.subjectX500Principal) {
            false
        } else {
            subject.verify(issuer.publicKey)
            true
        }
    } catch (_: Throwable) {
        false
    }
}
