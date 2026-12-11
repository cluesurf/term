# B12: Merged Closed Interval Summary

Define records:
- `closed-span` (TypeScript: `ClosedSpan`, Rust: `ClosedSpan`) with integer fields `start` and `finish` (`start <= finish`).
- `interval-summary` (TypeScript: `IntervalSummary`, Rust: `IntervalSummary`) with integer fields `merged-count` (`mergedCount` / `merged_count`) and `covered-points` (`coveredPoints` / `covered_points`).

Implement `summarize-merged-intervals` (TypeScript: `summarizeMergedIntervals`, Rust: `summarize_merged_intervals`) taking a list of `closed-span` values already sorted ascending by `start`. Merge overlapping or touching intervals (`next.start <= current.finish`) and return the count of merged intervals and the total number of integer points covered (`finish - start + 1` per merged interval).
