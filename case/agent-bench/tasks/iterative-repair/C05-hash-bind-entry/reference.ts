export function defaultLimits(): Map<string, number> {
  return new Map([
    ['limit', 20],
    ['retries', 3],
  ])
}
