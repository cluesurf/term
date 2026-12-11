export function isBalancedBrackets(source: string): boolean {
  const stack: string[] = []
  const matching: Record<string, string> = { ')': '(', ']': '[', '}': '{' }
  for (const symbol of source) {
    if (symbol === '(' || symbol === '[' || symbol === '{') {
      stack.push(symbol)
    } else if (symbol === ')' || symbol === ']' || symbol === '}') {
      if (stack.length === 0 || stack.pop() !== matching[symbol]) {
        return false
      }
    }
  }
  return stack.length === 0
}
