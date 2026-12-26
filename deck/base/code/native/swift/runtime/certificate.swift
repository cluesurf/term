import Foundation
import Security

// X.509 DER certificate inspection and chain verification over Apple Security framework.
// Reached only through @fate/base/cryptography/certificate.
enum certificate {
    private static func parseCert(_ der: Data) -> SecCertificate? {
        guard !der.isEmpty else { return nil }
        return SecCertificateCreateWithData(nil, der as CFData)
    }

    private static func validityDate(_ der: Data, oid: CFString) -> Date? {
        guard let cert = parseCert(der),
              let values = SecCertificateCopyValues(cert, [oid] as CFArray, nil) as? [String: Any],
              let entry = values[oid as String] as? [String: Any],
              let seconds = entry[kSecPropertyKeyValue as String] as? NSNumber else {
            return nil
        }
        return Date(timeIntervalSinceReferenceDate: seconds.doubleValue)
    }

    static func isValidDer(_ der: Data) -> Bool {
        return parseCert(der) != nil
    }

    static func subject(_ der: Data) -> String {
        guard let cert = parseCert(der),
              let summary = SecCertificateCopySubjectSummary(cert) as String? else {
            return ""
        }
        return summary
    }

    static func issuer(_ der: Data) -> String {
        guard let cert = parseCert(der),
              let issuerData = SecCertificateCopyNormalizedIssuerSequence(cert) as Data? else {
            return ""
        }
        return issuerData.base64EncodedString()
    }

    static func serialNumber(_ der: Data) -> String {
        guard let cert = parseCert(der) else { return "" }
        var error: Unmanaged<CFError>?
        guard let serial = SecCertificateCopySerialNumberData(cert, &error) as Data? else {
            return ""
        }
        return serial.map { String(format: "%02x", $0) }.joined()
    }

    static func validFromMilliseconds(_ der: Data) -> Int {
        guard let date = validityDate(der, oid: kSecOIDX509V1ValidityNotBefore) else { return 0 }
        return Int(date.timeIntervalSince1970 * 1000.0)
    }

    static func validToMilliseconds(_ der: Data) -> Int {
        guard let date = validityDate(der, oid: kSecOIDX509V1ValidityNotAfter) else { return 0 }
        return Int(date.timeIntervalSince1970 * 1000.0)
    }

    static func validFromText(_ der: Data) -> String {
        guard let date = validityDate(der, oid: kSecOIDX509V1ValidityNotBefore) else { return "" }
        return ISO8601DateFormatter().string(from: date)
    }

    static func validToText(_ der: Data) -> String {
        guard let date = validityDate(der, oid: kSecOIDX509V1ValidityNotAfter) else { return "" }
        return ISO8601DateFormatter().string(from: date)
    }

    static func isCertificateAuthority(_ der: Data) -> Bool {
        guard let cert = parseCert(der),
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

    static func subjectAlternativeNames(_ der: Data) -> SeedList<String> {
        var names: [String] = []
        if let cert = parseCert(der),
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

    static func verifyIssuedBy(_ subjectDer: Data, _ issuerDer: Data) -> Bool {
        guard let subCert = parseCert(subjectDer),
              let issCert = parseCert(issuerDer) else {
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
