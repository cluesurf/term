export function sumEven(items: readonly number[]): number {
  let total = 0
  for (const item of items) {
    if (item % 2 === 0) {
      total += item
    }
  }
  return total
}
