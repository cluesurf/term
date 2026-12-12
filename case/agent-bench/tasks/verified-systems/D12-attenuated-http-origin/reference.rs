#[derive(Debug, PartialEq, Eq)]
pub enum OriginDecision {
    Permitted(String),
    Denied(&'static str),
}

pub fn check_origin_prefix(allowed_origin: &str, target_url: &str) -> OriginDecision {
    if target_url == allowed_origin || target_url.starts_with(&format!("{}/", allowed_origin)) {
        OriginDecision::Permitted(target_url.to_string())
    } else {
        OriginDecision::Denied("origin not in allowlist")
    }
}

pub fn authorize_endpoint(allowed_origins: &[&str], target_url: &str) -> OriginDecision {
    for &origin in allowed_origins {
        let decision = check_origin_prefix(origin, target_url);
        if matches!(decision, OriginDecision::Permitted(_)) {
            return decision;
        }
    }
    OriginDecision::Denied("endpoint outside allowed origins")
}
