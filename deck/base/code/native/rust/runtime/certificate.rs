// X.509 DER certificate inspection and chain verification over the x509-parser crate.
// Reached only through @fate/base/cryptography/certificate.
mod certificate {
    fn parse_cert(der: &[u8]) -> Option<x509_parser::certificate::X509Certificate<'_>> {
        match x509_parser::parse_x509_certificate(der) {
            Ok((rem, cert)) if rem.is_empty() => Some(cert),
            _ => None,
        }
    }

    pub fn is_valid_der(der: Vec<u8>) -> bool {
        parse_cert(&der).is_some()
    }

    pub fn subject(der: Vec<u8>) -> String {
        parse_cert(&der).map(|cert| cert.subject().to_string()).unwrap_or_default()
    }

    pub fn issuer(der: Vec<u8>) -> String {
        parse_cert(&der).map(|cert| cert.issuer().to_string()).unwrap_or_default()
    }

    pub fn serial_number(der: Vec<u8>) -> String {
        parse_cert(&der).map(|cert| cert.raw_serial_as_string()).unwrap_or_default()
    }

    pub fn valid_from_milliseconds(der: Vec<u8>) -> i64 {
        parse_cert(&der)
            .map(|cert| cert.validity().not_before.timestamp() * 1000)
            .unwrap_or(0)
    }

    pub fn valid_to_milliseconds(der: Vec<u8>) -> i64 {
        parse_cert(&der)
            .map(|cert| cert.validity().not_after.timestamp() * 1000)
            .unwrap_or(0)
    }

    pub fn valid_from_text(der: Vec<u8>) -> String {
        parse_cert(&der)
            .map(|cert| cert.validity().not_before.to_string())
            .unwrap_or_default()
    }

    pub fn valid_to_text(der: Vec<u8>) -> String {
        parse_cert(&der)
            .map(|cert| cert.validity().not_after.to_string())
            .unwrap_or_default()
    }

    pub fn is_certificate_authority(der: Vec<u8>) -> bool {
        parse_cert(&der).map(|cert| cert.is_ca()).unwrap_or(false)
    }

    pub fn subject_alternative_names(der: Vec<u8>) -> Vec<String> {
        let mut names: Vec<String> = Vec::new();
        if let Some(cert) = parse_cert(&der) {
            if let Ok(Some(san)) = cert.subject_alternative_name() {
                for entry in &san.value.general_names {
                    names.push(entry.to_string());
                }
            }
        }
        names
    }

    pub fn verify_issued_by(subject_der: Vec<u8>, issuer_der: Vec<u8>) -> bool {
        let Some(subject) = parse_cert(&subject_der) else {
            return false;
        };
        let Some(issuer) = parse_cert(&issuer_der) else {
            return false;
        };
        if subject.issuer() != issuer.subject() {
            return false;
        }
        subject.verify_signature(Some(issuer.public_key())).is_ok()
    }
}
