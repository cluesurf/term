export function binarySearch(items: readonly number[], target: number): number {
  let lower = 0
  let upper = items.length - 1
  while (lower <= upper) {
    const middle = Math.trunc((lower + upper) / 2)
    const current = items[middle]
    if (current === target) return middle
    if (current < target) {
      lower = middle + 1
    } else {
      upper = middle - 1
    }
  }
  return -1
}
