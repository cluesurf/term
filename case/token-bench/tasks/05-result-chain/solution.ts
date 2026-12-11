export type Outcome =
  | { kind: 'ok'; value: number }
  | { kind: 'failed'; reason: string }

export function requirePositive(value: number): Outcome {
  return value > 0
    ? { kind: 'ok', value }
    : { kind: 'failed', reason: 'must be positive' }
}

export function scaleOutcome(input: Outcome, factor: number): Outcome {
  if (input.kind === 'failed') return input
  return { kind: 'ok', value: input.value * factor }
}

export function divideOutcome(input: Outcome, divisor: number): Outcome {
  if (input.kind === 'failed') return input
  if (divisor <= 0) return { kind: 'failed', reason: 'invalid divisor' }
  return { kind: 'ok', value: Math.trunc(input.value / divisor) }
}
