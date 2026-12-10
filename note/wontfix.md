# Intentional Non-Goals

Term makes deliberate trade-offs to stay readable, sound, verifiable, and portable across four native targets. Features below are excluded on purpose and will not be added.

## Sigil-heavy syntax

Term keeps keyword-first indentation trees (`task`, `form`, `fork test`, `sift`, `walk`, `load`) instead of C-family punctuation soup (`=>`, `::`, `<>`, `??`, `?.`). One uniform parser drives code, data, manifests, UI views, HTTP routes, and grammar mills without context-sensitive lexer hacks.

## Unsound `Type : Type`

Term will not adopt `Type : Type` or disable universe stratification. The dependent kernel enforces predicative cumulative universes alongside an impredicative `Prop` layer so proof terms cannot derive `False` via Girard's paradox and every zero-axiom claim remains exportable to Lean 4.

## Ambient authority by default

Term rejects hidden global capabilities inside sandboxed builds. Native bindings (`dock load` and raw host `bind`) are banned in untrusted profiles, capability usage is inferred transitively across module graphs, and dependencies attenuate strictly below their parent's policy.

## Silent wrapping integer arithmetic

`number` arithmetic checks overflow by default and never wraps silently modulo 2^64. Term will not clutter ordinary code with wrapping operator variants (`+%`, `-%`). Code that needs proven-safe hot loops discharges bounds and range obligations through `term prove` so emitters can elide runtime checks cleanly. Explicit wrapping or saturating conversions live in `@term/base/integer/signed` and `@term/base/integer/unsigned`.

## Custom interpreter-only bytecode VM

Term will not ship a bespoke runtime VM as its primary execution model. Compiling directly to readable, idiomatic TypeScript, Rust, Swift, and Kotlin lets Term code run natively on servers, browsers, iOS, Android, and desktop toolchains while interoperating directly with host libraries and debuggers.

## Structural duck typing for interfaces

`mask` implementations are nominal (`wear` and `suit`), never structural. Accidental method-name overlap will not silently satisfy an interface contract or break coherence across modules.

## Inner-block variable shadowing via `save`

`save` binds once per task and mutates on subsequent writes inside branches and loops. Term will not add implicit inner-block shadowing on `save`, which hides subtle state bugs in imperative loops and branching code.

## Implicit nullability and unchecked escape hatches

Term will not add implicit `null` or `undefined` to ordinary types. Optionality is always explicit (`maybe`), recoverable failures are tracked through checked `halt` exception sets, and dynamic host interop stays confined behind typed boundaries.

## Ad-hoc string-hacked parsers and multi-line escape blobs

Term will not add special-case hardcoded parsers for domain sub-languages or accept `\n`-escaped multi-line host strings. Embedded dialects (math, patterns, globs, queries, schedules, configs) belong in declarative `mine`/`mint` mills, and verbatim host blocks belong in `role <language>` blocks.

## Deprecation aliases and legacy shims

Term maintains a single canonical spelling for every CLI verb, keyword, and stdlib API. When a name is improved, callers migrate directly instead of accumulating permanent deprecated aliases or dual-syntax modes.
