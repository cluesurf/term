// Deterministic integer and multi-field record sorting benchmark.
// Mirrors deck/benchmark/case/runtime/sorting/term.term with stable sorting and identical checksums.

const MODULUS = 1000000007
const LCG_MODULUS = 2147483647

interface ItemRecord {
  identifier: number
  priority: number
  weight: number
  bucket: number
}

function run(size: number): string {
  let seed = 104729
  const numbers: number[] = []

  for (let index = 0; index < size; index++) {
    seed = (seed * 48271 + 12345) % LCG_MODULUS
    numbers.push(seed)
  }

  const sortedNumbers = numbers.slice().sort((left, right) => left - right)
  let numberChecksum = 0
  let inversions = 0
  let previousNumber = -1

  for (let index = 0; index < sortedNumbers.length; index++) {
    const current = sortedNumbers[index]
    if (index > 0 && current < previousNumber) {
      inversions++
    }
    previousNumber = current
    if (index % 7 === 0) {
      numberChecksum = (numberChecksum * 131 + (current % MODULUS)) % MODULUS
    }
  }

  const firstNumber = sortedNumbers.length > 0 ? sortedNumbers[0] : 0
  const lastNumber = sortedNumbers.length > 0 ? sortedNumbers[sortedNumbers.length - 1] : 0

  const records: ItemRecord[] = []
  for (let index = 0; index < size; index++) {
    seed = (seed * 48271 + 12345) % LCG_MODULUS
    const priority = seed % 1024
    seed = (seed * 48271 + 12345) % LCG_MODULUS
    const weight = seed % 10000
    const bucket = index % 16
    records.push({ identifier: index, priority, weight, bucket })
  }

  const sortedRecords = records.slice().sort((left, right) => left.priority - right.priority)
  let recordChecksum = 0
  let previousPriority = -1

  for (let index = 0; index < sortedRecords.length; index++) {
    const entry = sortedRecords[index]
    if (index > 0 && entry.priority < previousPriority) {
      inversions++
    }
    previousPriority = entry.priority
    const mix = entry.identifier * 17 + entry.priority * 31 + entry.weight + entry.bucket
    recordChecksum = (recordChecksum * 131 + mix) % MODULUS
  }

  return `${inversions}:${firstNumber}:${lastNumber}:${numberChecksum}:${recordChecksum}`
}

const size = Number(process.argv[2] ?? 25000)
console.log(run(size))
