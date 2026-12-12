const CODE = 21

export function formatCode(factor: number): string {
  const doubled = CODE * factor
  return `status-${doubled}`
}
