# Fate Verification and Proofs Specification

Fate verifies safety and mathematical invariants at build time across four tiers, with zero runtime overhead for proved contracts, theorems, and proof terms. For the full three-tier trust boundary and mechanized Lean 4 metatheory scope, see [THREAT_MODEL.md](../THREAT_MODEL.md).

## Verification tiers and `fate build` vs `fate prove`

| Tier | Constructs | Checked during `fate build` | Checked during `fate prove` | Baselineable in `hold.json` |
| --- | --- | --- | --- | --- |
| Tier 0 | List `index`, divisor `zero`, loop `ends`, default-ON `width`, recursive termination | Summarized only (never fails) | Hard gate (exits 1 unless proven or baselined, recursive termination enforced by default, opt out via `mark roam` or `--no-strict-termination`) | Yes (tier-0 obligations only) |
| Tier 1 | `lead` preconditions, `land` postconditions, `hold` invariants/assertions, `fall` measures, `hold halt` | Hard build error | Hard gate | No |
| Tier 2 | `rule` theorems (`take`, `lead`, `sole`, `hold`, `show`, `fold`, `cite`) | Hard build error | Hard gate | No |
| Tier 3 | Pure kernel `claim` rules (`rule` + matching `task` or inline `back`), `mark open` | Hard build error (`mark open` warns, fails under `--strict`) | Hard gate (`mark open` always fails), `--lean` re-checks claims and `show` theorems in Lean 4 | No |

## Automatic tier-0 safety obligations

`fate prove` verifies four obligations automatically with zero annotations and enforces recursive termination by default:

1. **`index`**: every list read (`xs.i`, `xs.get(i)`) or write stays within `0 <= i < xs.length`. Runtime bounds checks remain in emitted code unless discharged statically (`__fateReadPast` on TS, native panic/exception on native targets).
2. **`zero`**: every integer `divide` or `modulo` has a non-zero divisor (does not apply to `float`). Unproved runtime div/mod by zero raises a catchable `defect` (`FateException`) on TS/Kotlin and traps on Rust/Swift.
3. **`ends`**: every `walk case` loop terminates on a non-negative decreasing measure (auto-derived from conditions like `is-below(i, n)` into `subtract(n, i)`, or given via explicit `fall`). `walk <list>` and `walk size` terminate structurally. Recursive tasks prove termination structurally or via `fall` unless marked `mark roam` (or opted out via `--no-strict-termination` / `FATE_STRICT_TERMINATION=0`).
4. **`width` (default ON, opt out via `FATE_WIDTH_RANGES=0`)**: checks computed values against `u8`-`u32`, `i8`-`i32`, and runtime-backed `i64`/`u64` limits (`cert-tcb.fate` verifies exact `i64`/`u64` bounds in arbitrary-precision `big-integer` arithmetic). Integer overflow on `number` is checked at runtime and halts uncatchably at `±(2^53 - 1)` (TS) or signed `i64` (native).

## Single-expression accessor lifting vs `lead`/`land`

An **unannotated single-expression accessor** does not fail inside its own body. Instead, the checker lifts its parameter-only tier-0 obligations to every call site:

- **When lifting applies**: the task has `0` declared `lead` preconditions, is not directly self-recursive, and its body consists of one `back <expr>` statement whose `index`, `zero`, or `width` obligations reference only the task's own parameters.
- **Effect**: the accessor body assumes its lifted parameter obligations, and every caller proves those obligations with call arguments substituted.
- **Contrast with `lead`**: adding any `lead` line turns lifting off. The body itself is checked under its `lead` assumptions, and callers prove the declared `lead` rather than raw internal body expressions.

```fate
# Accessor lifting active: fails only at unsafe call sites
task first
  take xs, like list, like number
  like number

  back xs.0

# Explicit contract: lifting off, verified against `lead` at boundary
task safe-last
  take xs, like list, like number
  lead is-above(xs.length, 0)
  like number

  firm at, subtract(xs.length, 1)
  back xs.{at}
```

### Contracts (`lead`, `land`, `hold`, `fall`, `hold halt`)

```fate
task bounded-sum
  take n, like integer
  lead is-minimum(n, 0)
  land is-equal(back, add(n, n))
  like integer

  flex i, 0
  flex total, 0

  walk case, is-below(i, n)
    hold is-equal(total, add(i, i))
    hold is-maximum(i, n)
    fall subtract(n, i)

    save i, add(i, 1)
    save total, add(total, 2)

  back total
```

- **Task `lead <cond>`** (longhand `hold lead`): assumed in the body, required at every call site (caller satisfies via `case`/`fork`, own `lead`, or prior `land`).
- **Task `land <cond>`** (longhand `hold land`): uses `back` for the returned value, checked at every `back v`. Callers binding `firm x, f(args)` or `save x, f(args)` inherit `f`'s `land` (with `back` replaced by `x`) unless `args` reads the overwritten `x`.
- **Exceptional postcondition `hold halt, <cond>`**: checked on every `halt` path exiting the task.
- **Walk `hold <inv>`**: checked before loop entry, assumed at turn start, checked at turn end, before every `turn next`, and before every `halt`, then assumed after the loop (together with negated loop condition when no `halt` exits the loop). Loop invariants are never inferred automatically.
- **Walk or recursive task `fall <expr>`** (longhand `hold fall`): non-negative on entry and turn start and strictly smaller at turn end, `turn next`, or recursive self-call.

All `lead`, `land`, `hold`, `fall`, and `hold halt` lines vanish before backend emission. Calls arriving from untrusted FFI or `dynamic` values bypass `lead` at runtime unless validated explicitly.

## Theorems, witnesses, and axioms (`rule`)

```fate
rule square-at-least-double
  take n, like integer
  lead n-min, is-minimum(n, 2)
  hold is-minimum(multiply(n, n), multiply(2, n))

rule unique-zero-sum
  take a, like integer
  sole x, like integer
  hold is-equal(add(a, x), 0)

rule no-root-of-two
  mark base
  take x, like integer
  hold is-unequal(multiply(x, x), 2)
```

- `take <name>, like <T>`: universally quantified theorem variable. `take x, like natural-number` automatically adds `x >= 0`.
- `lead <name>, <cond>`: named hypothesis. Under `rule`, `lead` carries a label so proof steps can reference it.
- `sole <x>, like <T>`: unique existential binding, with `find` supplying a concrete witness and `draw` unpacking an existential hypothesis.
- `hold <prop>` + optional `show` block: theorem goal and explicit proof script.
- `mark base`: declares an axiom trusted without proof and logged under `axioms` in `fate prove`'s `trust` ledger.

## Closed proof steps and automation

When automatic solvers cannot close a `hold` goal or named local lemma, add explicit proof steps under `show`:

| Step | Action | Notes |
| --- | --- | --- |
| `simplify` | Reduce and unfold `mark simp`/`mark ext` rules | Definitional and equational reduction |
| `ring` | Polynomial ring normalization and identity check | Replayed in exact `big-integer` arithmetic |
| `linear` | Linear integer/rational arithmetic refutation | Farkas, cutting planes, and Omega splits |
| `decide` | Finite boolean/decidable case check | Bounded truth-table verification |
| `fold <var>` | Structural or numeric induction (or `fold a b`) | Optional `case <ctor>` + `ih` + nested `cite` |
| `sift <var>` | Exhaustive case split over a form's cases | Explicit `case <ctor>` branches |
| `cite <rule>` | Apply proven rule or rewrite left-to-right | `cite r(x)`, `cite r in hx`, or arithmetic parameter matching |
| `turn <rule>` | Rewrite right-to-left | Or `turn cite <rule>(args)` |
| `link` | Calculation chain over `cite` children or `base` / `line` blocks | Supports `mark mono` lemmas |
| `lead <n>, <claim>` | Prove an inline sub-claim inside a multi-step proof | Adds local hypothesis |
| `find <witness>` | Supply concrete witness for existential goal | Body proves property at witness |
| `draw <name>` | Unpack an existential hypothesis | Introduces witness and property |
| `seek` | Bounded equality lemma search (depth 3) + compute | Equality goals only |
| `back <term>` | Provide explicit dependent proof term | Single-term kernel proofs |

Rule marks: `mark simp` (simplification), `mark ext` (extensionality), `mark mono` (monotonicity for `link` chains), `mark open` (unproven claim placeholder), `mark base` (postulated axiom).

### Solvers and exact-BigInt certificate replay (`cert-tcb.fate`)

- **Automatic routes**: 1-variable and multi-variable linear integer/rational arithmetic (Fourier-Motzkin, Chvatal-Gomory cuts, Omega splits), polynomial ring normalizer and Horner certificates, congruence closure (`grind`), Alethe proofs, finite truth-table enumeration (up to `16,384` branches), single-expression pure task unfolding (up to depth `32`), sum-of-squares (Newton basis `<= 8` monomials), degree-2 pairwise product search (`FATE_PROOF_BUDGET`, default `10^10` work units), univariate Sturm sequences, and multivariate CAD (`<= 4` vars, total degree `<= 6`).
- **Isolated replayer (`deck/compiler/code/check/cert-tcb.fate`)**: every linear, ring, Horner, SOS, Sturm, and CAD solver emits an independent certificate replayed in exact arbitrary-precision `big-integer` arithmetic with zero IEEE-754 rounding. `cert-tcb.fate` imports only pure `@fate/base/*` primitives with zero imports from IR, emitters, or search heuristics.
- **Diagnostics**: `unproven` (prints concrete counterexample via small-integer search up to 6 variables when found), `unchecked-hold` (outside automatic fragment), `invalid-proof` (bad tactic/step/missing lemma), `non-positive` (strict positivity violation enforced directly by the kernel).

## Adopting on existing code (`hold.json`)

```sh
fate prove --write     # writes/updates hold.json with current unproven tier-0 keys
fate prove             # passes if every unproven tier-0 obligation is listed in hold.json
```

Each entry in `hold.json` keys an obligation by `"(file, task, kind, ordinal)"`, omitting line numbers so unrelated edits never churn the baseline. `hold.json` covers only automatic tier-0 obligations (`index`, `zero`, `ends`, `width`). It never excuses failing `lead`/`land`/`hold`/`fall` contracts, failing `rule` theorems, or `mark open` claims.

## Intentional infinite loops (`mark roam`)

Servers and event loops that run until process exit declare `mark roam` on the `task`:

```fate
task serve
  mark roam
  like void

  walk case, true
    handle-next()
```

`fate prove` enforces recursive termination by default, skips termination obligations on `mark roam` tasks, and records them under `marked roam` in the `trust` report. Pass `--no-strict-termination` (or `FATE_STRICT_TERMINATION=0`) to temporarily opt out of the recursive termination gate during migration.

## Project law report (`laws.fate` and `--cross`)

Place `laws.fate` at the project root to verify named invariants with `fate prove --report`:

```fate
list law
  mesh
    host name, 'no-forged-permit'
    host hide, 'permit'
  mesh
    host name, 'no-crash'
    host tier, 0
```

Supported checks: `rule`, `hide`, `sole`, `private`, and `tier 0`. Missing `laws.fate` or any failing law fails `--report`. Passing `--cross` verifies emission across all four backends (TS, Rust, Swift, Kotlin) without invoking native compilers.

## Frozen micro-kernel, Checker B, and Lean 4 export (`fate prove --lean`)

- **Frozen 8-primitive micro-kernel (`deck/proof/code/kernel/`, 1,376 LOC)**: sealed by SHA-256 in `deck/proof/code/kernel/KERNEL.lock` and independently mirrored by the zero-dependency Rust Checker B (`deck/verify-rust`, crate `fate-verify-min`, 1,800 LOC) over canonical `.tproof-min` proof bundles (`fate prove --emit-proof`, `fate verify --replay-only`).
- **Mechanized Lean 4 metatheory**: `test/formal/micro-kernel/` (9,086 LOC zero-`sorry` Lean 4) formalizes Church-Rosser, preservation, logical consistency, and checker soundness of the 8-primitive calculus, and `deck/compiler/rule/lean/CertificateReplay.lean` (1,365 LOC zero-`sorry` Lean 4) proves soundness of exact-integer Farkas, cutting-plane, and Omega replay.

```fate
load @fate/base/proof/equal
  find equal

rule symmetry-claim
  suit a
  take x, like a
  take y, like a
  take proof
    like equal a
      head read x
      head read y
  like equal a
    head read y
    head read x

task symmetry-claim
  take x
  take y
  take proof

  sift proof
    case refl
      take c
      back
        make equal.refl
          bind c, c

rule open-placeholder
  mark open
  take n, like number
  like number
```

```sh
fate prove --lean
```

- **Claim rules vs `show` theorems**: `symmetry-claim` has no `show`, so `task symmetry-claim` proves it by building an `equal a y x` term (short proofs can write `back <term>` inline on `rule`). Executable code calling a `mark open` claim fails (`open-claim-used`), and `fate prove` fails while any claim stays open.
- **Lean 4 export**: exports both pure kernel claims and discharged `show` theorems (together with pure terminating helpers and `CertificateReplay.lean` replay bridges) into `.base/@fate/code/lean/hold.lean`, then invokes Lean (`FATE_LEAN`, else `lean` on `PATH`).
- **Strict axiom policy**: runs `#print axioms` on every exported claim and `show` theorem. `sorryAx`, `Classical.choice`, `propext`, and any custom `axiom` always fail closed. `Quot.sound` is permitted only when the exported Fate module explicitly uses `Quot`, and is always recorded in the axiom audit.

## Exact trust boundary

Every `fate prove` run prints three audit sections (`prove`, `trust`, `certify`):

| What is checked vs trusted | Mechanism | Trust / verification status |
| --- | --- | --- |
| Kernel claims, pure terms, and strict positivity | NbE dependent kernel + SHA-256-sealed 8-primitive micro-kernel (`KERNEL.lock`) + independent Rust Checker B (`fate-verify-min`) + optional `--lean` | Verified (`Quot.sound` permitted under `--lean` only when module uses `Quot`, always logged) |
| Linear cutting-plane, Farkas, and rational refutations | Independent certificate replay in `cert-tcb.fate` (mirrored in zero-`sorry` `CertificateReplay.lean`) | Verified in exact arbitrary-precision `big-integer` arithmetic |
| Pairwise product, ring, Horner, and SOS Gram proofs | Independent certificate replay in `cert-tcb.fate` | Verified in exact arbitrary-precision `big-integer` arithmetic |
| Sturm sequences and multivariate CAD | Independent certificate replay in `cert-tcb.fate` (`verify-sturm-sequence-exact`, `verify-sturm-sign-exact`, `verify-cad-sample-exact`) | Verified in exact arbitrary-precision `big-integer` arithmetic |
| Recursive termination | Structural and `fall` measure checker | Enforced by default in `fate prove` (`mark roam` or `--no-strict-termination` opt out) |
| Axioms (`mark base`), `mark roam` | Listed in `trust` ledger | Assumed without proof (rejected under `--strict`) |
| Impure native/async/bodyless tasks | Listed in `trust` (`impure tasks`) | Assumed not to corrupt Fate heap invariants |
| Contracts (`lead`) at runtime | Erased before emit | Bypassed if called from untrusted FFI or `dynamic` values |
| Parser, elaborator, emitters, and target compilers | Cross-backend testing and fixpoint checks | Trusted (`tsc`, `rustc`, `swiftc`, `kotlinc`) |
