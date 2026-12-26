# Intentional Non-Goals

Fate makes deliberate trade-offs to stay readable, sound, verifiable, and portable across four native targets. Features below are excluded on purpose and will not be added.

## Sigil-heavy syntax

Fate keeps keyword-first indentation trees (`task`, `form`, `case`, `fork`, `sift`, `walk`, `load`) instead of C-family punctuation soup (`=>`, `::`, `<>`, `??`, `?.`). One uniform parser drives code, data, manifests, UI views, HTTP routes, stylesheets, serializers, and grammar mills without context-sensitive lexer hacks.

## Unsound `Type : Type`

Fate will not adopt `Type : Type` or disable universe stratification. The dependent kernel enforces predicative cumulative universes with Bellman-Ford acyclicity checks alongside a proof-irrelevant `Prop` layer so proof terms cannot derive `False` via Girard's paradox and zero-axiom claims remain exportable to Lean 4.

## Ambient authority by default

Fate rejects hidden global capabilities inside sandboxed builds. Native host bindings are banned in untrusted profiles, typed effect rows (`mask`/`need`) and capability usage are tracked transitively across module graphs, and dependencies attenuate strictly below their parent's policy.

## Silent wrapping integer arithmetic

`number` arithmetic checks overflow by default and never wraps silently modulo 2^64. Fate will not clutter ordinary code with wrapping operator variants (`+%`, `-%`). Code that needs proven-safe hot loops discharges bounds and range obligations through `fate prove` so emitters can elide runtime checks cleanly. Explicit wrapping or saturating conversions live in `@fate/base/integer/signed` and `@fate/base/integer/unsigned`.

## Custom interpreter-only bytecode VM

Fate will not ship a bespoke runtime VM as its primary execution model. Compiling directly to readable, idiomatic TypeScript, Rust, Swift, and Kotlin lets Fate code run natively on servers, browsers, iOS, Android, and desktop toolchains while interoperating directly with host libraries and debuggers.

## Structural duck typing for interfaces

`mask` implementations are nominal (`wear` and `suit`), never structural. Accidental method-name overlap will not silently satisfy an interface contract or break coherence across modules.

## Inner-block variable shadowing via `save`

`firm` binds immutable values, `flex` binds mutable variables, and `save` reassigns an existing `flex` binding across branches and loops. Fate will not add implicit inner-block shadowing on `save`, which hides subtle state bugs in imperative loops and branching code.

## Implicit nullability and unchecked escape hatches

Fate will not add implicit `null` or `undefined` to ordinary types. Optionality is always explicit (`maybe`), `unknown` is unconditionally strict and requires narrowing, recoverable failures are tracked through checked `halt` exception sets, and dynamic host interop stays confined behind typed boundaries.

## Ad-hoc string-hacked parsers and multi-line escape blobs

Fate will not add special-case hardcoded parsers for domain sub-languages or accept `\n`-escaped multi-line host strings. Embedded dialects (math, patterns, globs, queries, schedules, configs) belong in declarative `mine`/`mint` mills, serialization belongs in `lace`, and verbatim multi-line text belongs in indented `text` blocks.

## Deprecation aliases and legacy shims

Fate maintains a single canonical spelling for every CLI verb, keyword, and stdlib API. When a name is improved, callers migrate directly instead of accumulating permanent deprecated aliases or dual-syntax modes.
