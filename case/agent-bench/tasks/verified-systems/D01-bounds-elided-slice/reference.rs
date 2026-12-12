pub fn clamped_index(index: i64, limit: usize) -> usize {
    assert!(limit > 0, "limit must be positive");
    if index < 0 {
        0
    } else if (index as usize) >= limit {
        limit - 1
    } else {
        index as usize
    }
}

pub fn clamped_read(items: &[i64], index: i64) -> i64 {
    items[clamped_index(index, items.len())]
}

pub fn window_endpoints_sum(items: &[i64], start: i64, finish: i64) -> i64 {
    clamped_read(items, start) + clamped_read(items, finish)
}
