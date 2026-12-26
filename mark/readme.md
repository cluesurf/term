# Cross-Target Benchmark Suites (`mark/`)

Sixteen self-contained benchmark programs used to verify cross-target output parity and measure emitted Fate performance against handwritten reference implementations.

See [`../BENCHMARKS.md`](../BENCHMARKS.md) for performance tradeoffs, measurement methodology, and the `fate.benchmark-receipt.v1` JSON receipt schema.

## Directory Layout

Every suite folder under `mark/<suite>/` holds six files:

| File | Role |
| --- | --- |
| `bench.fate` | Suite metadata: entry task, verification `check` size, exact `expect` output, default timed `size`, and round count |
| `term.fate` | Fate source implementation |
| `idiom.ts` | Handwritten idiomatic TypeScript reference |
| `idiom.rs` | Handwritten idiomatic Rust reference |
| `idiom.swift` | Handwritten idiomatic Swift reference |
| `idiom.kt` | Handwritten idiomatic Kotlin reference |

## Suites

| Suite | Entry | Check Size | Timed Size |
| --- | --- | ---: | ---: |
| `binary-trees` | `binary-trees` | `10` | `16` |
| `bounce` | `bounce` | `2` | `20000` |
| `fannkuch-redux` | `fannkuch` | `7` | `10` |
| `fasta` | `fasta` | `1000` | `250000` |
| `graph` | `graph` | `3` | `3000` |
| `k-nucleotide` | `k-nucleotide` | `1000` | `250000` |
| `list` | `list-runs` | `2` | `3000` |
| `mandelbrot` | `mandelbrot` | `200` | `4000` |
| `particle` | `particle` | `3` | `3000` |
| `permute` | `permute-runs` | `2` | `20000` |
| `polygon` | `polygon` | `3` | `3000` |
| `queens` | `queens` | `10` | `100000` |
| `sieve` | `sieve` | `3` | `3000` |
| `spectral-norm` | `spectral-norm` | `100` | `1000` |
| `storage` | `storage` | `3` | `3000` |
| `towers` | `towers` | `2` | `3000` |

## Running

Verify suite discovery and interleaved round schedules without compiling or running binaries:

```sh
node task/bench-receipts.mjs --dry-run
```

Generate a reproducible JSON receipt for one suite across Node.js and Rust:

```sh
node task/bench-receipts.mjs --suite sieve --targets node,rust --warmup 1 --iterations 5 --output tmp/receipt-sieve.json
```

Verify a saved receipt's integrity digest, checksum parity, and privacy cleanliness:

```sh
node task/bench-receipts.mjs --verify-checksums tmp/receipt-sieve.json
```

Compare emitted Fate code against the handwritten `idiom.*` baselines across installed toolchains:

```sh
pnpm fate:bench
```
