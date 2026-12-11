export interface OrderedPair {
  lower: number
  upper: number
}

export function orderPair(first: number, second: number): OrderedPair {
  return first <= second
    ? { lower: first, upper: second }
    : { lower: second, upper: first }
}

export function pairSpan(first: number, second: number): number {
  const pair = orderPair(first, second)
  return pair.upper - pair.lower
}
