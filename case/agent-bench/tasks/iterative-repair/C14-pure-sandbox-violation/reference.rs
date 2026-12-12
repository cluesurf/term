pub fn deterministic_bucket(seed: i64, modulus: i64) -> i64 {
    assert!(modulus > 0, "modulus must be positive");
    let non_negative = if seed < 0 { -seed } else { seed };
    non_negative % modulus
}
