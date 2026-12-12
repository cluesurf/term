export function deduplicateOrdered(items: readonly string[]): string[] {
  const seen = new Set<string>()
  const output: string[] = []
  for (const item of items) {
    if (!seen.has(item)) {
      seen.add(item)
      output.push(item)
    }
  }
  return output
}
