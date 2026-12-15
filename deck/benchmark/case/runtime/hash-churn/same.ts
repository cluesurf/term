// Hash map insert, lookup, update, delete, and value-iteration churn benchmark.
// Mirrors deck/benchmark/case/runtime/hash-churn/term.term with identical order-independent checksums.

const MODULUS = 1000000007
const VALUE_MODULUS = 1000003

function run(size: number): string {
  const table = new Map<string, number>()

  for (let index = 0; index < size; index++) {
    const key = `k-${index}`
    const initial = (index * 73 + 19) % VALUE_MODULUS
    table.set(key, initial)
  }

  let lookupSum = 0
  let hitCount = 0

  if (size > 0) {
    for (let step = 0; step < size; step++) {
      const target = (step * 7919) % size
      const key = `k-${target}`
      if (table.has(key)) {
        const value = table.get(key)!
        lookupSum = (lookupSum + value) % MODULUS
        hitCount++
        const updated = (value + step + 1) % VALUE_MODULUS
        table.set(key, updated)
      }
    }
  }

  let removedCount = 0
  for (let index = 0; index < size; index++) {
    if (index % 3 === 0) {
      if (table.delete(`k-${index}`)) {
        removedCount++
      }
    }
  }

  let insertIndex = 0
  while (insertIndex * 4 < size) {
    const key = `r-${insertIndex}`
    const freshValue = (insertIndex * 97 + 41) % VALUE_MODULUS
    table.set(key, freshValue)
    insertIndex++
  }

  let remainingCount = 0
  let valueSum = 0
  let squareSum = 0

  for (const value of table.values()) {
    remainingCount++
    valueSum = (valueSum + value) % MODULUS
    const squared = (value * value) % MODULUS
    squareSum = (squareSum + squared) % MODULUS
  }

  return `${remainingCount}:${hitCount}:${removedCount}:${lookupSum}:${valueSum}:${squareSum}`
}

const size = Number(process.argv[2] ?? 40000)
console.log(run(size))
