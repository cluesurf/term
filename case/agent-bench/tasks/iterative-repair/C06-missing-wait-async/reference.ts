export async function fetchDouble(value: number): Promise<number> {
  return value * 2
}

export async function applyAndAdd(
  transform: (input: number) => Promise<number>,
  value: number,
): Promise<number> {
  const transformed = await transform(value)
  return transformed + 1
}

export async function computeTotal(baseValue: number): Promise<number> {
  return applyAndAdd(fetchDouble, baseValue)
}
