export function clampRange(value: number, lower: number, upper: number): number {
  if (lower > upper) {
    throw new Error('lower must not exceed upper')
  }
  if (value < lower) {
    return lower
  }
  if (value > upper) {
    return upper
  }
  return value
}
