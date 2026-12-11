pub struct ClosedSpan {
    pub start: i64,
    pub finish: i64,
}

#[derive(Debug, PartialEq, Eq)]
pub struct IntervalSummary {
    pub merged_count: i64,
    pub covered_points: i64,
}

pub fn summarize_merged_intervals(spans: &[ClosedSpan]) -> IntervalSummary {
    if spans.is_empty() {
        return IntervalSummary { merged_count: 0, covered_points: 0 };
    }
    let mut current_start = spans[0].start;
    let mut current_finish = spans[0].finish;
    let mut merged_count = 1;
    let mut covered_points = 0;
    for next in &spans[1..] {
        if next.start <= current_finish {
            if next.finish > current_finish {
                current_finish = next.finish;
            }
        } else {
            covered_points += current_finish - current_start + 1;
            current_start = next.start;
            current_finish = next.finish;
            merged_count += 1;
        }
    }
    covered_points += current_finish - current_start + 1;
    IntervalSummary { merged_count, covered_points }
}
