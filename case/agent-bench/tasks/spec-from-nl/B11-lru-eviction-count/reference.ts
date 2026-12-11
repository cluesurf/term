export function countCacheMisses(capacity: number, accesses: readonly number[]): number {
  if (capacity <= 0) {
    return accesses.length
  }
  const cache = new Map<number, true>()
  let misses = 0
  for (const key of accesses) {
    if (cache.has(key)) {
      cache.delete(key)
      cache.set(key, true)
    } else {
      misses += 1
      if (cache.size >= capacity) {
        const oldest = cache.keys().next().value
        if (oldest !== undefined) {
          cache.delete(oldest)
        }
      }
      cache.set(key, true)
    }
  }
  return misses
}
