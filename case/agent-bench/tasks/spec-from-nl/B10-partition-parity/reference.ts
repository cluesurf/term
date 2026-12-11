export interface ParitySplit {
  evens: number[]
  odds: number[]
}

export function partitionParity(values: readonly number[]): ParitySplit {
  const evens: number[] = []
  const odds: number[] = []
  for (const item of values) {
    if (item % 2 === 0) {
      evens.push(item)
    } else {
      odds.push(item)
    }
  }
  return { evens, odds }
}
