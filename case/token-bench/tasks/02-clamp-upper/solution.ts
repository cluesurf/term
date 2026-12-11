export function clampUpper(value: number, ceiling: number): number {
  return value > ceiling ? ceiling : value
}
