export function refillTokens(available: number, added: number, capacity: number): number {
  const sum = available + added
  return sum > capacity ? capacity : sum
}

export function consumeTokens(available: number, cost: number): number {
  return available >= cost ? available - cost : available
}

export function stepBucket(
  available: number,
  added: number,
  cost: number,
  capacity: number,
): number {
  return consumeTokens(refillTokens(available, added, capacity), cost)
}
