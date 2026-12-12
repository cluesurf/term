export function countRuns(values: readonly number[]): number {
  if (values.length === 0) {
    return 0
  }
  let runs = 1
  let previous = values[0]
  for (let index = 1; index < values.length; index += 1) {
    if (values[index] !== previous) {
      runs += 1
      previous = values[index]
    }
  }
  return runs
}
