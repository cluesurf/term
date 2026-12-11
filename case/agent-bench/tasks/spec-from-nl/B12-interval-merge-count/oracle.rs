mod reference;
use reference::{summarize_merged_intervals, ClosedSpan, IntervalSummary};

fn main() {
    let spans = vec![
        ClosedSpan { start: 1, finish: 4 },
        ClosedSpan { start: 3, finish: 6 },
        ClosedSpan { start: 8, finish: 10 },
        ClosedSpan { start: 10, finish: 12 },
    ];
    assert_eq!(
        summarize_merged_intervals(&spans),
        IntervalSummary { merged_count: 2, covered_points: 11 }
    );
    assert_eq!(
        summarize_merged_intervals(&[]),
        IntervalSummary { merged_count: 0, covered_points: 0 }
    );
    println!("PASS");
}
