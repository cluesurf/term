export function firstLabel(labels: readonly string[]): string {
  return labels.length === 0 ? 'none' : labels[0]
}
