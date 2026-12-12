pub fn exact_quotient(numerator: i64, denominator: i64) -> i64 {
    assert!(denominator > 0, "denominator must be positive");
    numerator / denominator
}

pub fn share_amount(total: i64, people: i64) -> i64 {
    if people > 0 {
        exact_quotient(total, people)
    } else {
        0
    }
}
