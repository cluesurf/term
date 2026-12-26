# Fate Applications and Build Targets

Always use Fate's declarative DSLs first: `hook`/`slot`/`take` for CLIs (never manual `argv` loops), `view` and `hook /path` for web pages and UI (never raw HTML string concatenation), the `look` DSL for styling (never raw `<style>` CSS strings), `lace` for rendering text and binary formats, and `tree`/`fuse` templates whenever definitions repeat.

Choose `@fate/base/network/server` for portable low-level HTTP across Node, Rust, Swift, and Kotlin, or the companion `@tool/*` packages (`@tool/web`, `@tool/view`, `@tool/terminal`, `@tool/database`) for full-stack SSR web apps, trie-routed APIs, WebView casks, and native OS UI views.

## CLI Applications (`hook`, `slot`, `take`)

Declare commands with `hook`, positional arguments with `slot`, and named flags with `take`. Above any `hook`, `slot`, or `take`, `#` comments become `--help` output. Arguments arrive at `task <fn>` in the exact declaration order of `slot` and `take` lines.

```fate
load @fate/base/console
  find log

# Say hello
hook greet
  # who to greet
  slot name, like text
    need true

  # repeat uppercase
  take loud
    code 'l'
    like boolean
    fall false

  task greet

task greet
  take name, like text
  take loud, like boolean

  log 'hello, {name}'

  case loud
    log 'HELLO, {name}'
```

Modifier reference for `slot` and `take`:
- `like text|number|float|boolean` sets parsing type (booleans accept `--flag` and `--no-<flag>`).
- `like list, like text` collects remaining positional words (only on `slot` / rest args).
- `need true` makes the slot or flag required (missing exits `2`).
- `fall <val>` sets a default (`fall 'moon'`, `fall 3000`, `fall false`).
- `code '<char>'` sets a single-letter short flag (`-l`), `name <alias>` adds a long alias, nested `take <choice>` restricts allowed values, `note <text>` overrides `#` help text, and `mark pass` forwards trailing arguments verbatim.

Wrap subcommands inside a root `hook <app>` whose `take` declarations act as global flags before or after any subcommand. Run with `fate run code/line.fate -- greet ada -l`. Emit standalone Node (`run.mjs`, `app.mjs`, `dock.mjs`) via `fate run code/line.fate --output host/line`, or compile a native binary via `fate build --emit rust --compile code/line.fate`. `hook` CLI lowering supports Node and Rust only (not Swift or Kotlin).

## Low-Level Portable HTTP Server (`@fate/base/network/server`)

`@fate/base/network/server` abstracts Node `http`, Rust `hyper`, Swift `Hummingbird`, and Kotlin `Ktor` behind one API (`mark stable`), with server-sent events via `open-stream`, `send-event`, `end-stream`, and `stream-ended`.

```fate
load @fate/base/network/server
  find serve
load @fate/base/network/server/request
  find request
load @fate/base/network/server/response
  find response
  find make-ok
  find make-status
  find with-content-type

task handle
  take req, like request
  like response

  case is-equal(req.path, '/health')
    back with-content-type(make-ok('{"ok":true}'), 'application/json')

  back make-status(404)

task boot
  serve
    bind port, 4901
    bind host, '0.0.0.0'
    bind handler, handle
```

`@fate/base/network/server/response` stores ordered `list header` records (preserving duplicate headers such as `set-cookie`) via `make-ok`, `make-bytes`, `make-stream`, `make-status`, `with-header`, and `with-content-type`. Use `start(port, host?, handler, secure?, cert?, key?)` and `stop(server)` for non-blocking test lifecycles on port `0`.

## Full-Stack SSR Web Apps and REST APIs (`@tool/web` and `@tool/view`)

Web routing, SSR rendering, security middleware, and UI frameworks live in the companion `@tool/*` repository (`cluesurf/tool`). Declarative `hook /path` tables compile into a unified `route(host, request)` and `boot(url, port)` shared between Node SSR (`fate run`), browser client routing (`fate run --environment browser`), and Cloudflare Workers (`fate bundle`). Write route paths bare (never `'/about'`), using `:param` for segments and `**` for catch-all tails (literal > `:param` > `**`).

```fate
load @tool/web/dom
  find view
load @tool/web/http/body
  find read-body
  find redirect

form book-input
  link title, like text

view shelf
  take host, like view
  view h1, 'Shelf'
  view form
    bind method, 'post'
    view input
      bind name, 'title'
    view button, 'Add'

hook /
  seed title, 'Shelf'
  view shelf
  task post
    take request
    take params
    firm posted, fill(read-body(request), like book-input)
    back redirect('/')

hook /books/:title
  view shelf
```

Route directives inside `hook`:
- `seed title, <text>` and `seed description, <text>` (or `og:image`, `twitter:card`) populate `<head>` on SSR and update `document.title` in the browser.
- `seed load, read <task>` runs a loader with matched params and passes `data` into the route `view`.
- `seed layout, <name>` wraps the view inside a slotted layout using `site`.
- Same-URL HTTP handlers `task post`, `task put`, `task patch`, `task delete` take `(request, params)` and return `response` (`task get` is refused since `GET`/`HEAD` always render `view`). Missing methods return `405` with an `allow` header.
- `read-body` + `fill ... like <form>` automatically converts `snake_case` JSON or form keys into `kebab-case` fields. Guard parsing with `mark unsafe` and return `expose(problem)` for `400` (`data-mismatch`, `json-mismatch`) or `415` (`body-exclusion`). Always sanitize raw HTML strings with `escape-html`.

### Node, Browser Dev, and Cloudflare Workers (`fate bundle`)

| mode or command | environment | behavior and outputs |
| --- | --- | --- |
| `fate run [star] [--port N]` | `node` | Serves SSR from TCP port (default `2400`) and static assets under `/base/**` |
| `fate run --environment browser` | `browser` | Serves per-file ESM modules (`/@mod/<hash>.mjs`, default `5173`) from `127.0.0.1` (`FATE_DEV_HOSTS` expands hosts) with SSE reload |
| `fate bundle [entry] [--target cloudflare]` | `cloudflare` | Forces `NODE_ENV=production`, writes `host/provider/cloudflare/` bundle artifacts and content-hashed client assets |

Cloudflare Workers return `415` on `Content-Encoding: zstd` request bodies because Workers lack built-in zstd decompression.

## Reactive State, Native Views, and Device Capabilities

Reactive state (`make-signal`, `read-signal`, `write-signal`, `make-effect`, `make-memo`, `batch`, `open-scope`, `close-scope`, `make-root`, `dispose-scope`, `on-cleanup`, `untrack`, `on-mount`) updates native DOM, AppKit, UIKit, Compose, and terminal views directly without a virtual DOM. Records use `mark shared` for reference semantics across value-type targets such as Swift.

Component styling uses the declarative `look` stylesheet DSL (`code/style/look.fate`) with typed theme tokens (`tone` / `tint`), never inline `<style>` strings.

Native and WebView packaging targets:
- `--target compose` produces a jpackage desktop JVM app under `host/compose/` (no Gradle required, using only `kotlinc` + `jpackage`).
- `--target compose-android` produces a debug Jetpack Compose APK under `host/compose-android/`.
- `--target uikit` generates an Xcode project under `host/uikit/` (supports embedded `view swiftui` slots), and `fate package --target uikit [--team <id>] [--link <https-url>]` builds signed `.xcarchive` / `.ipa` + OTA install HTML.
- `--environment macos --compile` builds an AppKit binary, while `--environment android` targets Android Views.
- `@tool/terminal` provides raw-mode diffed Terminal TUIs on Node or Rust (`--emit rust --compile`).
- WebView casks (`cask.fate` + `face/base.fate`, `@fate/native/cask`) build with `--target macos|ios|android|linux|windows`, live-reload with `--url http://127.0.0.1:4100`, bundle installers with `fate package --target macos --dmg [--sign <id>]`, sign OTA web updates via `fate release <dir>`, and isolate host capabilities (`file`, `environment`, `process`, `network`, `db`) via `scope.fate` and generated `dispatch.fate` allowlists.

Database access on `@tool/database/postgres` (`connect`, `query`, `run`, `field`, `with-transaction`, `with-transaction-decision`, `release`, all `mark async`) connects to PostgreSQL via `pg.Pool` on Node and `tokio-postgres` on Rust. Swift and Kotlin fail closed with `halt failure` rather than silently substituting SQLite: import `@tool/database/sqlite` explicitly for embedded SQLite storage. Typed hardware and OS device interfaces live in `@fate/device`.

## Multi-Target Builds, `{platform}` Resolution, and Arithmetic Semantics

Use `--emit <backend>` to compile one file closure (`node`, `rust`, `swift`, `kotlin`, plus experimental restricted-fragment targets `machine`, `asm`, `wat`, `wasm`, `llvm-ir`, `llvm`, `wgsl`, `glsl`, `hvm`, `swiftui`, `compose`) with optional `--output <path>`, `--units` (per-module files for `rust`/`swift`/`kotlin`), `--compile`, `--run`, and `--main <task>` (`run` > `boot` > `main`). Use `--environment <env>` to compile every entry (`run`, `boot`, `main`) in the project (`node`, `browser`, `cloudflare`, `webview`, `rust`, `swift`, `kotlin`, `macos`, `android`).

Experimental direct emitters (`@fate/machine` Mach-O/ELF64/PE32+/assembly, direct `--emit wat` / `--emit wasm --target direct`, direct `--emit llvm-ir`, `wgsl`, `glsl`, `hvm`, `swiftui`, `compose`) lower their documented fragments and report structured `fragment-gap` diagnostics outside those subsets. Bare `--emit wasm` (`wasm32-wasip1`) and `--emit llvm` route full programs through Rust and refuse programs depending on external crates. Compiled Rust, Kotlin, and sync Swift entry drivers run on a 1 GiB stack thread (except single-threaded WASI and async Swift).

Portable modules write `load @pkg/native/{platform}/mod`. The compiler resolves `{platform}` in order using the first existing module (falling back to the non-native sibling when exhausted):

| build target | resolution chain |
| --- | --- |
| `node`, `browser` | `node` / `browser` |
| `cloudflare`, `webview` | `cloudflare` or `webview` -> `browser` |
| `rust`, `swift`, `kotlin` | `<backend>` -> `memory` |
| `ios`, `macos` | `<platform>` -> `apple` -> `toolkit` -> `swift` -> `memory` |
| `android` | `android` -> `toolkit` -> `kotlin` -> `memory` |
| `compose` | `compose` -> `toolkit` -> `kotlin` -> `memory` |
| `compose-android` | `compose-android` -> `android` -> `toolkit` -> `kotlin` -> `memory` |
| `linux`, `windows` | `<platform>` -> `rust` -> `memory` |

Cross-target arithmetic and trap boundaries:

| operation | TypeScript (`node`) | Rust (`rust`) | Swift (`swift`) | Kotlin (`kotlin`) | catchable by `halt take` |
| --- | --- | --- | --- | --- | --- |
| Integer overflow (`+`, `-`, `*`, `-x`, `/`) | `__FateStop` outside `±(2^53 - 1)` | `checked_*` `.expect("excess: ...")` panic outside signed 64-bit | `fateStop` + `exit(1)` (or proven safe `&+`) | `FateStop` (`Math.*Exact`) | Never (uncatchable stop) |
| Integer `divide` (`7/2 -> 3`, `-7/2 -> -3`) | `Math.trunc` toward zero | `/` toward zero | `/` toward zero | `/` toward zero | Truncation never fails |
| Unproven div / rem by zero | `FateException` (`defect`) | Native panic | Native trap | `FateException` (`defect`) | TS and Kotlin only (`fate prove` gates before build) |
