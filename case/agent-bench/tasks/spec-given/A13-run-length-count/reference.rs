pub fn count_runs(values: &[i64]) -> i64 {
    if values.is_empty() {
        return 0;
    }
    let mut runs = 1;
    let mut previous = values[0];
    for &current in &values[1..] {
        if current != previous {
            runs += 1;
            previous = current;
        }
    }
    runs
}
