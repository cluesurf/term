# Testing, Quality, and Agent Workflows

`term test` executes unit checks, property-based sampled checks, corpus walks, snapshots, CLI self-tests, and compile-time `rule` proofs across Node, Rust, Swift, and Kotlin, backed by static quality gates and bounded context inspection for coding agents.

## Unit Tests, Walked Cases, and CLI Self-Testing (`term test`)

`term test` searches `code/`, declared `test <dir>` folders in `deck.tree` (`test/` by default), and `deck ./<path>` workspace members for files containing `test`, `hold`, or `rule` blocks (skipping `draft.tree` directories and `mark draft` files). Any zero-argument task in a test file returning `boolean` also runs as a test.

```tree
load @term/base/text
  find split
load @term/base/list
  find length

test <split preserves empty fields>
  save parts, split(<a,,b>, <,>)
  want hold, is-equal length(parts), 3
  want miss, is-equal length(parts), 2
```

Assertions and test flow helpers inside `test` blocks:
- `want hold, <bool>` requires `true`, while `want miss, <bool>` requires `false`. Failures on `is-equal`, `is-unequal`, `is-above`, `is-below`, `is-minimum`, and `is-maximum` print `left ..., right ...` on Node (native `--environment` runs report the failing line only).
- `want hold, and(...)` evaluates clauses short-circuit in order and identifies the first failing part (`part i of n`).
- `skip <text>` halts a single test cleanly without failing the suite (`○` glyph when all tests in a file skip, and `Every test was skipped` if the entire suite skips). Check optional binaries first with `find-tool(<cargo>)` (`@term/base/process/tool`) or `has-variable`:

```tree
load @term/base/process/tool
  find find-tool

test <native cargo build>
  fork test, is-equal(find-tool(<cargo>), <>)
    hold
      skip <cargo is not installed>
  want hold, is-equal(build-with(<cargo>), 0)
```
- Walked corpora bind a single `take <item>, like <type>` with `walk <list>` underneath (`walk tree-files(<dir>)` from `@term/test/corpus`), running one isolated test case per item (filterable via `--case <phrase>`).
- Self-test the exact `term` CLI binary under test via `@term/test/self`, which reads runner-injected `TERM_TEST_SELF`, `TERM_TEST_SELF_ENTRY`, and `TERM_TEST_REPORT`:

```tree
load @term/test/corpus
  find tree-files
load @term/test/self
  find run-self
load @term/base/file
  find read, name read-file

test <every fixture checks cleanly>
  take file, like text
    walk tree-files(<test/fixture>)
  save ran, run-self(make list, <check>, file)
  want hold, is-equal(ran/code, 0)
```

Use `run-self(args, dir?, limit_ms?, env?)`, `run-self-with-input(args, stdin, dir?, limit_ms?, env?)`, and `self-command()` inside test runs (`self-command` raises `absence` outside `term test`).

## Snapshots (`want snapshot` and `--update`)

`want snapshot, <text>` checks string output against `<file>.snapshot.tree` beside the test (indexed by case label inside walked tests). Generate or refresh snapshot stores on Node with `term test --update`, then verify all native backends against the same golden store:

```tree
task render
  take title, like text
  like text
  back <\<h1\>{title}\</h1\>>

test <renders heading>
  want snapshot, render(<Hello>)
```

The stored `test/page.snapshot.tree` data file records one list entry per test phrase:

```tree
list <renders heading>
  <\<h1\>Hello\</h1\>>
```

```sh
term test --update
term test --environment rust
```

## Sampled Property Tests and Formal Laws (`rule` / `seat` / `show`)

Adding `take <param>, like <type>` lines at the top of a `test` without `walk` runs 100 deterministic seeded inputs (`number`, `text`, `boolean`, and nested `list`s, though not `form`, `hash`, `float`, or async calls inside the body) and shrinks failing counterexamples toward zero or empty (`at n 10`):

```tree
test <addition commutes for numbers>
  take a, like number
  take b, like number
  want hold, is-equal add(a, b), add(b, a)
```

For universal arithmetic and equality properties verified statically at compile time (and checked across `term test`, `term build`, and `term prove`), declare a `rule` with `seat`, optional `have` preconditions, and `show` / `show miss`:

```tree
task double
  take n, like integer
  like integer
  back multiply(n, 2)

rule double-is-sum
  seat n, like integer
  show is-equal double(n), add(n, n)
```

Proven laws produce a silent pass (`proofs checked`), small counterexamples refute with `unproven`, and unreached branches or nonlinear expressions fail closed with `unchecked-hold` without falling back to random sampling. Place deliberately false control files under `test/case/` with header `# ... Expected: N.` so `term test` verifies that the prover emits exact `N` proof refusals with zero unrelated diagnostics:

```tree
# Expected: 2.
rule double-is-one-more
  seat n, like integer
  show is-equal multiply(n, 2), add(n, 1)

rule double-is-at-least-n
  seat n, like integer
  show is-minimum multiply(n, 2), n
```

### `term test` Flags

| flag | purpose |
| --- | --- |
| `[filter]` | Substring filter matching file paths/text, or explicit `.tree` path (exits `2` if missing or testless) |
| `--case <phrase>` | Case-insensitive filter over test phrases/names (exits `2` if zero match) |
| `--update` | Write `want snapshot` outputs into `.snapshot.tree` stores (Node) |
| `--environment <env>` (`--env`) | Execute suite on `node` (default), `rust`, `swift`, or `kotlin` in isolated child processes |
| `--watch` (`-w`) | Re-run affected test files on save (`--merged` or native `--environment` re-runs all) |
| `--merged` | Compile each test file whole instead of sharing compiled units |
| `--timeout <sec>` | Per-file child timeout before `TERM`/`KILL` escalation (default `300`) |
| `--jobs <n>` (`-j`) | Max parallel test files (default CPU cores minus 1, capped at `8`, longest-first via `.base/@term/code/cache/test/seconds.json`) |
| `--log-format json`, `--strict` | Global stream JSON event output and treat warnings as exit `1` failures |

## Compiler Fuzzing (`term fuzz`)

`term fuzz` audits the compiler toolchain on project files (`term test` tests user code). Stage 1 checks every file against four compiler oracles (`round trip` tree equality, `determinism` byte-identical TS, `backend emit` TS/Rust/Kotlin/Swift emission, `tolerant` editor parse) within `--budget <ms>` (default `1000`). Stage 2 spawns isolated child campaigns mutating built-in seeds plus up to 32 project files (`<= 4,000` chars) by indentation/line structure under a watchdog timer, shrinking crashes to minimal reproducers. Any unrun stage (`did not run`, missing folder, zero compiled files, missed watchdog) fails closed with exit `1`.

```sh
term fuzz --runs 500 --seeds 4 --timeout 90 --budget 1000
```

Supported flags are `[glob]`, `--runs <N>` (default `3000`), `--seeds <N>` (default `4`), `--timeout <s>` (default `90`), `--budget <ms>` (default `1000`), and `--json` (`{ok, findings, unrun}`).

## Benchmarks and Profiling (`term benchmark`, `term profile`)

Any zero-argument task named `time-<name>` is benchmarked automatically on Node (10 warmups then 100 timed calls) reporting `mean`, `median`, `ops/sec`, and `cv`. Both a `> 5%` mean shift and Welch's t-test (`t > 2`) are required before `--compare` reports an improvement (`↓`) or regression (`↑`).

```sh
term benchmark --file code/bench.tree --save main
term benchmark --file code/bench.tree --compare main --fail-on-regression 20
term benchmark compare demo --target rust --runs 10 --quick --check
```

`term benchmark` (alias `term bench`) accepts `[filter]`, `--file <path>`, `--save <name>` (writes `.base/@term/code/time/<name>.json` + `history/`), `--compare <name>`, `--fail-on-regression <N>`, `--markdown`, `--history <benchmark>`, and `--json`. Cross-backend comparisons run via `term benchmark compare [filter|list]` (`@term/benchmark`), measuring shuffled paired rounds against hand-written Node/Rust/Swift/Kotlin baselines with median, 95% paired bootstrap CIs, and Tukey outlier checks (`--target`, `--runs`, `--quick`, `--check`, `--size`, `--export`, `--purpose`, `--label`).

CPU and heap profiling on Node runs via `term profile <file> [--cpu] [--memory] [--top <N>] [--json]` (`--cpu` defaults over a 500 ms sampling window showing top `15` frames, while `--memory` tracks heap delta and `time-` allocations).

## Formatting and Linting (`term format`, `term lint`)

Run `term format [paths...] [--check] [--list]` (`fmt` alias) to apply two-space indents, 84-column wraps, and single blank lines between top-level blocks and inside tasks between `take`, `like`, and body, checking both AST round-trip equality and milled meaning (`milled-meaning.tree`) before rewriting files (`--check` exits `1` when unformatted, and `--list` prints canonical output to stdout).

Run `term lint [paths...] [--fix]` for catalog rules `L001` through `L055` (`L004` `prefer-host-for-constant`, `L012` `no-identical-branches`, `L054` redundant `wait`, etc.), four raw-line rules (`L019` >84 chars, `L020` tabs, `L029` trailing spaces, `L030` >2 blank lines), and four manifest/import rules (`L050` `code` version key, `L051` `bear ./dir`, `L052` ambiguous `load`, `L055` inert manifest key). Silence one finding per line with `# lint off <Lxxx>`.

## AI-Agent Workflow Commands

### Typed Holes and Single-File Checking (`hole`, `term check`)

Place `hole` in any expression slot where the value is pending. Compilation emits `typed-hole` (JSON `code: 54`, lookup `0036`) with the inferred type and up to 12 matching in-scope bindings or tasks. Fast single-file type checking with project import resolution runs via `term check`:

```sh
term check code/app.tree --fix --format json
```

The JSON payload uses 0-based lines and columns (`{ok, diagnostics: [{code, name, severity, message, hint, file, span, fixes: [{title, sure, edits}]}], applied?, refused?}`). Passing `--fix` applies `sure: true` edits (`note-private`, `note-metadata`) up to 4 rounds while leaving guesses (`sure: false`) for the caller. Use `term check view [path] [--find]` to validate sandboxed `view`-role documents.

### Diagnostic and Bounded Symbol Lookup (`term show`)

Look up any compiler error or lint rule via `term show diagnostic [id] [--format json]` using name (`type-mismatch`), 4-digit hex (`0007`, `0036`), decimal (`7`), `0x7`, or `L019` (omitting `[id]` dumps the full catalog). Inspect definitions cleanly within a token cap via `term show symbol <name> [--budget <tokens>] [--format json]` even when files fail to compile:

```sh
term show diagnostic 0036
term show symbol shout-post --budget 2000
```

Symbol output orders the definition and doc comment first, then signature forms (`forms its signature names`), callers (`used by`), called task signatures (`calls`), and undefined call names (`calls that nothing it loads defines`), concluding with `<used> of <budget> tokens` (~4 chars per token, default `4000`). If the target definition exceeds half the budget, its signature header stays preserved.

### Capability Roll Gating and Persistent Repo Memory (`term list`, `term remember`, `term recall`, `term forget`)

```sh
term list --diff main --strict
term remember "Ratios truncate toward zero" --name integer-ratio --kind decision
```

`term list [kind]` (`packages`/`deck`, `exceptions`/`exception` with `--private` and `--path`, `tasks`/`task`, `forms`, `dock`, `tell`, `kind`, `supervision`, `base`) accepts `--host <deck>`, `--json`, and `--diff <host/.cache/roll.json|git-ref>` (using `git archive` safely for refs). Any task gaining a native module emits a warning, so `--diff <ref> --strict` gates capability creep. Store durable facts in git-tracked `.base/@term/code/memory/<name>.md` + `index.md` (`term clean` preserves memory) using `term remember`, `term recall` (`--exact` or `-e` to show one fact by name), and `term forget` with `--kind <decision|convention|constraint|reference|note>`, `--name <slug>`, and `--format json`.
