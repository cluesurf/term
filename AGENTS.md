# Term rules for agents

Term is a statically typed, formally verified language written in `.term` files (indentation tree syntax) that compiles to TypeScript, Rust, Swift, and Kotlin. Every path below is relative to the repository root, and every command runs from it.

This file has two parts. **Application and Library Authors** covers writing `.term` code with concise default syntax (matching `term teach --print` and `note/authoring-prompt.md`). **Compiler Contributors** covers working inside this compiler monorepo (`deck/`, `task/`, build locks, and legacy `mark base` spelling).

## Part 1: Application and Library Authors

Run `term teach --print` (or read `note/authoring-prompt.md`) for the single-file cold prompt, or `term teach <topic> --print` for `syntax`, `proofs`, `dsl`, `stdlib`, `mcp`, or `cli`.

### Project layout

- Place only `deck.term` at a project root. Put source modules under `code/` and tests under `test/`.
- A manifest declares `deck @alice/tools`, `head 'Small tools'`, `mark '1.4.2'`, `boot ./code/boot`, and `link @term/base, mark '0.0.x'`. `code ./src` overrides the default `./code` root.
- Use `kebab-case` for directories, files, and identifiers. Never abbreviate names (`argument`, `configuration`, `directory`, `environment`, `maximum`, `minimum`, `notice`, `position`, `sequence`).
- Use `rune` instead of `char` for Unicode code-point APIs (`rune-count`, `rune-at`, `rune-code-at`).
- Canonical stdlib verbs: `rune-count`, `rune-at`, `rune-code-at`, `get-or`, `json.format`, `now-instant`, `now-monotonic`, and receiver methods (`xs.contains(v)`, `items.push(v)`).

### Concise default syntax

Concise `.term` syntax is the default everywhere. Add `mark base` inside a `role code` entry only when a file explicitly opts into legacy verbose base spelling (`read`, `call`, `code`, `text`, `send back`).

- Three tree layout rules: a space nests the next word under the previous word, a comma pops one level to a sibling (never past the line head or outside parentheses), and 2-space indentation opens children under the line above. Literals (`'...'`, `42`) and closed calls `f(a, b)` open no nesting level.
- Always parenthesize nested calls in value and condition positions (`add(double(n), 1)`, `fork test, is-above(x, 0)`).
- Strings use single quotes with `{expr}` interpolation (`'hello {name}'`). Concatenate text with interpolation, never `add`. Use indented `text` blocks for multi-line strings (never `\n`-escaped single-line blobs), and indented `role <language>` (`typescript`, `rust`, `swift`, `kotlin`, `code`) for verbatim host code.
- Immutable bindings and module constants use `firm <name>, <value>`. Mutable locals use `flex <name>, <value>`, and `save <name>, <value>` reassigns an existing `flex` binding without shadowing inside inner blocks.
- Dot-member access reads fields and dynamic indices (`user.name`, `items.{index}`). Slash `/` stays for import paths, file paths, globs, URL routes, and math division (never `user/name`).
- Imports: `load @term/base/list` with `find get`, or `load @term/base/list, find get, name fetch-item` (never `find get as fetch-item`).
- Types: single-argument generics stay inline (`like list, like text` or `like list text`). Multi-argument generics take comma-separated arguments (`like hash text, number`) or indented sibling `like` children (`like hash` with indented `like text` and `like number`).
- Hash literals use `make hash` with indented `save 'key', value` entries, never `bind`.
- Forms, traits, and tasks: `form` defines records (`link` fields, `slot` positional fields) or tagged unions (`case` arms), declares generic type parameters with `suit <param>` (optional `need <mask>`), and implements traits inline with `wear <mask>`. Construct with `make user` + `bind field, value` (or `make ok, bind value, value`). `task` takes optional `suit` type parameters, `take` parameters (trailing `mark rest` for variadics, `rest xs` at call sites), a standalone `like` return type, and returns with `back value`.
- Calls: use positional calls `foo(a, b)` for 1 or 2 clear arguments and named `bind` arguments for 3 or more arguments or non-obvious flags. A bare task name `foo` is the function value, while `foo()` calls it. Built-in operators (`add`, `subtract`, `multiply`, `divide`, `modulo`, `is-equal`, `is-unequal`, `is-below`, `is-above`, `is-minimum`, `is-maximum`, `and`, `or`, `not`, with variadic `or`/`and` on 2+ operands) need no `load`.
- Branching and matching: `fork test, cond` with `hold`, optional `hook test, cond`, and `miss`. `sift value` matches every `case` exhaustively (or finishes with `miss`) and unpacks fields with exact `link field` (or `link field, name local`).
- Loops: `walk items` (`take item`), `walk size` (`take index`, `bind base, 0`, `bind head, count`, `hook next`), or `walk test` (`hook test, cond`, `hook hold`). `turn next` continues and `halt` breaks.
- Async: mark async tasks `mark async`. Calling a `mark async` Term task awaits automatically without `wait`. A higher-order task parameter accepting an async callback must carry `mark async` inside its `like task` type. Only unmarked host promises (`dock load`) require `wait`. Use `tick f(x)` to spawn without waiting.
- Built-in value heads (`text`, `code`, `read`, `make`, `bind`, `link`, `wait`, `hook`, `term`) match before local names, so read a colliding local as `read name`.
- Exceptions: raise with `halt <form>` or `halt 'message'`, catch with `fork` + `mark unsafe` followed by `halt take` and `take problem`. Exception names are nouns (`absence`, `excess`), never `-error`.
- Contracts and proofs: `have <pred>` preconditions, `must <pred>` postconditions (`back`) or loop invariants, `down <expr>` termination measures, and `rule <name>` theorems with `seat`, `have`, `find`, and `show`.
- Declarative DSLs first: `hook <verb>` for CLIs, `hook /path` for HTTP routes, `view` and `style` for UI/CSS, `tree`/`fuse` for templates, `mine`/`mint` for grammars, and grammar literals (`math(...)`, `glob(...)`, `pattern(...)`, `query(...)`, `schedule(...)`).

### Agent verification loop

1. Inspect symbols and patch hashes with `term serve mcp` (`term_context`, `term_speculate`, `term_patch`) or `term show symbol <name> --format json`.
2. Draft uncertain expressions with `hole` to see expected types and matching in-scope bindings.
3. Check and apply compiler-verified `sure` fixes with `term check <file> --format json --fix`, then run `term build`, `term test` (native-default execution in 4.0.0), and `term prove` (`--lean` for Lean 4 cross-check, `--lock-specs <lock.json>` for immutable human-owned specs).
4. Audit capability drift with `term list --json > tmp/before.json` and `term list --diff tmp/before.json --strict`.

## Part 2: Compiler Contributors

### Packages

Every package lives under `deck/` and is named by the `deck <name>` line of its own `deck.term` (never by `package.json`).

| package | path | what it is |
| --- | --- | --- |
| `@term/application` | `deck/application/` | web SSR/signals, HTTP routing, Canvas/2D/3D, Compose, UIKit, terminal |
| `@term/audit` | `deck/audit/` | dependency, code, and security advisory scanning |
| `@term/base` | `deck/base/` | the standard library |
| `@term/benchmark` | `deck/benchmark/` | the `term benchmark compare` cross-backend benchmark runner |
| `@term/command` | `deck/command/` | the CLI, built to `host/native/term` and `host/line.js` |
| `@term/compiler` | `deck/compiler/` | parser, mill, type checker, proof kernel, IR optimizer, target emitters |
| `@term/data` | `deck/data/` | the data dialect, JSON and binary codecs, typed encode/decode |
| `@term/grammar` | `deck/grammar/` | tree dialects, text/binary format readers, ahead-of-time grammar compiler |
| `@term/interface` | `deck/interface/` | headless UI components, layout, styling, accessibility |
| `@term/language-server` | `deck/language-server/` | LSP server and VS Code extension |
| `@term/native` | `deck/native/` | native desktop and mobile webview shell (window, bridge, device APIs) |
| `@term/package` | `deck/package/` | package manager, manifests, lockfiles, signed OCI bundles |
| `@term/platform` | `deck/platform/` | platform bindings, typed handles for host APIs |
| `@term/test` | `deck/test/` | test, property checking, differential fuzzing, and SMT helpers |

### Repository paths

| what | path |
| --- | --- |
| compiler, parser, checker, backends | `deck/compiler/code/`, `parser/`, `check/`, `compile/` |
| CLI entry, build driver, test runner | `deck/command/code/line/base.term`, `deck/command/code/work/` |
| built CLI | `host/native/term` (native Rust), `host/line.js` (Node bundle) |
| stdlib types, traits, platform impls, tests | `deck/base/code/*.term`, `code/mask/`, `code/native/<platform>/`, `deck/base/test/` |
| gate and tooling | `task/` and `task/term/` (`test.ts`, `line-lock.ts`, `self-contained.ts`, `root.ts`) |

### Commands

| task | command |
| --- | --- |
| install workspace dependencies | `pnpm install:all` |
| rebuild CLI bundles after compiler or CLI edits | `pnpm make:cli` (takes the line lock, runs `make:port` first) |
| build native Rust CLI (`host/native/term`) | `pnpm make:native` (after `pnpm make:cli`) |
| hold the line lock while editing a live compiler `.term` | `node task/term/line-lock.ts take --by <item>`, then `free --by <item>` |
| build one package | `pnpm --dir deck/<name> exec node "$PWD/host/line.js" build` |
| build the stdlib | `pnpm --dir deck/base exec node "$PWD/host/line.js" build --trees` |
| test one package | `pnpm --dir deck/<name> exec node "$PWD/host/line.js" test` |
| run every test suite | `pnpm term:test` (`--only <substr>` for a subset, `--fresh` ignores cache, `--list` lists suites) |
| verify self-hosting floor | `pnpm term:floor` |
| verify TS and Rust fixpoint | `pnpm term:fixpoint` |
| verify no path leaves the repository | `pnpm term:self-contained` |
| release | `pnpm term:release` (reads `GHCR_TOKEN` or `TERM_OCI_TOKEN`, `TERM_MACHINE_MODULE`, `TERM_RELEASE_REGISTRY`) |

Environment variables read by repo tools: `TERM_ROOT` (the root), `TERM_PARENT_ROOT` (an enclosing checkout, only for tools that read one), and `TERM_ZONE` (the zone command, else `zone` on `PATH`).

### Compiler internals and legacy `mark base` rules

- Files opted into verbose base spelling via `mark base` inside `role code` write `send back, read x`, `text 'hello'`, `code 42`, `read x`, `call add, read(a), read(b)`, and `fork test` / `hook test` / `hook hold` / `hook miss`. Prefer concise default syntax for all new code.
- A numeric literal is never a method receiver. Write `subtract(24, x)`.
- Re-raising errors: `halt kink` passes a callee's exception on unchanged, and `halt kink, e` inside a `halt take` handler re-raises the caught `e`.
- Metadata is always `mark` (`mark async`, `mark private`, `mark unsafe`, `mark draft`, `mark open`, `mark base`). Never write `note` as metadata, never write `mark native` under a `dock load`, and never use `mark x` as a variable.
- Native host interop: `dock load` with `load 'node:fs/promises', name fs-promise`, then `fs-promise.read-file(...)`. Public stdlib modules load `.../native/{platform}/<name>`.
- Theorem variables are `seat <name>, like <type>` inside a `rule`. A proof is a `task` or `rule` body, never `test <name>`.
- Types: `like unknown` is gradual, `like dynamic` is the host's `any`, mixed lists use `like list, like unknown`, and generic forms apply their own arguments (`like linked-list t`).
- Templates: `fuse` / `tree` substitute parameters by `{param}` (use `{param}` inside `role <lang>` blocks for `bind` templates, never `$param`).
- Data files containing only `firm`, `list`, `mesh`, `tree`, `fuse`, and literals compile to JSON.

### File resolution

`./foo/bar` tries `bar.term`, `bar/base.term`, and `bar/note.term`. A package path `@scope/name/<path>` resolves in the code root first, then the package root. One function decides it in `deck/compiler/code/resolve.term` (and bootstrap mirrors). Prefer `foo.term` over `foo/base.term`.

### Naming

- `kebab-case` for folders and files (C and Xcode files excepted).
- A task is a verb (`make-text`). A form, view, or value is a noun. Tasks are never namespaced (`task make`).
- No redundant suffixes on forms (`form command`).
- A name is scoped to its module and reaches others only through `load` / `find`. Never rename to dodge a collision.
- Functions with 2 or more parameters in TypeScript tooling take one options object.

### On disk

Everything Term keeps lives under `.base/@term/code/`, built in one place (`projectHome`, `userHome`). Environment variables are `TERM_*`, never a bare `TERM`. All ephemeral test or scratch files belong in `tmp/` inside the repository.

### Never

- Grep or glob the whole repository without scoping to a folder.
- Trust `term check` alone. Only `term build` proves a whole module graph compiles.
- Use `take` inside a `load`, or `find X as Y`.
- Use `term` for strings, or any manifest/module extension other than `.term`.
- Name a task with a module prefix.
- Add user docs to this repository. User docs go to the `term.surf` site.
- Commit an absolute path, a home path into one machine, or a path that climbs out of the root (`pnpm term:self-contained` fails on one, and any fake root a test needs goes in `task/term/self-contained.allow`).

### Always

- Rebuild with `pnpm make:cli` (and `pnpm make:native` when testing the native binary) after editing compiler or CLI code, or you measure a stale binary.
- Run `pnpm term:test` before finishing compiler work.
- Treat a rise in error count after a fix as revelation. Read the new errors first.
- Hold the line lock (`node task/term/line-lock.ts take --by <item>`) while editing a live compiler `.term` file.
