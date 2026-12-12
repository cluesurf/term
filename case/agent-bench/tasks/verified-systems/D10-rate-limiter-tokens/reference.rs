pub fn refill_tokens(available: i64, added: i64, capacity: i64) -> i64 {
    (available + added).min(capacity)
}

pub fn consume_tokens(available: i64, cost: i64) -> i64 {
    if available >= cost { available - cost } else { available }
}

pub fn step_bucket(available: i64, added: i64, cost: i64, capacity: i64) -> i64 {
    consume_tokens(refill_tokens(available, added, capacity), cost)
}
