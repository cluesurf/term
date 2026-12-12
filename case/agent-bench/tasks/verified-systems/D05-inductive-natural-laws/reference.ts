export type Natural = { kind: 'zero' } | { kind: 'successor'; prior: Natural }

export function naturalAdd(first: Natural, second: Natural): Natural {
  return first.kind === 'zero'
    ? second
    : { kind: 'successor', prior: naturalAdd(first.prior, second) }
}

export function numberToNatural(count: number): Natural {
  return count === 0 ? { kind: 'zero' } : { kind: 'successor', prior: numberToNatural(count - 1) }
}

export function naturalToNumber(value: Natural): number {
  return value.kind === 'zero' ? 0 : 1 + naturalToNumber(value.prior)
}

export function sumViaNaturals(first: number, second: number): number {
  return naturalToNumber(naturalAdd(numberToNatural(first), numberToNatural(second)))
}
