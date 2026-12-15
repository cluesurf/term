export function bitwiseAnd(left: number, right: number): number {
  return ((bitL: number, bitR: number): number =>
    (bitL | 0) === bitL && (bitR | 0) === bitR
      ? bitL & bitR
      : bitL >>> 0 === bitL && bitR >>> 0 === bitR
      ? (bitL & bitR) >>> 0
      : Number(BigInt.asIntN(64, BigInt(Math.trunc(bitL)) & BigInt(Math.trunc(bitR))))
  )(left, right)
}

export function bitwiseOr(left: number, right: number): number {
  return ((bitL: number, bitR: number): number =>
    (bitL | 0) === bitL && (bitR | 0) === bitR
      ? bitL | bitR
      : bitL >>> 0 === bitL && bitR >>> 0 === bitR
      ? (bitL | bitR) >>> 0
      : Number(BigInt.asIntN(64, BigInt(Math.trunc(bitL)) | BigInt(Math.trunc(bitR))))
  )(left, right)
}

export function bitwiseExclusiveOr(left: number, right: number): number {
  return ((bitL: number, bitR: number): number =>
    (bitL | 0) === bitL && (bitR | 0) === bitR
      ? bitL ^ bitR
      : bitL >>> 0 === bitL && bitR >>> 0 === bitR
      ? (bitL ^ bitR) >>> 0
      : Number(BigInt.asIntN(64, BigInt(Math.trunc(bitL)) ^ BigInt(Math.trunc(bitR))))
  )(left, right)
}

export function bitwiseNot(value: number): number {
  return ((bitV: number): number =>
    (bitV | 0) === bitV ? ~bitV : Number(BigInt.asIntN(64, ~BigInt(Math.trunc(bitV))))
  )(value)
}

export function shiftLeft(value: number, count: number): number {
  return ((bitV: number, bitC: number): number => {
    if (Number.isSafeInteger(bitV) && Number.isInteger(bitC) && bitC >= 0 && bitC < 64) {
      const bitS = bitV * 2 ** bitC
      if (Number.isSafeInteger(bitS)) return bitS + 0
    }
    return Number(BigInt.asIntN(64, BigInt(Math.trunc(bitV)) << BigInt(Math.trunc(bitC))))
  })(value, count)
}

export function shiftRight(value: number, count: number): number {
  return ((bitV: number, bitC: number): number =>
    Number.isSafeInteger(bitV) && Number.isInteger(bitC) && bitC >= 0 && bitC < 64
      ? Math.floor(bitV / 2 ** bitC) + 0
      : Number(BigInt.asIntN(64, BigInt(Math.trunc(bitV)) >> BigInt(Math.trunc(bitC))))
  )(value, count)
}

export function unsignedShiftRight(value: number, count: number): number {
  return ((bitV: number, bitC: number): number =>
    Number.isSafeInteger(bitV) && Number.isInteger(bitC) && bitC >= 0 && bitC < 64 && bitV >= 0
      ? Math.floor(bitV / 2 ** bitC)
      : Number(BigInt.asUintN(64, BigInt(Math.trunc(bitV))) >> BigInt(Math.trunc(bitC)))
  )(value, count)
}

export function multiply32(left: number, right: number): number {
  return Math.imul(Math.trunc(left), Math.trunc(right))
}
