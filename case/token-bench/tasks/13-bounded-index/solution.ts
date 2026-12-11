export function elementAt(items: readonly number[], index: number): number {
  if (index < 0 || index >= items.length) {
    throw new RangeError('index out of bounds')
  }
  return items[index]
}

export function safeElementAt(items: readonly number[], index: number, fallback: number): number {
  if (index >= 0 && index < items.length) {
    return elementAt(items, index)
  }
  return fallback
}
