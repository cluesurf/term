export function sumEven(values: readonly number[]): number {
  let total = 0
  for (const item of values) {
    if (item % 2 === 0) {
      total += item
    }
  }
  return total
}
