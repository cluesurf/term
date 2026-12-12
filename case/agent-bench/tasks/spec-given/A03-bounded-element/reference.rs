pub fn element_at(items: &[i64], index: usize) -> i64 {
    items[index]
}

pub fn safe_element_at(items: &[i64], index: i64, fallback: i64) -> i64 {
    if index >= 0 && (index as usize) < items.len() {
        element_at(items, index as usize)
    } else {
        fallback
    }
}
