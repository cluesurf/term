export function advanceCounter(counter: number, delta: number): number {
  if (counter < 0 || delta < 0) {
    throw new RangeError('counter and delta must be non-negative')
  }
  return counter + delta
}

export function boundedAdvance(counter: number, delta: number, ceiling: number): number {
  const candidate = advanceCounter(counter, delta)
  return candidate > ceiling ? ceiling : candidate
}
