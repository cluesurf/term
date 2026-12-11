export interface SpanRange {
  start: number
  finish: number
}

export function overlapLength(first: SpanRange, second: SpanRange): number {
  const left = Math.max(first.start, second.start)
  const right = Math.min(first.finish, second.finish)
  return right > left ? right - left : 0
}
