// X.509 certificate inspection and chain verification over java.security.cert.
// Fully qualified (no top-level imports) so the file can be prepended as a runtime prelude.
// Reached only through @fate/base/cryptography/certificate.
object certificate {
    private fun parseCert(pemText: String): java.security.cert.X509Certificate {
        val factory = java.security.cert.CertificateFactory.getInstance("X.509")
        val stream = java.io.ByteArrayInputStream(pemText.toByteArray(Charsets.UTF_8))
        return factory.generateCertificate(stream) as java.security.cert.X509Certificate
    }

    fun isValidPem(pemText: String): Boolean = try {
        parseCert(pemText)
        true
    } catch (_: Throwable) {
        false
    }

    fun subject(pemText: String): String = parseCert(pemText).subjectX500Principal.name

    fun issuer(pemText: String): String = parseCert(pemText).issuerX500Principal.name

    fun serialNumber(pemText: String): String = parseCert(pemText).serialNumber.toString(16).uppercase()

    fun validFromMilliseconds(pemText: String): Long = parseCert(pemText).notBefore.time

    fun validToMilliseconds(pemText: String): Long = parseCert(pemText).notAfter.time

    fun validFromText(pemText: String): String = parseCert(pemText).notBefore.toInstant().toString()

    fun validToText(pemText: String): String = parseCert(pemText).notAfter.toInstant().toString()

    fun isCertificateAuthority(pemText: String): Boolean = parseCert(pemText).basicConstraints >= 0

    fun subjectAlternativeNames(pemText: String): MutableList<String> {
        val out = mutableListOf<String>()
        val altNames = parseCert(pemText).subjectAlternativeNames
        if (altNames != null) {
            for (entry in altNames) {
                if (entry.size >= 2) {
                    out.add(entry[1].toString())
                }
            }
        }
        return out
    }

    fun rawDer(pemText: String): ByteArray = parseCert(pemText).encoded

    fun verifyIssuedBy(subjectPem: String, issuerPem: String): Boolean = try {
        val subject = parseCert(subjectPem)
        val issuer = parseCert(issuerPem)
        if (subject.issuerX500Principal != issuer.subjectX500Principal) {
            false
        } else {
            subject.verify(issuer.publicKey)
            true
        }
    } catch (_: Throwable) {
        false
    }
}
