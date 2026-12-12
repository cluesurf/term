pub fn longest_rising_streak(values: &[i64]) -> i64 {
    if values.is_empty() {
        return 0;
    }
    let mut best = 1;
    let mut current = 1;
    for index in 1..values.len() {
        if values[index] > values[index - 1] {
            current += 1;
        } else {
            current = 1;
        }
        if current > best {
            best = current;
        }
    }
    best
}
