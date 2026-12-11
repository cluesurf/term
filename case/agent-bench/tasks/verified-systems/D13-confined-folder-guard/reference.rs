#[derive(Debug, PartialEq, Eq)]
pub enum PathDecision {
    Safe(String),
    Rejected(&'static str),
}

pub fn validate_confined_path(candidate: &str) -> PathDecision {
    if candidate.is_empty() {
        return PathDecision::Rejected("empty path");
    }
    if candidate.starts_with('/') || candidate.starts_with('\\') {
        return PathDecision::Rejected("absolute path refused");
    }
    if candidate.contains('\\') {
        return PathDecision::Rejected("backslash refused");
    }
    for segment in candidate.split('/') {
        if segment.is_empty() || segment == "." || segment == ".." {
            return PathDecision::Rejected("traversal segment refused");
        }
    }
    PathDecision::Safe(candidate.to_string())
}
