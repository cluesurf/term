# Gate 2 Compiler and Syntax Optimization Findings

Empirical findings, compiler bugs discovered during live verification, and exact proposed diffs from the 15-task exact BPE benchmark (`case/token-bench/results.json`).

All token deltas below are measured with `gpt-tokenizer@4.0.0` (`o200k_base` and `cl100k_base`, which produce identical counts on Term).

## Live Compiler Gaps Caught by the Benchmark

Two concrete compiler defects surfaced while writing and verifying the 15 tasks with `host/line.js check`:

### Bug 1: Value-position `fork test` drops branch facts during `must` postcondition verification

- **Repro task**: `case/token-bench/tasks/02-clamp-upper/`
- **Observed**: Statement-position `fork test, is-above(value, ceiling)` with `hold back ceiling` and `miss back value` passes `must is-maximum(back, ceiling)` cleanly. Rewriting the identical function in value position (`back` over `fork test, is-above(value, ceiling)` with `hold ceiling` and `miss value`) fails `check` with `unproven (counterexample: back#0 = 0, ceiling = -1)`.
- **Root cause**: `deck/compiler/code/check/hold-walk.term:2274-2315` splits `case if` branches via `walk-conditions(...)` into each branch's `walk-holds`, whereas `case return` (`hold-walk.term:2263-2270`) calls `holds-in-expression` without splitting postcondition proof obligations across arms of a returned value-position `branch` expression.
- **Impact**: Forces authors and agents to duplicate `back` on every branch instead of returning a value-position `fork`, costing both tokens and mental-model consistency.

### Bug 2: Viewless `hook /path` API routes fail `parallel-write` on synthesized `answer-incoming`

- **Repro task**: `case/token-bench/tasks/10-http-route/`
- **Observed**: Writing idiomatic declarative API routes (`hook /health` with `task get` and `hook /users/:id` with `task get`, documented in `deck/compiler/code/check/routes.term:7-13`) triggers `parallel-write` (`tick call invokes "answer-incoming", which mutates module-level state across a task boundary`) inside the compiler's lowered HTTP harness.
- **Workaround required**: Task `10-http-route` had to fall back to manual `route-server` + `make route` wiring (matching `test/site/router.term`), adding ~50 extra tokens compared to declarative `hook /health` + `hook /users/:id`.
- **Impact**: Fixing `answer-incoming` lowering so `hook /path` passes `parallel-write` makes declarative HTTP routes both compile cleanly and beat TypeScript (`~130` vs `147` tokens) on `10-http-route`.

## Ranked Compiler and Syntax Micro-Proposals

Ranked by token ROI, compiler simplicity, zero ambiguity risk, and fidelity to Term's English tree aesthetic.

### 1. P1: Bare Type Arguments for Native `list` and `hash` (Ship Now)

- **Measured savings**: `-38` tokens (`-2.1%` across 7 of 15 tasks, `1,791 -> 1,753`, `1.10x` TS).
- **Why this is the highest-leverage immediate win**: User-defined generic forms (`like maybe number`, `like resource-state text`) ALREADY accept bare space-separated type arguments in `deck/compiler/code/compile/minting-values.term:2101-2103`. Built-in `list` and `hash` return early at `minting-values.term:1966-1995` and only read nested `children` (`like` sub-nodes), ignoring `applied` completely.
- **Before**:
  ```term
  take items, like list, like number
  take parameters
    like hash
      like text
      like text
  ```
- **After**:
  ```term
  take items, like list number
  take parameters, like hash text text
  ```
- **Exact proposed diff target**: `deck/compiler/code/compile/minting-values.term:1966-1995`
  - Under `is-equal(name, 'list')`: if `children.length == 0` and `applied.length >= 1`, resolve `element` via `phrase-type(state, get(applied, 0))` instead of leaving it free.
  - Under `is-equal(name, 'hash')`: if `children.length == 0` and `applied.length >= 2`, resolve `key-type` via `phrase-type(state, get(applied, 0))` and `value-type` via `phrase-type(state, get(applied, 1))`.
  - Keep existing nested `like` children 100% supported for nested generics (`like list, like hash text number`) and `mark base` files.
  - Update `deck/compiler/code/format/layout.term` to print simple scalar `list` and `hash` types using bare args when concise mode is active.

### 2. P3: Grouped Same-Type `take` and Single-Line Multi-`find` `load` (Ship Now)

- **Measured savings**: `-64` tokens (`-3.6%` across 9 of 15 tasks, `1,791 -> 1,727`, `1.08x` TS). Biggest single raw token reduction across the entire suite because it directly eliminates 2-token newline+indent overhead on consecutive parameter and import lines.
- **Before**:
  ```term
  load @term/application/http/http
    find request
    find response
    find route
    find server
    find route-server

  task clamp-upper
    take value, like number
    take ceiling, like number
  ```
- **After**:
  ```term
  load @term/application/http/http, find request, response, route, server, route-server

  task clamp-upper
    take value, ceiling, like number
  ```
- **Exact proposed diff targets**:
  - `deck/grammar/code/tree/code/load/mine.term:47-97`: allow `mine find` to accept a list of sibling `mine word` entries (when no `name` alias is present) and allow `mine load` to match comma-separated `find` cleanly.
  - `deck/grammar/code/tree/code/take/mine.term`: allow multiple `mine word` names before a shared `like` child, lowered in `deck/compiler/code/compile/minting-flow.term` into identical individual `function-param` entries with the shared type.
  - `deck/compiler/code/format/layout.term`: keep multi-line stacking past 84 columns (rule 5) or when an alias (`name`) or fallback (`fall`) is attached.

### 3. P2: Lean Inline `make` Records and Positional Single-Field Variants (Ship Now)

- **Measured savings**: `-55` tokens (`-3.1%` across 3 of 15 tasks, `1,791 -> 1,736`, `1.09x` TS). Highest per-site savings (`-24` tokens on `05-result-chain`, `-23` tokens on `10-http-route`, `-8` tokens on `15-sandbox-fetch`).
- **Why it is already half-built**: `deck/compiler/code/compile/minting-values.term:3867-3897` ALREADY implements `is-lean(state, 'make')` (allowing field names directly without repeating `bind`) and positional `make some(x)` on line 3896. Enabling lean `make` field syntax in default concise mode and permitting positional `make ok(value)` when a variant declares exactly one `link` field unlocks the full win cleanly.
- **Before**:
  ```term
  back make(response, bind(status, 200), bind body, 'ok')
  hold back make ok, bind value, divide(value, divisor)
  ```
- **After**:
  ```term
  back make response(status 200, body 'ok')
  hold back make ok(divide(value, divisor))
  ```
- **Exact proposed diff targets**:
  - `deck/compiler/code/compile/minting-values.term:3870-3915`: enable lean field labels on `make` in default concise mode (disabled under `mark base`), and allow single-argument positional `make <variant>(<expr>)` to bind the sole `link` field when the target variant has arity 1.

### 4. P4: Value-Position `fork` Proof Propagation and Compact Arms (Ship Next)

- **Measured savings**: `-39` tokens (`-2.2%` across 10 of 15 tasks, `1,791 -> 1,752`, `1.10x` TS).
- **What it fixes**:
  1. Fixes Bug 1 above in `deck/compiler/code/check/hold-walk.term:2263-2270` so `back fork test, cond / hold a / miss b` proves `must` postconditions identically to statement-position `fork test`.
  2. Allows dropping the redundant word `test` when a boolean expression follows `fork` (`back fork is-above(value, ceiling)` and `fork is-equal(current, target), hold back middle`), while keeping `fork test` 100% valid.
- **Exact proposed diff targets**:
  - `deck/compiler/code/check/hold-walk.term:2263-2270` (split `case branch` inside `case return` for `must` verification).
  - `deck/grammar/code/tree/code/fork/mine.term:13-76` (optional `test` marker when the child is not `case`/`tree`/`roll`/`lack`).

### 5. P5: Inline `case` Destructuring and Single-Line `case` Arms (Ship Next)

- **Measured savings**: `-16` tokens (`-0.9%` across 3 of 15 tasks, `1,791 -> 1,775`, `1.11x` TS).
- **Before**:
  ```term
  case addition
    link left
    link right
    add(evaluate-expression(left), evaluate-expression(right))
  case stop
    back make stopped
  ```
- **After**:
  ```term
  case addition, link left, right
    add(evaluate-expression(left), evaluate-expression(right))
  case stop, back make stopped
  ```
- **Exact proposed diff targets**: `deck/grammar/code/tree/code/fork/mine.term` (`fork-arm`) and `deck/compiler/code/compile/minting-flow.term` (multi-name `link` inside `sift` arm, plus single-line flow child matching `hold`/`miss`).

### 6. P6: Colon Type Annotations (`take x: T`) (Not Recommended)

- **Measured savings**: `-49` tokens (`-2.7%` across 15 of 15 tasks, bringing P1..P6 combined to `1,554`, `0.97x` TS).
- **Why we recommend against P6**: P1 through P5 already reach `1,599` tokens (`1.00x` TypeScript, beating Rust's `1,688` by `5.3%`) while keeping Term 100% faithful to its English tree syntax. Adding `:` as a type delimiter risks parser ambiguity with URL route params (`/users/:id`), breaks the three-rule tree grammar (`space`, `comma`, `indent`), and buys only 45 incremental tokens after P1..P5.

## Combined Projected Trajectory

| Stage | `o200k_base` Tokens | vs TypeScript (`1,598`) | vs Rust (`1,688`) | vs Vera (`2,350`) | Cumulative Reduction vs `base` |
| --- | ---: | ---: | ---: | ---: | ---: |
| Term `base` (verbose) | 2,689 | `1.68x` | `1.59x` | `1.14x` | baseline |
| Term Round 1 (baseline 3.5.0) | 2,065 | `1.29x` | `1.22x` | `0.88x` | -23.2% |
| Term Round 2 (idiomatic 3.5.0, live) | 1,791 | `1.12x` | `1.06x` | `0.76x` | -33.4% |
| Term Round 3 (P1 + P2 + P3 only) | 1,636 | `1.02x` | `0.97x` | `0.70x` | -39.2% |
| Term Round 3 (P1 to P5 recommended) | **1,599** | **`1.00x`** | **`0.95x`** | **`0.68x`** | **-40.5%** |

Shipping just the top three small, low-risk proposals (**P1 + P3 + P2**, roughly ~70 lines of compiler code total) brings Term from `1,791` down to `1,636` tokens (`1.02x` TypeScript, already beating Rust `1,688` by `3.1%`), and adding **P4 + P5** reaches exact parity with TypeScript (`1,599` vs `1,598`) with static erased proofs included.
