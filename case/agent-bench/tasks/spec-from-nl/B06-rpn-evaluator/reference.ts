export type PostfixResult =
  | { kind: 'ok'; value: number }
  | { kind: 'failed'; reason: string }

export function evaluatePostfix(tokens: readonly string[]): PostfixResult {
  const stack: number[] = []
  for (const token of tokens) {
    if (token === '+' || token === '-' || token === '*' || token === '/') {
      if (stack.length < 2) {
        return { kind: 'failed', reason: 'stack underflow' }
      }
      const right = stack.pop()!
      const left = stack.pop()!
      if (token === '+') {
        stack.push(left + right)
      } else if (token === '-') {
        stack.push(left - right)
      } else if (token === '*') {
        stack.push(left * right)
      } else {
        if (right === 0) {
          return { kind: 'failed', reason: 'division by zero' }
        }
        stack.push(Math.trunc(left / right))
      }
    } else if (/^-?\d+$/.test(token)) {
      stack.push(Number.parseInt(token, 10))
    } else {
      return { kind: 'failed', reason: 'invalid integer' }
    }
  }
  if (stack.length !== 1) {
    return { kind: 'failed', reason: 'invalid stack depth' }
  }
  return { kind: 'ok', value: stack[0] }
}
