// Bitwise integer operations over the Web platform, 64-bit like the compiled backends: the answer is the signed
// 64-bit one, so a mask such as 0xffffffff is a mask and not the JavaScript 32-bit coercion to -1. The result rides a
// plain number, so it is exact within the 53-bit safe-integer range (the same bound every number on this host lives
// under). Reached only through the public bit API.
//
// Each op takes JavaScript's own operator where that IS the 64-bit answer, and goes through BigInt only past it:
//   - two values in the signed 32-bit range sign-extend to 64 bits, and and, or, xor and not on sign-extended values are
//     the sign extension of the 32-bit result, which is what `a & b` gives
//   - two values in the unsigned 32-bit range have zero upper bits, so the 64-bit result is the 32-bit one read
//     unsigned, which is what `(a & b) >>> 0` gives
//   - a shift of a safe integer whose result is still safe is multiplication or floored division by a power of two
// Every BigInt allocated three objects per operation, and hash and digest loops spent most of their time there
// (note/project/term/compiler/codegen/browser.md, B4).
const __bitSigned32 = (x: number): boolean => (x | 0) === x
const __bitUnsigned32 = (x: number): boolean => x >>> 0 === x
const __bitWide = (
  op: (a: bigint, b: bigint) => bigint,
  left: number,
  right: number,
): number =>
  Number(
    BigInt.asIntN(
      64,
      op(BigInt(Math.trunc(left)), BigInt(Math.trunc(right))),
    ),
  )
const bit = {
  and: (left: number, right: number): number => {
    if (__bitSigned32(left) && __bitSigned32(right)) {
      return left & right
    }
    if (
      (__bitUnsigned32(left) || __bitUnsigned32(right)) &&
      Number.isFinite(left) &&
      Number.isFinite(right)
    ) {
      return (left & right) >>> 0
    }
    return __bitWide((a, b) => a & b, left, right)
  },
  or: (left: number, right: number): number => {
    if (__bitSigned32(left) && __bitSigned32(right)) {
      return left | right
    }
    if (__bitUnsigned32(left) && __bitUnsigned32(right)) {
      return (left | right) >>> 0
    }
    return __bitWide((a, b) => a | b, left, right)
  },
  exclusiveOr: (left: number, right: number): number => {
    if (__bitSigned32(left) && __bitSigned32(right)) {
      return left ^ right
    }
    if (__bitUnsigned32(left) && __bitUnsigned32(right)) {
      return (left ^ right) >>> 0
    }
    return __bitWide((a, b) => a ^ b, left, right)
  },
  not: (value: number): number =>
    __bitSigned32(value)
      ? ~value
      : Number(BigInt.asIntN(64, ~BigInt(Math.trunc(value)))),
  shiftLeft: (value: number, count: number): number => {
    if (count < 0 || count >= 64) {
      return 0
    }
    const shiftCount = Math.trunc(count)
    if (Number.isSafeInteger(value) && Number.isFinite(count)) {
      const shifted = value * 2 ** shiftCount
      if (Number.isSafeInteger(shifted)) {
        return shifted + 0
      }
    }
    return Number(
      BigInt.asIntN(64, BigInt(Math.trunc(value)) << BigInt(shiftCount)),
    )
  },
  // arithmetic (sign-preserving), matching the compiled backends
  shiftRight: (value: number, count: number): number => {
    if (count < 0) {
      return 0
    }
    if (count >= 64) {
      return value < 0 ? -1 : 0
    }
    const shiftCount = Math.trunc(count)
    if (Number.isSafeInteger(value) && Number.isFinite(count)) {
      return Math.floor(value / 2 ** shiftCount) + 0
    }
    return Number(
      BigInt.asIntN(64, BigInt(Math.trunc(value)) >> BigInt(shiftCount)),
    )
  },
  shiftRightUnsigned: (value: number, count: number): number => {
    if (
      !Number.isFinite(value) ||
      !Number.isFinite(count) ||
      count < 0 ||
      count >= 64
    ) {
      return 0
    }
    const shiftCount = Math.trunc(count)
    if (Number.isSafeInteger(value) && value >= 0) {
      return Math.floor(value / 2 ** shiftCount) + 0
    }
    return Number(
      BigInt.asIntN(
        64,
        BigInt.asUintN(64, BigInt(Math.trunc(value))) >> BigInt(shiftCount),
      ),
    )
  },
  // A SIGNED 32-BIT MULTIPLY WITH WRAPAROUND. `Math.imul` exactly: the high bits are DISCARDED, which is what
  // the classic string hashes are defined in terms of. The other ops here are 64-bit; this one is deliberately not,
  // because a 64-bit product would give a different number and cyrb53 would stop being cyrb53.
  multiply32: (left: number, right: number): number =>
    Math.imul(Math.trunc(left), Math.trunc(right)),
}
