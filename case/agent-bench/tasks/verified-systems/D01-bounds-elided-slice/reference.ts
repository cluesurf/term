export function clampedIndex(index: number, limit: number): number {
  if (limit <= 0) {
    throw new RangeError('limit must be positive')
  }
  if (index < 0) return 0
  if (index >= limit) return limit - 1
  return index
}

export function clampedRead(items: readonly number[], index: number): number {
  return items[clampedIndex(index, items.length)]
}

export function windowEndpointsSum(
  items: readonly number[],
  start: number,
  finish: number,
): number {
  return clampedRead(items, start) + clampedRead(items, finish)
}
