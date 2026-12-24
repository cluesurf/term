# Term Reference for AI Agents

**Term** is a statically typed, formally verified language written in
`.term` files that compiles to readable TypeScript (`node`), Rust
(`rust`), Swift (`swift`), and Kotlin (`kotlin`) with no virtual machine
or custom rendering engine.

Canonical URL:
`https://github.com/cluesurf/fate/blob/make/note/readme.md`

## 30-second mental model

- **One indentation tree everywhere**: code, manifests (`deck.term`),
  roles (`role.term`), lockfiles (`lock.term`), data, UI views, and
  grammars all parse into the same generic tree before dialect lowering
  (`mine`/`mint`).
- **Three syntax layout rules**: a space nests one level, a comma pops
  one level (never past the line head or enclosing `(...)`), and 2-space
  indentation nests children beneath a line. Literals (`'...'`, `42`)
  and closed calls `f(a, b)` open no level.
- **No infix operators in ordinary code**: `+`, `<`, `&&` are named
  built-in calls (`add(a, b)`, `is-below(a, b)`, `and(a, b)`). No
  precedence ambiguity. Use `role note, a + b * c` when infix math
  notation is clearer.
- **Consistent cross-backend semantics**: `number` truncates integer
  division toward zero and halts uncatchably on overflow (`±(2^53 - 1)`
  TS, signed `i64` native). Hashes preserve insertion order. `is-equal`
  compares forms structurally by default (`mark shared` opts into
  identity equality).
- **Checked exceptions and automatic async**: `halt <form>` raises typed
  exceptions checked over the call graph (`halt <form>` on signatures),
  caught via `fork` + `mark unsafe` + `halt take`. Tasks with
  `mark async` await automatically at call sites (`tick` spawns without
  waiting).
- **Incremental formal proofs**: `term build` enforces types,
  `have`/`must` contracts, `mark sole` ownership, `mark hide`
  construction caps, and `rule` theorems. `term prove` gates automatic
  list-bounds, non-zero divisor, and loop-termination obligations
  (`--lean` re-checks pure claims in Lean 4).

| Concept               | Term syntax                                    | Notes                                      |
| --------------------- | ---------------------------------------------- | ------------------------------------------ |
| Function & return     | `task`, `take`, `like`, `back`                 | Bare `like T` is the return type           |
| Binding & mutation    | `firm`, `flex`, `save`                         | `firm` immutable, `flex` mutable, `save` reassigns `flex` |
| Record / tagged union | `form` with `link` / `case`                    | Construct with `make`, `bind`, `slot`      |
| Pattern match         | `sift`, `case`, `link`, `miss`                 | Exhaustive on `form` and caught errors     |
| Branching             | `fork test`, `hold`, `hook test`, `miss`       | Conditions must be `boolean`               |
| Loops                 | `walk xs`, `walk size`, `walk test`            | `turn next` continues, `halt` breaks       |
| Exceptions            | `halt`, `fork` (`mark unsafe`), `halt take`    | Stops (`__TermStop`/panic) are uncatchable |
| Modules               | `load <path>`, `find <sym>, name <alias>`      | Module-scoped resolution, `mark private`   |
| Generics & traits     | `head t, need <mask>`, `mask`, `wear`, `suit`  | Nominal masks, dict-passed on TS           |
| Contracts & proofs    | `have`, `must`, `down`, `rule`, `seat`, `show` | Proved ahead of time and erased            |

## Declarative first (never fall back to imperative boilerplate)

Term ships built-in declarative DSLs for CLIs, web/native UI, CSS styling, macros, and parsers. Always use them instead of falling back to Python/JS/Go string-concat or manual loops:

| Task | Always use in Term | Never write |
| --- | --- | --- |
| CLI commands, flags, and `--help` | Declarative `hook` / `slot` / `take` with `#` doc comments ([applications.md](./applications.md)) | Hand-rolled `argv` loops or manual `print-usage` functions |
| Web pages, REST routes, and native UI | Declarative `view` and `@fate/application` `hook /path` routes (`task get`/`post`/`patch`/`delete`) ([applications.md](./applications.md)) | Manual `if path == ...` dispatch or raw HTML string concatenation |
| CSS and component styling | Term's declarative `style` DSL ([applications.md](./applications.md)) | Raw `<style>` CSS strings |
| Repeated declarations or helpers | Compile-time `tree` and `fuse` templates ([syntax.md](./syntax.md)) | Copy-pasted boilerplate blocks |
| Structured text or binary formats | Declarative `mine` / `mint` grammars ([parsers.md](./parsers.md)) | Ad-hoc regex splitting over nested formats |

## Complete specification index

Read only the spec needed for the task at hand:

| File                                 | Covers                                                                                                                    |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| [readme.md](./readme.md)             | 30-second mental model, declarative-first rules, starter skeleton, 6-step agent loop                                      |
| [syntax.md](./syntax.md)             | `.term` layout rules, concise default vs `mark base`, all constructs, `tree`/`fuse` templates, top 15 gotchas             |
| [types.md](./types.md)               | Inference, generics, `form`, `mask`/`suit`, `maybe`/`result`, `unknown`, `mark sole`/`hide`, numeric bounds, kernel       |
| [proofs.md](./proofs.md)             | `term prove`, tier-0 obligations, accessor lifting, contracts, `rule`, `hold.json`, `mark roam`, `--lean`, trust boundary |
| [stdlib.md](./stdlib.md)             | Standard library (`@fate/base`) modules, collections, math, text, files, time, concurrency                                |
| [applications.md](./applications.md) | Declarative `hook` CLIs, HTTP/REST servers, SSR web `view` + `style` DSL, reactive UI, native desktop/mobile targets      |
| [parsers.md](./parsers.md)           | Custom dialects, `mine.term` and `mint.term` mills, text and binary format grammars                                       |
| [interop.md](./interop.md)           | Host platform FFI (`dock load`, `dock type`, `bind` native blocks)                                                        |
| [testing.md](./testing.md)           | `test` blocks, `want hold`/`miss`/`snapshot`, property laws, controls, `term fuzz`, `term benchmark`                      |
| [style-guide.md](./style-guide.md)   | Idiomatic Term style: declarative DSLs, project layout, whitespace grouping, focused tests, clear human naming            |
| [practices/security.md](./practices/security.md) | Security engineering rules, reference Rust/TS oracles, and mandatory differential permutation matrices |
| [cli.md](./cli.md)                   | Term 0.4.0 commands, hidden aliases, global flags, exit codes, manifests, `term teach`                                    |

Complete runnable reference apps in this repository ([case/](../case/readme.md)):
- [case/note](../case/note) (like TodoMVC / Todoist plus a full REST API, declarative views and `style` DSL, proofs, multi-target)
- [case/seek](../case/seek) (simplified `grep` / `ripgrep` CLI built with declarative `hook`/`slot`/`take`)
- [case/flux](../case/flux) (Conway's Game of Life cellular automata with proven 2D grid bounds, declarative views/styles, 4-target parity)

## Minimal project skeleton

`deck.term` is the ONLY top-level `.term` file in a project. Role config goes in `base/role.term` (Term's default location, read automatically without a `role` line in `deck.term`), all code and UI files go in `code/`, and tests go in `test/`.

`deck.term`

```term
deck hello
  mark '0.0.1'
  boot ./code/boot
```

`base/role.term` (optional, since concise `role code` is the default everywhere)

```term
role code
  take @/code/**/*.term
  take @/test/**/*.term
```

`code/boot.term`

```term
load @fate/base/console
  find log

task greet
  take name, like text

  like text

  back 'hello, {name}'

task boot
  mark async
  log 'hello from term'
  log greet('ada')
```

`test/boot.term`

```term
load ../code/boot
  find greet

test 'greet formats a name'
  want hold, is-equal(greet('ada'), 'hello, ada')
```

Run `term run` to execute `boot`, `term test` to run tests, `term build`
to emit `host/`, and `term prove` to verify safety obligations.

## The 6-step AI agent loop

Every compiler diagnostic carries a stable error code, `file:line:col`
span, and structured `fixes` array (`--format json`). Follow this loop
for reliable edits:

1. **Snapshot surface baseline and inspect symbols**

```sh
term list --json > tmp/before.json
term show symbol <name> --format json
term inspect <module> --json
```

`term show symbol` returns the definition, doc comment, signature forms,
call sites, and callees bounded by `--budget <tokens>`.

2. **Draft edits with typed holes when uncertain**

Write `hole` in any value expression where the right local or call is
unknown. The checker reports `typed-hole` with the expected type and
lists matching in-scope values and returning tasks.

3. **Fast single-file check and machine autofix**

```sh
term check code/boot.term --format json
term check code/boot.term --fix
term format
term lint --fix
```

`term check --format json` returns `{ ok, diagnostics }` with
zero-indexed `span` ranges and machine `fixes`. `--fix` applies only
`sure: true` edits (up to 4 passes). For `sure: false` suggestions
(spelling guesses, multi-home imports, `typed-hole` candidates), inspect
`edits` (`was` must still match at `span`) and apply directly.

4. **Whole-project build**

```sh
term build
```

`term check` checks one file against imported stubs, whereas
`term build` verifies the full module graph, raise bounds, `have`/`must`
contracts, `mark sole` linearity, and `mark hide` construction rules. To
check another backend immediately, run
`term build --emit rust code/boot.term --run`.

5. **Test and prove**

```sh
term test
term prove
```

`term prove` gates tier-0 list bounds, integer divisors, loop
termination, and ensures zero `mark open` claims remain. Add `--lean` to
re-check standalone pure kernel claims in Lean 4, or
`--environment rust` on `term test` for native execution.

6. **Verify reach and raise surface before finishing**

```sh
term list --diff tmp/before.json --strict
```

Reports every task whose native host module reach (`dock`) or raised
exceptions changed since step 1, failing under `--strict` if a task
gained new native capability.

## Module and file resolution

- **Relative load (`./foo/bar`)**: tries `bar.term`, `bar/base.term`,
  then `bar/note.term`.
- **Package load (`@scope/pkg/sub`)**: checks the package's code root
  (`./code` default) first (`code/sub.term`, `code/sub/base.term`,
  `code/sub/note.term`), then the package root. Add `base <dir>` under
  `load` to start from the package root.
- **Standard library (`@fate/base`)**: bundled with the compiler, needs
  no `link` entry in `deck.term`.
- **Skipped by `term build`**: `host/`, `link/`, `tmp/`,
  `node_modules/`, dot folders (`.git/`, `.base/`), manifests
  (`deck.term`, `role.term`, `lock.term`), nested packages, non-matching
  `native/<platform>/` folders, and `mark draft` files or `draft.term`
  folders.

## Diagnostic JSON schema (`term check --format json`)

`term check <file> --format json` outputs one JSON object on stdout
(lines and columns are zero-based in JSON, one-based in human frames):

```json
{
  "ok": false,
  "diagnostics": [
    {
      "code": 5,
      "name": "unknown-name",
      "severity": "error",
      "message": "the name \"scale\" is not defined",
      "hint": "define it, import it, or check the spelling",
      "file": "code/missing.term",
      "span": { "start": { "line": 5, "column": 7 }, "end": { "line": 5, "column": 12 } },
      "fixes": [{ "title": "...", "sure": true, "edits": [{ "span": {...}, "was": "...", "text": "..." }] }]
    }
  ]
}
```

## Key boundaries and compiler switches

- **Install coding-agent skill directly**: run `term teach` in any
  project to write `.claude/skills/term/SKILL.md` for the installed
  `term` version.
- **No Node required for the CLI**: `term` runs as a standalone native
  binary. Node.js 22.3+ is only needed to execute `--emit node`
  JavaScript/TypeScript output.
- **Single-use handles (`mark sole`)**: cannot yet be captured in
  closures or stored in generic collections like `list`.
- **No `decimal` or `null` literals**: use `like maybe` or `need false`
  for optionality, `like float` for IEEE-754 floats, and
  `@fate/base/decimal` (`big-decimal`) for exact base-10 arithmetic.

| Environment variable    | Effect                                                               |
| ----------------------- | -------------------------------------------------------------------- |
| `TERM_UNKNOWN_SEAM=1`   | Refuse unnarrowed scalar `unknown` at typed boundaries               |
| `TERM_INFER_STRICT=1`   | Reject unannotated parameters on uncalled tasks                      |
| `TERM_WIDTH_RANGES=1`   | Verify `u8`-`u32`, `i8`-`i32`, and `u64 >= 0` bounds in `term prove` |
| `TERM_NEED=local`       | Forbid automatic toolchain downloads in CI or offline builds         |
| `TERM_LEAN=<path>`      | Override `lean` binary used by `term prove --lean`                   |
| `TERM_PROOF_BUDGET=<n>` | Override deterministic product-solver work budget (`10^10` default)  |
