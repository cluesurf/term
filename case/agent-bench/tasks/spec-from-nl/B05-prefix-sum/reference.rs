pub fn prefix_sums(values: &[i64]) -> Vec<i64> {
    let mut output = Vec::with_capacity(values.len());
    let mut running = 0;
    for &item in values {
        running += item;
        output.push(running);
    }
    output
}
