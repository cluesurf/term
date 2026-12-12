pub fn sum_even(values: &[i64]) -> i64 {
    let mut total = 0;
    for &item in values {
        if item % 2 == 0 {
            total += item;
        }
    }
    total
}
