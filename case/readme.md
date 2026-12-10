# Examples

Four complete reference applications written in pure Term. Each mirrors a familiar kind of software so you can read idiomatic Term side by side with a domain you already know.

| app | familiar counterpart | domain |
| --- | --- | --- |
| [`note`](./note) | TodoMVC and Todoist with a REST API | Full-stack web and native apps |
| [`seek`](./seek) | Simplified `grep` and `ripgrep` | Command-line search tool |
| [`flux`](./flux) | Conway's Game of Life and cellular automata | Simulation and terminal UI |
| [`code`](./code) | Symbolic notebook and shorthand showcase | `math()`, `$...$`, `note`, `glob()`, `pattern()`, `schedule()`, `query()`, and concise idioms |

## Idioms demonstrated

- Declarative CLI schemas with `hook`, `slot`, and `take` (`seek`, `flux`, `code`)
- Declarative web routes (`hook /`) and server-rendered views with unified `bind`, `hook`, and `site` syntax (`note`, `flux`)
- Typed `look` stylesheets using `host` design tokens and `case dark` overrides (`note`, `flux`)
- Compile-time code generation via `tree` and `fuse` (`note`, `seek`, `flux`, `code`)
- Build-time `have`, `must`, and `rule` safety proofs verified by `term prove` (`note`, `seek`, `flux`, `code`)
- Embedded grammar literals (`math()`, `$...$`, `note`, `glob()`, `pattern()`, `schedule()`, `query()`) and verbatim language roles (`code`)

## Common commands

From inside any example folder (`case/note`, `case/seek`, `case/flux`, or `case/code`):

```sh
term install
term check code/<entry>.term
term check --sandbox pure code/<model>.term
term format --check
term test
term prove
term run
term build --emit rust --compile
```

## [`note`](./note)

A full-stack todo app and JSON REST API with persistent storage, server-rendered HTML, `host`-token declarative styles with light and dark themes, build-time safety proofs, and shared views that compile to Web, Rust, iOS UIKit, and Android Jetpack Compose.

## [`seek`](./seek)

A read-only recursive file search CLI built with Term's declarative command-line schema. Supports regular expressions, literal matching, context lines, extension filters, binary file skipping, POSIX exit codes, proven bounds, and single-command native Rust compilation.

## [`flux`](./flux)

Conway's Game of Life and custom birth/survival cellular automata with classic presets, toroidal and bounded grids, ASCII and Unicode terminal rendering, an interactive web UI styled with `host` design tokens, compile-time bounds and population proofs, and identical deterministic output across Node, Rust, Swift, and Kotlin.

## [`code`](./code)

A symbolic notebook and shorthand showcase demonstrating Typst-based `math()` and `$...$` literals with Unicode symbols and live `{expr}` interpolation, executable infix `role note` with dimensional physics units and set/interval algebra, embedded `glob()`, tiered `pattern()`, `schedule()`, and `query()` grammars, verbatim `role typescript`/`rust`/`json`/`code()` scopes, and concise `tree`/`fuse` code generation.
