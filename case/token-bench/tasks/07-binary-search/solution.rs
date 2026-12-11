pub fn binary_search(items: &[i64], target: i64) -> i64 {
    let mut lower: i64 = 0;
    let mut upper: i64 = items.len() as i64 - 1;
    while lower <= upper {
        let middle = (lower + upper) / 2;
        let current = items[middle as usize];
        if current == target {
            return middle;
        }
        if current < target {
            lower = middle + 1;
        } else {
            upper = middle - 1;
        }
    }
    -1
}
