# Testing, Quality, and Agent Workflows

`fate test` executes unit checks, property-based sampled checks, deterministic capability-layer tests, corpus walks, snapshots, CLI self-tests, and compile-time `rule` proofs across native Rust (default), Node, Swift, and Kotlin, backed by static quality gates and bounded context inspection for coding agents.

## Unit Tests, Walked Cases, and CLI Self-Testing (`fate test`)

`fate test` searches `code/`, declared `test <dir>` folders in `deck.fate` (`test/` by default), and `deck ./<path>` workspace members for files containing `test`, `hold`, or `rule` blocks (skipping `draft.fate` directories and `mark draft` files). Any zero-argument task in a test file returning `boolean` also runs as a test.

```fate
load @fate/base/text
  find split

test 'split preserves empty fields'
  firm parts, split('a,,b', ',')

  want is-equal(parts.length, 3)
  want not(is-equal(parts.length, 2))
```

Assertions and test flow helpers inside `test` blocks:
- `want <bool-expr>` requires `true` (negate with `want not(<bool-expr>)`). Failures on `is-equal`, `is-unequal`, `is-above`, `is-below`, `is-minimum`, and `is-maximum` print `left ..., right ...` on Node.
- `want and(...)` evaluates clauses short-circuit in order and identifies the first failing part (`part i of n`).
- `skip <text>` halts a single test cleanly without failing the suite (`○` glyph when all tests in a file skip). Check optional binaries first with `find-tool('cargo')` (`@fate/base/process/tool`) or `has-variable`:

```fate
load @fate/base/process/tool
  find find-tool

test 'native cargo build'
  case is-equal(find-tool('cargo'), '')
    skip 'cargo is not installed'

  want is-equal(build-with('cargo'), 0)
```

- Walked corpora bind a single `take <item>, like <type>` with `walk <list>` underneath (`walk tree-files(<dir>)` from `@fate/test/corpus`), running one isolated test case per item (filterable via `--case <phrase>`).
- Self-test the exact `fate` CLI binary under test via `@fate/test/self`, which reads runner-injected `FATE_TEST_SELF`, `FATE_TEST_SELF_ENTRY`, and `FATE_TEST_REPORT`:

```fate
load @fate/test/corpus
  find tree-files
load @fate/test/self
  find run-self

test 'every fixture checks cleanly'
  take file, like text
    walk tree-files('test/fixture')

  firm ran, run-self(make list, 'check', file)

  want is-equal(ran.code, 0)
```

Use `run-self(args, dir?, limit_ms?, env?)`, `run-self-with-input(args, stdin, dir?, limit_ms?, env?)`, and `self-command()` inside test runs (`self-command` raises `absence` outside `fate test`).

## Snapshots (`want snapshot` and `--update`)

`want snapshot, <text>` checks string output against `<file>.snapshot.fate` beside the test (indexed by case label inside walked tests). Generate or refresh snapshot stores with `fate test --update`, then verify all native backends against the same golden store:

```fate
task render
  take title, like text
  like text

  back '<h1>{title}</h1>'

test 'renders heading'
  want snapshot, render('Hello')
```

The stored `test/page.snapshot.fate` data file records one list entry per test phrase:

```fate
list 'renders heading'
  '<h1>Hello</h1>'
```

```sh
fate test --update
fate test --environment rust
```

## Sampled Property Tests, Deterministic Worlds, and Formal Laws (`rule`)

Adding `take <param>, like <type>` lines at the top of a `test` without `walk` runs 100 deterministic seeded inputs (`number`, `text`, `boolean`, and nested `list`s) and shrinks failing counterexamples toward zero or empty. Pass `--deterministic` to run capability-layered suites using deterministic `@fate/base/capability/*` providers (`memory-fs`, `fixed-clock`, `seeded-random`, `loopback-http`, `fault-disk`, `deterministic-tasks`):

```fate
test 'addition commutes for numbers'
  take a, like number
  take b, like number

  want is-equal(add(a, b), add(b, a))
```

For universal arithmetic and equality properties verified statically at compile time (and checked across `fate test`, `fate build`, and `fate prove`), declare a `rule` with `take`, optional `lead` hypotheses, and `hold`:

```fate
task double
  take n, like integer
  like integer

  back multiply(n, 2)

rule double-is-sum
  take n, like integer
  hold is-equal(double(n), add(n, n))
```

Proven laws produce a silent pass (`proofs checked`), small counterexamples refute with `unproven`, and unreached branches or nonlinear expressions fail closed with `unchecked-hold` without falling back to random sampling. Place deliberately false control files under `test/case/` with header `# ... Expected: N.` so `fate test` verifies that the prover emits exact `N` proof refusals with zero unrelated diagnostics:

```fate
# Expected: 2.
rule double-is-one-more
  take n, like integer
  hold is-equal(multiply(n, 2), add(n, 1))

rule double-is-at-least-n
  take n, like integer
  hold is-minimum(multiply(n, 2), n)
```

### `fate test` Flags

| flag | purpose |
| --- | --- |
| `[filter]` | Substring filter matching file paths/text, or explicit `.fate` path (exits `2` if missing or testless) |
| `--case <phrase>` | Case-insensitive filter over test phrases/names (exits `2` if zero match) |
| `--update` | Write `want snapshot` outputs into `.snapshot.fate` stores |
| `--deterministic` | Run deterministic capability-layered test worlds |
| `--environment <env>` (`-e`) | Execute suite on `rust` (native default), `node`, `swift`, or `kotlin` in isolated child processes |
| `--watch` (`-w`) | Re-run affected test files on save (`--merged` or native `--environment` re-runs all) |
| `--merged` | Compile each test file whole instead of sharing compiled units |
| `--timeout <sec>` | Per-file child timeout before `TERM`/`KILL` escalation (default `300`) |
| `--jobs <n>` (`-j`) | Max parallel test files (default CPU cores minus 1, capped at `8`) |
| `--log-format json`, `--strict` | Global stream JSON event output and treat warnings as exit `1` failures |

## Compiler Fuzzing (`fate fuzz`)

`fate fuzz` audits the compiler toolchain on project files (`fate test` tests user code). Stage 1 checks every file against four compiler oracles (`round trip` tree equality, `determinism` byte-identical emit, `backend emit` TS/Rust/Kotlin/Swift emission, `tolerant` editor parse) within `--budget <ms>` (default `1000`). Stage 2 spawns isolated child campaigns mutating built-in seeds plus up to 32 project files (`<= 4,000` chars) by indentation and line structure under a watchdog timer, shrinking crashes to minimal reproducers. Any unrun stage fails closed with exit `1`.

```sh
fate fuzz --runs 500 --seeds 4 --timeout 90 --budget 1000
```

Supported flags are `[glob]`, `--runs <N>` (default `3000`), `--seeds <N>` (default `4`), `--timeout <s>` (default `90`), `--budget <ms>` (default `1000`), and `--json` (`{ok, findings, unrun}`).

## Benchmarks and Profiling (`fate benchmark`, `fate profile`)

Any zero-argument task named `time-<name>` is benchmarked automatically (10 warmups then 100 timed calls) reporting `mean`, `median`, `ops/sec`, and `cv`. Both a `> 5%` mean shift and Welch's t-test (`t > 2`) are required before `--compare` reports an improvement (`↓`) or regression (`↑`).

```sh
fate benchmark --file code/bench.fate --save baseline
fate benchmark --file code/bench.fate --compare baseline --fail-on-regression 20
fate benchmark compare demo --target rust --runs 10 --quick --check
```

`fate benchmark` accepts `[filter]`, `--file <path>`, `--save <name>`, `--compare <name>`, `--fail-on-regression <N>`, `--markdown`, `--history <benchmark>`, and `--json`. Cross-backend comparisons run via `fate benchmark compare [filter|list]` (`@fate/benchmark`), measuring shuffled paired rounds against hand-written Node/Rust/Swift/Kotlin baselines with median, 95% paired bootstrap CIs, and Tukey outlier checks.

Profile CPU, allocations, live heap, proofs, or emitted assembly via `fate profile <file> [--lines] [--allocations] [--heap-live] [--prove] [--assembly] [--save <tag>] [--compare <tag>] [--against <cmd>] [--self-profile] [--json]` (`--compare` exits `2` on regression).

## Formatting and Linting (`fate format`, `fate lint`)

Run `fate format [paths...] [--check] [--list]` to apply two-space indents, 88-column wraps, and single blank lines between top-level blocks and inside tasks between signature, contracts, and body, checking both AST round-trip equality and milled meaning before rewriting files (`--check` exits `1` when unformatted, and `--list` prints canonical output to stdout).

Run `fate lint [paths...] [--fix]` for catalog rules `L001` through `L074`, including surface syntax rules, structural fixes (`L056`-`L062`), raw-line rules, and manifest/import checks. Silence one finding per line with `# lint off <Lxxx>`.

## AI-Agent Workflow Commands

### Typed Holes and Single-File Checking (`hole`, `fate check`)

Place `hole` in any expression slot where the value is pending. Compilation emits `typed-hole` (JSON `code: 54`, lookup `0036`) with the inferred type and up to 12 matching in-scope bindings or tasks. Fast single-file type checking with project import resolution runs via `fate check`:

```sh
fate check code/app.fate --fix --format json
```

The JSON payload uses 0-based lines and columns (`{ok, diagnostics: [{code, name, severity, message, hint, file, span, fixes: [{title, sure, edits}]}], applied?, refused?}`). Passing `--fix` applies `sure: true` edits up to 4 rounds while leaving guesses (`sure: false`) for the caller. Use `fate check view [path] [--find]` to validate sandboxed `view`-role documents.

### Diagnostic, Semantic Map, and Symbol Lookup (`fate show`, `fate inspect`)

Look up any compiler error or lint rule via `fate show diagnostic [id] [--format json]` using name (`type-mismatch`), 4-digit hex (`0007`, `0036`), decimal (`7`), `0x7`, or `L019` (omitting `[id]` dumps the full catalog). Inspect definitions cleanly within a token cap via `fate show symbol <name> [--budget <tokens>] [--format json]` even when files fail to compile, or extract a complete structural map with `fate inspect`:

```sh
fate show diagnostic 0036
fate show symbol shout-post --budget 2000
fate inspect code/app.fate --map --signatures --dependencies --effects --callers --outline --json
fate show expanded code/app.fate --json
```

### Capability Auditing and Persistent Repo Memory (`fate audit`, `fate list`, `fate remember`)

```sh
fate audit --capabilities --unsafe --format json
fate list --diff make --strict
fate remember "Ratios truncate toward zero" --name integer-ratio --kind decision
```

`fate list [kind]` (`packages`/`deck`, `exceptions`/`exception` with `--private` and `--path`, `tasks`/`task`, `forms`, `dock`, `tell`, `kind`, `supervision`, `base`) accepts `--host <deck>`, `--json`, and `--diff <host/.cache/roll.json|git-ref>`. Any task gaining a native module emits a warning, so `--diff <ref> --strict` gates capability creep. Store durable facts in git-tracked `.base/@fate/code/memory/<name>.md` + `index.md` (`fate clean` preserves memory) using `fate remember`, `fate recall` (`--exact` or `-e`), and `fate forget` with `--kind <decision|convention|constraint|reference|note>`, `--name <slug>`, and `--format json`.
