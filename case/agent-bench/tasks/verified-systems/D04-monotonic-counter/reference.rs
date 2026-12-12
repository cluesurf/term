pub fn advance_counter(counter: i64, delta: i64) -> i64 {
    assert!(counter >= 0 && delta >= 0);
    counter + delta
}

pub fn bounded_advance(counter: i64, delta: i64, ceiling: i64) -> i64 {
    let candidate = advance_counter(counter, delta);
    if candidate > ceiling { ceiling } else { candidate }
}
