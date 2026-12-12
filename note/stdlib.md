# Standard Library (`@term/base`)

`@term/base` ships with the compiler and needs no external install. Import items with `load @term/base/<module>` and `find <symbol>`. Alias keyword collisions (`find read, name read-text`) or shared names (`find get, name hash-get`) with `, name <alias>`. Unless noted `mark unstable`, modules below carry `mark stable`. Pure data, math, text, byte, crypto, and cooperative concurrency modules run with uniform semantics across Node, browser, Rust, Swift, and Kotlin; OS-bound and host-specific modules document their target availability below.

## Collections and Algebraic Types

`hash` and `set` preserve first-insertion order on every backend. List reads (`get`, `xs.i`) trap out of bounds unless guarded by `term prove`.

| module | forms and exports |
| --- | --- |
| `@term/base/maybe` | `form maybe` (`case some` `value`, `case none`). Methods `is-some(self) -> boolean`, `is-none(self) -> boolean`, `unwrap-or(self, fallback) -> t`, `map(self, call) -> maybe s`, `and-then(self, call) -> maybe s`, `or-else(self, fallback) -> maybe t`, `filter(self, test) -> maybe t`, `get-or-else(self, fallback) -> t`, `unwrap(self) -> t` |
| `@term/base/result` | `form result` (`case okay` `value`, `case error` `value`). Methods `to-maybe(self) -> maybe t`, `is-okay(self) -> boolean`, `is-error(self) -> boolean`, `unwrap-or(self, fallback) -> t`, `map(self, call) -> result s e`, `map-error(self, call) -> result t f`, `and-then(self, call) -> result s e`, `unwrap-or-else(self, call) -> t` |
| `@term/base/list` | `form list` methods `length`, `is-empty`, `push(item) -> number`, `pop -> t`, `get(index) -> t`, `set(index, item) -> list t`, `clear -> list t`, `copy -> list t`, `contains(item) -> boolean`, `find-index(test) -> number`, `join(sep) -> text`, `reverse -> list t`, `concat(other) -> list t`, `slice(start, end) -> list t`, `map(call) -> list s`, `filter(test) -> list t`, `any(test) -> boolean`, `all(test) -> boolean`, `reduce(call, initial) -> s`, `first -> maybe t`, `last -> maybe t`, `index-of(item) -> number`, `last-index-of(item) -> number`, `take-first(count)`, `drop-first(count)`, `take-last(count)`, `drop-last(count)`, `take(count, side)`, `drop(count, side)`, `sum -> number`, `product -> number`, `unique -> list t`, `find(test) -> maybe t`. Free tasks `flatten(lists)`, `sort(items, compare)`, `sort-by(items, key)`, `zip(left, right)`, `enumerate(items)`, `chunk(items, count)`, `window(items, count)`, `group-by(items, key-of)`, `partition(items, test)`, `flat-map(items, call)`, `insert-at(items, at, item)`, `remove-at(items, at)`, `min-by(items, compare) -> maybe t`, `max-by(items, compare) -> maybe t`, `binary-search(items, target, compare) -> maybe number` |
| `@term/base/hash` | `form hash` (`head k, v`). Methods `get(key) -> maybe v`, `set(key, value) -> hash`, `has(key) -> boolean`, `remove(key) -> boolean`, `length -> number`, `is-empty -> boolean`, `keys -> list k`, `values -> list v`, `get-or-default(key, fallback) -> v`, `clear -> hash`, `entries -> list (pair k v)`, `change(key, fallback, call) -> v`, `map-values(call) -> hash k w`, `merge(other) -> hash` |
| `@term/base/set` | `form set` (`head t`). Methods `insert(item) -> set t`, `has(item) -> boolean`, `remove(item) -> boolean`, `length -> number`, `is-empty -> boolean`, `to-list -> list t`, `union(other)`, `intersect(other)`, `intersection(other)`, `difference(other)`, `symmetric-difference(other)`, `is-subset(other) -> boolean`, `is-superset(other) -> boolean`, `clear -> set t`. Free task `make-set(items) -> set t` |
| `@term/base/arena` | `form arena`, `form frozen-arena`, `form arena-handle`. Tasks `create-arena`, `allocate`, `read-handle`, `replace-handle`, `arena-length`, `is-frozen`, `freeze-arena` (seals and detaches `source` in O(1)), `has-frozen-handle`, `read-frozen`, `frozen-length`, `equal-arena-handle` |

Supporting `mark stable` modules in this group include `@term/base/pair` (`pair`), `@term/base/ordering` (`from-numbers`, `from-texts`, `is-less`, `is-greater`), `@term/base/walk` (lazy pipelines), `@term/base/range`, `@term/base/bitset`, `@term/base/sorted-map`, `@term/base/sorted-set`, `@term/base/pool`, and `@term/base/list/{deque,queue,stack,heap,bag,linked-list}`. The directional selector `@term/base/side` (`start`, `end`, `both`) is `mark unstable`.

## Text, Patterns, and Bytes

`text` indices and counts use Unicode scalar values (`rune-count`, `rune-at`, `rune-code-at`, `substring`), not UTF-16 units or UTF-8 bytes. Deprecated `char-count`, `char-at`, and `char-code-at` aliases forward to `rune-*`.

| module | exports and signatures |
| --- | --- |
| `@term/base/text` | `rune-count(value) -> number`, `rune-at(value, index) -> text`, `rune-code-at(value, index) -> integer`, `index-of(value, search, start-index?) -> integer`, `last-index-of(value, search) -> integer`, `split(value, delimiter) -> list text`, `substring(value, start-index, end-index?) -> text`, `to-lower-case(value) -> text`, `to-upper-case(value) -> text`, `starts-with(value, prefix) -> boolean`, `ends-with(value, suffix) -> boolean`, `trim(value) -> text`, `trim-start(value) -> text`, `trim-end(value) -> text`, `pad-left(value, length, fill) -> text`, `pad-right(value, length, fill) -> text`, `replace(value, search, replacement) -> text`, `replace-all(value, search, replacement) -> text`, `contains(value, search) -> boolean` |
| `@term/base/text/unicode` | `to-nfc`, `to-nfd`, `to-nfkc`, `to-nfkd`, `rune-count`, `byte-count`, `grapheme-count`, `grapheme-slice`, `to-runes`, `from-runes` |
| `@term/base/regex` | `matches(pattern, input) -> boolean`, `find-match(pattern, input) -> maybe regex-match`, `find-matches(pattern, input) -> list regex-match`, `match-group(match, index) -> maybe text`, `match-named(match, name) -> maybe text`, `replace-matches(pattern, input, replacement) -> text`, `replace-first-match`, `rewrite-matches`, `split-at-matches`, `escape-pattern`, `is-valid-pattern`, `regex-mismatch` |
| `@term/base/bytes` | `from-text(text) -> bytes`, `to-text(value) -> text` (lossy `U+FFFD`), `decode-utf8(value) -> maybe text`, `decode-utf8-lossy(value) -> text`, `encode(value, base) -> text` (`16` or `64`, raises `exclusion` otherwise), `decode(text, base) -> bytes` (`16` or `64`, raises `exclusion` otherwise), `to-hex(value) -> text`, `from-hex(text) -> bytes`, `parse-hex(text) -> maybe bytes`, `to-base64(value) -> text`, `from-base64(text) -> bytes`, `parse-base64(text) -> maybe bytes`, `length(value) -> number`, `concat(left, right) -> bytes`, `join-bytes(chunks) -> bytes`, `slice(value, start, end) -> bytes`, `to-byte-list(value) -> list number`, `from-byte-list(values) -> bytes`, `make-utf8-stream-decoder() -> utf8-stream-decoder` |
| `@term/base/byte-builder` | `make-byte-builder() -> byte-builder`. Methods `reserve`, `append`, `append-byte`, `append-text`, `length`, `clear`, `finish` |
| `@term/base/wire` | `form byte-order`, `form wire-error`, `form wire-reader`, `form wire-writer`. Zero-copy reader (`create-wire-reader`, `slice-wire-reader`, `read-unsigned-{8,16,32}`, `read-signed-{16,32,64}`, `read-signed-64-big`, `read-float-64`) and linear `byte-builder` writer (`create-wire-writer`, `write-unsigned-{8,16,32}`, `write-signed-{16,32,64}`, `write-signed-64-big`, `write-float-64`, `finish-wire-writer`) |

Related modules cover `@term/base/rune` (code-point predicates), `@term/base/text-builder`, `@term/base/text/case` (locale-aware casing), `@term/base/text/number` (`parse-integer`, `parse-float`, `read-number`), and `@term/base/text/format` (`mark unstable`, CLDR formatting).

## Numbers and Decimals

Integer arithmetic (`number`) truncates `divide` toward zero and stops fatally on overflow (`±(2^53 - 1)` on JS, signed 64-bit on Rust, Swift, and Kotlin). `big-decimal` implements `@term/base/arithmetic` (`add`, `subtract`, `multiply`) and omits `division` so division always names an explicit scale and rounding mode.

| module | exports and signatures |
| --- | --- |
| `@term/base/math` | `absolute(value) -> number`, `minimum(a, b) -> number`, `maximum(a, b) -> number`, `power(base, exponent) -> number`, `sign(value) -> number`, `square-root(value) -> number`, `round(value)`, `round-up(value)`, `round-down(value)`, `clamp(value, low, high) -> number`, `greatest-common-divisor(a, b) -> number`, `least-common-multiple(a, b) -> number`, `factorial(n) -> number` |
| `@term/base/float` | `square-root`, `round-down`, `round-up`, `round`, `power`, `absolute`, `sine`, `cosine`, `tangent`, `arc-sine`, `arc-cosine`, `arc-tangent`, `arc-tangent-of(y, x)`, `to-decimal(number) -> float`, `to-number(float) -> number`, `pi`, `tau`, `euler-number`, `exponent`, `natural-logarithm`, `logarithm-2`, `logarithm-10`, `hyperbolic-sine`, `hyperbolic-cosine`, `hyperbolic-tangent`, `truncate`, `is-not-a-number`, `is-infinite`, `is-finite`, `hypotenuse(x, y)` |
| `@term/base/decimal` | `form big-decimal` (`mantissa`, `scale`), `make-big-decimal(value: text) -> big-decimal`. Methods `at-scale(self, target)`, `text(self) -> text`, `add(self, other)`, `subtract(self, other)`, `multiply(self, other)`, `compare(self, other) -> number`. Free tasks `decimal-add`, `decimal-subtract`, `decimal-multiply`, `decimal-compare`, `decimal-divide(a, b, scale, mode) -> big-decimal` (raises `defect` on zero), `decimal-round(value, scale, mode) -> big-decimal`. `form rounding` (`half-even`, `half-up`, `half-down`, `up`, `down`, `ceiling`, `floor`) |

Also available are `@term/base/bit`, `@term/base/integer/{8,16,32,64}`, `@term/base/integer/big` (`mark unstable`), `@term/base/random`, and `@term/base/random/seeded` (`seeded-random`, `between`).

## Structured Data and Formats

| module | exports and signatures |
| --- | --- |
| `@term/base/json` | `parse(text) -> dynamic` (raises `json-mismatch`), `stringify(value: dynamic) -> text`, `get-field(value, key) -> dynamic`, `get-item(value, index) -> dynamic`, `json-kind(value) -> text`, `as-number(value) -> float`, `as-text(value) -> text`, `as-boolean(value) -> boolean`, `is-null(value) -> boolean`, `field-text(value, key) -> text`, `field-number(value, key) -> float`, `field-boolean(value, key) -> boolean`, `make-object() -> dynamic`, `set-field(value, key, field) -> dynamic`, `make-array() -> dynamic`, `push-item(value, item) -> dynamic`, `from-text(value) -> dynamic`, `from-number(value) -> dynamic`, `from-boolean(value) -> dynamic`, `make-null() -> dynamic`, `is-array`, `is-object`, `is-text`, `is-boolean`, `array-size(value) -> number`, `array-item(value, index) -> dynamic`, `object-keys(value) -> list text` |
| `@term/base/json/indent` | `mark unstable`. `stringify-indented(value: dynamic, indent: number) -> text`, `indent-json(text, indent: number) -> text` (matches JS `JSON.stringify(value, null, indent)` byte for byte across targets) |
| `@term/base/csv` | `parse(input) -> list (list text)`, `parse-with(input, delimiter)`, `stringify(rows) -> text`, `stringify-with(rows, delimiter)`, `csv-mismatch` |
| `@term/base/toml` | `parse-toml(text) -> toml`, `stringify-toml(value: toml) -> text`, `toml-field(value, name) -> maybe toml`, `toml-mismatch` (`form toml` cases `toml-table`, `toml-array`, `toml-text`, `toml-integer`, `toml-float`, `toml-boolean`, `toml-date-time`) |
| `@term/base/url` | `make-url(href, base?) -> url`, `url-valid(href, base?) -> boolean`, `href(self) -> text`, `origin(self) -> text` (`form url` fields `scheme`, `username`, `password`, `host`, `has-host`, `port`, `path`, `query`, `has-query`, `fragment`, `has-fragment`) |

Related `mark stable` format modules are `@term/base/json/check` (`check-json`, `json-mismatch`), `@term/base/gzip` (`gzip`, `gunzip`), `@term/base/zstd` (`zstd`, `unzstd`), and `@term/base/text/{base64,hex}`.

## Files and Paths

`@term/base/file` tasks are all `mark async` so one program runs on Node, browser OPFS, Rust, Swift, and Kotlin. Use `file/blocking` and `file/create` only when a synchronous caller (no browser target) cannot await.

| module | state | exports and signatures |
| --- | --- | --- |
| `@term/base/path` | `stable` | Pure-Term POSIX `/` operations `join(base, name) -> text`, `directory(target) -> text`, `file-name(target) -> text`, `file-extension(target) -> text`, `is-absolute(target) -> boolean`, `path-segments(target) -> list text`, `path-of-segments(segments, absolute) -> text`, `normalize-path(target) -> text`, `resolve-path(base, target) -> text`, `relative-path(from, target) -> text` |
| `@term/base/file` | `stable` | Async tasks `read(path) -> text`, `write(path, data)`, `read-bytes(path) -> bytes`, `write-bytes(path, data)`, `append(path, data)`, `remove(path)`, `copy(from, to)`, `move(from, to)`, `exists(path) -> boolean`, `test(path) -> boolean`, `stat(path) -> path-info`. Missing paths raise `absence`, OS permission or type errors raise `failure` |
| `@term/base/file/blocking` | `unstable` | Synchronous with no browser target `read(path) -> text`, `exists(path) -> boolean`, `stat(path) -> path-stat`, `list(path) -> list path-entry`, `resolve-real(path) -> text`, `path-kind(path) -> entry-kind`, `rename-path(from, to) -> boolean`, `remove-empty-folder(path) -> boolean`, `make-folder-link(target, at) -> boolean`, `write-path(path, body) -> boolean`, `link-target(path) -> text`, `read-bytes(path) -> bytes`, `read-input() -> bytes`. Forms `entry-kind`, `path-stat`, `path-entry` |
| `@term/base/file/create` | `unstable` | Synchronous with no browser target `make-folder(path) -> void` (recursive), `write-new(path, body) -> boolean` (`O_EXCL` atomic create, false on `EEXIST`), `make-new-folder(path) -> boolean` (single-level atomic `mkdir`, false on `EEXIST`) |

Other file modules are `@term/base/file/directory` (`mark stable`, Node, Rust, Swift, Kotlin; no browser target) and `@term/base/file/{handle,synchronous,stream,watch,temporary,link,permission,owner}` (`mark unstable`).

## Processes, Environment, Console, and Time

| module | state | exports and signatures |
| --- | --- | --- |
| `@term/base/process` | `stable` | `platform() -> text`, `exit(code: number) -> void`, `form child` |
| `@term/base/process/run` | `stable` | Async zero-shell OS spawn `run(command, argument-list, directory?, environment?, limit?, group?) -> run-result` (`code`, `output`, `error`, `signal`), `run-attached(command, argument-list, directory?, environment?, limit?) -> number`, `run-with-input(command, argument-list, input, directory?, environment?, limit?, group?) -> run-result`. Raises `command-absence` or `command-timeout` |
| `@term/base/process/current` | `stable` | `read() -> process-info` (`id`, `arguments`, `directory`, `executable`), `program-file() -> text`, `is-single-executable() -> boolean`, `exit(code?: size) -> void`, `listen(signal, handler) -> number`, `stop-listening(number)`, `listening-count(signal) -> number` |
| `@term/base/process/ending` | `unstable` | `set-exit-code(code: size) -> void` (sets process exit status on normal return without truncating output) |
| `@term/base/environment` | `stable` | `directory() -> text`, `change-directory(path)`, `variable(name) -> text`, `has-variable(name) -> boolean`, `set-variable(name, value)`, `remove-variable(name)`, `variables() -> hash text text`, `locale() -> locale`, `locales() -> list text` |
| `@term/base/console` | `stable` | `write(message) -> void` (no newline, flushed), `write-bytes(data: bytes) -> void`, `log(message) -> void`, `error(message) -> void` |
| `@term/base/time` | `stable` | `now() -> number` (wall-clock epoch milliseconds) |

Related `mark stable` modules cover `@term/base/log` (`info`, `warn`, `error`, `debug`), `@term/base/command`, `@term/base/terminal`, `@term/base/clock` (monotonic `now`, `sleep`), `@term/base/clock/timer`, `@term/base/duration`, `@term/base/calendar`, `@term/base/plain-date`, and `@term/base/timezone`. Stack-trace helpers in `@term/base/error/trace` (`capture-trace`, `format-trace`) and driver transport in `@term/base/find/send` (Node driver host only) are `mark unstable`.

## Network

`@term/base/network/http` holds `fetch`, `post`, `request`, and streaming exchanges (there is no `@term/base/network/fetch` module).

| module | targets | exports and signatures |
| --- | --- | --- |
| `@term/base/network/http` | Node, browser, Rust, Swift, Kotlin | `mark stable`. Async `request(method, url, body, header?, timeout?) -> http-response` (`status`, `body`, `headers` with lower-case keys), `fetch(url, header?, timeout?) -> http-response`, `post(url, body, header?, timeout?) -> http-response`. Streaming `open-exchange(method, url, body: bytes, header?, timeout?, redirect?) -> http-exchange` (`redirect` is `'follow'`, `'manual'`, or `'refuse'`), `read-exchange(exchange, limit) -> bytes`, `read-exchange-part(exchange, size, timeout?) -> bytes`, `cancel-exchange(exchange)`. Raises `timeout`, `outage`, `excess`, `refusal`, `absence`, `exclusion` |
| `@term/base/network/server` | Node, Rust, Swift, Kotlin | `mark stable` (no browser target). `form server` (`dock`, `host`, `port`). Async `start(port: size, host?, handler, secure?, certificate?, key?) -> server`, async `stop(server) -> void`, blocking `serve(port: size, host?, handler, secure?, certificate?, key?) -> void`. SSE streaming uses `open-stream(request) -> event-stream`, `send-event(stream, name, data)`, `end-stream(stream)`, async `stream-ended(stream)` |
| `@term/base/network/server/request` | Node, Rust, Swift, Kotlin | `mark unstable`. `form request` (`method`, `url`, `path`, `query`, `headers`, `body`, `dock`), `read(request) -> text` |
| `@term/base/network/server/response` | Node, Rust, Swift, Kotlin | `mark unstable`. `form response`, `form header`, `form event-stream`, `make-ok(body)`, `make-bytes(data, status?)`, `make-stream(stream)`, `make-status(status)`, `make(status?, body?)`, `with-header(response, name, value)`, `with-content-type(response, kind)` |

Other `mark stable` network modules are `@term/base/network/websocket` (Node, browser, Rust, Swift, Kotlin), `@term/base/network/dns`, and the OS-socket modules `@term/base/network/tcp` and `@term/base/network/udp` (Node, Rust, Swift, Kotlin; no browser target). Server-side WebSocket helpers (`@term/base/websocket`, `mark unstable`) and SQL database drivers (`@term/base/database/sqlite`, `@term/base/database/postgres`, `mark unstable`) have narrower host availability (Node and Rust for SQLite/PostgreSQL; Node for WebSocket server listening and broadcast) and refuse unsupported targets explicitly rather than acting as silent no-ops.

## Cryptography and UUID

All `@term/base/cryptography/*` and `@term/base/uuid` modules are `mark stable` and operate on `bytes` and `text`.

| module | exports and signatures |
| --- | --- |
| `@term/base/cryptography/digest` | Async `digest(input, algorithm: digest-algorithm) -> bytes`, `sha256(input) -> bytes`, `sha512(input) -> bytes`, `md5(input) -> bytes`. Sync hex `digest-sha256-text(input: text) -> text`, `digest-sha256-bytes-text(input: bytes) -> text`. `form digest-algorithm` (`sha-256`, `sha-512`, `md5`) |
| `@term/base/cryptography/hmac` | Async `hmac(key, data, algorithm: hmac-algorithm) -> bytes`, `sha256(key, data) -> bytes`, `sha512(key, data) -> bytes`, `verify-hmac(key, data, tag, algorithm) -> boolean`. Sync constant-time `is-equal-secret(left, right) -> boolean`. `form hmac-algorithm` (`sha-256`, `sha-512`) |
| `@term/base/cryptography/derive` | Async `pbkdf2(password, salt, iterations, length) -> bytes`, `hkdf(secret, salt, info, length) -> bytes`, `hash-password(password, rounds?) -> text` (default 600,000 PBKDF2-SHA256), `verify-password(password, stored) -> boolean` |
| `@term/base/cryptography/cipher` | Async AES-256-GCM `encrypt(key, nonce, plain, extra) -> bytes`, `decrypt(key, nonce, sealed, extra) -> bytes` (required `extra` AAD, where failed tag raises `refusal`) |
| `@term/base/cryptography/signature` | Async host Ed25519 `make-key-pair() -> key-pair` (`private-key`, `public-key`), `sign(private-key, message) -> bytes`, `verify(public-key, message, signature) -> boolean` |
| `@term/base/cryptography/ed25519` | Sync deterministic pure-Term Ed25519 + SHA-512 (never raises) `public-key-of-seed(seed) -> bytes`, `sign-with-seed(seed, message) -> bytes`, `verify-signature(public-key, message, signature) -> boolean`, `sha512-of(value) -> bytes` |
| `@term/base/cryptography/key-agreement` | Async X25519 `make-key-pair() -> exchange-pair` (`private-key`, `public-key`), `shared-secret(private-key, public-key) -> bytes` |
| `@term/base/cryptography/random` | Sync CSPRNG `bytes(size: number) -> bytes` |
| `@term/base/uuid` | Sync `version4() -> text` |

## Standard Exceptions

`@term/base/exception` (`mark stable`) defines `form exception` (`host`, `form`, `note`, `code`, `time`, `link`, `base`, `site`, `flow`), `exception-code() -> text`, `exception-time() -> number`, and 17 forms (each carrying `thing` plus specific fields below). Guard raises with `fork` / `mark unsafe` and catch with `halt take` / `take problem` / `sift problem`.

| form | default `note` | extra `link` fields beyond `thing` |
| --- | --- | --- |
| `defect` | `Invalid` | `value?`, `expected?` |
| `omission` | `Missing` | |
| `excess` | `Too large` | `limit?: number`, `actual?: number` |
| `shortage` | `Too small` | `limit?: number`, `actual?: number` |
| `mismatch` | `Mismatch` | `expected?`, `actual?` |
| `exclusion` | `Not accepted` | `value?`, `accepted?: list text` |
| `absence` | `Not found` | |
| `conflict` | `Conflict` | `current?` |
| `refusal` | `Refused` | `reason?` |
| `anonymity` | `Not signed in` | (`thing` optional) |
| `denial` | `Not permitted` | (`thing` optional) |
| `overload` | `Overloaded` | `thing?`, `retry-after?: number` |
| `outage` | `Unavailable` | `retry-after?: number` |
| `timeout` | `Timed out` | `waited?: number` |
| `overage` | `Over the limit` | `limit?: number`, `retry-after?: number` |
| `failure` | `Something went wrong` | |
| `bundle` | `Several problems` | `thing?`, `list: list exception` |

Uncatchable fatal stops live in `@term/base/stop` (`mark stable`) and bypass guarded `fork` blocks.

## Concurrency

The cooperative concurrency modules below are `mark stable` and run cooperatively on Node, browser, Rust, Swift, and Kotlin (`Promise` on JS, cooperative executors on Rust, Swift, and Kotlin). OS worker threads in `@term/base/task/worker` (`mark stable`) target Node, Rust, Swift, and Kotlin (no browser target).

| module | exports and signatures |
| --- | --- |
| `@term/base/task` | `spawn(job: async () -> r) -> handle r`, async `gather(works: list (async () -> r)) -> list r` (cancels siblings immediately on first raise), async `wait-all(jobs: list (handle r)) -> list r` (waits all, raises first error in list order). `form handle` methods are async `wait(self) -> r`, async `wait-within(self, ms) -> r` (cancels and raises `timeout` on expiry), `cancel(self) -> void` (waiters raise `outage`), `alive(self) -> boolean` |
| `@term/base/channel` | `make-channel() -> channel t`, `make-text-channel() -> channel text`. `form channel` (`head t`) methods: async `send(self, item: t) -> void`, `try-send(self, item: t) -> boolean`, async `receive(self) -> t`, async `receive-maybe(self) -> maybe t`, `try-receive(self) -> maybe t`, async `close(self) -> void`, `is-closed(self) -> boolean` |
| `@term/base/concurrency/channel` | `split-channel() -> channel-pair t` (`sender t`, `receiver t`), async `make-bounded-channel(capacity: number) -> bounded-channel t` (O(1) init, single-queue backpressure, `send`, `try-send`, `receive`, `receive-maybe`, `try-receive`, `close`, `is-closed`) |
| `@term/base/concurrency/scope` | `make-task-group() -> task-group`, `group-spawn`, `cancel-group`, `group-cancelled`, `group-closed`, `group-count`, async `settle-group`, async `with-scope` (cancels and awaits settlement of all child tasks before surfacing errors) |
| `@term/base/mutex` | `make-mutex() -> mutex`. `form mutex` async methods `lock(self) -> void`, `unlock(self) -> void` |
| `@term/base/atomic` | `make-atomic(initial: number) -> atomic`. `form atomic` sync methods `load(self) -> number`, `store(self, value: number) -> void`, `increase(self, delta: number) -> number` |

## Target Availability Summary

Modules that bind OS sockets, native processes, worker threads, or native database drivers have explicit target boundaries instead of silent browser or native no-ops:

| module group | Node | Browser | Rust | Swift | Kotlin |
| --- | --- | --- | --- | --- | --- |
| Pure data, math, text, regex, bytes, wire, crypto, cooperative concurrency | yes | yes | yes | yes | yes |
| `@term/base/file`, `@term/base/network/http`, `@term/base/network/websocket` | yes | yes | yes | yes | yes |
| `@term/base/file/directory`, `@term/base/file/{blocking,create}`, `@term/base/network/{server,tcp,udp}`, `@term/base/process/run`, `@term/base/task/worker` | yes | no | yes | yes | yes |
| `@term/base/database/sqlite`, `@term/base/database/postgres` (`mark unstable`) | yes | no | yes | no | no |
| `@term/base/websocket` server listening/broadcast (`mark unstable`) | yes | no | no | no | no |
| `@term/base/find/send` (`mark unstable`) | yes | no | no | no | no |

## Usage Examples

### File Read, JSON Field Access, and Exception Guard

```term
load @term/base/file
  find read, name read-file
load @term/base/json
  find parse
  find field-text
load @term/base/console
  find log

task boot
  fork
    mark unsafe
    save doc, parse(read-file('config.json'))
    log field-text(doc, 'name')
  halt take
    take problem
    log '{problem.form}: {problem.note}'
```

### Exact Decimals and Cooperative Concurrent Fetch

```term
load @term/base/decimal
  find make-big-decimal
  find decimal-divide
  find rounding
load @term/base/network/http
  find fetch
load @term/base/task
  find spawn
  find wait-all
load @term/base/list
  find list

task fetch-pair
  mark async
  like list, like text
  save a
    spawn
      task job-a
        like text
        back get-body('https://example.com/a')
  save b
    spawn
      task job-b
        like text
        back get-body('https://example.com/b')
  save unit, decimal-divide(make-big-decimal('10.00'), make-big-decimal('3'), 4, make(half-even))
  back wait-all(make list, a, b)

task get-body
  take url, like text
  mark async
  like text
  save res, fetch(url)
  back res.body
```
