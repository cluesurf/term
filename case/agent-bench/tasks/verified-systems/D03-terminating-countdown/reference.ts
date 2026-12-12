export function triangularSum(limit: number): number {
  if (limit === 0) return 0
  return limit + triangularSum(limit - 1)
}

export function powerOfTwoSteps(exponent: number): number {
  if (exponent === 0) return 1
  return 2 * powerOfTwoSteps(exponent - 1)
}

export function combinedMetric(limit: number): number {
  return triangularSum(limit) + powerOfTwoSteps(limit)
}
