// Collection pipeline fusion benchmark (`map` -> `filter` -> `reduce`).
// Mirrors deck/benchmark/case/runtime/pipeline-fusion/term.term with idiomatic array pipelines.

function run(size: number): string {
  const items: number[] = []

  for (let index = 0; index < size; index++) {
    items.push((index * 7 + 11) % 1000)
  }

  const firstTotal = items
    .map((item) => item * 3 + 5)
    .filter((item) => item > 1200)
    .reduce((accumulator, item) => accumulator + item, 0)

  const secondTotal = items
    .map((item) => item * 2 + 17)
    .filter((item) => item < 900)
    .reduce((accumulator, item) => accumulator + item, 0)

  return `${firstTotal}:${secondTotal}`
}

const size = Number(process.argv[2] ?? 500000)
console.log(run(size))
