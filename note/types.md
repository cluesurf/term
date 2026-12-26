# Fate Type System Specification

Fate runs two static checkers in sequence before emitting code: a **surface inference checker** that solves types, enforces strict `unknown` narrowing, resolves nominal masks and typed effects, tracks exceptions, and checks single-use ownership and loans, followed by a **dependent type kernel** that verifies proof terms and type-level indices.

## Base types and built-ins

| Type | Meaning | TS | Rust | Swift | Kotlin |
| --- | --- | --- | --- | --- | --- |
| `text` | UTF-8 string | `string` | `String` | `String` | `String` |
| `number` | Whole integer | `number` | `i64` | `Int` | `Long` |
| `float` | 64-bit IEEE-754 | `number` | `f64` | `Double` | `Double` |
| `boolean` | Truth value | `boolean` | `bool` | `Bool` | `Boolean` |
| `void` | Unit / no value | `void` | `()` | `Void` | `Unit` |
| `bytes` | Raw byte buffer | `Uint8Array` | `Vec<u8>` | `[UInt8]` | `ByteArray` |
| `like list, like T` | Ordered mutable list | `T[]` | `Rc<RefCell<Vec<T>>>` | `SeedList<T>` | `MutableList<T>` |
| `like hash` (children `like K`, `like V`) | Insertion-ordered map | `Map<K, V>` | `Rc<RefCell<FateMap<K, V>>>` | `SeedMap<K, V>` | `MutableMap<K, V>` |

Write annotations with `like` on `take` (parameters), `link`/`slot` (fields), and as a standalone line under `task` for the return type. Multi-argument generic types such as `hash` and `result` take their type arguments as indented sibling `like` children or concise comma siblings (`like hash text, number`):

```fate
take headers
  like hash
    like text
    like text
```

Under concise default syntax, `list T` shortens `like list, like T` and `hash K, V` shortens `like hash` with indented `like K` and `like V`.

### Numeric types and ranges

- **`number` (and aliases `integer`, `size`)**: whole numbers with truncating integer division toward zero. Overflow never wraps: it halts uncatchably (`__FateStop` / `__fateIntStop` on TS past `±(2^53 - 1)`, `checked_*` panic on Rust, `fateStop` + `exit(1)` on Swift, `FateStop` on Kotlin past signed 64-bit `-2^63..2^63 - 1`). Division or remainder by zero raises a catchable `defect` (`FateException`) on TS/Kotlin and traps on Rust/Swift.
- **`natural-number`**: compiles as `number` at runtime, carries `n >= 0` in the proof layer, and uses saturating/truncating natural subtraction (`max(0, a - b)`) so numeric ring unfolding skips tasks taking `natural-number`.
- **`float` (`f32`, `f64`)**: 64-bit IEEE-754 floating point, unchecked for overflow. Exact nearest-even rounding is guaranteed across all four backends for `add`, `subtract`, `multiply`, `divide`, and `square-root`. `number` widens directionally to `float`, while passing `float` where `number` is expected is refused (convert via `to-number` in `@fate/base/float`).
- **`decimal`**: `like decimal` is refused by the compiler (`decimal` is not a built-in scalar type). Load `big-decimal` from `@fate/base/decimal` for exact base-10 arithmetic backed by `@fate/base/integer/big`.
- **Fixed-width integers (`u8`, `u16`, `u32`, `u64`, `u128`, `i8`, `i16`, `i32`, `i64`, `i128`)**: compile to `number` at runtime (`i64`/`Int`/`Long` on native targets, 53-bit safe integer on JavaScript targets). Compile-time literal checking enforces both the mathematical width bounds and the honest runtime-representable bounds of the target (`runtime-width-limit-of` in `checker-switches.fate`) so checked programs never silently truncate or wrap `u64`, `u128`, or `i128` at runtime. `FATE_WIDTH_RANGES` defaults **ON** (`FATE_WIDTH_RANGES=0` opts out), keeping container element widths invariant (`list<u8>` is incompatible with `list<number>`) and generating tier-0 proof obligations for computed values. Runtime checked/wrapping/saturating conversions live in `@fate/base/integer/unsigned` and `@fate/base/integer/signed`, and full arbitrary-precision or 128-bit values live in `@fate/base/integer/big` and `@fate/base/integer/128`.

| Type | Mathematical range | Native runtime `number` cap | JS/TS runtime `number` cap | Literal validation | Overflow behavior |
| --- | --- | --- | --- | --- | --- |
| `u8` / `u16` / `u32` | `0..255` / `65535` / `4294967295` | Exact | Exact | Compile-time error outside range | Checked halt |
| `i8` / `i16` / `i32` | `-128..127` / `-32768..32767` / `-2^31..2^31-1` | Exact | Exact | Compile-time error outside range | Checked halt |
| `i64` | `-2^63..2^63-1` | Exact (`i64`/`Int`/`Long`) | `±(2^53 - 1)` | Compile-time error past target cap | Checked halt |
| `u64` | `0..2^64-1` (`18446744073709551615`) | Capped at `0..2^63-1` (`i64::MAX`) | Capped at `0..2^53-1` | Compile-time error `< 0` or past runtime cap (use `big-integer` above cap) | Checked halt |
| `u128` / `i128` | `0..2^128-1` / `-2^127..2^127-1` | Capped at signed `i64` when written as `number` | Capped at `±(2^53 - 1)` | Compile-time error outside runtime cap (use `@fate/base/integer/128` / `big-integer`) | Checked halt |
| `big-integer` | Unbounded | Exact arbitrary precision | Exact arbitrary precision | Exact decimal strings (`make-big-integer`) | Unbounded |

## Inference and generics

Fate infers four things automatically:

1. Local bindings (`firm x, expr` and `flex x, expr`) take the type of `expr`.
2. Unwritten task return types take the type of `back` (or `void` if none).
3. Empty `make list` or `make hash` containers infer their element or key-value types from the first `push` or `set` (respecting the ML value restriction so mutable containers stay monomorphic).
4. Unannotated parameters (`take x` with no `like`) unify to the type of the first call site and reject conflicting later calls.

Compiler switches (`checker-switches.fate`):

- `unknown` strictness (`seam` and `strict-unknown`): unconditionally ON with no opt-out variable.
- `FATE_WIDTH_RANGES=0`: opts out of default-ON width-range tier-0 obligations and container element width invariance.
- `FATE_INFER_AMBIGUOUS=0`: opts out of default-ON refusal when two in-scope overloads match a call equally.
- `FATE_INFER_STRICT=1`: rejects unannotated parameters on uncalled tasks.
- `FATE_STRICT_TERMINATION=1`: upgrades non-termination checks to strict mode.
- `FATE_STRICT=1`: enables all strict checker gates together.

### Pattern exhaustiveness and `guard-strict`

- Value-returning `sift` matches require unconditional exhaustiveness over every variant of the matched form (including nested constructors such as `maybe<maybe<number>>`, reporting exact missing witnesses like `some(none)`).
- Under `guard-strict` semantics, guarded arms never count toward unconditional variant coverage unless proven exhaustive, and arms shadowed by earlier unconditional patterns or wildcards (`miss`) are flagged as unreachable.
- Flow-sensitive branch narrowings are invalidated on direct assignments, mutating calls touching the narrowed path, and impure writes that may alias `mark shared` records.

### Parametric generics (`suit`)

```fate
form chain
  suit item
  case chain-end
  case chain-node
    link value, like item
    link rest, like chain item

task identity
  suit item
  take value, like item
  like item

  back value
```

- Declare one `suit <param>` line per type parameter (with optional `need <mask>` constraints). Each call instantiates fresh type variables.
- A recursive generic `form` referencing itself supplies its type arguments (`like chain item`, never bare `like chain`).
- First-class task signatures nest under `like task`:

```fate
take visit
  like task
    take item, like number
    like void
```

## Algebraic forms and equality

```fate
form token
  mark tag, name kind
  case word
    link text, like text
  case integer
    link value, like number

mold user-missing, like absence
  bind note, 'User missing'
  link user-id, like text
```

- **Records (`link`/`slot`) and sum types (`case`)**: compile to TS interfaces/discriminated unions, Rust structs/enums, Swift structs/enums, and Kotlin data/sealed classes. Native backends omit stored tag strings unless code reads `x.form` (or `x.<custom-tag>` via `mark tag`).
- **Extension (`like <parent>`)**: inherits parent fields, pins defaults via `bind`, and appends fields via `link` (used for custom `mold` exceptions). Exception checking and `sift` match strictly by exact form identity (`kind`), with no `like`-chain subtyping.
- **Structural equality by default**: `is-equal` compares records, lists, maps, and bytes deeply across all backends (`__fateEqual` on TS, `PartialEq` on Rust, `Equatable` on Swift, `data class` + `fateEqual` on Kotlin). Records work directly as `hash` and `set` keys with uniform float rules (`NaN` matches `NaN` as map keys, `-0.0` equals `0.0`, while `is-equal(NaN, NaN)` stays `false`).
- **Identity equality (`mark shared`)**: opts a `form` out of structural equality so two references compare by object identity and field writes via `save obj.field, val` are observable through aliases.

## Interfaces (`mask`, `wear`, `suit`, `need`) and Typed Effects

Masks are nominal typeclasses and capability interfaces (structural duck typing is rejected).

```fate
mask scorer
  task score
    take self
    like number
  task bonus
    take self
    like number
    back add(score(self), 1)

form player
  link points, like number
  wear scorer
    task score
      take self
      like number
      back self.points

task double-score
  suit item, need scorer
  take x, like item
  like number

  back multiply(score(x), 2)
```

- **`wear` vs external `suit`**: `wear` implements a mask inside a `form`. External `suit` implements a mask outside the form (including conditional instances with `need` bounds and tie-breaking via `mark priority`). Keep external implementations beside either the `form` or the `mask` to prevent split-package instance conflicts.
- **Typed effects and capability layers**: tasks declare ambient effect requirements with `need <mask>` (for example `need clock-effect` or `need filesystem-effect` from `@fate/base/effect`). Each capability carries a `capability-locality` (`shareable`, `scoped`, or `exclusive`). The compiler resolves provider layers topologically at build time, rejects cycles (`provider-cycle`), enforces LIFO cleanup order, confines root-only host authority, and monomorphizes Rust capability-bearing tasks into static functions taking `&State` and `&mut State` with zero vtable dispatch.
- **Operator masks (`@fate/base/arithmetic`)**: wearing `addition`, `subtraction`, `multiplication`, `division`, or `negation` dispatches `add`, `subtract`, `multiply`, `divide`, and `negate` directly to the worn tasks.
- **Target lowering**: dictionary passing on TS, `trait`/`impl` and static monomorphization on Rust, `protocol`/`extension` on Swift, `interface` + class conformance on Kotlin.

## Optionality and explicit results (`maybe`, `result`)

Fate has no `null`. Use `need false` on a form field when omitted fields default to empty values, or use `@fate/base/maybe` and `@fate/base/result`:

```fate
load @fate/base/maybe
  find maybe

load @fate/base/result
  find result

form maybe-example
  link optional-name
    like maybe, like text
    need false
  link fallback-age, like number, need false
```

- **`maybe` (`@fate/base/maybe`)**: `suit t`, `case some` (`link value, like t`), `case none`. Methods: `is-some`, `is-none`, `unwrap-or`, `map`, `and-then`.
- **`result` (`@fate/base/result`)**: `suit t`, `suit e`, `case okay` (`link value, like t`), `case error` (`link value, like e`). Methods: `to-maybe`, `is-okay`, `is-error`, `unwrap-or`, `map`, `map-error`.
- **When to use `result` vs `halt`**: use `mold` + `halt` + `halt take` for typed control-flow exceptions tracked in raise sets. Use `result` when storing or passing success/failure values inside data structures or collections.

## Strict `unknown`, `dynamic`, and opaque handles

- **`like unknown` (strict top type)**: accepts any Fate value and is unconditionally strict by default (`refuses-unknown-seam` is always on with no opt-out flag). `unknown` values always require narrowing before flowing into typed positions, and containers remain invariant (`list number` cannot pass as `list unknown`).
- **Narrowing `unknown`**: use `case`/`fork` with `is-number`, `is-float`, `is-text`, or `is-boolean`, or `sift` with concrete arms (`case number`, `case text`, `case point`, `case list` with `like T` + `take name`, `case hash` with `like K` + `like V` + `take name`) and a mandatory `miss` arm (`unknown` stays unnarrowed inside `miss`). Note TS narrows records structurally by field shape whereas Rust, Swift, and Kotlin check nominal types.
- **`like dynamic`**: unchecked FFI boundary type (`any` on TS/Swift/Kotlin, `Rc<dyn Any>` on Rust).
- **Opaque handles (`mark type`)**: `bind socket-handle, name 'any'` with `mark type` exposes `socket-handle` as an opaque nominal type in Fate while storing the host dynamic value at runtime.
- Both `unknown` and `dynamic` are declined by the dependent proof kernel.

## Ownership (`mark sole`), borrows (`@fate/base/loan`), and encapsulation (`mark hide`)

```fate
form permit
  mark hide
  mark sole
  link note, like text
```

- **`mark sole` (affine single-use ownership)**: checked across all backends after type checking (and omits `Clone` on Rust). A sole value is consumed when passed to a task, stored in `make`, returned via `back`, assigned via `save`, read out of a sole-typed field, or destructured into sole fields in `sift`. Reading a non-sole field (`permit.note`) or inspecting only a variant tag does not consume it.
- **Branches and loops**: `fork` and `sift` join by the maximum usage across arms (spending once in each branch is allowed). Spending an outer sole binding inside a `walk` loop is refused (creating and spending inside each iteration is allowed).
- **One-shot closures, loans, and containers**:
  - A closure capturing a `mark sole` binding becomes a **one-shot closure** (consumable at most once, consuming the captured outer binding, and refused in reusable positions or loops).
  - Scoped borrows use `@fate/base/loan` (`loan`, `loan-mutable`, `reborrow`, `downgrade-loan`) checked by default-pipeline NLL borrow-lifetime analysis (`sole-file` in `@fate/base/file/handle` borrows via `loan`/`loan-mutable` and closes once).
  - Ownership-propagating containers (`list`, `maybe`, `pair`, `result`, `hash` values, `loan`, and non-`shared` generic forms) compose ownership cleanly by meet.
  - Refused placements: storing sole values inside `mark shared` generic containers, `hash` keys, `unknown`/`dynamic`, or copying/cloning sole values.
- **`mark hide` (construction encapsulation)**: restricts `make`, `fill`, bodiless tasks, and `bind` host returns constructing the form to its declaring file (plus package `test/` files), failing elsewhere with `hidden-make`. The type name, field reads, and `sift` pattern matching stay public.

## Dependent type kernel and erasure

After surface checking passes, the dependent elaborator and normalization-by-evaluation (NbE) kernel re-checks every eligible task.

- **Universes**: `hold` (`Prop`, `Sort 0`, proof-irrelevant), `type` (`Type 0`), `like, rank u` (`Type u`), universe polymorphism, and `sort` (`Sort u`).
- **Primitives**: dependent `Pi` and `Sigma`, `Self x. T` inductives (strict positivity enforced directly by the kernel), observational `Id`/`refl`/`J` over `Pi` and `Sigma`, propositional truncations (`mark prop`), `S¹` (`circleBase`/`circleLoop`/`circleRec`), arrays (`arrayEmpty`/`arrayPush`/`arrayElim`), and built-in quotients (`Quot`/`quotMk`/`quotLift`/`quotInd`).
- **Quantities and erasure**: binder quantities are `0` (compile-time erased type indices and `hold` proofs), `1` (linear multiplicity), and `many` (runtime values). Compile-time indices on indexed families vanish before code emission while runtime `link` fields remain.
- **Three kernel outcomes per task** (pass `FATE_KERNEL_TRACE=1` to trace):
  1. **Checked as one term**: pure, terminating control flow lowers to one term and registers transparently so proofs can unfold it.
  2. **Checked statement by statement**: mutating `mark shared` fields, `sift` with `miss`, unguarded raises, closure writes, or impure calls check line by line without unfolding in proofs.
  3. **Declined**: `unknown`/`dynamic`, unsupported expressions, or member reads like `items.length` fall back to the surface checker verdict.

### Indexed families and type erasure example

```fate
form nat
  case zero
  case succ
    link prior, like nat

form vec
  suit n, like nat
  case empty
    head make zero
  case push
    link count, like nat
    link item, like number
    link rest, like vec
      head read count
    head make succ
      bind prior, read count
```

Here `n` is an erased compile-time type index (`0`-quantity), while `link count, like nat` on `case push` stays at runtime. Dependent `sift` matches automatically apply the convoy motive pattern so outer variables whose types depend on matched indices refine cleanly inside each arm.
