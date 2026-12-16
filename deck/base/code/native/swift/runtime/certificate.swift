import Foundation
import Security

// X.509 certificate inspection and chain verification over Apple Security framework.
// Reached only through @term/base/cryptography/certificate.
enum certificate {
    private static func decodePem(_ pemText: String) -> Data? {
        let body = pemText
            .components(separatedBy: .newlines)
            .filter { !$0.hasPrefix("-----") && !$0.isEmpty }
            .joined()
        return Data(base64Encoded: body)
    }

    private static func parseCert(_ pemText: String) -> SecCertificate? {
        guard let der = decodePem(pemText) else { return nil }
        return SecCertificateCreateWithData(nil, der as CFData)
    }

    private static func validityDate(_ pemText: String, oid: CFString) -> Date? {
        guard let cert = parseCert(pemText),
              let values = SecCertificateCopyValues(cert, [oid] as CFArray, nil) as? [String: Any],
              let entry = values[oid as String] as? [String: Any],
              let seconds = entry[kSecPropertyKeyValue as String] as? NSNumber else {
            return nil
        }
        return Date(timeIntervalSinceReferenceDate: seconds.doubleValue)
    }

    static func isValidPem(_ pemText: String) -> Bool {
        return parseCert(pemText) != nil
    }

    static func subject(_ pemText: String) -> String {
        guard let cert = parseCert(pemText),
              let summary = SecCertificateCopySubjectSummary(cert) as String? else {
            return ""
        }
        return summary
    }

    static func issuer(_ pemText: String) -> String {
        guard let cert = parseCert(pemText),
              let issuerData = SecCertificateCopyNormalizedIssuerSequence(cert) as Data? else {
            return ""
        }
        return issuerData.base64EncodedString()
    }

    static func serialNumber(_ pemText: String) -> String {
        guard let cert = parseCert(pemText) else { return "" }
        var error: Unmanaged<CFError>?
        guard let serial = SecCertificateCopySerialNumberData(cert, &error) as Data? else {
            return ""
        }
        return serial.map { String(format: "%02x", $0) }.joined()
    }

    static func validFromMilliseconds(_ pemText: String) -> Int {
        guard let date = validityDate(pemText, oid: kSecOIDX509V1ValidityNotBefore) else { return 0 }
        return Int(date.timeIntervalSince1970 * 1000.0)
    }

    static func validToMilliseconds(_ pemText: String) -> Int {
        guard let date = validityDate(pemText, oid: kSecOIDX509V1ValidityNotAfter) else { return 0 }
        return Int(date.timeIntervalSince1970 * 1000.0)
    }

    static func validFromText(_ pemText: String) -> String {
        guard let date = validityDate(pemText, oid: kSecOIDX509V1ValidityNotBefore) else { return "" }
        return ISO8601DateFormatter().string(from: date)
    }

    static func validToText(_ pemText: String) -> String {
        guard let date = validityDate(pemText, oid: kSecOIDX509V1ValidityNotAfter) else { return "" }
        return ISO8601DateFormatter().string(from: date)
    }

    static func isCertificateAuthority(_ pemText: String) -> Bool {
        guard let cert = parseCert(pemText),
              let values = SecCertificateCopyValues(cert, [kSecOIDBasicConstraints] as CFArray, nil) as? [String: Any],
              let entry = values[kSecOIDBasicConstraints as String] as? [String: Any],
              let items = entry[kSecPropertyKeyValue as String] as? [[String: Any]] else {
            return false
        }
        for item in items {
            if let label = item[kSecPropertyKeyLabel as String] as? String,
               label == "Certificate Authority",
               let val = item[kSecPropertyKeyValue as String] as? String {
                return val.lowercased() == "yes" || val.lowercased() == "true"
            }
        }
        return false
    }

    static func subjectAlternativeNames(_ pemText: String) -> SeedList<String> {
        var names: [String] = []
        if let cert = parseCert(pemText),
           let values = SecCertificateCopyValues(cert, [kSecOIDSubjectAltName] as CFArray, nil) as? [String: Any],
           let entry = values[kSecOIDSubjectAltName as String] as? [String: Any],
           let items = entry[kSecPropertyKeyValue as String] as? [[String: Any]] {
            for item in items {
                if let val = item[kSecPropertyKeyValue as String] as? String, !val.isEmpty {
                    names.append(val)
                }
            }
        }
        return SeedList<String>(names)
    }

    static func rawDer(_ pemText: String) -> Data {
        return decodePem(pemText) ?? Data()
    }

    static func verifyIssuedBy(_ subjectPem: String, _ issuerPem: String) -> Bool {
        guard let subCert = parseCert(subjectPem),
              let issCert = parseCert(issuerPem) else {
            return false
        }
        var trust: SecTrust?
        let status = SecTrustCreateWithCertificates([subCert] as CFArray, SecPolicyCreateBasicX509(), &trust)
        guard status == errSecSuccess, let resolved = trust else { return false }
        SecTrustSetAnchorCertificates(resolved, [issCert] as CFArray)
        SecTrustSetAnchorCertificatesOnly(resolved, true)
        var error: CFError?
        return SecTrustEvaluateWithError(resolved, &error)
    }
}
