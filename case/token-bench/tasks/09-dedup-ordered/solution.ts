export function deduplicateOrdered(items: readonly string[]): string[] {
  const seen = new Set<string>()
  const unique: string[] = []
  for (const item of items) {
    if (!seen.has(item)) {
      seen.add(item)
      unique.push(item)
    }
  }
  return unique
}
