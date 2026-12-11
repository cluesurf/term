pub fn sum_even(items: &[i64]) -> i64 {
    let mut total = 0;
    for &item in items {
        if item % 2 == 0 {
            total += item;
        }
    }
    total
}
