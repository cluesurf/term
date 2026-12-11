export function countdownSteps(remaining: number): number {
  if (remaining < 0) {
    throw new RangeError('remaining must be non-negative')
  }
  if (remaining === 0) {
    return 0
  }
  return 1 + countdownSteps(remaining - 1)
}
