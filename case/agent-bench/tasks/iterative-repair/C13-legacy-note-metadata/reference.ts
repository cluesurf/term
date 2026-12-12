function hiddenScale(value: number): number {
  return value * 3
}

export function scaleAndShift(value: number): number {
  return hiddenScale(value) + 1
}
