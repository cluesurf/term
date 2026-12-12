export function mergeSorted(
  left: readonly number[],
  right: readonly number[],
): number[] {
  const output: number[] = []
  let leftIndex = 0
  let rightIndex = 0
  while (leftIndex < left.length && rightIndex < right.length) {
    if (left[leftIndex] <= right[rightIndex]) {
      output.push(left[leftIndex])
      leftIndex += 1
    } else {
      output.push(right[rightIndex])
      rightIndex += 1
    }
  }
  while (leftIndex < left.length) {
    output.push(left[leftIndex])
    leftIndex += 1
  }
  while (rightIndex < right.length) {
    output.push(right[rightIndex])
    rightIndex += 1
  }
  return output
}
