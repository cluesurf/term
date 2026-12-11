export function isSorted(items: readonly number[]): boolean {
  for (let index = 0; index + 1 < items.length; index += 1) {
    if (items[index] > items[index + 1]) {
      return false
    }
  }
  return true
}
