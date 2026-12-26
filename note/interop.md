# Native Interop and Host Embedding

Fate connects to host languages and existing projects through compile-time host bindings (`bind <alias>, name '<spec>'`, `mark type` opaque handles, `{platform}` native module slots) and standalone library emission (`fate build --emit`).

## Host Module Imports (`bind`)

Declare host modules or runtime shims with `bind <alias>, name '<specifier>'`. Inside Fate code, call module exports in `kebab-case` (`fs-promise.read-file` lowers to `fsPromise.readFile` on JS) when hyphenated, whereas unhyphenated member names pass through verbatim to preserve host `SCREAMING_CASE` or `snake_case` constants. Calling any native host function adds `failure` to the enclosing task's raise set automatically.

```fate
bind path, name 'node:path'

bind fs-promise, name 'node:fs/promises'
  mark async

task read-joined
  take directory, like text
  take file-name, like text
  like text

  firm target, path.join(directory, file-name)
  back fs-promise.read-file(target, 'utf8')
```

Backend lowering of host module specifiers across the four stable targets:

| specifier or form | TypeScript (`node`/`browser`) | Rust (`rust`) | Swift (`swift`) | Kotlin (`kotlin`) |
| --- | --- | --- | --- | --- |
| Package/module (`'node:fs'`, `'Foundation'`) | `import * as __dock_x from "m"` + `const x: any` | Rust `use m` (`:` and `/` mapped to `::`) | `import M` (scheme stripped) | `import m` (`/` mapped to `.`) |
| Runtime shim (`'global:path'`) | `declare const x: any` backed by prelude | Prelude `mod x` | Prelude `enum x` | Prelude `object x` |

To resolve a `'global:name'` runtime shim, the compiler searches up to four directories from the binding file for `runtime/<env>/<name>.<ext>` then `runtime/<name>.<ext>`, then walks `<package>/code/native/<rung>/runtime/<name>.<ext>` along `{platform}` fallback chains, then standard library shims. File extensions follow the backend (`ts`, `rs`, `swift`, `kt`). Shims compose fragments via `// runtime-include: <path>` and are tree-shaken transitively to a fixpoint so only referenced shims enter emitted code. Keep host shims thin (OS syscalls, hardware APIs, or audited crypto/TLS delegates only) and keep all portable algorithms in pure `.fate`.

A portable shim pattern mirrors `@fate/base/path`, where `code/native/{platform}/path.fate` binds `bind path, name 'global:path'` against sibling `runtime/path.ts`, `runtime/path.rs`, `runtime/path.swift`, and `runtime/path.kt` files (`mod path` in Rust, `enum path` in Swift, `object path` in Kotlin):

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

Unannotated host calls return synchronously unless the host module path ends in `promises` (where unawaited calls fail compilation with `missing-wait`). Mark async host boundaries using these rules:
- Module-wide `mark async` directly under `bind <alias>, name '<spec>'` auto-awaits every call through `<alias>` and propagates async status to callers (`tick alias.fn(...)` still launches concurrently without waiting).
- Per-function `find <fn>` with a nested `mark async` awaits only listed functions in mixed sync/async modules.
- Explicit `wait <expr>` awaits an unmarked promise call (using `wait` when `mark async` already covers the import triggers lint rule `L054`).

### Boundary Validation (`like <T>`)

Unannotated host call results carry type `like dynamic` (unchecked property access). Writing a `like <T>` annotation on a `firm` or `flex` binding emits a runtime boundary guard on every backend that raises `@fate/data`'s `data-mismatch` on mismatch:

```fate
bind path, name 'node:path'

task fail-on-wrong-type
  like text

  firm count, like number
    path.join('a', 'b')

  back '{count}'
```

On TypeScript, typed primitive boundaries lower to `__fateHost(val, "number", "count")`. Rust, Swift, and Kotlin check static native calls at compile time and emit matching downcast checks (`downcast_ref`, conditional casts, `is` checks) when unboxing `dynamic` host handles.

## Opaque Host Handles (`mark type`)

Declare cross-backend host object handles with `mark type`:

```fate
bind clock-handle, name 'any'
  mark type
```

`'any'` maps to `any` (TypeScript), `std::rc::Rc<dyn std::any::Any>` (Rust), `Any` (Swift), and `Any` (Kotlin). Concrete native types (`'std::sync::Arc<...>'`, `'SwiftUI.AnyView'`) pass directly to the host type system (importing the leading Swift module unless it names a shim). Outside `native/<target>/` directories, reading fields directly on an opaque `'any'` handle (`clock.elapsed`) is rejected at compile time because backends cannot inspect boxed dynamic handles generically.

## Platform Slots (`native/{platform}/`)

For platform-specific native wrappers, import `load @pkg/native/{platform}/mod` and place each target's thin runtime binding in `native/<env>/mod.fate` backed by `runtime/<name>.{ts,rs,swift,kt}`. Unused platform folders under `native/` (other than `shared/`) are ignored during compilation. Keep all platform-agnostic algorithms in pure `.fate` rather than duplicating logic inside host runtime files.

Note also that if a local variable shadows a bound host alias (`dock-shadow`), a warning fires, while a top-level task colliding with a host namespace is renamed `<name>__task`.

## Exceptions, `.fate` Call Frames, and `sift problem`

Every `.fate` raise and cross-task call site is stamped at compile time with `<task> <file>:<line>` (1-based line, `<deck>/<path>` inside a deck, up to 64 frames, joining inlined callee and caller frames across newlines). Native host call stacks are captured separately with `capture-trace()` and `format-trace(frames)` from `@fate/base/error/trace`, and source maps are emitted on demand when `--source-map` is passed to `fate build`, `fate run`, or `fate debug`.

Guard fallible calls with `mark unsafe` and `halt take`, then destructure caught exceptions by exact form identity (`problem.form` plus non-enumerable `problem.kind`) inside `sift`:

```fate
load @fate/base/exception
  find excess
  find absence
load @fate/base/error/trace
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

All four stable backends carry one uniform `FateException` structure (`host`, `form`, `note`, `code`, `time`, `link`, `base`, `kind`, `flow`):

| backend | runtime carrier and frame mechanics | catchable vs stop |
| --- | --- | --- |
| TypeScript (`node`, `browser`) | `class FateException extends Error` with `declare kind` (`""` enumerable false). `__fateRaised` and `__fateFrame` push frames onto `flow` (`__fateTop` wraps top-level calls). Caught native JS `Error`s are lazily decorated so `flow` reads V8 `stack` frames then `.fate` sites only when accessed. `__fateUnhandled` prints `form: note` and `  at <frame>` to stderr and exits `1` | Catch blocks (`mark unsafe` + `halt take`) rethrow `__FateStop` (overflow) untouched and normalize JS errors |
| Rust (`rust`) | `pub struct FateException(pub Box<FateRaised>)` (boxed pointer keeps `Ok` `Result` returns slim). Raising tasks return `Result<T, FateException>`. Error paths append `.at(site)` inside `?` / `.map_err(...)`, and `frames()` splits newline-joined inlined strings up to 64 frames. Unhandled raises inside non-`Result` closures abort via `__fate_unhandled` | Arithmetic overflow panics directly. Native closures without `Result` cannot propagate raises cleanly out of user callbacks |
| Swift (`swift`) | `struct FateException: Error` storing inline `first`, `second`, and `rest` frame slots flattened by `flow`. Throwing/async calls wrap in `fateCall(_ site:)` / `fateCallAsync(_ site:)` or `fateEnd(_ site:)` / `fateEndAsync(_ site:)`, which rethrow `.at(site)` or call `fateUnhandled` | Integer overflow invokes `fateStop` (stderr + `exit(1)`), bypassing `try`/`catch` |
| Kotlin (`kotlin`) | `class FateException(...) : RuntimeException(..., null, false, false)` (JVM stack suppression for fast throws). Calls wrap in `try { ... } catch (__raised: FateException) { throw __raised.at(site) }` up to 64 `flow` entries. `fateUnhandled` writes stderr + `exitProcess(1)` | Guards rethrow `CancellationException`, `VirtualMachineError`, and `FateStop` before `fateException(...)` matching |

## Embedding Emitted Code into Host Projects

Emit standalone library code (omitting host `main` drivers) via `fate build --emit <backend> <entry.fate> --output <file>`. Add `--units --output <dir>` on native backends for incremental per-module files beside one shared runtime file so unmodified modules keep their disk contents and timestamps.

| target | `--emit` library file (`--output`) | `--units --output <dir>` layout | host project integration |
| --- | --- | --- | --- |
| TypeScript | Single `.ts` ESM module (`node` runtime helpers included) | Default project build writes clean per-module `.ts` files directly under `host/code/` and dependencies under `host/deck/<scope>/<pkg>/` sharing one shared runtime (`<= 96` col pretty-printed) | Import `.ts` directly into Vite, esbuild, `tsx`, or `tsconfig.json` |
| Rust | Single self-contained `.rs` module | `main.rs` (runtime + `include!("u_<mod>.rs")`) plus `u_<mod>.rs` per unit | Load inside `src/lib.rs` via `include!` or module declarations and pin matching stdlib Cargo dependencies (`num-bigint`, `regex`, `sha2`, `tokio`, `hyper`, `reqwest`) when used |
| Swift | Single `.swift` module | `Fate.swift` (runtime) plus `U_<mod>.swift` per unit sharing one Swift module namespace | Drop `.swift` unit files directly into an Xcode target or SwiftPM target directory |
| Kotlin | Single `.kt` file (package/imports hoisted to top) | `Fate.kt` (runtime) plus `U_<mod>.kt` per unit sharing one Kotlin package | Place `.kt` files under Gradle `src/main/kotlin/` alongside JVM dependencies |

Run `fate build --emit` commands when integrating emitted outputs into existing build pipelines:

```sh
fate build --emit node code/lib.fate --output src/fate/lib.ts
fate build --emit rust --units code/lib.fate --output crate/src/fate
fate build --emit swift --units code/lib.fate --output Sources/FateLib
fate build --emit kotlin --units code/lib.fate --output app/src/main/kotlin/fate
```

Host projects follow three mangling conventions when calling exported Fate functions:
- `kebab-case` becomes `camelCase` on TypeScript, Swift, and Kotlin (`toJSON` acronym preserved on JS member helpers), and `snake_case` on Rust (`self` local variable lowers to `slf` on Rust).
- Clashes with host keywords gain a trailing `_` (for example `main_` on Rust and Kotlin, `kotlin_` on Kotlin, and `fetch_` on TypeScript because `fetch` collides with global `fetch`).
- Same-named tasks or forms merged from separate modules receive module disambiguators (`__in<m>_<n>` suffixes), while runtime `FateException` `flow` frames strip `__in...` back to the author-written task name.
