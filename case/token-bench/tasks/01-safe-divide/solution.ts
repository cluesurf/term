export function safeDivide(numerator: number, denominator: number): number {
  if (denominator <= 0) {
    throw new RangeError('denominator must be positive')
  }
  return Math.trunc(numerator / denominator)
}
