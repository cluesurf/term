pub fn countdown_steps(remaining: i64) -> i64 {
    assert!(remaining >= 0, "remaining must be non-negative");
    if remaining == 0 {
        0
    } else {
        1 + countdown_steps(remaining - 1)
    }
}
