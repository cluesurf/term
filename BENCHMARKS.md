# Fate Benchmarks

Reproducible benchmark methodology, known performance tradeoffs, suite inventory, and raw JSON receipt tooling for Fate. Every runtime number is generated on demand from your own hardware and toolchain rather than copied from unverified static tables.

## Where Fate loses

1. **Cold native release build latency.** Compiling with `--environment rust --release` emits Rust source and invokes `rustc` and LLVM optimization passes. One-shot cold release builds therefore take longer than direct-to-machine-code compilers or unoptimized C (`-O0`) builds. Fast inner edit loops rely on definition-addressed semantic Merkle caching, `--environment node` or direct native development mode (`@fate/machine` fast tier), and the resident `fate serve daemon`.
2. **Ecosystem wrapper boundary overhead.** Thin typed wrappers over audited native libraries (TLS, SQLite, HTTP, cryptography, and GPU drivers) cross a safe marshaling boundary on each call. In ultra-hot inner loops where every nanosecond matters, hand-tuned in-process unsafe C or Rust pointer manipulation avoids those boundary conversions.
3. **Safe Rust bounds and overflow checks.** Generated Rust compiles as safe code through Rust's borrow checker, retains bounds checks unless statically discharged by refinement and range proofs, and emits checked signed integer overflow guards (`checked_*`) rather than silent wrapping or unrestricted raw pointer arithmetic.
4. **Short-lived script startup on Node.js.** Small command-line scripts executed under `--environment node` pay V8 isolate and module-loader startup latency on every process spawn compared to tiny static C binaries. Compiling with `--environment rust` removes V8 startup overhead at run time, at the cost of ahead-of-time compilation before execution.
5. **Cross-target parity over target-specific micro-tuning.** Single-file zero-manifest scripts and a shared standard library keep identical semantics across Rust, TypeScript, Swift, and Kotlin, including uniform overflow trapping and deterministic integer arithmetic. Programs that rely on platform-exclusive memory layouts or unchecked wrapping trade away that cross-target parity when tuned by hand.

## Methodology and Reproducibility

Benchmark runs in this repository follow fail-closed rules implemented in [`task/bench-receipts.mjs`](./task/bench-receipts.mjs), [`task/bench.fate`](./task/bench.fate), and [`deck/test/code/bench/receipts.fate`](./deck/test/code/bench/receipts.fate).

- **Interleaved ABAB rounds.** Comparing two targets alternates execution order on every measured round (`A, B`, then `B, A`, repeating). Comparing three or more targets rotates the starting target cyclically on each round to cancel thermal throttling and OS scheduling drift.
- **Warmup discard.** Every target executes `--warmup <count>` untimed warmup iterations (default `1`) before measured timing starts so JIT compilers, dynamic linkers, and filesystem caches settle.
- **Full distribution and memory reporting.** Wall-clock timing uses monotonic nanosecond timestamps (`process.hrtime.bigint()`) around each process invocation and records raw `samples_nanoseconds` alongside `minimum_milliseconds`, `median_milliseconds`, `percentile_95_milliseconds`, `maximum_milliseconds`, and `mean_milliseconds`. Peak resident set size (`peak_rss_bytes`) is captured via host `getrusage` (`/usr/bin/time -l` on macOS or `/usr/bin/time -v` on Linux) on a separate probe pass so wrapper overhead never distorts wall-clock timings.
- **Strict output and floating-point parity.** Before any timed round begins, each target executes at the suite's verification `check` size and must match the exact expected string in `mark/<suite>/bench.fate`. During timed rounds, normalized stdout from every iteration is hashed with SHA-256 (`stdout_sha256`). Any divergence across iterations or across targets fails closed, preventing dead-code elimination or floating-point drift from producing a passing receipt.
- **Self-verifying provenance without local leaks.** Every JSON receipt records the git `HEAD` commit SHA, working-tree dirty flag, Fate/Node/`rustc` versions, operating system, CPU architecture, CPU model, logical core count, total memory, exact compiler flags, and a canonical `receipt_sha256` integrity digest. A fail-closed privacy scanner refuses to emit receipts containing local home paths, usernames, `.local` hostnames, or worktree paths.

## Suites Included in mark/

Each directory under [`mark/`](./mark/readme.md) contains a `bench.fate` specification, a `term.fate` Fate implementation, and same-algorithm reference files (`idiom.ts`, `idiom.rs`, `idiom.swift`, and `idiom.kt`).

| Suite | Entry | Check Size | Timed Size | Origin | What It Stresses |
| --- | --- | ---: | ---: | --- | --- |
| `binary-trees` | `binary-trees` | `10` | `16` | Computer Language Benchmarks Game | Recursive tagged-variant tree allocation, traversal, pattern matching, and deallocation |
| `bounce` | `bounce` | `2` | `20000` | Are We Fast Yet | Indexed reads and record updates over 100 balls across 50 steps inside a 500x500 box |
| `fannkuch-redux` | `fannkuch` | `7` | `10` | Computer Language Benchmarks Game | In-place integer list permutation and prefix reversal loops with no string allocation |
| `fasta` | `fasta` | `1000` | `250000` | Computer Language Benchmarks Game | Linear congruential RNG, cumulative IEEE-754 probability lookups, string assembly, and modular hashing |
| `graph` | `graph` | `3` | `3000` | Fate suite | Fresh 40x40 adjacency-list construction and breadth-first shortest-path traversal |
| `k-nucleotide` | `k-nucleotide` | `1000` | `250000` | Computer Language Benchmarks Game | Hash map frequency counting across seven k-mer substring lengths |
| `list` | `list-runs` | `2` | `3000` | Are We Fast Yet | Takeuchi-style recursion over shared linked lists built from recursive variant forms |
| `mandelbrot` | `mandelbrot` | `200` | `4000` | Computer Language Benchmarks Game | Tight nested IEEE-754 double-precision escape-time loops returning an integer point count |
| `particle` | `particle` | `3` | `3000` | Fate suite | Nested indexed writes into 100 particle records each holding an 8-element coordinate list |
| `permute` | `permute-runs` | `2` | `20000` | Are We Fast Yet | Recursive permutation over 6 items with in-place list swaps (8,660 calls per run) |
| `polygon` | `polygon` | `3` | `3000` | Fate suite | Fresh construction and taxicab perimeter sums over 200 variable-length polygon records |
| `queens` | `queens` | `10` | `100000` | Are We Fast Yet | Backtracking 8-queens placement across four freshly allocated flag and row lists |
| `sieve` | `sieve` | `3` | `3000` | Are We Fast Yet | Sieve of Eratosthenes over 5,000 boolean flags cleared by index in counted loops |
| `spectral-norm` | `spectral-norm` | `100` | `1000` | Computer Language Benchmarks Game | Dense O(n^2) IEEE-754 matrix-vector power iteration scaled to an integer checksum |
| `storage` | `storage` | `3` | `3000` | Are We Fast Yet | Seven-level recursive tree of 5,461 variable-length lists allocated and read back |
| `towers` | `towers` | `2` | `3000` | Are We Fast Yet | Recursive Towers of Hanoi (14 disks, 8,191 moves per run) over recursive variant piles |

Complementary suites in this repository measure other dimensions independently:

- [`deck/benchmark/case/runtime/`](./deck/benchmark/case/runtime/readme.md) covers seven checksum-verified standard-library workloads (JSON parsing, byte codecs, sorting, hash churn, pipeline fusion, channel throughput, and Unicode scanning).
- [`case/token-bench/`](./case/token-bench/readme.md) measures exact BPE source-token counts (`o200k_base` and `cl100k_base`) across 15 reference tasks checked with the Fate compiler.
- [`case/agent-bench/`](./case/agent-bench/readme.md) defines 60 cold-prompt coding, repair, and proof-verification tasks.

## Raw JSON Receipts

Generate reproducible JSON receipts and a Markdown summary table on any machine with Node.js 22+ and a built Fate compiler binary (`./host/native/fate`, `fate` on `PATH`, or `./host/line.js`).

Inspect suite discovery and interleaved round schedules without compiling or executing benchmarks:

```sh
node task/bench-receipts.mjs --dry-run
```

Run one suite comparing emitted Node.js and Rust targets with ABAB interleaving and strict SHA-256 output parity:

```sh
node task/bench-receipts.mjs \
  --suite sieve \
  --targets node,rust \
  --warmup 1 \
  --iterations 5 \
  --output tmp/receipt-sieve.json
```

Run the full `mark/` suite with an explicit compiler binary:

```sh
node task/bench-receipts.mjs \
  --fate-binary ./host/native/fate \
  --targets node,rust \
  --warmup 1 \
  --iterations 5 \
  --output tmp/receipt-all.json
```

Verify an existing receipt file offline (checks `schema`, `receipt_sha256`, cross-target `stdout_sha256` equality, and zero privacy leaks):

```sh
node task/bench-receipts.mjs --verify-checksums tmp/receipt-all.json
```

To compare emitted Fate output against the handwritten `idiom.*` files across all four targets (`typescript`, `rust`, `swift`, and `kotlin`), use the workspace harness:

```sh
pnpm fate:bench
```

### Receipt Schema (`fate.benchmark-receipt.v1`)

Every run emits a JSON document matching the structure below. Numeric timing fields remain `null` in `--dry-run` mode and are populated with measured host values only during live runs.

```json
{
  "schema": "fate.benchmark-receipt.v1",
  "generated_at": "<ISO-8601 UTC timestamp>",
  "mode": "measured | dry_run",
  "git": {
    "commit": "<40-char git HEAD SHA>",
    "dirty": false
  },
  "toolchain": {
    "fate_version": "<fate --version>",
    "node_version": "<node --version>",
    "rustc_version": "<rustc --version>"
  },
  "hardware": {
    "operating_system": "darwin | linux | win32",
    "architecture": "arm64 | x64",
    "cpu_model": "<CPU model string>",
    "logical_cores": 0,
    "total_memory_bytes": 0
  },
  "configuration": {
    "targets": ["node", "rust"],
    "iterations": 5,
    "warmup": 1,
    "interleaving": "balanced_abab",
    "verify_checksums": true,
    "size_override": null
  },
  "suites": [
    {
      "suite": "sieve",
      "entry": "sieve",
      "source_path": "mark/sieve/term.fate",
      "specification_path": "mark/sieve/bench.fate",
      "check_size": 3,
      "expected_check_output": "2007",
      "timed_size": 3000,
      "round_order": [
        ["node", "rust"],
        ["rust", "node"],
        ["node", "rust"],
        ["rust", "node"],
        ["node", "rust"]
      ],
      "checksum_match": null,
      "expected_check_passed": null,
      "targets": {
        "node": {
          "status": "planned | passed | failed | skipped",
          "compiler_flags": ["fate build --emit node", "node --experimental-strip-types"],
          "compile_milliseconds": null,
          "check_stdout_sha256": null,
          "timed_stdout_sha256": null,
          "samples_nanoseconds": [],
          "minimum_milliseconds": null,
          "median_milliseconds": null,
          "percentile_95_milliseconds": null,
          "maximum_milliseconds": null,
          "mean_milliseconds": null,
          "peak_rss_bytes": null
        },
        "rust": {
          "status": "planned | passed | failed | skipped",
          "compiler_flags": [
            "fate build --emit rust --monolith",
            "rustc --edition 2021 -A warnings -C opt-level=3 -C codegen-units=1 -C panic=unwind"
          ],
          "compile_milliseconds": null,
          "check_stdout_sha256": null,
          "timed_stdout_sha256": null,
          "samples_nanoseconds": [],
          "minimum_milliseconds": null,
          "median_milliseconds": null,
          "percentile_95_milliseconds": null,
          "maximum_milliseconds": null,
          "mean_milliseconds": null,
          "peak_rss_bytes": null
        }
      }
    }
  ],
  "receipt_sha256": "<SHA-256 hex digest of canonical payload>"
}
```
