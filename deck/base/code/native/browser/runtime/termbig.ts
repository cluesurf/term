// Arbitrary-precision integers over Web platform native BigInt. Reached through `native/browser/integer/big.term`.
const termbig = {
  parse: (value: string): bigint => BigInt(value),
  fromInt: (value: number): bigint => BigInt(value),
  text: (value: bigint): string => value.toString(),
  add: (a: bigint, b: bigint): bigint => a + b,
  subtract: (a: bigint, b: bigint): bigint => a - b,
  multiply: (a: bigint, b: bigint): bigint => a * b,
  divide: (a: bigint, b: bigint): bigint => a / b,
  remainder: (a: bigint, b: bigint): bigint => a % b,
  negate: (value: bigint): bigint => -value,
  compare: (a: bigint, b: bigint): number => (a < b ? -1 : a > b ? 1 : 0),
}
