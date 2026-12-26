<br/>
<br/>
<br/>
<br/>
<br/>
<br/>
<br/>

<p align='center'>
  <img src='https://github.com/cluesurf/fate/blob/make/view/fate.svg?raw=true' height='192'>
</p>

<h3 align='center'>
  fate
</h3>
<p align='center'>
  Self-hosted language with build-time proofs, typed effects, and Lean 4 export
</p>

<br/>
<br/>
<br/>

## Introduction

**Fate** is a self-hosted, statically typed language built on one indentation-based tree syntax (`.fate` files). The compiler is written in Fate and compiles through its Rust backend into a standalone native binary with no Node.js runtime required.

- **Four native targets from one source** compiling to readable TypeScript, Rust, Swift, and Kotlin for web, server, desktop, and mobile apps using each platform's own compiler and native controls, plus experimental restricted-fragment backends (`@fate/machine` Mach-O/ELF64/PE32+ and assembly, direct WebAssembly, direct LLVM IR, WGSL, and GLSL) that report explicit `fragment-gap` errors outside their supported subsets.
- **Build-time proofs and Lean 4 export** verifying list bounds, non-zero divisors, loop and recursive termination, `lead`/`land`/`hold`/`fall` contracts, and `rule` theorems ahead of time via `fate prove`. Linear, ring, SOS, Sturm, and CAD certificates replay in exact arbitrary-precision `big-integer` arithmetic (`cert-tcb.fate`), dual-checked by a SHA-256-sealed 8-primitive micro-kernel (`deck/proof/code/kernel/`), an independent zero-dependency Rust verifier (`deck/verify-rust`), and optional Lean 4 export (`fate prove --lean`).
- **Typed effects and deterministic capability layers** declaring effects with `mask` and `need` so host authority stays explicit and swappable at compile time for deterministic in-memory layers (`memory-fs`, `fixed-clock`, `seeded-random`, `loopback-http`, `fault-disk`), lowering statically on Rust without dynamic vtable dispatch.
- **Declarative grammars and streaming serializers** compiling single-grammar multi-mode `mine`/`mint` parsers (`full`, `stream`, `select`) and `lace` text and binary serializers straight into typed target code.
- **Standalone signed install** shipping notarized macOS binaries and Ed25519-verified OCI releases with an integrated formatter, linter, test runner, fuzzer, profiler, package manager, LSP server, and stdio MCP server.

Documentation, verification boundaries, the live playground, and the signed package index:

- **[fate.surf](https://fate.surf)** for the overview and documentation
- **[fate.surf/guides](https://fate.surf/guides)** for language guides, runnable examples, and compiler architecture
- **[fate.surf/~explore](https://fate.surf/~explore)** for the live browser playground compiling `.fate` to all four targets as you type
- **[fate.surf/packages](https://fate.surf/packages)** for the signed package index with versions, checksums, and signing keys
- **[THREAT_MODEL.md](./THREAT_MODEL.md)** for the three-tier verification architecture, mechanized metatheory scope, and trusted computing base
- **[SECURITY.md](./SECURITY.md)** for responsible disclosure, supported releases, and security boundaries
- **[SKILL.md](./SKILL.md)** for the concise compiler-aligned Fate 4.0+ agent reference
- **[Fate for VS Code](https://marketplace.visualstudio.com/items?itemName=cluesurf.fate-code)** for `.fate` syntax highlighting, diagnostics, and Proof View (`cluesurf.fate-code`)
- **[case/](./case/readme.md)** for complete runnable reference apps: [`note`](./case/note) (full-stack Todo REST API), [`seek`](./case/seek) (grep CLI), [`flux`](./case/flux) (Game of Life), and [`code`](./case/code) (math and embedded grammar showcase)
- **[note/](./note/readme.md)** for detailed language, type, proof, stdlib, parser, interop, and CLI specifications (also indexed at `https://fate.surf/llms.txt`)

## Install

Install `fate` on macOS or Linux:

```sh
curl -fsSL https://fate.surf/load | sh
```

Or install with Homebrew on macOS:

```sh
brew install cluesurf/tool/fate
```

Other platforms use the same signed release (`@fate/code` from `ghcr.io/cluesurf/fate/code`, built for `darwin-arm64`, `darwin-x64`, `linux-x64`, `linux-arm64`, `windows-x64`, and `windows-arm64`):

| platform | install |
| --- | --- |
| Windows PowerShell | `irm https://fate.surf/load.ps1 \| iex` |
| Debian or Ubuntu | signed `apt` repo at `https://fate.surf/apt/fate.list` |
| Fedora or RHEL | signed `dnf` repo at `https://fate.surf/rpm/fate.repo` |

Both `fate.surf/load` and `load.ps1` fail closed: they verify the release SHA-256 digest and Ed25519 signature against the `@fate` key set before placing or running the binary under `~/.base/@fate/code/call/fate` (set `FATE_LOAD_PATH=0` to skip shell profile edits). Homebrew, `apt`, and `dnf` install into standard system paths. macOS binaries carry Apple Developer ID signatures and notarization. Windows binaries do not yet carry EV Authenticode signing, so verify the signed OCI manifest checksum and Ed25519 signature before execution (see [THREAT_MODEL.md](./THREAT_MODEL.md)). Fate runs with zero Node.js required (Node.js 22.3+ is only needed if you run emitted TypeScript/Node output).

Manage multiple toolchain versions per project:

```sh
fate --version          # print the active release version
fate use 0.4.2          # pin the project's toolchain (or --local / -g)
fate upgrade            # upgrade to the newest verified release (or --check)
fate show versions      # list installed releases and active pins
```

See [Install](https://fate.surf/guides/basics/install) for full `apt`, `dnf`, and Windows setup steps.

## Four platforms from one source

Shipping an app across a server, a browser, iOS, and Android normally means maintaining four separate codebases whose data types and edge cases drift apart over time. One Fate model compiles to idiomatic source on all four targets. Here `form` defines a tagged union, `link` declares a field, `task` defines a function with `take` inputs and a standalone `like` return type, `sift` matches each variant exhaustively, and `back` returns the value:

```fate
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

`fate build --emit <node|rust|swift|kotlin> <file.fate>` prints each target's source (`node` emits TypeScript), and [Explore](https://fate.surf/~explore) compiles a program to all four targets in the browser as you type. Every target halts uncatchably on integer overflow rather than wrapping silently.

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
    ) __fateIntStop(__n0); return __n0
  } else {
    const width = s.width
    const height = s.height
    const __n1 = width * height; if (
      !(__n1 <= 9007199254740991 && __n1 >= -9007199254740991)
    ) __fateIntStop(__n1); return __n1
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
      return (fateMultiply(side, side))
    case let .rectangle(width, height):
      return (fateMultiply(width, height))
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
            return fateMultiply(side, side)
        }
        is ShapeRectangle -> {
            val width = s.width
            val height = s.height
            return fateMultiply(width, height)
        }
    }
    throw IllegalStateException("unreachable")
}
```

Xcode's `swiftc` builds the Swift directly, `kotlinc` (with Android build tools for APKs) builds the Kotlin directly, and Cargo builds the Rust directly. Fate delegates to each platform's own compiler and native controls instead of shipping a cross-platform rendering engine or bytecode VM.

## Proofs before code runs

A unit test checks a program on the inputs someone thought to write. `fate prove` checks whether any input can make a list read fall out of bounds, divide by zero, violate a contract, or fail to terminate a loop. Here `items.0` reads index 0 of `items`, and `firm` binds an immutable local:

```fate
task first
  take items, like list, like number

  like number

  back items.0

task newest
  like number

  firm scores, make list
  back first(scores)
```

`fate build` compiles without running the proof gate, because `first` lifts its parameter bounds requirement to callers. `newest` passes an empty list, so `fate prove` rejects the call and highlights the exact line:

```
✗ prove This read is not shown to be inside the list: it does not follow from
  what is known here unproven
  file code/scores.fate:12:8
  11 │   firm scores, make list
  12 │   back first(scores)
     │        ━━━━━━━━━━━━
  next add the assumption it needs (e.g. a natural-number bound), or weaken the
    claim
✗ prove Does not hold
  33ms · 0/1 obligations proven · 0 in the baseline ·
    1 not proven and not in hold.json
```

Supply two elements and run `fate prove` again:

```fate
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

`fate prove` verifies list bounds, non-zero divisors, loop and recursive termination, and default-on fixed-width integer ranges automatically (opt out of width checks with `FATE_WIDTH_RANGES=0`). Custom invariants live in `lead`, `land`, `hold`, `fall`, and `rule` declarations checked by the same proof pipeline.

What is verified before run time versus checked at run time versus trusted (full audit in [THREAT_MODEL.md](./THREAT_MODEL.md)):

- **Verified before run time:** Tier-0 bounds, divisors, and termination, `lead`/`land`/`hold`/`fall` contracts, and `rule`/`show` theorems. Linear, ring, Horner, SOS, Sturm, and CAD certificates replay independently in exact arbitrary-precision `big-integer` arithmetic inside isolated `cert-tcb.fate`. Kernel claims check against a SHA-256-sealed 8-primitive micro-kernel (`deck/proof/code/kernel/`, 1,376 LOC, `KERNEL.lock`) mirrored by an independent zero-dependency Rust verifier (`deck/verify-rust`, 1,800 LOC) and optional Lean 4 export (`fate prove --lean`, failing closed on `sorryAx`, `Classical.choice`, `propext`, or custom axioms).
- **Checked at run time:** Integer overflow halts uncatchably (`__fateInt` / `__fateIntStop` / `__FateStop` past `±(2^53 - 1)` on TypeScript, `checked_*` panic on Rust, `fateStop` + `exit(1)` on Swift over 64-bit `Int`, `FateStop` on Kotlin). Unproven division or remainder by zero raises catchable `FateException` (`defect`) on TypeScript and Kotlin, while Rust panics and Swift traps. OS confinement runs through macOS Seatbelt (`sandbox-exec`), Linux Bubblewrap (`bwrap`), or Wasmtime WASI and fails closed when unavailable.
- **Trusted computing base:** Parser, elaborator, target emitters, `tsc`/`rustc`/`swiftc`/`kotlinc`, foreign `bind` boundaries, declared `mark base` axioms, `mark roam` loops, and wrapped native crypto libraries (`rustls`, `RustCrypto`, `node:crypto`, Apple `CryptoKit`).

## Typed effects and capability layers

Functions declare ambient requirements explicitly with `mask` and `need` rather than reaching directly into global disk, clock, network, or random state. `@fate/base/effect` defines standard capability interfaces (`filesystem-effect`, `clock-effect`, `random-effect`, `http-effect`) with locality rules (`shareable`, `scoped`, `exclusive`).

```fate
load @fate/base/effect
  find clock-effect

task stamp-message
  take label, like text
  need clock-effect
  like text

  firm now, clock-effect.now-epoch-milliseconds()
  back '{label}:{now}'
```

The compiler resolves capability providers topologically at build time, rejects cycles (`provider-cycle`), enforces LIFO cleanup order, confines root-only host authority, and on Rust lowers capability-bearing tasks into statically specialized functions taking `&State` and `&mut State` with zero trait-object vtables. Tests swap live OS authority for deterministic stdlib layers under `@fate/base/capability/*` (`memory-fs`, `fixed-clock`, `seeded-random`, `loopback-http`, `fault-disk`, `deterministic-tasks`) and run deterministically under `fate test --deterministic`.

## Declarative grammars and serializers

One `mine`/`mint` grammar compiles into three execution modes without duplicating rules: full AST parsing, bounded-memory streaming (`mark stream` and `mark emit`), and selective offset-skipping extraction (`want` and `mark seek`). Text and binary writers use the `lace` DSL (`mark layout` for Wadler-Lindig pretty-printing and `mark bytes` for streaming binary serialization) rather than hand-rolled string concatenation loops. See [note/parsers.md](./note/parsers.md).

## How Fate differs

| comparison | what differs in Fate |
| --- | --- |
| Flutter, Dart, and React Native | Flutter ships Skia/Impeller and a Dart VM, and React Native runs a JavaScript runtime over a bridge. Fate compiles to readable TypeScript, Rust, Swift, and Kotlin and drives each platform's own compiler and native controls (DOM, UIKit, AppKit, Android Views, Jetpack Compose, terminal grids) with no VM or custom renderer. |
| Kotlin Multiplatform and Haxe | Kotlin Multiplatform ties builds to JVM/Gradle and leaves formal proofs outside the language. Haxe cross-compiles without dependent refinements, termination checking, linear ownership, or typed capability layers. Fate pairs four native targets with build-time proofs, affine ownership, typed effects, and declarative grammars. |
| Lean, Rocq, and Dafny | Interactive theorem provers target mathematics and standalone verification rather than shipping full-stack web, server, iOS, and Android apps. Fate embeds a small proof kernel, certified exact-BigInt arithmetic replay, and Lean 4 cross-checking (`fate prove --lean`) inside the same language you compile to production targets. |
| Rails, Next.js, and web frameworks | Full-stack web frameworks tie domain models and routing to one runtime and leave mobile, desktop, CLI binaries, and formal safety rules to separate stacks. Fate compiles web SSR, reactive views, HTTP routes, native shells, and standalone Rust CLI binaries from one typed model. |
| Writing Rust, Swift, Kotlin, and TypeScript directly | If you ship on one platform and need full direct access to its ecosystem idioms, use that language directly. Fate targets projects that want domain models, verified invariants, typed effects, custom grammars, and four native targets maintained from one source. |
| Indentation trees instead of C-style braces | Braces, precedence tables, and separate JSON, YAML, TOML, and DSL parsers multiply tooling complexity. One three-rule indentation tree expresses code, data, manifests, reactive UI, and grammars inside one parser, formatter, and compiler pipeline. |

## Quick start

Everyday project commands:

```sh
fate create hello        # scaffold a new project in ./hello
cd hello
fate run                 # build and run natively by default
fate build               # compile into host/code/ and host/deck/
fate test                # run unit tests and property checks
fate prove               # verify bounds, divisors, termination, and rules
fate interact            # open the interactive REPL
fate check --sandbox pure code/boot.fate   # enforce compile-time sandbox gates
fate install @scope/name # add and install a signed dependency
fate install             # install dependencies pinned in lock.fate
fate -h                  # list every command
```

A project uses a flat layout centered on `deck.fate`, `code/`, and `test/`:

```
hello/
├── deck.fate        package name, version, dependencies, and entry point
├── code/
│   └── boot.fate    application entry module
├── test/
│   └── boot.fate    unit tests and property checks
├── lock.fate        pinned dependency versions, digests, and keys
└── host/            compiled output (host/code/, host/deck/, gitignored)
```

`deck.fate` declares package metadata, entry point, and dependencies (standalone scripts also run directly with `fate run ./script.fate` without a manifest):

```fate
deck hello
  mark '0.0.1'
  boot ./code/boot
```

Execution starts at `task boot` in `code/boot.fate`:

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

Running `fate run` executes `boot` with clean raw stdout (pass `-v` for build and runtime traces):

```
hello from fate
hello, ada
```

Passing a number where `text` is expected fails with a stable error code, source span, and fix hint:

```
✗ check Argument: expected text, found number type-mismatch
  file code/boot.fate:14:13
  13 │   log 'hello from fate'
  14 │   log greet(36)
     │             ━━
  next make the value match the expected type, or adjust the annotation
```

## Reading Fate syntax

Every `.fate` file parses into one indentation tree using three layout rules:

- **A space** nests the next word under the word before it.
- **A comma** closes one level so the next item is a sibling of the item before it (a comma right after a literal or closed call stays at that level).
- **Two-space indentation** makes an indented line a child of the line above it.

For example, `take name, like text` parses to the exact same tree as:

```fate
take
  name
  like
    text
```

Text literals sit inside `'...'` with `{x}` interpolation (indented `text` blocks handle multi-line strings, and indented `role <language>` blocks hold verbatim raw text without escaping). `#` starts a comment, `a.b` reads a field, method, or index (`items.0`, `items.{index}`), and arithmetic and comparisons are ordinary calls (`add(a, b)`, `is-above(a, 10)`) with no operator precedence ambiguity.

| concept | Fate spelling | example |
| --- | --- | --- |
| function and return | `task`, `take`, `back` | `task double` / `take n, like number` / `back add(n, n)` |
| bindings and mutation | `firm`, `flex`, `save` | `firm tax, 2` / `flex total, 0` / `save total, 1` |
| struct or tagged union | `form` with `link` or `case` | `form user` / `link name, like text` |
| construct and match | `make`, `bind`, `sift` (with `take`) | `sift s` / `case square` / `take side` |
| branch (if / else-if / else) | `case` (single), `fork` / `case` / `miss` | `case is-above(n, 0)` |
| loop | `walk`, `walk case`, `walk size` | `walk items` / `take x` |
| throw and catch | `mold`, `halt`, `fork` + `mark unsafe` + `halt take` | `halt absence` / `bind thing, 'id'` |
| test assertions | `test`, `want` | `want is-equal(actual, expected)` |
| import and re-export | `load`, `find`, `bear` | `load @fate/base/list` / `find length` |
| generics, traits, effects | `suit`, `mask`, `wear`, `need` | `suit t, need scorer` |
| async and spawn | `mark async`, `tick` | `tick write-log(line)` |
| ownership and visibility | `mark sole`, `mark hide`, `mark private` | `mark sole` |
| proofs and contracts | `rule`, `lead`, `fall`, `land`, `hold`, `mark base`, `show` | `lead is-above(n, 0)` |
| grammars and serialization | `mine`, `mint`, `lace` | `lace render-item` |
| compile-time templates | `tree`, `fuse` | `fuse is-tag, green, 1` |

Concise spelling is active everywhere by default. Verbose **Base** spelling (`mark base` inside `role code`) remains available for explicit tree heads. See [Syntax](https://fate.surf/guides/language/syntax) and [note/syntax.md](./note/syntax.md).

## How the compiler works

Every `.fate` file passes through five stages:

```
.fate source
    ↓
@fate/compiler: parse -> mill -> resolve -> check -> emit
    ├─→ TypeScript     Node, browsers, Cloudflare Workers
    ├─→ Rust           macOS, Linux, Windows, native CLIs
    ├─→ Swift          macOS AppKit, iOS UIKit
    ├─→ Kotlin         Android, Jetpack Compose, JVM
    ├─→ @fate/machine  direct Mach-O, ELF64, PE32+, assembly (experimental fragment)
    ├─→ Wasm / LLVM    direct WAT/Wasm and LLVM IR (experimental fragment) or via Rust
    ├─→ WGSL / GLSL    GPU shaders (numeric fragment, experimental)
    └─→ HVM            parallel reduction for pure functions (experimental)
```

1. **Parse:** an error-recovering parser turns indented text into a generic concrete tree preserving whitespace and comments for the formatter.
2. **Mill:** declarative `mine.fate` and `mint.fate` grammars lower that tree into typed syntax nodes so code, UI views, data files, manifests, and custom formats share one front end.
3. **Resolve:** imports, module disambiguation, overloads, and compile-time `tree`/`fuse` templates resolve across the module graph.
4. **Check:** infers types, checks strict `unknown` narrowing, verifies affine `mark sole` ownership and `@fate/base/loan` borrows, resolves typed effect rows and capability layers, tracks checked exceptions and async propagation, verifies eligible tasks inside the dependent type kernel, and collects proof obligations for `fate prove`.
5. **Emit:** shared IR optimization passes (constant folding, numeric range narrowing, length hoisting, dead-branch removal, zero-vtable Rust capability monomorphization) feed target emitters with content-hashed incremental caching and a sealed `@fate/base` prefix store.

`fate build` emits TypeScript by default. Pass `--environment <backend>` to build all project entries for `node`, `rust`, `swift`, or `kotlin`, `--emit <backend> <file.fate>` for single-closure output (`node`, `rust`, `swift`, `kotlin`, `machine`, `asm`, `wat`, `wasm`, `llvm-ir`, `llvm`, `wgsl`, `glsl`, `hvm`, `swiftui`, `compose`), or `--target <shell>` for native app shells (`macos`, `ios`, `android`, `linux`, `windows`, `compose`, `compose-android`, `uikit`).

## Self-hosting

The compiler, CLI, package manager, language server, proof kernel, and standard library implementations are written in `.fate` up to the thin platform runtime boundary. Every test suite under `test/` and the workspace decks in `deck.fate` runs in `.fate` under `fate test`.

The compiler compiles itself to both TypeScript and a standalone native Rust binary (`host/native/fate`) with no Node.js runtime overhead. In a bootstrapped checkout (with the pinned stage0 compiler under `~/.base/@fate/code/stage0/`), verify the byte-for-byte self-hosting fixpoint with:

```sh
pnpm fate:boot            # fetch and verify signed stage0 in boot.fate and run full fixpoint chain
pnpm fate:fixpoint        # stage0 builds stage1, stage1 builds stage2, compare TS and Rust byte for byte
pnpm fate:floor           # verify non-.fate files stay within the self-hosting floor baseline
```

After `pnpm make:cli` and `pnpm make:native`, cross-runtime parity (`pnpm fate:two-substrate`) confirms that the Node bundle (`host/line.js`) and the native Rust binary (`host/native/fate`) emit identical output, and `pnpm fate:repro` verifies reproducible native builds across independent directories.

## Coding agents and MCP

Structured JSON diagnostics, strict contracts, explicit capabilities, and deterministic verification loops make Fate well suited for automated coding workflows without compromising human readability.

Take a division task requiring a strictly positive denominator (`code/safe-divide.fate`):

```fate
task safe-divide
  take numerator, denominator, like number
  lead is-above(denominator, 0)
  like number

  back divide(numerator, denominator)
```

From a clean shell, a coding agent runs the full loop using embedded specs and JSON output:

```sh
fate teach --print                               # print the single-file authoring spec
fate teach --guide                               # print the compact offline syntax and CLI guide
fate check code/safe-divide.fate --format json   # structured diagnostics and verified sure fixes
fate prove code/safe-divide.fate                 # check bounds, divisors, termination, and contracts
fate serve mcp                                   # start the 11-tool stdio MCP server
```

Over `fate serve mcp`, an agent runs a four-step guarded edit cycle:

1. **`fate_context`** returns the target declaration, signatures, contracts, and a SHA-256 hash of the symbol slice within a token budget.
2. **`fate_speculate`** previews a proposed replacement in memory without touching disk and reports diagnostic, proof-obligation, capability, and signature deltas.
3. **`fate_patch`** verifies the expected SHA-256 hash, checks syntax scope against neighboring declarations, and gates disk writes on a passing type check.
4. **`fate_prove`** verifies bounds, divisors, termination, and human-owned `--lock-specs` invariants (`case/verified-eval/` separates immutable `spec.fate` and `law.fate` from editable `proof.fate`).

Additional tooling shipped for automated workflows:

- **Offline embedded guides and constrained grammar**: `fate teach --print` (`fate teach <topic> --print` for `syntax`, `proofs`, `dsl`, `stdlib`, `mcp`, `cli`), `fate teach --guide` (`<= 2,500` UTF-8 bytes) and `fate teach --api-reference` (`<= 5,120` UTF-8 bytes) pinned 1-to-1 to the live CLI verb table, `fate inspect <file> --map --json`, `fate show expanded <file>`, and `fate show grammar --format gbnf`.
- **Verified auto-repair (`fate check --fix --format json`)**: re-checks candidate edits in memory across deterministic `sure` fixes while refusing behavioral rewrites and proof waivers from auto-apply.
- **11-tool stdio MCP server (`fate serve mcp`)**: `fate_check`, `fate_test`, `fate_prove`, `fate_inspect`, `fate_diff`, `fate_format`, `fate_fix`, `fate_patch`, `fate_speculate`, `fate_context`, and `fate_run`.
- **Capabilities, replayable proofs, and deterministic runs**: enforce `mark pure`, `need <capability>`, `--sandbox <pure|script|plugin|local>`, `fate audit --capabilities --unsafe`, replayable proof bundles (`fate prove --emit-proof`, `fate verify --replay-only`, `fate prove --lock-specs`), deterministic test worlds (`fate test --deterministic`), and hash-chained record/replay cassettes (`fate run --record`, `fate replay --diff`).
- **Benchmarks**: [`case/token-bench/`](./case/token-bench) measures token lengths across 15 reference examples (`1,591` `o200k_base` tokens for Fate vs `1,598` TypeScript and `1,688` Rust, shorter on 6 of 15), and [`case/agent-bench/`](./case/agent-bench) defines 60 reproducible graded tasks.

See [SKILL.md](./SKILL.md) for the compact agent quick-reference.

### Runtime and OS confinement requirements

The standalone native `fate` CLI runs `check`, `prove`, `build`, `format`, `teach`, `inspect`, `diff`, native-default `run`/`test`, and MCP project tools with zero Node.js required. Executing emitted JavaScript/TypeScript (`--environment node`) or running OS-confined processes via `fate_run` and `fate run --sandbox` relies on the host confinement provider and fails closed when absent:

| command or tool | runtime dependency | OS confinement provider | when provider is absent |
| --- | --- | --- | --- |
| `fate check`, `prove`, `build`, `teach`, `format`, `fate_context`, `fate_speculate`, `fate_patch` | standalone native `fate` binary | compile-time capability and sandbox checks only | not applicable |
| `fate run` / `fate test` / `fate_run` (default native target) | standalone native `fate` binary | macOS Seatbelt (`/usr/bin/sandbox-exec`) or Linux Bubblewrap (`bwrap`) | fails closed (never runs unconfined) |
| `fate run --environment node` (macOS / Linux) | Node.js 22.3+ | macOS Seatbelt (`/usr/bin/sandbox-exec`) or Linux Bubblewrap (`bwrap --unshare-all --clearenv`) | fails closed (never runs unconfined) |
| `fate run --sandbox=wasm` | `wasmtime` | Wasmtime WASI capability sandbox | fails closed (never runs unconfined) |
| `fate run --sandbox` (other OS) | target runtime | unsupported | fails closed with actionable error |

## Workspace layout

This repository is a monorepo of modular decks under `deck/`:

```
.
├── deck/
│   ├── audit/            @fate/audit            dependency, capability, and security advisory scanning
│   ├── base/             @fate/base             standard library (collections, text, numbers, effects, loans, IO, async, crypto)
│   ├── benchmark/        @fate/benchmark        cross-backend benchmark runner (`fate benchmark compare`)
│   ├── command/          @fate/command          CLI, build driver, dev server, test, prove, profile, and MCP runners
│   ├── compiler/         @fate/compiler         parser, mill, checker, proof kernel, cert-tcb, IR optimizer, target emitters
│   ├── data/             @fate/data             tree data dialect, JSON and binary codecs, typed encode/decode
│   ├── device/           @fate/device           typed hardware, sensor, and OS device interfaces
│   ├── grammar/          @fate/grammar          single-grammar multi-mode mills, text and binary format readers
│   ├── language-server/  @fate/language-server  LSP server and VS Code extension (diagnostics, hover, Proof View)
│   ├── machine/          @fate/machine          experimental direct Region-SSA machine-code, assembly, Wasm, and GPU backend
│   ├── math/             @fate/math             symbolic math, linear algebra, and numeric libraries
│   ├── native/           @fate/native           native desktop and mobile webview shell
│   ├── package/          @fate/package          package manager, manifests, lockfiles, signed OCI bundles
│   ├── platform/         @fate/platform         typed host API bindings (browser DOM, Node, Apple, Android, Rust)
│   ├── proof/            @fate/proof            frozen 8-primitive micro-kernel (`KERNEL.lock`), proof libraries, tactics
│   ├── runtime/          @fate/runtime          shared execution runtime helpers across backends
│   ├── test/             @fate/test             testing, property checks, deterministic simulation, differential fuzzing
│   └── verify-rust/      fate-verify-min        independent zero-dependency Rust verifier (Checker B) for `.tproof-min`
├── test/                 cross-cutting .fate test suites and Lean 4 micro-kernel metatheory (`test/formal/micro-kernel/`)
├── task/                 bootstrap, fixpoint, floor, native build, and release scripts
├── host/                 generated CLI bundles (line.js, workers) and native binary (host/native/fate)
├── boot.fate             signed manifest pinning the stage0 bootstrap release
└── deck.fate             workspace manifest
```

Framework and domain packages (web SSR and routing, UI components, 2D/3D graphics, security middleware, databases, and infrastructure) live in the companion `@tool/*` repository (`cluesurf/tool`).

## Editor support

`@fate/language-server` speaks the Language Server Protocol over stdio and runs the same compiler pipeline as `fate build`, so editor diagnostics match build output identically. It provides live diagnostics with lint codes, hover types, completion, interactive type holes, go-to-definition, references, rename, code actions, and a live `Fate: Show Proof` panel in VS Code ([Fate for VS Code](https://marketplace.visualstudio.com/items?itemName=cluesurf.fate-code), `cluesurf.fate-code`).

Install from the [Visual Studio Code Marketplace](https://marketplace.visualstudio.com/items?itemName=cluesurf.fate-code):

```sh
code --install-extension cluesurf.fate-code
```

Or build from a bootstrapped checkout:

```sh
pnpm install:all
pnpm make:cli
pnpm --dir deck/language-server build
pnpm --dir deck/language-server make
pnpm --dir deck/language-server bind
```

See [Editor support](https://fate.surf/guides/basics/editor).

## Current limits

| area | current boundary |
| --- | --- |
| Experimental direct backends | Direct `@fate/machine` (Mach-O, ELF64, PE32+, assembly), direct WebAssembly (`--emit wat`, `--emit wasm --target direct`), direct LLVM IR (`--emit llvm-ir`), WGSL, GLSL, HVM, SwiftUI, and Jetpack Compose emitters cover restricted numeric, control-flow, and flat/tagged ADT fragments and report structured `fragment-gap` errors outside those subsets. Bare `--emit wasm` and `--emit llvm` route full programs through Rust and refuse external crates. |
| Strict `unknown` boundary | `unknown` is unconditionally a strict top type by default (`refuses-unknown-seam` is always on) and requires explicit narrowing before entering typed code. There is no gradual opt-out flag. |
| Linear ownership (`mark sole`) | Supports affine single-use values, one-shot closures capturing sole bindings, scoped borrows via `@fate/base/loan`, and ownership-propagating generic containers (`list`, `maybe`, `pair`, `result`, `hash` values, non-`shared` generic forms). Storing sole values inside `mark shared` containers, `hash` keys, or `unknown`/`dynamic` remains refused. |
| Proof certificates | Linear refutation, Chvatal-Gomory cuts, Omega splits, polynomial ring and Horner identities, SOS Gram matrices, univariate Sturm sequences, and multivariate CAD certificates all replay in exact arbitrary-precision `big-integer` arithmetic in `cert-tcb.fate`. Axioms (`mark base`), `mark roam` loops, foreign `bind` code, and target compilers remain in the TCB (see [THREAT_MODEL.md](./THREAT_MODEL.md)). |
| Language features | Nested patterns, hygienic templates, and third-party package dialects are not yet built. |
| Platform signing and mobile distribution | macOS binaries are Apple Developer ID signed and notarized, while Windows binaries do not yet carry EV Authenticode signing. iOS device archives build with `--team` and simulator runs work end to end, while App Store upload awaits distribution signing. |
| Optimization | Fixed IR and Region-SSA optimization passes run today, and profile-guided search over alternative code translations is planned. |

## Building from a clone

Working on Fate from source requires [Node.js](https://nodejs.org/en/download) 22.18+, [pnpm](https://pnpm.io/installation), and [Rust](https://rustup.rs/) (`rustup` and `cargo`) for the native CLI, plus any target toolchains you plan to test: [Swift](https://www.swift.org/install/) and [Xcode](https://developer.apple.com/xcode/), [JDK](https://adoptium.net/), [Kotlin](https://kotlinlang.org/docs/command-line.html), and [Maven](https://maven.apache.org/install.html), the [Android SDK](https://developer.android.com/studio), and optionally [Lean 4](https://lean-lang.org/install/) for `--lean` verification suites.

Building the compiler from source (`pnpm make:cli`) requires the pinned stage0 compiler at `~/.base/@fate/code/stage0/<id>/compile.mjs` matching `task/stage0.json`. On a cold fresh clone without stage0 cached yet, place `fate/host/compile.mjs` from the matching signed `@fate/code` release tarball at that path (or run `pnpm fate:boot --install` in an already-bootstrapped checkout).

| task | command |
| --- | --- |
| install workspace dependencies | `pnpm install:all` |
| rebuild CLI bundles (`host/line.js`) | `pnpm make:cli` |
| check native toolchains (after `make:cli`) | `sh task/dev/bootstrap/start.sh check` |
| build native Rust binary (`host/native/fate`, after `make:cli`) | `pnpm make:native` |
| run the test suite | `pnpm fate:test` (`--only <substr>` for a subset) |
| check the self-hosting floor | `pnpm fate:floor` |
| verify TS and Rust fixpoint | `pnpm fate:fixpoint` |
| verify repo self-containment | `pnpm fate:self-contained` |
| test one package | `pnpm --dir deck/<name> exec node "$PWD/host/line.js" test` |

See [CONTRIBUTING.md](CONTRIBUTING.md) for coding conventions and pull request rules.

## Guides

Full documentation, runnable examples, and compiler architecture guides live at [fate.surf/guides](https://fate.surf/guides):

| section | covers |
| --- | --- |
| [Basics](https://fate.surf/guides/basics) | installation, first program, tour, project layout, editor setup |
| [Language](https://fate.surf/guides/language) | syntax, values, tasks, forms, matching, errors, modules, async, templates, dialects |
| [Types](https://fate.surf/guides/types) | annotations, generics, inference, masks, effects, strict `unknown`, dependent kernel |
| [Proofs](https://fate.surf/guides/proofs) | `fate prove`, contracts, theorems, induction, indexed families, Lean 4 export |
| [Tests](https://fate.surf/guides/tests) | unit tests, laws, property checks, deterministic simulation, fuzzing, benchmarks |
| [Library](https://fate.surf/guides/library) | `@fate/base` module by module |
| [Applications](https://fate.surf/guides/applications) | CLIs, `@tool/*` web and UI frameworks, `@fate/native`, Compose, UIKit, terminal |
| [Parsers](https://fate.surf/guides/parsers) | `@fate/grammar` single-grammar multi-mode mills, `lace` serializers, cursors |
| [Packages](https://fate.surf/guides/packages) | `deck.fate`, `lock.fate`, signed OCI bundles, publishing |
| [Commands](https://fate.surf/guides/commands) | one reference page per `fate` command |
| [Architecture](https://fate.surf/guides/architecture) | compiler internals, micro-kernel, IR passes, emitters, and runtime design |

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
