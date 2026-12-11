export function maximumNestingDepth(source: string): number {
  let depth = 0
  let deepest = 0
  let insideString = false
  let escaped = false
  for (const symbol of source) {
    if (insideString) {
      if (escaped) {
        escaped = false
      } else if (symbol === '\\') {
        escaped = true
      } else if (symbol === '"') {
        insideString = false
      }
    } else if (symbol === '"') {
      insideString = true
    } else if (symbol === '{' || symbol === '[') {
      depth += 1
      if (depth > deepest) {
        deepest = depth
      }
    } else if (symbol === '}' || symbol === ']') {
      if (depth > 0) {
        depth -= 1
      }
    }
  }
  return deepest
}
