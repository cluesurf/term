fn hidden_scale(value: i64) -> i64 {
    value * 3
}

pub fn scale_and_shift(value: i64) -> i64 {
    hidden_scale(value) + 1
}
