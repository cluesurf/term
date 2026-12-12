pub fn clamp_range(value: i64, lower: i64, upper: i64) -> i64 {
    assert!(lower <= upper, "lower must not exceed upper");
    if value < lower {
        lower
    } else if value > upper {
        upper
    } else {
        value
    }
}
