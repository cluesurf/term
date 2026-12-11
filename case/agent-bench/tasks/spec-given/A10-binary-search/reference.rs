pub fn binary_search(values: &[i64], target: i64) -> i64 {
    let mut low: i64 = 0;
    let mut high: i64 = (values.len() as i64) - 1;
    while low <= high {
        let middle = low + (high - low) / 2;
        let candidate = values[middle as usize];
        if candidate == target {
            return middle;
        }
        if candidate < target {
            low = middle + 1;
        } else {
            high = middle - 1;
        }
    }
    -1
}
