pub fn safe_divide(numerator: i64, denominator: i64) -> i64 {
    assert!(denominator > 0, "denominator must be positive");
    numerator / denominator
}
