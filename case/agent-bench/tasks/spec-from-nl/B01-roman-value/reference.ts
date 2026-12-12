const SYMBOLS: Record<string, number> = {
  I: 1,
  V: 5,
  X: 10,
  L: 50,
  C: 100,
  D: 500,
  M: 1000,
}

export function romanToNumber(numeral: string): number {
  let total = 0
  for (let index = 0; index < numeral.length; index += 1) {
    const current = SYMBOLS[numeral[index]] ?? 0
    const following = index + 1 < numeral.length ? (SYMBOLS[numeral[index + 1]] ?? 0) : 0
    total += current < following ? -current : current
  }
  return total
}
