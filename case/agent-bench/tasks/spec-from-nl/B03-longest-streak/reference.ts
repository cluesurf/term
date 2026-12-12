export function longestRisingStreak(values: readonly number[]): number {
  if (values.length === 0) {
    return 0
  }
  let best = 1
  let current = 1
  for (let index = 1; index < values.length; index += 1) {
    current = values[index] > values[index - 1] ? current + 1 : 1
    if (current > best) {
      best = current
    }
  }
  return best
}
