export type Outcome =
  | { kind: 'ok'; value: number }
  | { kind: 'failed'; reason: string }

export function divideOutcome(numerator: number, denominator: number): Outcome {
  if (denominator === 0) {
    return { kind: 'failed', reason: 'division by zero' }
  }
  return { kind: 'ok', value: Math.trunc(numerator / denominator) }
}

export function doubleOutcome(current: Outcome): Outcome {
  if (current.kind === 'ok') {
    return { kind: 'ok', value: current.value * 2 }
  }
  return current
}

export function unwrapOrDefault(current: Outcome, fallback: number): number {
  return current.kind === 'ok' ? current.value : fallback
}
