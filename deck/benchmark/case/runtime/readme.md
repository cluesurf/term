# Cross-Backend Runtime Benchmark Pack

Seven self-contained, deterministic, checksum-verified runtime benchmarks comparing **Term (emitted to Node TypeScript and native Rust)** directly against handwritten **TypeScript (Node)** and **Rust (`rustc`)** under identical compiler flags and workload sizes.

Every task prints a data-dependent deterministic verification checksum computed from the full output so dead-code elimination and mismatched algorithmic work are rejected automatically. The runner fails closed with a non-zero exit code if any target diverges.

## Tasks

| Benchmark | Workload | Default Size | `--quick` Size |
| --- | --- | ---: | ---: |
| `json-text-parse` | Structured JSON array generation, recursive-descent parsing (objects, nested metrics, escaped strings, booleans, arrays, integers), and field aggregation | `1500` records | `400` records |
| `byte-codecs` | 64 KiB binary buffer built via `byte-builder` + `join-bytes`, plus hex, base64, UTF-8 round-trip codecs and clamped slicing | `40` rounds | `4` rounds |
| `sorting` | Deterministic integer `sort` and stable multi-field record `sort-by` with heavy duplicate-key collisions | `25000` items each | `2000` items each |
| `hash-churn` | Hash map insert, lookup, in-place update, delete, re-insert, and order-independent value-iteration churn | `40000` keys | `4000` keys |
| `pipeline-fusion` | Pure numeric `map -> filter -> reduce` collection pipelines over integer lists | `500000` elements | `20000` elements |
| `channel-throughput` | Concurrent producer/consumer message passing across both unbounded `channel` and capacity-64 `bounded-channel` with typed `receive-maybe` closing | `20000` per channel | `2000` per channel |
| `unicode-scan` | Multilingual document (ASCII, Latin, Devanagari, Tibetan, CJK, Greek, astral emoji) scalar counting, sequential `rune-code-at` scan, slicing, case conversion, and `index-of` search | `800` segments | `80` segments |

## Methodology

- **Fair compilation profiles:** Both Term Node and native TypeScript are bundled through the exact same `esbuild` invocation (`--bundle --platform=node --format=esm --target=node20 --minify`). Both Term Rust and native Rust are compiled with the exact same `rustc --edition 2021` flags (`-C opt-level=3 -C lto=fat -C codegen-units=1 -C panic=unwind -C strip=symbols` in full mode; `-O -C panic=unwind` in `--quick` mode).
- **Process-boundary timing:** Wall-clock time is measured per invocation with `@term/base/clock` `read-nanoseconds`, reporting **median**, **p95**, and **IQR** (interquartile range) across measured runs after warmup.
- **Deterministic cross-backend arithmetic:** Every benchmark keeps intermediate arithmetic strictly inside IEEE-754 exact safe integers (`< 2^53`) and uses order-independent aggregation for unordered hash iteration so Node (`number`) and Rust (`i64`) match bit-for-bit on checksums.

## Running

Fast smoke verification (small sizes, 1 warmup, 3 measured runs, `-O` Rust build, no report files written):

```sh
term run deck/benchmark/case/runtime/run.term -- runtime-benchmark --quick --no-write
```

Full release-profile benchmark run (recommended on a dedicated build host, writes `latest.json` and `latest.md` under `deck/benchmark/case/runtime/results/`):

```sh
term run deck/benchmark/case/runtime/run.term -- runtime-benchmark
```

Optional flags:

- `--only <slug1,slug2>` to run a subset of benchmarks
- `--warmup <n>` and `--runs <n>` to override warmup and measured run counts
- `--output-directory <directory>` to write JSON and Markdown reports to a custom path
- `--build-directory <directory>` to place compiled intermediate artifacts in a custom directory
- `--no-write` to print the summary table without writing report files
