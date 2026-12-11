pub fn is_sorted(items: &[i64]) -> bool {
    for index in 0..items.len().saturating_sub(1) {
        if items[index] > items[index + 1] {
            return false;
        }
    }
    true
}
