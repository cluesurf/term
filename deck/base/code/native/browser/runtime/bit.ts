// 64-bit bitwise integer ops over browsers (32-bit native fast path, BigInt fallback past 32/53 bits).
const bit = {
  and(left: number, right: number): number {
    if ((left | 0) === left && (right | 0) === right) return left & right
    if (((left >>> 0) === left || (right >>> 0) === right) && Number.isFinite(left) && Number.isFinite(right)) {
      return (left & right) >>> 0
    }
    return Number(BigInt.asIntN(64, BigInt(Math.trunc(left)) & BigInt(Math.trunc(right))))
  },
  or(left: number, right: number): number {
    if ((left | 0) === left && (right | 0) === right) return left | right
    if ((left >>> 0) === left && (right >>> 0) === right) return (left | right) >>> 0
    return Number(BigInt.asIntN(64, BigInt(Math.trunc(left)) | BigInt(Math.trunc(right))))
  },
  exclusiveOr(left: number, right: number): number {
    if ((left | 0) === left && (right | 0) === right) return left ^ right
    if ((left >>> 0) === left && (right >>> 0) === right) return (left ^ right) >>> 0
    return Number(BigInt.asIntN(64, BigInt(Math.trunc(left)) ^ BigInt(Math.trunc(right))))
  },
  not(value: number): number {
    if ((value | 0) === value) return ~value
    return Number(BigInt.asIntN(64, ~BigInt(Math.trunc(value))))
  },
  shiftLeft(value: number, count: number): number {
    if (count < 0 || count >= 64) return 0
    const shiftCount = Math.trunc(count)
    if (Number.isSafeInteger(value) && Number.isFinite(count)) {
      const shifted = value * 2 ** shiftCount
      if (Number.isSafeInteger(shifted)) return shifted + 0
    }
    return Number(BigInt.asIntN(64, BigInt(Math.trunc(value)) << BigInt(shiftCount)))
  },
  shiftRight(value: number, count: number): number {
    if (count < 0) return 0
    if (count >= 64) return value < 0 ? -1 : 0
    const shiftCount = Math.trunc(count)
    if (Number.isSafeInteger(value) && Number.isFinite(count)) return Math.floor(value / 2 ** shiftCount) + 0
    return Number(BigInt.asIntN(64, BigInt(Math.trunc(value)) >> BigInt(shiftCount)))
  },
  shiftRightUnsigned(value: number, count: number): number {
    if (!Number.isFinite(value) || !Number.isFinite(count) || count < 0 || count >= 64) return 0
    const shiftCount = Math.trunc(count)
    if (Number.isSafeInteger(value) && value >= 0) return Math.floor(value / 2 ** shiftCount) + 0
    return Number(BigInt.asIntN(64, BigInt.asUintN(64, BigInt(Math.trunc(value))) >> BigInt(shiftCount)))
  },
  multiply32(left: number, right: number): number {
    return Math.imul(Math.trunc(left), Math.trunc(right))
  },
}
