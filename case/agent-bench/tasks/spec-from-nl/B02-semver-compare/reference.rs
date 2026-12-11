pub struct SemanticVersion {
    pub major: i64,
    pub minor: i64,
    pub patch: i64,
}

pub fn compare_version(first: &SemanticVersion, second: &SemanticVersion) -> i64 {
    if first.major != second.major {
        return if first.major < second.major { -1 } else { 1 };
    }
    if first.minor != second.minor {
        return if first.minor < second.minor { -1 } else { 1 };
    }
    if first.patch != second.patch {
        return if first.patch < second.patch { -1 } else { 1 };
    }
    0
}
