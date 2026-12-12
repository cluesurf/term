pub struct SpanRange {
    pub start: i64,
    pub finish: i64,
}

pub fn overlap_length(first: &SpanRange, second: &SpanRange) -> i64 {
    let left = first.start.max(second.start);
    let right = first.finish.min(second.finish);
    if right > left {
        right - left
    } else {
        0
    }
}
