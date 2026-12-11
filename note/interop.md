# Native Interop and Host Embedding

Term connects to host languages and existing projects through three compile-time mechanisms (`dock load`, `dock type`, `bind` + `{platform}` slots) and standalone library emission (`term build --emit`).

## Host Module Imports (`dock load`)

Declare host modules or runtime shims with `dock load` / `load <specifier>, name <alias>`. Inside Term code, call module exports in `kebab-case` (`fs-promise.read-file` lowers to `fsPromise.readFile` on JS) when hyphenated, whereas unhyphenated member names pass through verbatim to preserve host `SCREAMING_CASE` or `snake_case` constants. Calling any native `dock` function adds `failure` to the enclosing task's raise set automatically.

```term
dock load
  load 'node:path', name path
  load 'node:fs/promises', name fs-promise
    mark async

task read-joined
  take dir, like text
  take file, like text
  like text

  save target, path.join(dir, file)
  back fs-promise.read-file(target, 'utf8')
```

Backend lowering of `dock load` specifiers across the four stable targets:

| specifier or form | TypeScript (`node`/`browser`) | Rust (`rust`) | Swift (`swift`) | Kotlin (`kotlin`) |
| --- | --- | --- | --- | --- |
| Package/module (`'node:fs'`, `'Foundation'`) | `import * as __dock_x from "m"` + `const x: any` | Rust `use m` (`:` and `/` mapped to `::`) | `import M` (scheme stripped) | `import m` (`/` mapped to `.`) |
| Runtime shim (`'global:path'`) | `declare const x: any` backed by prelude | Prelude `mod x` | Prelude `enum x` | Prelude `object x` |

To resolve a `'global:name'` runtime shim, the compiler walks up to four directories from the docking file for `runtime/<env>/<name>.<ext>` then `runtime/<name>.<ext>`, then walks `<package>/code/native/<rung>/runtime/<name>.<ext>` along `{platform}` fallback chains, then standard library shims. File extensions follow the backend (`ts`, `rs`, `swift`, `kt`). Shims compose fragments via `// runtime-include: <path>` and are tree-shaken transitively to a fixpoint so only actually referenced shims enter emitted code. Notice generated `.ts` shims receive statement separators before concatenation to prevent ASI hazards.

A portable shim pattern mirrors `@term/base/path`, where `code/native/{platform}/path.term` binds `load 'global:path', name path` against sibling `runtime/path.ts`, `runtime/path.rs`, `runtime/path.swift`, and `runtime/path.kt` files (`mod path` in Rust, `enum path` in Swift, `object path` in Kotlin):

```rust
mod path {
    use std::path::Path;
    pub fn join(base: String, name: String) -> String {
        Path::new(&base).join(&name).to_string_lossy().to_string()
    }
}
```

```ts
import { join as joinPaths } from 'node:path'
const path = {
  join: (base: string, name: string): string => joinPaths(base, name),
}
```

### Async Host Calls (`mark async`, `wait`, `tick`)

Unannotated host calls return synchronously unless the host module path ends in `promises` (where unawaited calls fail compilation with `missing-wait`). Mark async host boundaries using these four rules:
- Module-wide `mark async` directly under `load <spec>, name <alias>` auto-awaits every call through `<alias>` and propagates async status to callers (`tick alias.fn(...)` still launches concurrently without waiting).
- Per-function `find <fn>` with a nested `mark async` under `load <spec>` awaits only listed functions in mixed sync/async modules.
- Explicit `wait <expr>` awaits an unmarked promise call (using `wait` when `mark async` already covers the import triggers lint rule `L054`).
- `mark async` is the only mark permitted under `dock load` and is forbidden under `dock type`.

### Gradual Typing and Boundary Validation (`like <T>`)

Unannotated host call results carry type `like dynamic` (unchecked property access). Writing a `like <T>` annotation on a `save` binding emits a runtime boundary guard on every backend that raises `@term/data`'s `data-mismatch` on mismatch:

```term
dock load
  load 'node:path', name path

task fail-on-wrong-type
  like text
  save count
    like number
    path.join('a', 'b')
  back '{count}'
```

On TypeScript, typed primitive seams lower to `__termHost(val, "number", "count")`. Rust, Swift, and Kotlin check static native calls at compile time and emit matching downcast checks (`downcast_ref`, conditional casts, `is` checks) when unboxing `dynamic` host handles.

## Opaque Host Handles (`dock type`)

Declare cross-backend host object handles with `dock type`:

```term
dock type
  load 'any', name clock-handle
```

`'any'` maps to `any` (TypeScript), `std::rc::Rc<dyn std::any::Any>` (Rust), `Any` (Swift), and `Any` (Kotlin). Concrete native types (`load 'std::sync::Arc<...>'`, `load 'SwiftUI.AnyView'`) pass directly to the host type system (importing the leading Swift module unless it names a shim). Outside `native/<target>/` directories, reading fields directly on an opaque `'any'` handle (`clock.elapsed`) is rejected at compile time because backends cannot inspect boxed dynamic handles generically.

## Inline Multi-Backend Expressions (`bind`) and `{platform}` Slots

Top-level `bind` declares inline target expressions without generating wrapper functions, splicing parameters via `$param` (use `role typescript`, `role rust`, `role swift`, `role kotlin`, or `role code` verbatim blocks when multi-line expressions contain quotes, braces, or backslashes). Add `load '<Module>'` lines inside individual `case` arms when a target expression requires a platform import (such as `load 'Foundation'` on Swift or `load 'num_bigint::BigInt'` on Rust):

```term
dock type
  load 'any', name clock-handle

bind start-clock
  like clock-handle
  case node
    'Date.now()'
  case browser
    'Date.now()'
  case rust
    'std::rc::Rc::new(std::time::Instant::now()) as std::rc::Rc<dyn std::any::Any>'
  case swift
    load 'Foundation'
    'Date()'
  case kotlin
    'System.currentTimeMillis()'

bind elapsed-ms, take start, like clock-handle
  like number
  case node
    'Math.trunc(Date.now() - $start)'
  case browser
    'Math.trunc(Date.now() - $start)'
  case rust
    '($start.downcast_ref::<std::time::Instant>().unwrap().elapsed().as_millis() as i64)'
  case swift
    'Int(Date().timeIntervalSince($start as! Date) * 1000.0)'
  case kotlin
    '(System.currentTimeMillis() - ($start as Long))'
```

Under `binds.term`, a portable `bind` outside `native/<target>/` must specify all five cases (`node`, `browser`, `rust`, `swift`, `kotlin`) or exactly one single-target case (such as a `case node` CLI helper). Specifying 2 to 4 cases fails at compile time naming the missing targets.

For multi-statement platform implementations, import `load @pkg/native/{platform}/mod` and organize code under `native/<env>/mod.term`. Unused platform folders under `native/` (other than `shared/`) are ignored during compilation. Note also that if a local variable shadows a docked module alias (`dock-shadow`), a warning fires, while a top-level task colliding with a dock namespace is renamed `<name>__task`.

## Exceptions, `.term` Call Frames, and `sift problem`

Every `.term` raise and cross-task call site is stamped at compile time with `<task> <file>:<line>` (1-based line, `<deck>/<path>` inside a deck, up to 64 frames, joining inlined callee and caller frames across newlines). Native host call stacks are captured separately with `capture-trace()` and `format-trace(frames)` from `@term/base/error/trace`, and source maps are emitted on demand when `--source-map` is passed to `term build`, `term run`, or `term debug`.

Guard fallible calls with `mark unsafe` and `halt take`, then destructure caught exceptions by exact form identity (`problem.form` plus non-enumerable `problem.kind`) inside `sift`:

```term
load @term/base/exception
  find excess
  find absence
load @term/base/error/trace
  find capture-trace
  find format-trace

task handle-store
  take limit, like number
  like text

  fork
    mark unsafe
    back 'ok {check-limit(limit)}'
  halt take
    take problem
    sift problem
      case excess
        back 'over {problem.link.actual} at {problem.flow.0}'
      case absence
        back 'missing {format-trace(capture-trace())}'
```

All four stable backends carry one uniform `TermException` structure (`host`, `form`, `note`, `code`, `time`, `link`, `base`, `kind`, `flow`):

| backend | runtime carrier and frame mechanics | catchable vs stop |
| --- | --- | --- |
| TypeScript (`node`, `browser`) | `class TermException extends Error` with `declare kind` (`""` enumerable false). `__termRaised` and `__termFrame` push frames onto `flow` (`__termTop` wraps top-level calls). Caught native JS `Error`s are lazily decorated via `Symbol.for("term.caught")` and `Symbol.for("term.caught.sites")` so `flow` reads V8 `stack` frames then `.term` sites only when accessed. `__termUnhandled` prints `form: note` and `  at <frame>` to stderr and exits `1` | Catch blocks (`mark unsafe` + `halt take`) rethrow `__TermStop` (overflow) untouched and normalize JS errors |
| Rust (`rust`) | `pub struct TermException(pub Box<TermRaised>)` (boxed pointer keeps `Ok` `Result` returns slim). Raising tasks return `Result<T, TermException>`. Error paths append `.at(site)` inside `?` / `.map_err(...)`, and `frames()` splits newline-joined inlined strings up to 64 frames. Unhandled raises inside non-`Result` closures abort via `__term_unhandled` (unwound only inside spawned async jobs using `catch_unwind`) | Arithmetic overflow panics directly. Native closures without `Result` cannot propagate raises cleanly out of user callbacks |
| Swift (`swift`) | `struct TermException: Error` storing inline `first`, `second`, and `rest` frame slots flattened by `flow`. Throwing/async calls wrap in `termCall(_ site:)` / `termCallAsync(_ site:)` or `termEnd(_ site:)` / `termEndAsync(_ site:)`, which rethrow `.at(site)` or call `termUnhandled` | Integer overflow invokes `termStop` (stderr + `exit(1)`), bypassing `try`/`catch` |
| Kotlin (`kotlin`) | `class TermException(...) : RuntimeException(..., null, false, false)` (JVM stack suppression for fast throws). Calls wrap in `try { ... } catch (__raised: TermException) { throw __raised.at(site) }` up to 64 `flow` entries. `termUnhandled` writes stderr + `exitProcess(1)` | Guards rethrow `CancellationException`, `VirtualMachineError`, and `TermStop` before `termException(...)` matching |

## Embedding Emitted Code into Host Projects

Emit standalone library code (omitting host `main` drivers) via `term build --emit <backend> <entry.term> --output <file>`. Add `--units --output <dir>` on native backends for incremental per-module files beside one shared runtime file so unmodified modules keep their disk contents and timestamps.

| target | `--emit` library file (`--output`) | `--units --output <dir>` layout | host project integration |
| --- | --- | --- | --- |
| TypeScript | Single `.ts` ESM module (`node` runtime helpers included) | Default project build writes clean per-module `.ts` files directly under `host/code/` and dependencies under `host/deck/<scope>/<pkg>/` sharing one `host/deck/term/runtime.ts` (zero shims, `<= 96` col pretty-printed) | Import `.ts` directly into Vite, esbuild, `tsx`, or `tsconfig.json` |
| Rust | Single self-contained `.rs` module | `main.rs` (runtime + `include!("u_<mod>.rs")`) plus `u_<mod>.rs` per unit | Load inside `src/lib.rs` via `include!` or module declarations and pin matching stdlib Cargo dependencies (`num-bigint`, `regex`, `sha2`, `tokio`, `hyper`, `reqwest`) when used |
| Swift | Single `.swift` module | `Term.swift` (runtime) plus `U_<mod>.swift` per unit sharing one Swift module namespace | Drop `.swift` unit files directly into an Xcode target or SwiftPM target directory |
| Kotlin | Single `.kt` file (package/imports hoisted to top) | `Term.kt` (runtime) plus `U_<mod>.kt` per unit sharing one Kotlin package | Place `.kt` files under Gradle `src/main/kotlin/` alongside JVM dependencies |

Run `term build --emit` commands when integrating emitted outputs into existing build pipelines:

```sh
term build --emit node code/lib.term --output src/term/lib.ts
term build --emit rust --units code/lib.term --output crate/src/term
term build --emit swift --units code/lib.term --output Sources/TermLib
term build --emit kotlin --units code/lib.term --output app/src/main/kotlin/term
```

Host projects follow three mangling conventions when calling exported Term functions:
- `kebab-case` becomes `camelCase` on TypeScript, Swift, and Kotlin (`toJSON` acronym preserved on JS member helpers), and `snake_case` on Rust (`self` local variable lowers to `slf` on Rust).
- Clashes with host keywords gain a trailing `_` (for example `main_` on Rust and Kotlin, `kotlin_` on Kotlin, and `fetch_` on TypeScript because `fetch` collides with global `fetch`).
- Same-named tasks or forms merged from separate modules receive module disambiguators (`__in<m>_<n>` suffixes), while runtime `TermException` `flow` frames strip `__in...` back to the author-written task name.
