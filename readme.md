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
  A reactive modeling language Ψ
</p>

<br/>
<br/>
<br/>

## Introduction

**Term** is a programming and formal modeling language built on one minimal indentation-based Tree syntax (`.term` files). Term is written in itself and compiles through its Rust backend into a standalone native binary that starts fast.

- **Four native targets from one source** compiling to readable TypeScript, Rust, Swift, and Kotlin for web, server, desktop, and mobile apps with no virtual machine or custom rendering engine.
- **Formal modeling built into the base** combining algebraic data types, refinement types, linear ownership, explicit checked errors, and verified invariants checked ahead of time (list bounds, division by zero, loop termination, and custom theorems) with optional Lean 4 export (`term prove --lean`).
- **Customizable embedded syntax and DSLs** defined directly with grammar rules inside `.term` files, letting you design minimal domain languages and data models without external preprocessors.
- **Custom text and binary grammars** written declaratively and compiled straight into optimized target-language parsers and printers.
- **Reactive native UI and device APIs** compiling declarative components and fine-grained reactive state straight to DOM, UIKit, AppKit, Android Views, Jetpack Compose, and terminal grids, alongside typed OS and device bindings.
- **All-in-one toolchain** with built-in testing, formatting, linting, native-parity benchmarking, signed package management, and an LSP language server.

Documentation, the live compiler playground, and the signed package index live on the web.

- **[term.surf](https://term.surf)** for the overview and documentation
- **[term.surf/guides](https://term.surf/guides)** for guides, runnable examples, language reference, and compiler architecture
- **[term.surf/explore!](https://term.surf/explore!)** for the live browser playground compiling `.term` to all four targets as you type
- **[term.surf/packages](https://term.surf/packages)** for the signed package index with versions, checksums, and signing keys
- **[Term for VS Code](https://marketplace.visualstudio.com/items?itemName=cluesurf.term-code)** for `.term` syntax highlighting, snippets, diagnostics, and Proof View (`cluesurf.term-code`)
- **[case/](./case/readme.md)** for four complete runnable reference apps: [`note`](./case/note) (full-stack Todo REST API), [`seek`](./case/seek) (grep CLI search tool), [`flux`](./case/flux) (Game of Life cellular automata), and [`code`](./case/code) (advanced shorthand, math, and embedded grammar showcase)
- **[note/](./note/readme.md)** for concise AI-ready specs covering syntax, types, proofs, stdlib, apps, parsers, interop, and CLI (point any coding agent at `https://github.com/cluesurf/term/blob/make/note/readme.md` or `https://term.surf/llms.txt`)

## Install

Install `term` on macOS or Linux with one shell command (updates `PATH` in the current shell immediately):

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

The shell and PowerShell installers (`term.surf/load` and `load.ps1`) verify the release SHA-256 checksum and signature against the `@term` key set before placing the standalone native `term` binary on your `PATH` under `~/.base/@term/code/call/term` (set `TERM_LOAD_PATH=0` to skip shell profile edits), while Homebrew, `apt`, and `dnf` install into their standard system paths. Term installs and runs with zero Node.js required (Node.js 22.3+ is only needed if you choose to run emitted TypeScript/Node output).

Manage multiple versions side by side per project:

```sh
term --version          # print the active release version
term use 0.3.8          # pin the project's toolchain (or --local / -g)
term upgrade            # upgrade to the newest verified release (or --check)
term show versions      # list installed releases and active pins
```

See [Install](https://term.surf/guides/basics/install) for full `apt`, `dnf`, and Windows steps.

## Built for humans and coding agents

Term is designed so human engineers and coding agents write, preview, patch, and prove one readable source language without giving up native target ecosystems.

### Two-minute agent walkthrough

Take a division task whose contract requires a strictly positive denominator (`code/safe-divide.term`):

```term
task safe-divide
  take numerator, denominator, like number
  lead is-above(denominator, 0)
  like number

  back divide(numerator, denominator)
```

A caller must establish `denominator > 0` before calling `safe-divide`. Accepting a negative denominator avoids division by zero, yet still violates the contract. From a clean shell, a coding agent runs the full loop without reading the repository:

```sh
term teach --print                               # print the single-file concise authoring spec
term check code/safe-divide.term --format json   # structured diagnostics and verified sure fixes
term prove code/safe-divide.term                 # check bounds, divisors, termination, and contracts
term serve mcp                                   # start the 11-tool stdio MCP server
```

Over `term serve mcp`, an agent runs a four-step guarded edit cycle:

1. **`term_context`** returns the target declaration, signatures, contracts, and a SHA-256 hash of the symbol slice within a token budget.
2. **`term_speculate`** previews a proposed replacement without rewriting source files and reports diagnostic, proof-obligation, capability, and signature deltas.
3. **`term_patch`** verifies the expected SHA-256 hash, checks concrete syntax scope against neighboring declarations, and gates disk writes on a passing type check.
4. **`term_prove`** verifies bounds, divisors, termination, and human-owned `--lock-specs` invariants (`case/verified-eval/` separates immutable `spec.term` and `law.term` from agent-editable `proof.term`).

What ships in the toolchain for agents:

- **Concise default syntax**: across 15 selected reference examples in [`case/token-bench/`](./case/token-bench), the measured third Term variant counts `1,591` `o200k_base` tokens (`1,591` `cl100k_base`) versus `1,598` for TypeScript (`1,592` `cl100k_base`) and `1,688` for Rust (`1,673` `cl100k_base`). Term is shorter on 6 of the 15 tasks (measuring reference source length separately from prompts, diagnostics, and repairs). Verbose explicit spelling remains available via `mark base` inside `role code`.
- **Embedded authoring spec and grammar**: `term teach --print` prints the complete concise authoring spec (`term teach <topic> --print` for `syntax`, `proofs`, `dsl`, `stdlib`, `mcp`, or `cli`), and `term show grammar --format gbnf` exports a GBNF grammar for local constrained decoding.
- **Compiler-verified auto-repair (`term check --fix --format json`)**: a seven-tier repair-safety verifier re-checks candidate edits in memory across deterministic `sure` fixes while refusing behavioral rewrites and proof waivers from auto-apply.
- **11-tool native MCP server (`term serve mcp`)**: `term_check`, `term_test`, `term_prove`, `term_inspect`, `term_diff`, `term_format`, `term_fix`, `term_patch` (SHA-256, CST scope, and type-check write guard), `term_speculate` (preview without rewriting source files), `term_context` (budgeted slices with patch hashes), and `term_run` (sandboxed execution with JSONL call traces).
- **Capabilities, replayable proofs, and deterministic worlds**: enforce `mark pure` and `need <capability>` (including `model`), compile-time SQL/shell literal-origin guards, replayable `deck.proof` sidecar bundles (`term prove --emit-proof`, `term verify --replay-only`, `term prove --lock-specs`), deterministic test worlds (`term test --deterministic`), and hash-chained record/replay cassettes (`term run --record`, `term replay --diff`).
- **Reproducible 60-task benchmark harness**: [`case/agent-bench/`](./case/agent-bench) defines 60 graded tasks across `spec-given`, `spec-from-nl`, `iterative-repair`, and `verified-systems` with TypeScript and Rust baselines on the 15 `spec-from-nl` control tasks.

### Runtime and OS confinement requirements

The standalone native `term` CLI runs `check`, `prove`, `format`, `teach`, `build`, `inspect`, `diff`, native-default `run`/`test`, and the MCP tools with zero Node.js required. Executing emitted JavaScript/TypeScript (`--environment node`) or running OS-confined processes via `term_run` and `term run --sandbox` depends on the target runtime and host confinement provider:

| command or tool | runtime dependency | OS confinement provider | when provider is absent |
| --- | --- | --- | --- |
| `term check`, `prove`, `build`, `teach`, `format`, `term_context`, `term_speculate`, `term_patch` | standalone native `term` binary (no Node.js) | compile-time capability and sandbox checks only | not applicable |
| `term run` / `term test` / `term_run` (default native target) | standalone native `term` binary (no Node.js) | macOS Seatbelt (`/usr/bin/sandbox-exec`) or Linux Bubblewrap (`bwrap`) | fails closed (never runs unconfined) |
| `term run --environment node` (macOS / Linux) | Node.js 22.3+ | macOS Seatbelt (`/usr/bin/sandbox-exec`) or Linux Bubblewrap (`bwrap --unshare-all --clearenv`) | fails closed (never runs unconfined) |
| `term run --sandbox=wasm` | `wasmtime` | Wasmtime WASI capability sandbox | fails closed (never runs unconfined) |
| `term run --sandbox` (other OS) | target runtime | unsupported | fails closed with actionable error |

## One source for four platforms

Shipping an app across a server, a browser, iOS, and Android normally means maintaining four separate codebases whose types and edge cases drift apart one fix at a time. In Term you write the data shape and logic once. Here `form` defines a data type with named variants (a tagged union), `link` declares a field, `task` defines a function with `take` parameters and a standalone `like` return type, `sift` matches each variant, and `back` returns the result:

```term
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
      take side
      back multiply(side, side)
    case rectangle
      take width
      take height
      back multiply(width, height)
```

`term build --emit <node|rust|swift|kotlin> <file.term>` prints each platform's own source (`node` emits TypeScript), and [Explore](https://term.surf/explore!) compiles a program to all four targets in the browser as you type. Every target halts on integer overflow rather than wrapping silently.

TypeScript emits a discriminated union and a branch on `form`:

```ts
export type Shape =
  | { form: "square"; side: number }
  | { form: "rectangle"; width: number; height: number }

export function area(s: Shape): number {
  if (s.form === "square") {
    const side = s.side
    const __n0 = side * side; if (
      !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
    ) __termIntStop(__n0); return __n0
  } else {
    const width = s.width
    const height = s.height
    const __n1 = width * height; if (
      !(__n1 <= 9007199254740991 && __n1 >= -9007199254740991)
    ) __termIntStop(__n1); return __n1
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

func area(s: Shape) -> Int {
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

Xcode's `swiftc` builds the Swift directly, `kotlinc` (with Android build tools for APKs) builds the Kotlin directly, and Cargo builds the Rust directly. Instead of shipping a cross-platform rendering engine like Flutter, Term compiles into each platform's own compiler and native UI controls.

## Proofs before code runs

A unit test checks a program on the inputs someone thought to write. `term prove` checks whether any input at all can make a list read fall out of bounds, divide by zero, or fail to terminate a loop. Here `items.0` reads index 0 of `items`, and `firm` binds an immutable local variable:

```term
task first
  take items, like list, like number

  like number

  back items.0

task newest
  like number

  firm scores, make list
  back first(scores)
```

`term build` compiles without running the proof pass, because `first` works on any non-empty list and leaves the non-empty check to its callers. `newest` passes an empty list, so `term prove` rejects the call and points to the exact line:

```
✗ prove This read is not shown to be inside the list: it does not follow from
  what is known here unproven
  file code/scores.term:12:8
  11 │   firm scores, make list
  12 │   back first(scores)
     │        ━━━━━━━━━━━━
  next add the assumption it needs (e.g. a natural-number bound), or weaken the
    claim
✗ prove Does not hold
  33ms · 0/1 obligations proven · 0 in the baseline ·
    1 not proven and not in hold.json
```

Give `scores` two numbers and run `term prove` again:

```term
task first
  take items, like list, like number

  like number

  back items.0

task newest
  like number

  firm scores, make list, 80, 92
  back first(scores)
```

```
✓ prove Holds
  203ms · 1/1 obligations proven · 0 in the baseline
```

No test was written for either case. `term prove` checks list bounds, non-zero divisors, and loop termination automatically (plus fixed-width integer bounds when `TERM_WIDTH_RANGES=1` is set). Any custom invariant beyond those is written as a `rule` and checked by the same proof checker.

What the checker proves versus what runs at run time:

- **Proven ahead of time by `term prove`:** list bounds, non-zero divisors, loop termination (`fall`), function preconditions (`lead`), function guarantees (`land`), loop invariants (`hold`), and explicit `rule` laws (with axioms declared via `mark base`, skipping any recorded gaps listed in a project's `hold.json` baseline while printing a trust summary of impure functions, declared axioms, unverified recursion warnings, and intentionally infinite loops marked `mark roam`). `term prove --lean` exports kernel-only rules (rules proved directly inside the type kernel without solver steps) to Lean 4 and fails if Lean's `#print axioms` reports any axiom at all, including standard Lean axioms.
- **Checked at run time:** integer overflow always halts the program without being catchable (`__termInt` / `__termIntStop` past `2^53 - 1` on TypeScript, `checked_*` panic on Rust, `termStop` writing stderr and calling `exit(1)` on Swift over 64-bit `Int`, and `TermStop` on Kotlin). If code runs without passing `term prove`, integer division or remainder by zero raises a catchable `TermException` of form `defect` on TypeScript and Kotlin, while Rust panics and Swift traps on bare `/` and `%`.
- **Assumed without proof:** native host bindings (`dock load`), non-linear polynomial solvers (Sturm sequences and cylindrical algebraic decomposition, which do not yet emit independently re-checked certificates, unlike the linear refutation and sum-of-squares solvers), and each platform's own compiler (`tsc`, `rustc`, `swiftc`, `kotlinc`).

## How Term differs

Every piece of Term overlaps with existing tools, and the difference is what happens when those pieces live in one language instead of five disconnected stacks.

| comparison | what differs in Term |
| --- | --- |
| Flutter, Dart, and React Native | Flutter ships its own Skia/Impeller rendering engine and Dart VM, and React Native runs a JavaScript runtime over a bridge. Term compiles straight to readable TypeScript, Rust, Swift, and Kotlin and drives each platform's own compiler and native controls (DOM, UIKit, AppKit, Android Views, Jetpack Compose, terminal grids) with no VM or custom renderer. |
| Kotlin Multiplatform and Haxe | Kotlin Multiplatform ties builds to the JVM/Gradle toolchain and leaves UI and proofs outside the language. Haxe focuses on cross-compilation without dependent refinements, termination checking, linear ownership, or native platform UI. Term pairs four native backends with built-in formal verification, linear ownership, reactive native UI, and custom dialects. |
| Lean, Rocq, and Dafny | Interactive theorem provers excel at mathematics and standalone verification, not shipping web, server, iOS, and Android apps with native UI and device APIs. Term keeps a small proof kernel and Lean 4 cross-check (`term prove --lean`) inside the same language you compile to production targets, so you can add proofs incrementally beside ordinary code. |
| Rails, Next.js, and web frameworks | Full-stack web frameworks lock your domain model, routing, and templates into one runtime (Ruby or JavaScript) and leave native mobile, desktop, CLI tools, and formal safety rules to separate codebases. Term compiles web SSR, reactive views, HTTP routes, native mobile and desktop shells, and standalone Rust CLI binaries from one typed model. |
| Writing Rust, Swift, Kotlin, and TypeScript directly | If you ship on one platform and want full access to its native idioms, use that language directly. Term exists both to learn by building a full compiler stack from first principles and to give builders a smaller, customizable language for modeling domain data, defining custom DSLs, proving invariants, and targeting multiple platforms from one source without four drifting rewrites. |
| Why Tree syntax instead of C-style braces | Braces, operator precedence tables, and separate JSON, YAML, TOML, and DSL formats multiply tooling complexity and make domain modeling noisy. One minimal indentation tree lets you express data models, manifests, reactive UI, text and binary grammars, and custom dialects directly inside one parser, formatter, and compiler pipeline. |

## Quick start

The commands a project uses from day one:

```sh
term create hello        # scaffold a new project in ./hello
cd hello
term run                 # build and run (watches and restarts servers on save)
term build               # compile the project into clean host/code/ + host/deck/
term test                # run unit tests and property laws
term prove               # verify bounds, divisors, termination, and rules
term interact            # open the interactive REPL
term check --sandbox pure code/boot.term   # enforce compile-time sandbox gates
term install @scope/name # add and install a dependency
term install             # install dependencies pinned in lock.term
term -h                  # list every command
```

A new project has a flat layout built around `deck.term`, `code/`, and `test/`:

```
hello/
├── deck.term        package name, version, dependencies, and entry point
├── code/
│   └── boot.term    application entry module (and library source files)
├── test/
│   └── boot.term    unit tests and property checks
├── lock.term        pinned dependency versions (written on install)
└── host/            compiled output (host/code/, host/deck/, gitignored)
```

`deck.term` declares the package metadata, entry point, and dependencies (see [case/note](./case/note) for a full runnable todo app with tests and proofs, or [Project layout](https://term.surf/guides/basics/project) for workspaces, custom dialects, and manifest fields):

```term
deck hello
  mark '0.0.1'
  boot ./code/boot
```

A program starts at `task boot` inside `code/boot.term` (text literals sit inside `'...'` with `{name}` interpolation, and `mark async` lets `boot` run asynchronous work):

```term
load @term/base/console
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

Running `term run` builds the project and executes `boot` with clean raw stdout (pass `-v` for step-by-step build and runtime traces):

```
hello from term
hello, ada
```

Passing a number where `text` is expected stops the build with a stable error code, source span, and fix hint:

```
✗ check Argument: expected text, found number type-mismatch
  file code/boot.term:14:13
  13 │   log 'hello from term'
  14 │   log greet(36)
     │             ━━
  next make the value match the expected type, or adjust the annotation
```

## Reading Term syntax

Every `.term` file parses into the same indentation Tree using three layout rules:

- **A space** nests the next word under the word before it.
- **A comma** closes one level so what follows is a sibling of the item before it (a comma right after a literal or closed call stays at that level).
- **An indent** makes the indented line a child of the line above it.

For example, `take name, like text` parses to the exact same tree as:

```term
take
  name
  like
    text
```

Text literals sit inside `'...'` with `{x}` interpolation (indented `text` blocks handle multi-line strings, and indented `role <language>` blocks hold verbatim raw text with zero escaping), `#` starts a comment, `a.b` walks into a record field, method, or list index (while `/` stays for import paths, file paths, globs, URL routes, and math division), and arithmetic and comparisons are ordinary calls (`add(a, b)`, `is-above(a, 10)`) with no infix operators like `+` or `>`.

Translating familiar concepts from TypeScript, Rust, or Python:

| concept | Term spelling | example |
| --- | --- | --- |
| function and return | `task`, `take`, `back` | `task double` / `take n, like number` / `back add(n, n)` |
| bindings and mutation | `firm`, `flex`, `save` | `firm tax, 2` / `flex total, 0` / `save total, 1` |
| struct or tagged union | `form` with `link` or `case` | `form user` / `link name, like text` |
| construct and match | `make`, `bind`, `sift` (with `take`) | `sift s` / `case square` / `take side` |
| branch (if / then / else-if / else) | `case` (single), `fork` / `case` / `miss` | `case is-above(n, 0)` |
| loop | `walk`, `walk case`, `walk size` | `walk items` / `take x` |
| throw and try/catch | `mold`, `halt`, `fork` + `mark unsafe` + `halt take` | `halt absence` / `bind thing, 'id'` |
| test assertions | `test`, `want` | `want is-equal(actual, expected)` |
| import | `load`, `find` | `load @term/base/list` / `find length` |
| generics and traits | `suit`, `mask`, `wear`, `need` | `suit t, need scorer` |
| async and spawn | `mark async`, `tick` | `tick write-log(line)` |
| single-use ownership and visibility | `mark sole`, `mark hide`, `mark private` | `mark sole` |
| proofs and contracts | `rule` (theorem), `lead` (precondition), `fall` (termination), `land` (guarantee), `hold` (claim), `mark base` (axiom), `show` (proof) | `lead is-above(n, 0)` |
| serialization | `lace` | `lace render-item` |
| compile-time templates | `tree`, `fuse` | `fuse is-tag, green, 1` |

Concise spelling (shown above) is the default everywhere in Term. Explicit **Base** spelling (`mark base` inside `role code`) writes every tree node verbosely (`flex sum, code 0`, `send back, read sum`). Both compile to identical output. See [Syntax](https://term.surf/guides/language/syntax).

## How the compiler works

Every `.term` file moves through five stages:

```
.term source
    ↓
@term/compiler: parse -> mill -> resolve -> check -> emit
    ├─→ TypeScript   Node, browsers, Cloudflare Workers
    ├─→ Rust         macOS, Linux, Windows, native CLIs
    ├─→ Swift        macOS AppKit, iOS UIKit
    ├─→ Kotlin       Android, Jetpack Compose, JVM
    ├─→ WGSL         GPU compute shaders (numeric fragment, experimental)
    └─→ HVM          parallel reduction for pure functions (experimental)
```

1. **Parse:** an error-recovering parser turns indented text into a generic concrete tree while keeping whitespace and comments intact for the formatter.
2. **Lower syntax:** a declarative grammar (`mine.term` and `mint.term`) translates that tree into typed syntax nodes (AST), so code, UI views, data files, manifests, and binary/text formats all share one front end.
3. **Resolve:** imports, per-file name disambiguation, argument-count and type overloads, and compile-time templates resolve across the module graph.
4. **Check:** infers missing types, verifies every expression inside a small dependent type kernel (types that can depend on values, such as list length, in `deck/compiler/code/check/judging.term`), tracks linear ownership, checks which errors and async calls a function can trigger, and collects proof obligations for `term prove`.
5. **Emit:** shared intermediate representation (IR) optimization passes (folding constants, narrowing numeric ranges, hoisting list lengths, removing dead branches) feed target emitters that generate idiomatic source per platform. Incremental separate compilation caches per-unit results by content hash.

`term build` emits TypeScript by default. Pass `--environment <backend>` to build every program entry of a project for `node`, `rust`, `swift`, or `kotlin`, `--emit <backend> <file.term>` for a single program (`node` for TypeScript, `rust`, `swift`, `kotlin`, `wgsl`, `hvm`, plus `wasm` and `llvm` routed through Rust for programs without external crates), or `--target <shell>` to build a native app shell across three families: native webview apps (`macos`, `ios`, `android`, `linux`, `windows`), Jetpack Compose (`compose`, `compose-android`), and UIKit (`uikit`). Web, UI, and terminal apps compile as ordinary Node or Rust programs using the `@tree/*` framework decks (`@tree/web`, `@tree/view`, `@tree/terminal`, `@tree/graphics`, and sibling packages).

## Self-hosting

The compiler, CLI, package manager, language server, and standard library implementations live in `.term` down to the thin platform boundary (native host bindings, editor glue, foreign package manifests, external reference tests, and thin TypeScript interop faces), and every test suite under `test/` and the workspace decks (`deck.term`) runs as pure `.term` under `term test`.

The compiler compiles itself to both TypeScript and a standalone native Rust CLI binary (`host/native/term`) that runs without Node underneath and starts in ~2 to 8 ms (versus ~130 ms on Node). In a bootstrapped checkout (with compiled workspace ports and the pinned stage0 compiler available under `~/.base/@term/code/stage0/`), verify the self-hosting fixpoint (that the compiler reproduces itself byte for byte) with:

```sh
pnpm term:boot            # fetch and verify the signed stage0 release in boot.term and run the full fixpoint chain
pnpm term:fixpoint        # stage0 builds stage1, stage1 builds stage2, compare TS and Rust byte for byte
pnpm term:floor           # verify non-.term files stay within the self-hosting floor baseline (0 unported under test/)
```

After running `pnpm make:cli` and `pnpm make:native`, cross-runtime parity (`pnpm term:two-substrate`) checks that the Node bundle (`host/line.js`) and the native Rust binary (`host/native/term`) emit identical output across the toolchain, and `pnpm term:repro` (after `pnpm make:cli`) verifies reproducible native builds across independent directories.

## Workspace layout

This repository is a monorepo of modular decks under `deck/`. Each workspace deck in `deck.term` declares its package name in its own `deck.term`:

```
.
├── deck/
│   ├── base/             @term/base             standard library (collections, text, numbers, IO, async, crypto, proofs)
│   ├── compiler/         @term/compiler         parser, mill, type checker, proof kernel, IR optimizer, target emitters
│   ├── command/          @term/command          command-line interface, build driver, dev server, test & prove runners
│   ├── package/          @term/package          package manager, manifests, lockfiles, signed container-registry (OCI) bundles, registry client
│   ├── language-server/  @term/language-server  LSP server and VS Code extension (diagnostics, hover, Proof View)
│   ├── grammar/          @term/grammar          single-grammar multi-mode mills, text/binary format readers, ahead-of-time grammar compiler
│   ├── data/             @term/data             tree data dialect, JSON & binary codecs, typed encode/decode (fill/melt)
│   ├── math/             @term/math             symbolic math, linear algebra, and numeric libraries
│   ├── proof/            @term/proof            proof libraries, tactics, and certified solver bridges
│   ├── runtime/          @term/runtime          shared execution runtime helpers across backends
│   ├── device/           @term/device           typed hardware, sensor, and OS device interfaces
│   ├── native/           @term/native           native desktop & mobile webview shell (window, bridge, device APIs)
│   ├── platform/         @term/platform         typed host API bindings (browser DOM, Node, Apple, Android, Rust)
│   ├── test/             @term/test             testing, property checks, differential compiler fuzzing, constraint-solver (SMT) helpers
│   ├── benchmark/        @term/benchmark        the `term benchmark compare` cross-backend benchmark runner
│   └── audit/            @term/audit            dependency, code, and security advisory scanning
├── test/                 cross-cutting .term test suites (parser, check, compile, cli, native, server)
├── task/                 bootstrap, fixpoint, floor, native build, and release scripts
├── host/                 generated CLI bundles (line.js, workers) and native binary (host/native/term)
├── boot.term             signed manifest pinning the stage0 bootstrap release
└── deck.term             workspace manifest
```

Framework and domain packages (web SSR/routing, UI components, 2D/3D graphics, security, databases, AI, and infrastructure) live in the companion `@tree/*` repository (`cluesurf/tree`).

## Editor support

`@term/language-server` speaks the Language Server Protocol over stdio and runs the exact same compiler pipeline as `term build`, so diagnostics in the editor match build failures identically. Features include live diagnostics with lint rule codes, hover types, path and export completion, interactive type holes, go-to-definition, find references, rename, code actions, and a live `Term: Show Proof` panel in VS Code ([Term for VS Code](https://marketplace.visualstudio.com/items?itemName=cluesurf.term-code), `cluesurf.term-code`).

Install from the [Visual Studio Code Marketplace](https://marketplace.visualstudio.com/items?itemName=cluesurf.term-code):

```sh
code --install-extension cluesurf.term-code
```

Or build and install the VS Code extension from a bootstrapped checkout (first installing dependencies and building `host/line.js` and the workspace packages at the repository root):

```sh
pnpm install:all
pnpm make:cli
pnpm --dir deck/language-server build
pnpm --dir deck/language-server make
pnpm --dir deck/language-server bind
```

See [Editor support](https://term.surf/guides/basics/editor).

## Current limits

| area | current boundary |
| --- | --- |
| WebAssembly and LLVM | `--emit wasm` and `--emit llvm` route through Rust and refuse programs that depend on external crates. Direct emitters are planned |
| Gradual narrowing | compile-time narrowing checks where untyped `unknown` values enter typed code (requiring pattern matching or type guards) are opt-in via `TERM_UNKNOWN_SEAM=1` rather than enabled by default |
| Linear ownership | single-use linear handles cannot yet be captured in closures or stored inside generic collections such as lists |
| Proof solvers | non-linear polynomial solvers (Sturm sequences and cylindrical algebraic decomposition) are assumed correct without replaying an external proof certificate, while linear refutation and sum-of-squares proofs are independently re-checked |
| Language features | nested patterns and match guards, hygienic templates, and third-party package dialects are not yet built |
| Mobile distribution | iOS device archives build with `--team` and simulator runs work end to end, while App Store upload awaits distribution signing |
| Optimization | fixed compiler optimization passes run today, and profile-guided search over alternative code translations is planned |

## Building from a clone

Working on Term itself requires [Node.js](https://nodejs.org/en/download) 22.18 or newer, [pnpm](https://pnpm.io/installation), and [Rust](https://rustup.rs/) (`rustup` and `cargo`) for the native CLI, plus whichever target toolchains you plan to test: [Swift](https://www.swift.org/install/) and [Xcode](https://developer.apple.com/xcode/) (macOS/iOS), [JDK](https://adoptium.net/), [Kotlin](https://kotlinlang.org/docs/command-line.html), and [Maven](https://maven.apache.org/install.html), the [Android SDK](https://developer.android.com/studio), and optionally [Lean 4](https://lean-lang.org/install/) for `--lean` suites.

Building the compiler from source (`pnpm make:cli`) requires the pinned stage0 compiler at `~/.base/@term/code/stage0/<id>/compile.mjs` matching `task/stage0.json`. On a cold fresh clone without stage0 cached yet, place `term/host/compile.mjs` from the matching signed `@term/code` release tarball at that path (in an already-bootstrapped checkout with compiled workspace ports, `pnpm term:boot --install` or `pnpm stage0:pin` installs it directly).

Development commands from the repository root:

| task | command |
| --- | --- |
| install workspace dependencies | `pnpm install:all` |
| rebuild CLI bundles (`host/line.js`) | `pnpm make:cli` |
| check native toolchains (after `make:cli`) | `sh task/dev/bootstrap/start.sh check` |
| build native Rust binary (`host/native/term`, after `make:cli`) | `pnpm make:native` |
| run the test suite | `pnpm term:test` (`--only <substr>` for a subset) |
| check the self-hosting floor | `pnpm term:floor` |
| verify TS and Rust fixpoint | `pnpm term:fixpoint` |
| verify repo self-containment | `pnpm term:self-contained` |
| test one package | `pnpm --dir deck/<name> exec node "$PWD/host/line.js" test` |

See [CONTRIBUTING.md](CONTRIBUTING.md) for coding conventions and pull request rules.

## Guides

Full documentation, runnable examples, and compiler architecture guides live at [term.surf/guides](https://term.surf/guides):

| section | covers |
| --- | --- |
| [Basics](https://term.surf/guides/basics) | installation, first program, tour, project layout, editor setup |
| [Language](https://term.surf/guides/language) | syntax, values, tasks, forms, matching, errors, modules, async, templates, dialects |
| [Types](https://term.surf/guides/types) | annotations, generics, inference, masks, gradual types, dependent kernel |
| [Proofs](https://term.surf/guides/proofs) | `term prove`, contracts, theorems, induction, indexed families, Lean 4 export |
| [Tests](https://term.surf/guides/tests) | unit tests, laws, property checks, fuzzing, benchmarks |
| [Library](https://term.surf/guides/library) | `@term/base` module by module |
| [Applications](https://term.surf/guides/applications) | web apps, `@tree/*`, `@term/native`, Compose, UIKit, terminal, backends |
| [Parsers](https://term.surf/guides/parsers) | `@term/grammar` text and binary format readers and compiled grammars |
| [Packages](https://term.surf/guides/packages) | `deck.term`, `lock.term`, signed OCI bundles, publishing |
| [Commands](https://term.surf/guides/commands) | one reference page per `term` command |
| [Architecture](https://term.surf/guides/architecture) | compiler internals, kernel, IR passes, emitters, and runtime design |

## License

Copyright 2018-2026 Lance Pollard / <a href='https://clue.surf'>ClueSurf</a>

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
