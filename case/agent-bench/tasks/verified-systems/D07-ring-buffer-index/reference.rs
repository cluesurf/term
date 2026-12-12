pub fn ring_next_index(cursor: usize, capacity: usize) -> usize {
    let incremented = cursor + 1;
    if incremented == capacity { 0 } else { incremented }
}

pub fn ring_advance(mut cursor: usize, steps: usize, capacity: usize) -> usize {
    for _ in 0..steps {
        cursor = ring_next_index(cursor, capacity);
    }
    cursor
}
