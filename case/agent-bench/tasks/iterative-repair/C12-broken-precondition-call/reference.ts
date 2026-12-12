export function exactQuotient(numerator: number, denominator: number): number {
  if (denominator <= 0) {
    throw new Error('denominator must be positive')
  }
  return Math.trunc(numerator / denominator)
}

export function shareAmount(total: number, people: number): number {
  return people > 0 ? exactQuotient(total, people) : 0
}
