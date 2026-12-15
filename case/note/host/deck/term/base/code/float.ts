import { floatAbsolute, floatArcCosine, floatArcSine, floatArcTangent, floatArcTangentOf, floatCeiling, floatCosine, floatFloor, floatPower, floatSine, floatSquareRoot, floatTangent } from "./native/node/float"

export function squareRoot(value: number): number {
  return floatSquareRoot(value)
}

export function roundDown(value: number): number {
  return floatFloor(value)
}

export function roundUp(value: number): number {
  return floatCeiling(value)
}

export function round(value: number): number {
  const low: number = floatFloor(value)
  if (value - low < 0.5) {
    return low
  }
  const high: number = low + 1
  if (high === 0 && value < 0) {
    return value * 0
  }
  return high
}

export function power(base: number, exponent: number): number {
  return floatPower(base, exponent)
}

export function absolute(value: number): number {
  return floatAbsolute(value)
}

export function sine(value: number): number {
  return floatSine(value)
}

export function cosine(value: number): number {
  return floatCosine(value)
}

export function tangent(value: number): number {
  return floatTangent(value)
}

export function arcSine(value: number): number {
  return floatArcSine(value)
}

export function arcCosine(value: number): number {
  return floatArcCosine(value)
}

export function arcTangent(value: number): number {
  return floatArcTangent(value)
}

export function arcTangentOf(y: number, x: number): number {
  return floatArcTangentOf(y, x)
}
