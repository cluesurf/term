pub fn classify_score(score: i64) -> &'static str {
    if score >= 90 {
        "high"
    } else if score >= 60 {
        "medium"
    } else {
        "low"
    }
}
