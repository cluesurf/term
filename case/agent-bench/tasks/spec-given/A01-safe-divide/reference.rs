pub fn safe_divide(numerator: i64, denominator: i64) -> i64 {
    assert!(denominator > 0, "denominator must be positive");
    numerator / denominator
}

pub fn checked_divide(numerator: i64, denominator: i64, fallback: i64) -> i64 {
    if denominator > 0 {
        safe_divide(numerator, denominator)
    } else {
        fallback
    }
}
