pub fn count_cache_misses(capacity: i64, accesses: &[i64]) -> i64 {
    if capacity <= 0 {
        return accesses.len() as i64;
    }
    let cap = capacity as usize;
    let mut order: Vec<i64> = Vec::new();
    let mut misses = 0;
    for &key in accesses {
        if let Some(position) = order.iter().position(|&item| item == key) {
            order.remove(position);
        } else {
            misses += 1;
            if order.len() >= cap {
                order.remove(0);
            }
        }
        order.push(key);
    }
    misses
}
