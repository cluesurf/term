pub fn clamp_upper(value: i64, ceiling: i64) -> i64 {
    if value > ceiling {
        ceiling
    } else {
        value
    }
}
