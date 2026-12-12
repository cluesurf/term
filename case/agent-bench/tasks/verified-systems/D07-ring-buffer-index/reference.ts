export function ringNextIndex(cursor: number, capacity: number): number {
  const incremented = cursor + 1
  return incremented === capacity ? 0 : incremented
}

export function ringAdvance(cursor: number, steps: number, capacity: number): number {
  let position = cursor
  for (let count = 0; count < steps; count += 1) {
    position = ringNextIndex(position, capacity)
  }
  return position
}
