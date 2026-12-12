export function classifyScore(score: number): string {
  if (score >= 90) {
    return 'high'
  }
  if (score >= 60) {
    return 'medium'
  }
  return 'low'
}
