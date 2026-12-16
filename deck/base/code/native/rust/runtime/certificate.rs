// X.509 certificate inspection and chain verification over the x509-parser crate.
// Reached only through @term/base/cryptography/certificate.
mod certificate {
    pub fn is_valid_pem(pem_text: String) -> bool {
        match x509_parser::pem::parse_x509_pem(pem_text.as_bytes()) {
            Ok((_, parsed)) => parsed.parse_x509().is_ok(),
            Err(_) => false,
        }
    }

    pub fn subject(pem_text: String) -> String {
        x509_parser::pem::parse_x509_pem(pem_text.as_bytes())
            .ok()
            .and_then(|(_, parsed)| parsed.parse_x509().ok().map(|cert| cert.subject().to_string()))
            .unwrap_or_default()
    }

    pub fn issuer(pem_text: String) -> String {
        x509_parser::pem::parse_x509_pem(pem_text.as_bytes())
            .ok()
            .and_then(|(_, parsed)| parsed.parse_x509().ok().map(|cert| cert.issuer().to_string()))
            .unwrap_or_default()
    }

    pub fn serial_number(pem_text: String) -> String {
        x509_parser::pem::parse_x509_pem(pem_text.as_bytes())
            .ok()
            .and_then(|(_, parsed)| parsed.parse_x509().ok().map(|cert| cert.raw_serial_as_string()))
            .unwrap_or_default()
    }

    pub fn valid_from_milliseconds(pem_text: String) -> i64 {
        x509_parser::pem::parse_x509_pem(pem_text.as_bytes())
            .ok()
            .and_then(|(_, parsed)| {
                parsed
                    .parse_x509()
                    .ok()
                    .map(|cert| cert.validity().not_before.timestamp() * 1000)
            })
            .unwrap_or(0)
    }

    pub fn valid_to_milliseconds(pem_text: String) -> i64 {
        x509_parser::pem::parse_x509_pem(pem_text.as_bytes())
            .ok()
            .and_then(|(_, parsed)| {
                parsed
                    .parse_x509()
                    .ok()
                    .map(|cert| cert.validity().not_after.timestamp() * 1000)
            })
            .unwrap_or(0)
    }

    pub fn valid_from_text(pem_text: String) -> String {
        x509_parser::pem::parse_x509_pem(pem_text.as_bytes())
            .ok()
            .and_then(|(_, parsed)| {
                parsed
                    .parse_x509()
                    .ok()
                    .map(|cert| cert.validity().not_before.to_string())
            })
            .unwrap_or_default()
    }

    pub fn valid_to_text(pem_text: String) -> String {
        x509_parser::pem::parse_x509_pem(pem_text.as_bytes())
            .ok()
            .and_then(|(_, parsed)| {
                parsed
                    .parse_x509()
                    .ok()
                    .map(|cert| cert.validity().not_after.to_string())
            })
            .unwrap_or_default()
    }

    pub fn is_certificate_authority(pem_text: String) -> bool {
        x509_parser::pem::parse_x509_pem(pem_text.as_bytes())
            .ok()
            .and_then(|(_, parsed)| parsed.parse_x509().ok().map(|cert| cert.is_ca()))
            .unwrap_or(false)
    }

    pub fn subject_alternative_names(pem_text: String) -> std::rc::Rc<std::cell::RefCell<Vec<String>>> {
        let mut names: Vec<String> = Vec::new();
        if let Ok((_, parsed)) = x509_parser::pem::parse_x509_pem(pem_text.as_bytes()) {
            if let Ok(cert) = parsed.parse_x509() {
                if let Ok(Some(san)) = cert.subject_alternative_name() {
                    for entry in &san.value.general_names {
                        names.push(entry.to_string());
                    }
                }
            }
        }
        std::rc::Rc::new(std::cell::RefCell::new(names))
    }

    pub fn raw_der(pem_text: String) -> Vec<u8> {
        x509_parser::pem::parse_x509_pem(pem_text.as_bytes())
            .ok()
            .map(|(_, parsed)| parsed.contents)
            .unwrap_or_default()
    }

    pub fn verify_issued_by(subject_pem: String, issuer_pem: String) -> bool {
        let Ok((_, sub_parsed)) = x509_parser::pem::parse_x509_pem(subject_pem.as_bytes()) else {
            return false;
        };
        let Ok((_, iss_parsed)) = x509_parser::pem::parse_x509_pem(issuer_pem.as_bytes()) else {
            return false;
        };
        let Ok(subject) = sub_parsed.parse_x509() else {
            return false;
        };
        let Ok(issuer) = iss_parsed.parse_x509() else {
            return false;
        };
        if subject.issuer() != issuer.subject() {
            return false;
        }
        subject.verify_signature(Some(issuer.public_key())).is_ok()
    }
}
