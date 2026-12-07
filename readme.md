<br/>
<br/>
<br/>
<br/>
<br/>
<br/>
<br/>

<p align='center'>
  <img src='https://github.com/cluesurf/term/blob/make/view/term.svg?raw=true' height='192'>
</p>

<h3 align='center'>
  term
</h3>
<p align='center'>
  <b>T</b>yped <b>E</b>xpressions for <b>R</b>eliable <b>M</b>odels
</p>

<br/>
<br/>
<br/>

## Introduction

**Term** is a programming language built around two ideas: write application logic once in indented `.tree` files, and prove safety rules before the code runs. One source compiles to readable TypeScript, Rust, Swift, and Kotlin for web, server, desktop, and mobile apps, with no virtual machine or custom rendering engine underneath.

The same toolchain checks every list read, division by zero, loop termination, and user-written `rule` through `term hold`, and `term hold --lean` exports kernel-checked claims to Lean 4 (an independent proof assistant) to verify them a second time. Starting in Term 3.0, the compiler, command-line tool, package manager, language server, and test suites are written in Term itself and ship as a native Rust binary that starts in milliseconds.

- **[term.surf](https://term.surf)**: official website and overview
- **[term.surf/guides](https://term.surf/guides)**: complete guides, runnable examples, language reference, and compiler architecture
- **[term.surf/explore!](https://term.surf/explore!)**: live browser playground compiling `.tree` to TypeScript, Rust, Swift, and Kotlin as you type
- **[term.surf/packages](https://term.surf/packages)**: signed package index with versions, digests, and signing keys

## One source for four platforms

Shipping an app across a server, a browser, iOS, and Android normally means maintaining four separate codebases whose types and edge cases drift apart one fix at a time. In Term you write the data shape and logic once. Here `form` declares a tagged union with named `case`s, `task` declares a function, `sift` matches each case, and `back` returns the result:

```tree
form shape
  case square
    link side, like number
  case rectangle
    link width, like number
    link height, like number

task area
  take s, like shape

  like number

  sift s
    case square
      back multiply(side, side)
    case rectangle
      back multiply(width, height)
```

`term make --emit <backend>` emits each platform's own construct, and [Explore](https://term.surf/explore!) compiles a program to all four targets in the browser as you type. Every target stops on integer overflow rather than wrapping silently: TypeScript checks against JavaScript's exact safe-integer limit (`2^53 - 1`) with `__termInt`, while Rust, Swift, and Kotlin stop on signed 64-bit overflow (`checked_mul` on Rust, `termMultiply` over `multipliedReportingOverflow` on Swift, and `Math.multiplyExact` through `termMultiply` on Kotlin).

TypeScript emits a discriminated union and a branch on `form`:

```ts
export type Shape =
  | { form: "square"; side: number }
  | { form: "rectangle"; width: number; height: number }

export function area(s: Shape): number {
  if (s.form === "square") {
    const side = s.side
    return __termInt(side * side)
  } else {
    const width = s.width
    const height = s.height
    return __termInt(width * height)
  }
}
```

Rust emits an `enum` and a `match`:

```rust
enum Shape {
    Square { side: i64 },
    Rectangle { width: i64, height: i64 }
}

fn area(s: &Shape) -> i64 {
    match s {
        Shape::Square { side } => {
            let side = *side;
            i64::checked_mul(side, side).expect("excess: a number past i64")
        }
        Shape::Rectangle { width, height } => {
            let width = *width;
            let height = *height;
            i64::checked_mul(width, height).expect("excess: a number past i64")
        }
    }
}
```

Swift emits an `enum` with associated values and a `switch`:

```swift
enum Shape {
  case square(side: Int)
  case rectangle(width: Int, height: Int)
}

func area(_ s: Shape) -> Int {
  switch s {
    case let .square(side):
      return (termMultiply(side, side))
    case let .rectangle(width, height):
      return (termMultiply(width, height))
  }
}
```

Kotlin emits a `sealed class` and a `when`:

```kotlin
sealed class Shape
data class ShapeSquare(val side: Long) : Shape()
data class ShapeRectangle(val width: Long, val height: Long) : Shape()

fun area(s: Shape): Long {
    when (s) {
        is ShapeSquare -> {
            val side = s.side
            return termMultiply(side, side)
        }
        is ShapeRectangle -> {
            val width = s.width
            val height = s.height
            return termMultiply(width, height)
        }
    }
    throw IllegalStateException("unreachable")
}
```

Xcode builds the Swift directly, Gradle builds the Kotlin directly, and Cargo builds the Rust directly. Instead of shipping a cross-platform rendering engine like Flutter, Term lowers into each platform's own compiler and native UI controls.

## Proofs before code runs

A unit test checks a program on the inputs someone thought to write. `term hold` checks whether any input at all can make a list read fall out of bounds, divide by zero, or fail to terminate a loop. Here `items/0` reads index 0 of `items`, and `save` binds a local variable:

```tree
task first
  take items, like list, like number

  like number

  back items/0

task newest
  like number

  save scores, make list
  back first(scores)
```

`term make` compiles this without stopping because `first` works on any non-empty list and pushes the non-empty obligation onto its callers. `newest` passes an empty list, so `term hold` rejects the call and points to the exact line:

```
✗ prove This read is not shown to be inside the list: it does not follow from
  what is known here unproven
  file code/scores.tree:12:8
  11 │   save scores, make list
  12 │   back first(scores)
     │        ━━━━━━━━━━━━
  next add the assumption it needs (e.g. a natural-number bound), or weaken the
    claim
✗ hold Does not hold
  33ms · 0/1 obligations proven · 0 in the baseline ·
    1 not proven and not in hold.json
```

Give `scores` two numbers and run `term hold` again:

```tree
task first
  take items, like list, like number

  like number

  back items/0

task newest
  like number

  save scores, make list, 80, 92
  back first(scores)
```

```
✓ hold Holds
  203ms · 1/1 obligations proven · 0 in the baseline
```

No test was written for either case. `term hold` checks list bounds, non-zero divisors, and loop termination automatically (plus fixed-width integer bounds when `TERM_WIDTH_RANGES=1` is set). Any domain invariant beyond those is written as a `rule` and checked by the same proof checker.

What the checker proves versus what runs at run time:

- **Statically proven by `term hold`:** list bounds, non-zero divisors, loop termination, function contracts (`have` and `must`), loop invariants, and explicit `rule` laws (within Term's standard axiom ledger, honoring any recorded baseline entries in `hold.json`). `term hold --lean` exports single-term kernel claims (rules without `show`) to Lean 4 and fails if Lean reports any axioms under `#print axioms`.
- **Checked at run time:** integer overflow stops the program without being catchable (`__termInt` past `2^53 - 1` on TypeScript, `checked_*` panic on Rust, `termStop` writing stderr and calling `exit(1)` on Swift, `TermStop` on Kotlin). Integer division or remainder by zero raises a catchable `TermException` of form `defect` on TypeScript and Kotlin, while Rust panics and Swift traps on bare `/` and `%`.
- **Trusted:** native host bindings (`dock load`), uncertified polynomial solvers (Sturm sequences and cylindrical algebraic decomposition, whereas linear refutation and sum-of-squares certificates are replayed by a separate verifier), and each platform's own compiler (`tsc`, `rustc`, `swiftc`, `kotlinc`).

## Install

Install `term` on macOS or Linux with one shell command:

```sh
eval "$(curl -fsSL https://term.surf/load | sh)"
```

Or with Homebrew:

```sh
brew install cluesurf/tool/term
```

Other platforms use the same signed release (`@term/code` from `ghcr.io/cluesurf/term/code`, built for `darwin-arm64`, `darwin-x64`, `linux-x64`, `linux-arm64`, `windows-x64`, and `windows-arm64`):

| platform | install |
| --- | --- |
| Windows PowerShell | `irm https://term.surf/load.ps1 \| iex` |
| Debian or Ubuntu | signed `apt` repo at `https://term.surf/apt/term.list` |
| Fedora or RHEL | signed `dnf` repo at `https://term.surf/rpm/term.repo` |

Every installer checks the release SHA-256 digest and verifies the signature against the `@term` key set before placing `term` on your `PATH` (under `~/.base/@term/code/call/term`). Set `TERM_LOAD_PATH=0` to skip shell profile edits. Running JavaScript or TypeScript targets requires Node.js 22.3 or newer.

Manage multiple versions side by side per project:

```sh
term --version          # 3.0.0
term self need 3.0.0    # pin the project's toolchain in deck.tree and lock.tree
term self update        # install the newest verified release beside the current one
term self back          # switch back to the previous release with no download
```

See [Install](https://term.surf/guides/basics/install) for full `apt`, `dnf`, and Windows steps.

## Quick start

The commands a project uses from day one:

```sh
term wake hello          # scaffold a new project in ./hello
cd hello
term boot                # build and run, rebuilding on every save
term make                # compile the project
term test                # run tests and laws
term hold                # verify bounds, divisors, termination, and rules
term walk                # open the interactive REPL
term save @scope/name    # add and install a dependency
term load                # install dependencies pinned in lock.tree
term --help              # list every command
```

A program starts at `task boot` inside `code/boot.tree`:

```tree
load @term/base/console
  find log

task greet
  take name, like text

  like text

  back <hello, {name}>

task boot
  mark async
  log <hello from term>
  log greet(<ada>)
```

Running `term boot` builds the project and executes `boot`:

```
● boot hello
  term 3.0.0 · development
✓ build code/boot.tree
  124ms
● log hello
  ⇒ hello from term
    hello, ada
✓ boot Done
  up 148ms
```

Passing a number where `text` is expected stops the build with a stable error code, source span, and fix hint:

```
✗ check Argument: expected text, found number type-mismatch
  file code/boot.tree:14:13
  13 │   log <hello from term>
  14 │   log greet(36)
     │             ━━
  next make the value match the expected type, or adjust the annotation
```

## Reading Term syntax

Every `.tree` file parses into the same indentation tree using three layout rules:

- **A space** nests the next word under the word before it.
- **A comma** closes one level so what follows is a sibling of the item before it (a comma right after a literal or closed call stays at that level).
- **An indent** makes the indented line a child of the line above it.

Text literals sit inside `<...>` with `{x}` interpolation (or `<<...>>` for raw text with no escapes), `#` starts a comment, `a/b` walks into a record field or list index, and arithmetic and comparisons are ordinary calls (`add(a, b)`, `is-above(a, 10)`) with no infix operators.

Translating familiar concepts from TypeScript, Rust, or Python:

| concept | Term spelling | example |
| --- | --- | --- |
| function and return | `task`, `take`, `back` | `task double` / `take n, like number` / `back add(n, n)` |
| variable and constant | `save`, `host` | `save total, 0` / `host tax, 2` |
| struct or tagged union | `form` with `link` or `case` | `form user` / `link name, like text` |
| construct and match | `make`, `bind`, `sift` | `make user` / `bind name, <ada>` / `sift s` |
| branch | `fork test`, `hold`, `hook test`, `miss` | `fork test, is-above(n, 0)` |
| loop | `walk`, `walk size`, `walk test` | `walk items` / `take x` |
| exception and guard | `halt`, `fork` + `mark unsafe` + `halt take` | `halt absence, bind thing, <id>` |
| import | `load`, `find` | `load @term/base/list` / `find length` |
| generics and traits | `head`, `mask`, `wear` | `head t, need scorer` |
| async and spawn | `mark async`, `tick` | `tick write-log(line)` |
| ownership and hiding | `mark sole`, `mark hide`, `mark private` | `mark sole` |
| proofs and contracts | `rule`, `seat`, `show`, `have`, `must`, `down` | `have is-above(n, 0)` |
| compile-time templates | `tree`, `fuse` | `fuse is-tag, green, 1` |

Term has two equivalent spellings of one language. **Lean** (shown above) drops words the parser can infer (`text`, `code`, `read`, `call`), while **Base** writes every tree node explicitly (`save sum, code 0`, `send back, read sum`). Both lower to identical output. See [Syntax](https://term.surf/guides/language/syntax).

## How the compiler works

Every `.tree` file moves through five stages:

```
.tree source
    ↓
@term/compiler: parse -> mill -> resolve -> check -> emit
    ├─→ TypeScript   Node, browsers, Cloudflare Workers
    ├─→ Rust         macOS, Linux, Windows, native CLIs
    ├─→ Swift        macOS AppKit, iOS UIKit
    ├─→ Kotlin       Android, Jetpack Compose, JVM
    ├─→ WGSL         GPU compute shaders (numeric fragment, experimental)
    └─→ HVM          parallel reduction for pure functions (experimental)
```

1. **Parse:** an error-recovering parser turns indented text into a generic concrete tree while keeping whitespace and comments intact for `term form`.
2. **Mill:** a role grammar (`mine.tree` and `mint.tree`) lowers that tree into typed AST nodes, so code, views, data files, manifests, and binary/text format grammars all share one front-end architecture.
3. **Resolve:** imports, per-file name disambiguation, arity/type overloads, and compile-time `tree`/`fuse` templates resolve across the module graph.
4. **Check:** bidirectional gradual inference checks surface code and elaborates into a dependent type kernel (`deck/compiler/code/check/judging.tree`) with quantitative usage tracking (`mark sole`), algebraic effects (checked `halt` sets), async coloring, and `term hold` proof obligations.
5. **Emit:** shared IR simplification passes (interval analysis, length hoisting, algebraic folding, pruning) feed target emitters that generate idiomatic source per platform. Incremental separate compilation caches per-unit results by content hash.

`term make` emits TypeScript by default. Pass `--env <backend>` to build a whole project for one backend, `--emit <backend>` for a single program (including `--emit wasm` and `--emit llvm` routed through Rust for crate-free programs), or `--target <shell>` to build a native app shell across three families: webview casks (`macos`, `ios`, `android`, `linux`, `windows`), Jetpack Compose (`compose`, `compose-android`), and UIKit (`uikit`). Terminal apps compile as ordinary Node or Rust programs using `@term/application`.

## Self-hosting

Every toolchain package in Term 3.0 is written in `.tree` down to the platform floor (`F1` native host shims, `F2` editor glue, `F5` foreign manifests, and `F6` test oracles), and every test suite under `test/` and `deck/*/test/` runs as pure `.tree` under `term test`.

The compiler compiles itself to both TypeScript and a standalone native Rust CLI binary (`host/native/term`) that runs without Node underneath and starts in ~2 to 8 ms (versus ~130 ms on Node). Anyone can independently verify the self-hosting fixpoint from a fresh clone:

```sh
pnpm term:boot        # fetch the signed stage0 release pinned in boot.tree and verify its digest
pnpm term:fixpoint    # stage0 builds stage1, stage1 builds stage2, compare TS and Rust byte for byte
pnpm term:floor       # confirm zero unported TypeScript toolchain or test files remain
```

Two-substrate parity (`pnpm term:two-substrate`) checks that the Node bundle (`host/line.js`) and the native Rust binary (`host/native/term`) emit identical output across the toolchain, and `pnpm term:repro` verifies reproducible native builds across independent directories.

## Workspace layout

This repository is a monorepo of modular decks under `deck/`. Each deck declares its package name in its own `deck.tree`:

```
.
├── deck/
│   ├── base/             @term/base             standard library (collections, text, numbers, IO, async, crypto, proofs)
│   ├── compiler/         @term/compiler         parser, mill, type checker, proof kernel, IR optimizer, target emitters
│   ├── cli/              @term/cli              command-line interface, build driver, dev server, test & hold runners
│   ├── package/          @term/package          package manager, manifests, lockfiles, OCI artifacts, registry client
│   ├── language-server/  @term/language-server  LSP server and VS Code extension (diagnostics, hover, Proof View)
│   ├── grammar/          @term/grammar          tree dialects, text/binary format readers, AOT grammar compiler
│   ├── data/             @term/data             tree data dialect, JSON & binary tree/code codecs, typed fill/melt
│   ├── application/      @term/application      web SSR/signals, HTTP routing, Canvas/2D/3D, Compose, UIKit, terminal
│   ├── interface/        @term/interface        headless UI components, layout, styling, accessibility
│   ├── native/           @term/native           native desktop & mobile webview shell (window, bridge, device APIs)
│   ├── platform/         @term/platform         typed host API bindings (browser DOM, Node, Apple, Android, Rust)
│   ├── test/             @term/test             testing, property checks, differential compiler fuzzing, SMT helpers
│   ├── benchmark/        @term/benchmark        cross-backend benchmark suite behind term mark
│   └── audit/            @term/audit            dependency, code, and security advisory scanning
├── test/                 cross-cutting .tree test suites (parser, check, compile, cli, native, server)
├── task/                 bootstrap, fixpoint, floor, native build, and release scripts
├── host/                 built CLI bundles (line.js, workers) and native binary (host/native/term)
├── boot.tree             signed OCI trust anchor pinning the stage0 bootstrap release
└── deck.tree             workspace manifest
```

## Editor support

`@term/language-server` speaks the Language Server Protocol over stdio and runs the exact same compiler pipeline as `term make`, so diagnostics in the editor match build failures identically. Features include 150 ms live diagnostics with lint rule codes, hover signatures and inferred types, path and export completion, interactive type holes, go-to-definition, find references, rename, inlay hints, code actions, semantic tokens, and a live `Term: Show Proof` panel in VS Code (`cluesurf.term-code`).

Build and install the VS Code extension from a clone:

```sh
pnpm --dir deck/language-server install --ignore-workspace
pnpm --dir deck/language-server build
pnpm --dir deck/language-server make
pnpm --dir deck/language-server bind
```

See [Editor support](https://term.surf/guides/basics/editor).

## Current limits

| area | current boundary |
| --- | --- |
| WebAssembly and LLVM | `--emit wasm` and `--emit llvm` route through Rust and refuse programs that depend on external crates. Direct emitters are planned |
| Gradual narrowing | runtime narrowing checks at the `unknown` seam are opt-in via `TERM_UNKNOWN_SEAM=1` rather than enabled by default |
| Single-use ownership | `mark sole` handles cannot yet be captured in closures or stored inside generic collections such as `list` |
| Proof solvers | Sturm sequences and cylindrical algebraic decomposition are trusted without external certificates, whereas linear refutation and sum-of-squares proofs are certificate-checked |
| Language features | nested patterns and guards in `sift`, hygienic templates, and third-party package dialects are not yet built |
| Mobile distribution | iOS device archives build with `--team` and simulator runs work end to end, while App Store upload awaits distribution signing |
| Optimization | fixed compiler optimization passes run today, and profile-guided search over alternative target lowerings is planned |

## Building from a clone

Working on Term itself requires Node.js, pnpm, and whichever native toolchains you plan to test (Rust, Swift/Xcode, JDK/Kotlin/Maven, Android SDK). Check or install prerequisites with:

```sh
sh task/dev/bootstrap/start.sh check
sh task/dev/bootstrap/start.sh install --commit
```

Development commands from the repository root:

| task | command |
| --- | --- |
| install workspace dependencies | `pnpm install && pnpm run install:all` |
| rebuild CLI bundles (`host/line.js`) | `pnpm run make:line` |
| build native Rust binary (`host/native/term`) | `pnpm run make:native` |
| run the test suite | `pnpm term:test` (`--only <substr>` for a subset) |
| check the self-hosting floor | `pnpm term:floor` |
| verify TS and Rust fixpoint | `pnpm term:fixpoint` |
| verify repo self-containment | `pnpm term:self-contained` |
| test one package | `pnpm --dir deck/<name> exec node "$PWD/host/line.js" test` |

See [CONTRIBUTING.md](CONTRIBUTING.md) for coding conventions and pull request rules.

## Guides

Full documentation, runnable examples, and compiler architecture deep dives live at [term.surf/guides](https://term.surf/guides):

| section | covers |
| --- | --- |
| [Basics](https://term.surf/guides/basics) | installation, first program, tour, project layout, editor setup |
| [Language](https://term.surf/guides/language) | syntax, values, tasks, forms, matching, errors, modules, async, templates, dialects |
| [Types](https://term.surf/guides/types) | annotations, generics, inference, masks, gradual types, dependent kernel |
| [Proofs](https://term.surf/guides/proofs) | `term hold`, contracts, theorems, induction, indexed families, Lean 4 export |
| [Tests](https://term.surf/guides/tests) | unit tests, laws, property checks, fuzzing, benchmarks |
| [Library](https://term.surf/guides/library) | `@term/base` module by module |
| [Applications](https://term.surf/guides/applications) | web apps, `@term/interface`, `@term/native`, Compose, UIKit, terminal, backends |
| [Parsers](https://term.surf/guides/parsers) | `@term/grammar` text and binary format readers and compiled grammars |
| [Packages](https://term.surf/guides/packages) | `deck.tree`, `lock.tree`, signed OCI artifacts, publishing |
| [Commands](https://term.surf/guides/commands) | one reference page per `term` command |
| [Architecture](https://term.surf/guides/architecture) | compiler internals, kernel, IR passes, emitters, and runtime design |

## License

Copyright 2026 Lance Pollard / <a href='https://clue.surf'>ClueSurf</a>

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.

## ClueSurf

Made by [ClueSurf](https://clue.surf), meditating on the universe.
