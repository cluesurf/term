export function prefixSums(values: readonly number[]): number[] {
  const output: number[] = []
  let running = 0
  for (const item of values) {
    running += item
    output.push(running)
  }
  return output
}
