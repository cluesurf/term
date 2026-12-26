# Fate Reference for AI Agents

**Fate** is a self-hosted, statically typed, formally verified language written in `.fate` files that compiles to readable TypeScript (`node`), Rust (`rust`), Swift (`swift`), and Kotlin (`kotlin`) with no virtual machine or custom rendering engine.

Canonical URL:
`https://github.com/cluesurf/fate/blob/make/note/readme.md`

See also [SKILL.md](../SKILL.md) for the compact quick-reference, [THREAT_MODEL.md](../THREAT_MODEL.md) for the three-tier verification and TCB specification, and [SECURITY.md](../SECURITY.md) for vulnerability disclosure.

## 30-second mental model

- **One indentation tree everywhere**: code, manifests (`deck.fate`), roles (`base/role.fate`), lockfiles (`lock.fate`), data, UI views, stylesheets (`look`), serializers (`lace`), and grammars (`mine`/`mint`) all parse into the same generic tree before dialect lowering.
- **Three syntax layout rules**: a space nests one level, a comma closes one level to a sibling (never past the line head or enclosing `(...)`), and 2-space indentation nests children beneath a line. Literals (`'...'`, `42`) and closed calls `f(a, b)` open no level.
- **No infix operators in ordinary code**: arithmetic, comparison, and boolean logic are named calls (`add(a, b)`, `is-below(a, b)`, `and(a, b)`). Use `math(...)` or `role note` when infix math notation is clearer.
- **Consistent cross-backend semantics**: `number` truncates integer division toward zero and halts uncatchably on overflow (`±(2^53 - 1)` on TS, signed `i64` on native targets). Hashes preserve insertion order. `is-equal` compares forms structurally by default (`mark shared` opts into identity equality).
- **Typed effects and checked exceptions**: `mask` and `need` declare explicit effect capabilities (`@fate/base/effect`, deterministic test layers under `@fate/base/capability/*`). `mold` and `halt <form>` raise typed exceptions tracked across call graphs and caught via `fork` + `mark unsafe` + `halt take`. Tasks marked `mark async` await automatically at call sites (`tick` spawns concurrently).
- **Incremental formal proofs**: `fate build` enforces types, strict `unknown` narrowing, `lead`/`land`/`hold`/`fall` contracts, `mark sole` ownership, `@fate/base/loan` borrows, `mark hide` encapsulation, and `rule` theorems. `fate prove` gates automatic list-bounds, non-zero divisor, fixed-width range, and termination obligations, with exact-BigInt certificate replay (`cert-tcb.fate`), dual micro-kernel checking, and optional Lean 4 export (`fate prove --lean`).

| Concept | Fate 4.0+ syntax | Notes |
| --- | --- | --- |
| Function and return | `task`, `take`, `like`, `back` | Bare `like T` declares the return type |
| Binding and mutation | `firm`, `flex`, `save` | `firm` immutable, `flex` mutable, `save` reassigns `flex` |
| Record or tagged union | `form` with `link` / `case` | Construct with `make` over stacked `bind` lines |
| Pattern match | `sift`, `case`, `take`, `miss` | Exhaustive on `form`, `unknown`, and caught errors |
| Branching | `case <cond>` or `fork` / `case <cond>` / `miss` | Conditions require `boolean` |
| Loops | `walk xs`, `walk size`, `walk case, <cond>` | `turn next` continues, `halt` breaks |
| Exceptions | `mold`, `halt`, `fork` (`mark unsafe`), `halt take` | Overflow stops (`__FateStop`/panic) are uncatchable |
| Modules | `load <path>`, `find <sym>, name <alias>`, `bear` | Module-scoped resolution, `mark private` |
| Generics, traits, effects | `suit t, need <mask>`, `mask`, `wear`, `need` | Nominal masks, zero-vtable Rust lowering |
| Contracts and proofs | `lead`, `land`, `hold`, `fall`, `rule`, `mark base`, `show` | Verified ahead of time and erased |
| Tests | `test '<desc>'`, `want <bool>`, `want snapshot, <text>` | Native-default execution, `--deterministic` mode |

## Declarative first

Fate ships built-in declarative DSLs for CLIs, web and native UI, styling, templates, parsers, and serializers. Always use them rather than imperative boilerplate:

| Task | Always use in Fate | Avoid |
| --- | --- | --- |
| CLI commands, flags, and `--help` | Declarative `hook` / `slot` / `take` with `#` doc comments ([applications.md](./applications.md)) | Hand-rolled `argv` loops or manual usage printers |
| Web pages, REST routes, and native UI | Declarative `view` and `hook /path` routes via `@tool/web` and `@tool/view` ([applications.md](./applications.md)) | Manual path dispatch or raw HTML string concatenation |
| Component styling | Declarative `look` stylesheet DSL ([applications.md](./applications.md)) | Raw `<style>` CSS strings |
| Repeated declarations or helpers | Compile-time `tree` and `fuse` templates ([syntax.md](./syntax.md)) | Copy-pasted boilerplate blocks |
| Structured text or binary formats | Single-grammar multi-mode `mine` / `mint` grammars ([parsers.md](./parsers.md)) | Ad-hoc character loops or regex splitting |
| Text or binary serialization | Declarative `lace` (`mark layout` / `mark bytes`) ([parsers.md](./parsers.md)) | String-join loops or ad-hoc byte builders |

## Complete specification index

Read only the specification needed for the task at hand:

| File | Covers |
| --- | --- |
| [readme.md](./readme.md) | 30-second mental model, declarative-first rules, starter skeleton, 6-step agent loop |
| [syntax.md](./syntax.md) | `.fate` layout rules, concise default vs `mark base`, all constructs, `tree`/`fuse`, top 15 gotchas |
| [types.md](./types.md) | Inference, `suit` generics, `form`, `mask`/`need` effects, `maybe`/`result`, strict `unknown`, `mark sole`/`loan`/`hide`, numeric bounds, kernel |
| [proofs.md](./proofs.md) | `fate prove`, tier-0 obligations, accessor lifting, contracts, `rule`, `cert-tcb.fate`, `hold.json`, `mark roam`, `--lean`, trust boundary |
| [stdlib.md](./stdlib.md) | Standard library (`@fate/base`) modules, collections, effects, capability layers, math, text, files, time, concurrency |
| [applications.md](./applications.md) | Declarative `hook` CLIs, portable HTTP servers, `@tool/*` SSR web `view` + `look` DSL, reactive UI, native desktop/mobile targets |
| [parsers.md](./parsers.md) | Custom dialects, single-grammar multi-mode `mine`/`mint` mills, `lace` serializers, cursors |
| [interop.md](./interop.md) | Host platform FFI (`bind` host imports, opaque `mark type` handles, `{platform}` slots, library emission) |
| [testing.md](./testing.md) | `test` blocks, `want <bool>`, `want snapshot`, property checks, deterministic worlds, `fate fuzz`, `fate benchmark`, `fate profile` |
| [style-guide.md](./style-guide.md) | Idiomatic Fate style: declarative DSLs, project layout, whitespace grouping, focused tests, clear naming |
| [security-matrix.md](./security-matrix.md) | CWE Top 25 and OWASP Top 10 (2025) posture mapping with repository citations |
| [practices/security.md](./practices/security.md) | Security engineering rules, reference Rust/TS oracles, and differential permutation matrices |
| [cli.md](./cli.md) | Fate 0.4.2 CLI verbs, global flags, exit codes, manifests, `fate teach` |
| [wontfix.md](./wontfix.md) | Deliberate language non-goals and trade-offs |

Complete runnable reference apps in this repository ([case/](../case/readme.md)):
- [case/note](../case/note) (Todo app with full REST API, declarative views and `look` styles, proofs, multi-target)
- [case/seek](../case/seek) (grep CLI built with declarative `hook`/`slot`/`take`)
- [case/flux](../case/flux) (Conway's Game of Life with proven 2D grid bounds and 4-target parity)

## Minimal project skeleton

`deck.fate` is the only top-level `.fate` file in a project. Optional role config lives in `base/role.fate` (read automatically without a `role` entry in `deck.fate`), code and UI files live under `code/`, and tests live under `test/`. Standalone scripts also run directly via `fate run ./script.fate` with no manifest.

`deck.fate`

```fate
deck hello
  mark '0.0.1'
  boot ./code/boot
```

`base/role.fate` (optional, since concise `role code` is the default everywhere)

```fate
role code
  take @/code/**/*.fate
  take @/test/**/*.fate
```

`code/boot.fate`

```fate
load @fate/base/console
  find log

task greet
  take name, like text

  like text

  back 'hello, {name}'

task boot
  mark async
  log 'hello from fate'
  log greet('ada')
```

`test/boot.fate`

```fate
load ../code/boot
  find greet

test 'greet formats a name'
  want is-equal(greet('ada'), 'hello, ada')
```

Run `fate run` to execute `boot`, `fate test` to run tests, `fate build` to emit `host/`, and `fate prove` to verify safety obligations.

## The 6-step AI agent loop

Every compiler diagnostic carries a stable error code, `file:line:col` span, and structured `fixes` array (`--format json`). Follow this loop for reliable edits (or drive the same steps directly over `fate serve mcp` using `fate_context`, `fate_speculate`, `fate_patch`, and `fate_prove`):

1. **Snapshot surface baseline and inspect symbols**

```sh
fate list --json > tmp/before.json
fate show symbol <name> --format json
fate inspect <module> --map --json
```

`fate show symbol` returns the definition, doc comment, signature forms, call sites, and callees bounded by `--budget <tokens>`. `fate inspect <file> --map --json` extracts dependencies, signatures, effects, callers, and outlines.

2. **Draft edits with typed holes when uncertain**

Write `hole` in any value expression where the right local or call is unknown. The checker reports `typed-hole` with the expected type and lists matching in-scope values and returning tasks.

3. **Fast single-file check and machine autofix**

```sh
fate check code/boot.fate --format json
fate check code/boot.fate --fix
fate format
fate lint --fix
```

`fate check --format json` returns `{ ok, diagnostics }` with zero-indexed `span` ranges and machine `fixes`. `--fix` applies only `sure: true` edits (up to 4 passes). For `sure: false` suggestions, inspect `edits` (`was` matches at `span`) and apply directly.

4. **Whole-project build**

```sh
fate build
```

`fate check` checks one file against imported stubs, whereas `fate build` verifies the full module graph, raise bounds, `lead`/`land`/`hold`/`fall` contracts, `mark sole` ownership, `@fate/base/loan` lifetimes, and `mark hide` rules. To check another backend immediately, run `fate build --emit rust code/boot.fate --run`.

5. **Test and prove**

```sh
fate test
fate prove
```

`fate prove` gates tier-0 list bounds, integer divisors, fixed-width ranges, loop and recursive termination, and ensures zero `mark open` claims remain. Add `--lean` to cross-check exported claims and `show` theorems in Lean 4, or `--environment rust` on `fate test` for native execution.

6. **Verify capability and raise surface before finishing**

```sh
fate audit --capabilities --unsafe --format json
fate list --diff tmp/before.json --strict
```

Reports every task whose native host reach or raised exceptions changed since step 1, failing under `--strict` if a task gained new native capability.

## Module and file resolution

- **Relative load (`./foo/bar`)**: tries `bar.fate`, `bar/base.fate`, then `bar/note.fate`.
- **Package load (`@scope/pkg/sub`)**: checks the package's code folder (`./code` default) first (`code/sub.fate`, `code/sub/base.fate`, `code/sub/note.fate`), then the package root. Add `base <dir>` under `load` to start from the package root.
- **Standard library (`@fate/base`)**: bundled with the compiler, needs no `link` entry in `deck.fate`.
- **Skipped by `fate build`**: `host/`, `link/`, `tmp/`, `node_modules/`, dot folders (`.git/`, `.base/`), manifests (`deck.fate`, `role.fate`, `lock.fate`), nested packages, non-matching `native/<platform>/` folders, and `mark draft` files or `draft.fate` folders.

## Diagnostic JSON schema (`fate check --format json`)

`fate check <file> --format json` outputs one JSON object on stdout (lines and columns are zero-based in JSON, one-based in human frames):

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
      "file": "code/missing.fate",
      "span": { "start": { "line": 5, "column": 7 }, "end": { "line": 5, "column": 12 } },
      "fixes": [{ "title": "...", "sure": true, "edits": [{ "span": {}, "was": "...", "text": "..." }] }]
    }
  ]
}
```

## Key boundaries and compiler switches

- **Offline compiler-pinned guides**: run `fate teach` to write `.claude/skills/fate/SKILL.md`, `fate teach --print` for the full authoring spec, or `fate teach --guide` and `fate teach --api-reference` for compact offline references.
- **No Node required for the CLI**: `fate` runs as a standalone native binary. Node.js 22.3+ is only needed to execute `--emit node` JavaScript/TypeScript output.
- **Strict `unknown` boundary**: `unknown` is unconditionally a strict top type and requires explicit narrowing before entering typed positions.
- **Single-use ownership (`mark sole`)**: supports affine single-use values, one-shot closures capturing sole bindings, scoped borrows via `@fate/base/loan`, and ownership-propagating generic containers (`list`, `maybe`, `pair`, `result`, `hash` values). Storing sole values inside `mark shared` containers, `hash` keys, or `unknown`/`dynamic` is refused.
- **No `decimal` or `null` literals**: use `like maybe` or `need false` for optionality, `like float` for IEEE-754 floats, and `@fate/base/decimal` (`big-decimal`) for exact base-10 arithmetic.

| Environment variable | Effect |
| --- | --- |
| `FATE_WIDTH_RANGES=0` | Opt out of default-ON fixed-width integer bounds (`u8`-`u32`, `i8`-`i32`, runtime-capped `i64`/`u64`) |
| `FATE_INFER_AMBIGUOUS=0` | Opt out of default-ON refusal when two overloads fit equally |
| `FATE_INFER_STRICT=1` | Reject unannotated parameters on uncalled tasks |
| `FATE_STRICT_TERMINATION=1` | Upgrade non-termination checks to strict mode |
| `FATE_STRICT=1` | Enable all strict checker gates together |
| `FATE_NEED=local` | Forbid automatic toolchain downloads in CI or offline builds |
| `FATE_LEAN=<path>` | Override `lean` binary used by `fate prove --lean` |
| `FATE_PROOF_BUDGET=<n>` | Override deterministic product-solver work budget (`10^10` default) |
