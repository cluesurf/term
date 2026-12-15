declare const Math: any
const math: any = typeof Math === "undefined" ? undefined : Math

export function floatSquareRoot(value: number): number {
  return math.sqrt(value)
}

export function floatFloor(value: number): number {
  return math.floor(value)
}

export function floatCeiling(value: number): number {
  return math.ceil(value)
}

export function floatPower(base: number, exponent: number): number {
  return math.pow(base, exponent)
}

export function floatAbsolute(value: number): number {
  return math.abs(value)
}

export function floatSine(value: number): number {
  return math.sin(value)
}

export function floatCosine(value: number): number {
  return math.cos(value)
}

export function floatTangent(value: number): number {
  return math.tan(value)
}

export function floatArcSine(value: number): number {
  return math.asin(value)
}

export function floatArcCosine(value: number): number {
  return math.acos(value)
}

export function floatArcTangent(value: number): number {
  return math.atan(value)
}

export function floatArcTangentOf(y: number, x: number): number {
  return math.atan2(y, x)
}
