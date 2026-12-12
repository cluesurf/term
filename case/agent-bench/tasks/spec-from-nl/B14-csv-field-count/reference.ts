export function countCsvFields(line: string): number {
  if (line.length === 0) {
    return 0
  }
  let fields = 1
  let insideQuotes = false
  for (let index = 0; index < line.length; index += 1) {
    const symbol = line[index]
    if (symbol === '"') {
      if (insideQuotes && index + 1 < line.length && line[index + 1] === '"') {
        index += 1
      } else {
        insideQuotes = !insideQuotes
      }
    } else if (symbol === ',' && !insideQuotes) {
      fields += 1
    }
  }
  return fields
}
