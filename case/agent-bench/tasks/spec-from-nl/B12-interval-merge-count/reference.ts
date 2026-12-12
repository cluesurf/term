export interface ClosedSpan {
  start: number
  finish: number
}

export interface IntervalSummary {
  mergedCount: number
  coveredPoints: number
}

export function summarizeMergedIntervals(spans: readonly ClosedSpan[]): IntervalSummary {
  if (spans.length === 0) {
    return { mergedCount: 0, coveredPoints: 0 }
  }
  let currentStart = spans[0].start
  let currentFinish = spans[0].finish
  let mergedCount = 1
  let coveredPoints = 0
  for (let index = 1; index < spans.length; index += 1) {
    const next = spans[index]
    if (next.start <= currentFinish) {
      if (next.finish > currentFinish) {
        currentFinish = next.finish
      }
    } else {
      coveredPoints += currentFinish - currentStart + 1
      currentStart = next.start
      currentFinish = next.finish
      mergedCount += 1
    }
  }
  coveredPoints += currentFinish - currentStart + 1
  return { mergedCount, coveredPoints }
}
