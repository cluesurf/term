export function matrixTrace(rows: readonly (readonly number[])[]): number {
  let total = 0
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index]
    if (index >= row.length) {
      return total
    }
    total += row[index]
  }
  return total
}
