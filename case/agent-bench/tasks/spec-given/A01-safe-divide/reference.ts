export function safeDivide(numerator: number, denominator: number): number {
  if (denominator <= 0) {
    throw new Error('denominator must be positive')
  }
  return Math.trunc(numerator / denominator)
}

export function checkedDivide(
  numerator: number,
  denominator: number,
  fallback: number,
): number {
  return denominator > 0 ? safeDivide(numerator, denominator) : fallback
}
