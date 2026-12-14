# Term Type System Specification

Term runs two static checkers in sequence before emitting code: a **surface inference checker** that solves types, enforces nominal masks, tracks exceptions, and checks single-use ownership, followed by a **dependent type kernel** that verifies proof terms and type-level indices.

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
| `like hash` (children `like K`, `like V`) | Insertion-ordered map | `Map<K, V>` | `Rc<RefCell<TermMap<K, V>>>` | `SeedMap<K, V>` | `MutableMap<K, V>` |

Write annotations with `like` on `take` (parameters), `link`/`slot` (fields), and as a standalone line under `task` for the return type. Multi-argument generic types such as `hash` and `result` take their type arguments as indented sibling `like` children (never comma-chained, since a comma nests the next `like` inside the previous one):

```term
take headers
  like hash
    like text
    like text
```

Under concise default syntax, `list T` shortens `like list, like T` and `hash K, V` shortens `like hash` with indented `like K` and `like V`.

### Numeric types and ranges

- **`number` (and aliases `integer`, `size`)**: whole numbers with truncating integer division toward zero. Overflow never wraps: it halts uncatchably (`__TermStop` on TS past `±(2^53 - 1)`, `checked_*` panic on Rust, `termStop` + `exit(1)` on Swift, `TermStop` on Kotlin past signed 64-bit `-2^63..2^63 - 1`). Division/remainder by zero raises a catchable `defect` exception on TS/Kotlin and traps on Rust/Swift.
- **`natural-number`**: compiles as `number` at runtime, carries `n >= 0` in the proof layer, and uses saturating/truncating natural subtraction (`max(0, a - b)`) so numeric ring unfolding skips tasks taking `natural-number`.
- **`float` (`f32`, `f64`)**: 64-bit IEEE-754 floating point, unchecked for overflow. Exact nearest-even rounding is guaranteed across all four backends for `add`, `subtract`, `multiply`, `divide`, and `square-root`. `number` widens directionally to `float`, while passing `float` where `number` is expected is refused (convert via `to-number` in `@term/base/float`).
- **`decimal`**: `like decimal` is refused by the compiler (`decimal` is not a built-in scalar type). Load `big-decimal` from `@term/base/decimal` for exact base-10 arithmetic backed by `@term/base/integer/big`.
- **Fixed-width integers (`u8`, `u16`, `u32`, `u64`, `u128`, `i8`, `i16`, `i32`, `i64`, `i128`)**: compile to `number` at runtime (`i64`/`Int`/`Long` on native targets, 53-bit safe integer on JavaScript targets). Compile-time literal checking enforces both the mathematical width bounds AND the honest runtime-representable bounds of the target (`runtime-width-limit-of` in `checker-switches.term`) so checked programs never silently truncate or wrap `u64`, `u128`, or `i128` at runtime. `TERM_WIDTH_RANGES` defaults **ON** (`TERM_WIDTH_RANGES=0` opts out), keeping container element widths invariant (`list<u8>` is incompatible with `list<number>`) and generating tier-0 proof obligations for computed values. Runtime checked/wrapping/saturating conversions live in `@term/base/integer/unsigned` and `@term/base/integer/signed`, and full arbitrary-precision or 128-bit values live in `@term/base/integer/big` and `@term/base/integer/128`.

| Type | Mathematical range | Native runtime `number` cap | JS/TS runtime `number` cap | Literal validation | Overflow behavior |
| --- | --- | --- | --- | --- | --- |
| `u8` / `u16` / `u32` | `0..255` / `65535` / `4294967295` | Exact | Exact | Compile-time error outside range | Checked halt |
| `i8` / `i16` / `i32` | `-128..127` / `-32768..32767` / `-2^31..2^31-1` | Exact | Exact | Compile-time error outside range | Checked halt |
| `i64` | `-2^63..2^63-1` | Exact (`i64`/`Int`/`Long`) | `±(2^53 - 1)` | Compile-time error past target cap | Checked halt |
| `u64` | `0..2^64-1` (`18446744073709551615`) | Capped at `0..2^63-1` (`i64::MAX`) | Capped at `0..2^53-1` | Compile-time error `< 0` or past runtime cap (use `big-integer` above cap) | Checked halt |
| `u128` / `i128` | `0..2^128-1` / `-2^127..2^127-1` | Capped at signed `i64` when written as `number` | Capped at `±(2^53 - 1)` | Compile-time error outside runtime cap (use `@term/base/integer/128` / `big-integer`) | Checked halt |
| `big-integer` | Unbounded | Exact arbitrary precision | Exact arbitrary precision | Exact decimal strings (`make-big-integer`) | Unbounded |

## Inference and generics

Term infers four things automatically:

1. Local bindings (`save x, expr`) take the type of `expr`.
2. Unwritten task return types take the type of `back` (or `void` if none).
3. Empty `make list` or `make hash` containers infer their element/key-value types from the first `push` or `set` (respecting the ML value restriction so mutable containers stay monomorphic).
4. Unannotated parameters (`take x` with no `like`) unify to the type of the first call site and reject conflicting later calls.

Strict compiler switches:

- `TERM_WIDTH_RANGES=0`: opts out of the default-ON width-range tier-0 obligations and container element width invariance.
- `TERM_INFER_AMBIGUOUS=0`: disables the default-ON refusal when two in-scope overloads match a call equally.
- `TERM_INFER_STRICT=1`: rejects unannotated parameters on uncalled tasks (without it, emitters fall back per target, which can differ between TS `number` and Rust `<T>`).
- `TERM_UNKNOWN_SEAM=1` / `TERM_STRICT_UNKNOWN=1`: requires narrowing `unknown` (recursively across nested containers and contravariant function inputs) before flowing into settled types.
- `TERM_STRICT_TERMINATION=1`: upgrades non-termination checks to strict mode.

### Pattern exhaustiveness and `guard-strict`

- Value-returning `sift` matches require unconditional exhaustiveness over every variant of the matched form (including nested constructors such as `maybe<maybe<number>>`, reporting exact missing witnesses like `some(none)`).
- Under `guard-strict` semantics, guarded arms never count toward unconditional variant coverage unless proven exhaustive, and arms shadowed by earlier unconditional patterns or wildcards (`miss`) are flagged as unreachable.
- Flow-sensitive branch narrowings are invalidated on direct assignments, mutating calls touching the narrowed path, and impure writes that may alias `mark shared` records.

### Parametric generics (`head`)

```term
form chain
  head t
  case chain-end
  case chain-node
    link item, like t
    link rest, like chain t

task identity
  head t
  take value, like t
  like t
  back value
```

- Declare one `head <param>` line per type parameter. Each call instantiates fresh type variables.
- A recursive generic `form` referencing itself must supply its type arguments (`like chain t`, never bare `like chain`).
- First-class task signatures nest under `like task`:

```term
take visit
  like task
    take item, like number
    like void
```

## Algebraic forms and equality

```term
form token
  mark tag, name kind
  case word
    link text, like text
  case integer
    link value, like number

form user-error
  like absence
    bind note, 'User missing'
    link user-id, like text
```

- **Records (`link`/`slot`) and sum types (`case`)**: compile to TS interfaces/discriminated unions, Rust structs/enums, Swift structs/enums, and Kotlin data/sealed classes. Native backends omit stored tag strings unless code reads `x.form` (or `x.<custom-tag>` via `mark tag`).
- **Extension (`like <parent>`)**: inherits parent fields, pins defaults via `bind`, and appends fields via `link` (used heavily for custom exceptions). Note that exception checking and `sift` match strictly by exact form identity (`kind`), with no `like`-chain subtyping.
- **Structural equality by default**: `is-equal` compares records, lists, maps, and bytes deeply across all backends (`__termEqual` on TS, `PartialEq` on Rust, `Equatable` on Swift, `data class` + `termEqual` on Kotlin). Records work directly as `hash` and `set` keys with uniform float rules (`NaN` matches `NaN` as map keys, `-0.0` equals `0.0`, while `is-equal(NaN, NaN)` stays `false`).
- **Identity equality (`mark shared`)**: opts a `form` out of structural equality so two references compare by object identity and field writes via `save obj.field, val` are observable through aliases.

## Interfaces (`mask`, `wear`, `suit`, `need`)

Masks are nominal typeclasses/traits (structural shape matching is rejected).

```term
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

suit coach
  wear scorer
    task score
      take self
      like number
      back self.years

task double-score
  head t, need scorer
  take x, like t
  like number
  back multiply(score(x), 2)
```

- **`wear` vs `suit`**: `wear` implements a mask inside a `form`. `suit` implements a mask externally (including conditional instances with `need` bounds and tie-breaking via `mark priority`). Term enforces no global orphan-coherence restriction across unmerged packages, so keep `suit` beside either the `form` or the `mask` to prevent split-package instance conflicts.
- **Multi-parameter masks and defaults**: `mask` supports multiple `head` parameters (`mark out` and `mark semi-out` guide output inference), mask inheritance, default task bodies, and `like self` return/parameter types.
- **Operator masks (`@term/base/arithmetic`)**: wearing `addition`, `subtraction`, `multiplication`, `division`, or `negation` dispatches `add`, `subtract`, `multiply`, `divide`, and `negate` directly to the worn tasks.
- **Target lowering**: dictionary passing on TS, `trait`/`impl` on Rust, `protocol`/`extension` on Swift, `interface` + class conformance on Kotlin.

## Optionality and explicit results (`maybe`, `result`)

Term has no `null`. Use `need false` on a form field when omitted fields default to empty values, or use `@term/base/maybe` and `@term/base/result`:

```term
load @term/base/maybe
  find maybe

load @term/base/result
  find result

form maybe-example
  link optional-name
    like maybe, like text
    need false
  link fallback-age, like number, need false
```

- **`maybe` (`@term/base/maybe`)**: `head t`, `case some` (`link value, like t`), `case none`. Methods: `is-some`, `is-none`, `unwrap-or`, `map`, `and-then`.
- **`result` (`@term/base/result`)**: `head t`, `head e`, `case okay` (`link value, like t`), `case error` (`link value, like e`). Methods: `to-maybe`, `is-okay`, `is-error`, `unwrap-or`, `map`, `map-error`.
- **When to use `result` vs `halt`**: use `halt` + `halt take` for typed control-flow exceptions tracked in raise sets. Use `result` when storing or passing success/failure values inside data structures or collections.

## Gradual boundary (`unknown`, `dynamic`, `dock type`)

- **`like unknown`**: accepts any Term value. Containers remain invariant (`list number` cannot pass as `list unknown`). By default, scalar `unknown` flows unchecked across typed seams unless `TERM_UNKNOWN_SEAM=1` is set to require narrowing first.
- **Narrowing `unknown`**: use `fork test` with `is-number`, `is-float`, `is-text`, or `is-boolean`, or `sift` with concrete arms (`case number`, `case text`, `case point`, `case list` with `like T` + `link name`, `case hash` with `like K` + `like V` + `link name`) and a mandatory `miss` arm (`unknown` stays unnarrowed inside `miss`). Form variants with `case` or generics with `head` cannot be `sift` arms on `unknown`. Note TS narrows records structurally by field shape whereas Rust/Swift/Kotlin check nominal types.
- **`like dynamic`**: unchecked FFI boundary type (`any` on TS/Swift/Kotlin, `Rc<dyn Any>` on Rust). Bypasses `TERM_UNKNOWN_SEAM=1`.
- **Opaque handles (`dock type`)**: `dock type` / `load 'any', name socket-handle` exposes `socket-handle` as an opaque nominal type in Term while storing the host dynamic value at runtime.
- Both `unknown` and `dynamic` are declined by the dependent proof kernel.

## Ownership (`mark sole`) and encapsulation (`mark hide`)

```term
form permit
  mark hide
  mark sole
  link note, like text
```

- **`mark sole` (affine single-use ownership)**: checked across all backends after type checking (and omits `Clone` on Rust). A sole value is consumed when passed to a task, stored in `make`, returned via `back`, assigned via `save`, read out of a sole-typed field, or bound by fields in `sift`. Reading a non-sole field (`permit.note`) or inspecting only a variant tag in `sift` does not consume it.
- **Fork and loop rules**: `fork` takes the max usage across arms (spending once in `hold` and once in `miss` is allowed). Spending an outer sole binding inside a `walk` loop is refused (creating and spending inside each iteration is allowed).
- **Current `mark sole` limits**: cannot be captured by a closure (`sole-captured`), stored inside generics or `list`/`hash` (`sole-generic`), passed to `unknown`/`dynamic` (`sole-unknown`), stored in a non-`sole` form (`sole-unearned`), combined with `mark shared`, or copied (`sole-copied` / `sole-cloned`).
- **`mark hide` (construction encapsulation)**: restricts `make`, `fill`, bodiless tasks, and `bind` host returns constructing the form to its declaring file (plus package `test/` files), failing elsewhere with `hidden-make`. The type name, field reads, and `sift` pattern matching stay public. Known limitation: casting `unknown`/`dynamic` into a hidden form is not yet statically refused.

## Dependent type kernel and erasure

After surface checking passes, the dependent elaborator and normalization-by-evaluation (NbE) kernel re-checks every eligible task.

- **Universes**: `hold` (`Prop`, `Sort 0`, impredicative and proof-irrelevant), `type` (`Type 0`), `like, rank u` (`Type u`), `head u, like rank` (universe polymorphism), and `sort` (`Sort u`).
- **Primitives**: dependent `Pi` and `Sigma`, `Self x. T` inductives (positivity checked outside kernel), observational `Id`/`refl`/`J` over `Pi` and `Sigma`, propositional truncations (`mark prop`), `S¹` (`circleBase`/`circleLoop`/`circleRec`), arrays (`arrayEmpty`/`arrayPush`/`arrayElim`), and built-in quotients (`Quot`/`quotMk`/`quotLift`/`quotInd`).
- **Quantities and erasure**: binder quantities are `0` (compile-time erased `head` indices and `hold` proofs), `1` (tracked in kernel only today while surface uses `mark sole`), and `many` (runtime values). Compile-time `head` indices on indexed families (`form vec` / `head n, like nat`) are erased before code emission, while runtime `link` fields remain.
- **Three kernel outcomes per task** (pass `TERM_KERNEL_TRACE=1` to trace):
  1. **Checked as one term**: pure, terminating control flow (including `save`, `fork`, `walk` lists with `halt`/`turn next`, measured `walk test`, guarded `fork`/`halt take`) lowers to one term and registers transparently so proofs can unfold it.
  2. **Checked statement by statement**: mutating `mark shared` fields, `sift` with `miss`, unguarded raises, closure writes, or impure calls check line by line without unfolding in proofs.
  3. **Declined**: `unknown`/`dynamic`, unsupported expressions, or member reads like `items.length` fall back to the surface checker verdict.

### Indexed families and type erasure example

```term
form nat
  case zero
  case succ
    link prior, like nat

form vec
  head n, like nat
  case empty
    head make zero
  case push
    link count, like nat
    link item, like number
    link rest, like vec
      head read count
    head make succ, bind prior, read count
```

Here `head n, like nat` is an erased compile-time type index (`0`-quantity), while `link count, like nat` on `case push` stays at runtime. Dependent `sift` matches automatically apply the convoy motive pattern so outer variables whose types depend on matched indices refine cleanly inside each arm. Note that binding a value via `save none, make zero` keeps `none` opaque in type indices, so pass constructor expressions directly in index positions.
