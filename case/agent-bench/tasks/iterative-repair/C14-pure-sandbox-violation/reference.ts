export function deterministicBucket(seed: number, modulus: number): number {
  if (modulus <= 0) {
    throw new Error('modulus must be positive')
  }
  const nonNegative = seed < 0 ? -seed : seed
  return nonNegative % modulus
}
