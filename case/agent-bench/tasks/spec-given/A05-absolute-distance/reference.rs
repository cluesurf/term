pub fn absolute_distance(first: i64, second: i64) -> i64 {
    if first >= second {
        first - second
    } else {
        second - first
    }
}
