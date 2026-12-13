# Term Applications and Build Targets

Always use Term's declarative DSLs first: `hook`/`slot`/`take` for CLIs (never manual `argv` loops), `@term/application` `view` and `hook /path` for web pages and UI (never raw HTML string concatenation), Term's `style` DSL for styling (never raw `<style>` CSS strings), and `tree`/`fuse` templates whenever definitions repeat.

Choose `@term/base/network/server` for portable low-level HTTP across Node, Rust, Swift, and Kotlin, or `@term/application` for full-stack SSR web apps, trie-routed APIs, WebView casks, and native OS UI views.

## CLI Applications (`hook`, `slot`, `take`)

Declare commands with `hook`, positional arguments with `slot`, and named flags with `take`. Above any `hook`, `slot`, or `take`, `#` comments become `--help` output. Arguments arrive at `task <fn>` in the exact declaration order of `slot` and `take` lines.

```term
load @term/base/console
  find log

# Say hello
hook greet
  # who to greet
  slot name, like text
    need true
  # repeat uppercase
  take loud
    code l
    like boolean
    bind code false
  task greet

task greet
  take name, like text
  take loud, like boolean

  log 'hello, {name}'
  fork test, loud
    hold
      log 'HELLO, {name}'
```

Modifier reference for `slot` and `take`:
- `like text|number|float|boolean` sets parsing type (booleans accept `--flag` and `--no-<flag>`).
- `like list, like text` collects remaining positional words (only on `slot` / rest args).
- `need true` makes the slot or flag required (missing exits `2`).
- `bind <val>` sets a default (`bind 'moon'`, `bind 3000`, `bind code false`).
- `code <char>` sets a single-letter short flag (`-l`), `name <alias>` adds a long alias, `pick <choice>` restricts allowed values, `note <text>` overrides `#` help text, and `mark pass` forwards trailing arguments verbatim.

Wrap subcommands inside a root `hook <app>` whose `take` declarations act as global flags before or after any subcommand. Run with `term run code/line.term -- greet ada -l`. Emit standalone Node (`run.mjs`, `app.mjs`, `dock.mjs`) via `term run code/line.term --output host/line`, or compile a native binary via `term build --emit rust --compile code/line.term`. `hook` CLI lowering supports Node and Rust only (not Swift or Kotlin).

## Low-Level Portable HTTP Server (`@term/base/network/server`)

`@term/base/network/server` abstracts Node `http`, Rust `hyper`, Swift `Hummingbird`, and Kotlin `Ktor` behind one API (`mark stable`), with server-sent events via `open-stream`, `send-event`, `end-stream`, and `stream-ended`.

```term
load @term/base/network/server
  find serve
load @term/base/network/server/request
  find request
load @term/base/network/server/response
  find response
  find make-ok
  find make-status
  find with-content-type

task handle
  take req, like request
  like response

  fork test, is-equal req.path, '/health'
    hold
      back with-content-type(make-ok('{"ok":true}'), 'application/json')
  back make-status(404)

task boot
  serve 4901, '0.0.0.0', handle
```

Whereas `@term/application/http/http` uses `hash text text`, `@term/base/network/server/response` stores ordered `list header` records (preserving duplicate headers such as `set-cookie`) via `make-ok`, `make-bytes`, `make-stream`, `make-status`, `with-header`, and `with-content-type`. Use `start(port, host?, handler, secure?, cert?, key?)` and `stop(server)` for non-blocking test lifecycles on port `0`.

## Full-Stack SSR Web Apps and REST APIs (`@term/application`)

Declarative `hook /path` tables compile into a unified `route(host, request)` and `boot(url, port)` shared between Node SSR (`term run`), browser client routing (`term run --environment browser`), and Cloudflare Workers (`term bundle`). Write route paths bare (never `'/about'`), using `:param` for segments and `**` for catch-all tails (literal > `:param` > `**`).

```term
load @term/application/dom/dom
  find view
load @term/application/view/native/{platform}/host
  find host
load @term/application/http/body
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
    save posted, fill(read-body(request), like book-input)
    back redirect('/')

hook /books/:title
  view shelf
```

Route directives inside `hook`:
- `seed title, <text>` and `seed description, <text>` (or `og:image`, `twitter:card`) populate `<head>` on SSR and update `document.title` in the browser.
- `seed load, read <task>` runs a loader with matched params and passes `data` into the route `view`.
- `seed layout, <name>` wraps the view inside a slotted layout using `site`.
- Same-URL HTTP handlers `task post`, `task put`, `task patch`, `task delete` take `(request, params)` and return `response` (`task get` is refused since `GET`/`HEAD` always render `view`). Missing methods return `405` with an `allow` header.
- Inside manual `task route(host, request) -> maybe response`, call `set-status(404)` (`@term/application/dom/page`) and end with `back answer-nothing()` (`@term/application/view/route-answer`) after rendering into `host`.
- `read-body` + `fill ... like <form>` (`@term/application/http/body`) automatically converts `snake_case` JSON or form keys into `kebab-case` fields. Guard parsing with `mark unsafe` and return `expose(problem)` (`@term/application/http/tell`) for `400` (`data-mismatch`, `json-mismatch`) or `415` (`body-exclusion`). Always sanitize raw HTML strings with `escape-html` (`@term/application/http/escape`).

For pure JSON or binary `application/tree+code` APIs without HTML views, assemble `make route` (`method`, `path`, `handle`) and pass to `serve route-server(routes), port` (`@term/application/http/http` + `http/serve`), using `code-response(data)` and `code-of-request(request)` from `@term/application/http/code` (64 MiB Zstandard decompression cap).

### Node, Browser Dev, and Cloudflare Workers (`term bundle`)

| mode or command | environment | behavior and outputs |
| --- | --- | --- |
| `term run [star] [--port N]` | `node` (default) | Serves SSR from TCP port (default `2400`) and static assets under `/base/**`, polling `/base/__id` in dev |
| `term run --environment browser` | `browser` | Serves per-file ESM modules (`/@mod/<hash>.mjs`, default `5173`) from `127.0.0.1` (`TERM_DEV_HOSTS` expands hosts) with SSE reload |
| `term bundle [entry] [--target cloudflare]` | `cloudflare` | Forces `NODE_ENV=production`, requires explicit `boot` ending with `back host(route, port)`, writes `work/index.ts`, `work/app.mjs`, and content-hashed `build/boot-<hash>.js` + `build/asset-manifest.json` |

Minimal `wrangler.toml` for deploying `term bundle`:

```toml
name = "my-app"
main = "work/index.ts"
compatibility_date = "2025-05-01"
compatibility_flags = ["nodejs_compat"]

[assets]
directory = "build"
binding = "ASSETS"
```

Cloudflare Workers return `415` on `Content-Encoding: zstd` request bodies because Workers lack built-in zstd decompression.

## Reactive State, Native Views, and Device Capabilities

`@term/application/view/reactive` implements fine-grained signals without a virtual DOM (`make-signal`, `read-signal`, `write-signal`, `make-effect`, `make-memo` with `bind fallback`, `batch`, `open-scope`, `close-scope`, `make-root`, `dispose-scope`, `on-cleanup`, `untrack`, `on-mount`). Records use `mark shared` for reference semantics across value-type targets such as Swift.

Inside `view <name>` (`take host, like view`), create raw HTML tags via `view <tag>` (or `node <tag>` if shadowed by a component), reactive text via `read <expr>`, attributes and component props via `bind <attr>, <val>`, event handlers via `hook <event>`, element refs via `name <ref>`, child slots via `site`, conditionals via `fork test`, and loops via `walk list` (`hook next / take site, name x`). Note that `walk list` rebuilds rows rather than keying (`renderEach`), and component list items wrap in `<seed-fragment>`.

One `view` definition renders natively with no WebView or JS engine by replacing `page-body()` with `open-root(title, width, height)` and `run-app()` from `@term/application/dom/native/toolkit/dom`:

```term
load @term/application/view/reactive
  find make-signal
  find read-signal
  find write-signal
load @term/application/dom/dom
  find view
load @term/application/dom/native/toolkit/dom
  find open-root
  find run-app

view counter
  take host, like view
  save count, make-signal(0)
  view button
    hook click
      write-signal count, add(read-signal(count), 1)
    read '{read-signal(count)}'

task main
  save root, open-root('Counter', 400, 300)
  counter root
  run-app()
```

Native and WebView packaging targets:
- `--target compose` produces a jpackage desktop JVM app under `host/compose/` (no Gradle required, using only `kotlinc` + `jpackage`).
- `--target compose-android` produces a debug Jetpack Compose APK under `host/compose-android/`.
- `--target uikit` generates an Xcode project under `host/uikit/` (supports embedded `view swiftui` slots), and `term package --target uikit [--team <id>] [--link <https-url>]` builds signed `.xcarchive` / `.ipa` + OTA install HTML.
- `--environment macos --compile` builds an AppKit binary, while `--environment android` targets Android Views.
- `@term/application/dom/native/terminal/app` exposes `run-terminal(root)` and screen-reader `run-terminal-lines(root)` for raw-mode diffed Terminal TUIs on Node or Rust (`--emit rust --compile`).
- WebView casks (`cask.term` + `face/base.term`, `@term/native/cask`) build with `--target macos|ios|android|linux|windows`, live-reload with `--url http://127.0.0.1:4100`, bundle installers with `term package --target macos --dmg [--sign <id>]`, sign OTA web updates via `term release <dir>`, and isolate host capabilities (`file`, `environment`, `process`, `network`, `db`) via `scope.term` and generated `dispatch.term` allowlists (`serve`).

Database access on `@term/application/base/postgres` (`connect`, `query`, `run`, `field`, `with-transaction`, `with-transaction-decision`, `release`, all `mark async`) connects to real PostgreSQL via `pg.Pool` on Node and `tokio-postgres` on Rust (with fail-closed error propagation and result-aware rollback via `with-transaction-decision`). Swift and Kotlin fail closed with `halt failure` rather than silently substituting SQLite: import `@term/base/database/sqlite` explicitly for embedded local SQLite storage, or `@term/base/database/postgres` for explicit non-global PostgreSQL connection pools. Twenty cross-platform device modules live under `@term/application/view/*` (`permission`, `camera`, `microphone`, `audio`, `download`, `files`, `contacts`, `calendar`, `photos`, `torch`, `location`, `clipboard`, `vibration`, `notification`, `open`, `battery`, `network`, `motion`, `secret`, `biometric`) plus reactive `device-trait(name)` in `@term/application/view/device`, returning closed plain-text statuses (`unavailable` where unsupported) and auto-generating manifest grants.

## Multi-Target Builds, `{platform}` Resolution, and Arithmetic Semantics

Use `--emit <backend>` to compile one file closure (`node`, `rust`, `swift`, `kotlin`, `wgsl`, `hvm`, `llvm`, `wasm`) with optional `--output <path>`, `--units` (per-module files for `rust`/`swift`/`kotlin`), `--compile`, `--run`, and `--main <task>` (`run` > `boot` > `main`). Use `--environment <env>` to compile every entry (`run`, `boot`, `main`) in the project (`node`, `browser`, `cloudflare`, `webview`, `rust`, `swift`, `kotlin`, `macos`, `android`). `--emit llvm` and `--emit wasm` (`wasm32-wasip1`) compile via Rust as single units (programs needing external crates such as exact `big-decimal` or `regex` are refused). `--emit wgsl` and `--emit hvm` accept numeric subsets only and refuse `--run`. Compiled Rust, Kotlin, and sync Swift entry drivers run on a 1 GiB stack thread (except single-threaded WASI and async Swift).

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
| Integer overflow (`+`, `-`, `*`, `-x`, `/`) | `__TermStop` outside `±(2^53 - 1)` | `checked_*` `.expect("excess: ...")` panic outside signed 64-bit | `termStop` + `exit(1)` (or proven safe `&+`) | `TermStop` (`Math.*Exact`) | Never (uncatchable stop) |
| Integer `divide` (`7/2 -> 3`, `-7/2 -> -3`) | `Math.trunc` toward zero | `/` toward zero | `/` toward zero | `/` toward zero | Truncation never fails |
| Unproven div / rem by zero | `TermException` (`defect`) | Native panic | Native trap | `TermException` (`defect`) | TS & Kotlin only (`term prove` gates before build) |
