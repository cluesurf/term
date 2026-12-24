# Term Verification and Proofs Specification

Term verifies safety and mathematical invariants at build time across four tiers, with zero runtime overhead for proved contracts, theorems, and proof terms.

## Verification tiers and `term build` vs `term prove`

| Tier | Constructs | Checked during `term build` | Checked during `term prove` | Baselineable in `hold.json` |
| --- | --- | --- | --- | --- |
| Tier 0 | List `index`, divisor `zero`, loop `ends`, opt-in `width`, recursive termination | Summarized only (never fails) | Hard gate (exits 1 unless proven or baselined; recursive termination enforced by default, opt out via `mark roam` or `--no-strict-termination`) | Yes (tier-0 obligations only) |
| Tier 1 | `lead` preconditions, `land` postconditions, `hold` invariants/assertions, `fall` measures | Hard build error | Hard gate | No |
| Tier 2 | `rule` theorems (`take`, `lead`, `have`, `sole`, `hold`, `show`, `fold`, `cite`) | Hard build error | Hard gate | No |
| Tier 3 | Pure kernel `claim` rules (`rule` + matching `task` or inline `back`), `mark open` | Hard build error (`mark open` warns, fails under `--strict`) | Hard gate (`mark open` always fails), `--lean` re-checks claims and `show` theorems in Lean 4 | No |

## Automatic tier-0 safety obligations

`term prove` verifies three obligations automatically with zero annotations (plus `width` when `TERM_WIDTH_RANGES=1` is set) and enforces recursive termination by default:

1. **`index`**: every list read (`xs.i`, `get(xs, i)`) or write stays within `0 <= i < xs.length`. Runtime bounds checks still remain in emitted code (`__termReadPast` on TS, native panic/exception on native targets).
2. **`zero`**: every integer `divide` or `modulo` has a non-zero divisor (does not apply to `float`). Unproved runtime div/mod by zero raises a catchable `defect` on TS/Kotlin and traps on Rust/Swift.
3. **`ends`**: every `walk case` loop terminates on a non-negative decreasing measure (auto-derived from conditions like `i < n` into `n - i`, or given via explicit `fall`). `walk <list>` and `walk size` terminate structurally. Recursive tasks must prove termination structurally or via `fall` unless marked `mark roam` (or opted out via `--no-strict-termination` / `TERM_STRICT_TERMINATION=0`).
4. **`width` (opt-in `TERM_WIDTH_RANGES=1`)**: checks computed values against `u8`-`u32`, `i8`-`i32`, and `u64 >= 0` (`cert-tcb.term` verifies full `i64`/`u64` bounds in exact arbitrary-precision `big-integer` arithmetic). Integer overflow on `number` is NOT a tier-0 obligation: arithmetic halts uncatchably at `±(2^53 - 1)` (TS) or signed `i64` (native).

## Single-expression accessor lifting vs `lead`/`land`

An **unannotated single-expression accessor** does not fail inside its own body. Instead, the checker lifts its parameter-only tier-0 obligations to every call site:

- **When lifting applies**: the task has `0` declared `lead` preconditions, is not directly self-recursive, and its body consists of exactly one `back <expr>` statement whose `index`, `zero`, or `width` obligations reference ONLY the task's own parameters.
- **Effect**: the accessor body assumes its lifted parameter obligations, and every caller proves those obligations with call arguments substituted.
- **Contrast with `lead`**: adding ANY `lead` line turns lifting off. The body itself is checked under its `lead` assumptions, and callers prove the declared `lead` rather than raw internal body expressions.

```term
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

### Contracts (`lead`, `land`, `hold`, `fall`)

```term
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
- **Walk `hold <inv>`**: checked before loop entry, assumed at turn start, checked at turn end, before every `turn next`, and before every `halt`, then assumed after the loop (together with negated loop condition when no `halt` exits the loop). Loop invariants are never inferred automatically.
- **Walk or recursive task `fall <expr>`** (longhand `hold fall`): must be `>= 0` on entry/turn start and strictly smaller at turn end, `turn next`, or recursive self-call.

All `lead`, `land`, `hold`, and `fall` contract lines are erased before backend emission. Calls arriving from untrusted FFI or `dynamic` values bypass `lead` at runtime unless validated explicitly.

## Theorems, witnesses, and axioms (`rule`)

```term
rule square-at-least-double
  take n, like integer
  lead n-min, is-minimum(n, 2)
  hold is-minimum(multiply(n, n), multiply(2, n))

rule witness-example
  have x, like integer
    3
  hold is-equal(add(x, x), 6)

rule no-root-of-two
  mark base
  take x, like integer
  hold is-unequal(multiply(x, x), 2)
```

- `take <name>, like <T>`: universally quantified theorem variable (never write `mark` inside a rule parameter). `take x, like natural-number` automatically adds `x >= 0`.
- `lead <name>, <cond>`: named hypothesis. Under `rule`, `lead` carries a label so proof steps can reference it.
- `have <x>, like <T>` / `sole <x>, like <T>`: existential and unique existential bindings, with `find` supplying a concrete witness and `draw` unpacking an existential hypothesis.
- `hold <prop>` + optional `show` block: theorem goal and explicit proof script.
- `mark base`: declares an axiom trusted without proof and logged under `axioms` in `term prove`'s `trust` ledger.

## Closed proof steps and automation

When automatic solvers cannot close a `hold` goal or named local lemma, add explicit proof steps under `show`:

| Step | Action | Notes |
| --- | --- | --- |
| `calm` | Reduce both sides and compare (`calm hold` / `calm miss`) | Definitional computation |
| `melt` | Unfold `mark simp`/`mark ext` rules (`melt both` or `melt <lemma>`) | Equational unfolding |
| `fold <var>` | Structural/numeric induction (or `fold a b`) | Optional `case <ctor>` + `ih` + nested `cite` |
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

### Solvers and verdicts

- **Automatic routes**: 1-variable and multi-variable linear integer/rational arithmetic (Fourier-Motzkin + Chvatal-Gomory cuts + Omega splits), polynomial ring normalizer and Horner certificates, congruence closure (`grind`), finite truth-table enumeration (up to `16,384` branches), single-expression pure task unfolding (up to depth `32`), sum-of-squares (Newton basis `<= 8` monomials), degree-2 pairwise product search (`TERM_PROOF_BUDGET`, default `10^10` work units), univariate Sturm sequences, and multivariate CAD (`<= 4` vars, total degree `<= 6`). Every solver emits an independent certificate replayed in exact arbitrary-precision `big-integer` arithmetic by isolated `cert-tcb.term`.
- **Diagnostics**: `unproven` (prints concrete counterexample via small-integer search up to 6 variables when found), `unchecked-hold` (outside automatic fragment), `invalid-proof` (bad tactic/step/missing lemma), `non-positive` (strict positivity violation enforced directly by the kernel).

## Adopting on existing code (`hold.json`)

```sh
term prove --write     # writes/updates hold.json with current unproven tier-0 keys
term prove             # passes if every unproven tier-0 obligation is listed in hold.json
```

Each entry in `hold.json` keys an obligation by `"(file, task, kind, ordinal)"`, omitting line numbers so unrelated edits never churn the baseline. `hold.json` covers ONLY automatic tier-0 obligations (`index`, `zero`, `ends`, `width`). It NEVER excuses failing `lead`/`land`/`hold`/`fall` contracts, failing `rule` theorems, or `mark open` claims.

## Intentional infinite loops (`mark roam`)

Servers and event loops that run until process exit declare `mark roam` on the `task`:

```term
task serve
  mark roam
  like void
  walk case, true
    handle-next()
```

`term prove` enforces recursive termination by default, skips termination obligations on `mark roam` tasks, and records them under `marked roam` in the `trust` report. Pass `--no-strict-termination` (or `TERM_STRICT_TERMINATION=0`) to temporarily opt out of the recursive termination gate during migration.

## Project law report (`laws.term` and `--cross`)

Place `laws.term` at the project root to verify named invariants with `term prove --report`:

```term
list law
  mesh
    host name, 'no-forged-permit'
    host hide, 'permit'
  mesh
    host name, 'no-crash'
    host tier, 0
```

Supported checks: `rule`, `hide`, `sole`, `private`, and `tier 0`. Missing `laws.term` or any failing law fails `--report`. Passing `--cross` verifies emission across all four backends (TS, Rust, Swift, Kotlin) without invoking native compilers.

## Lean 4 export (`term prove --lean`)

A **claim** is a `rule` with no `show` line whose proof is a pure terminating `task` (or inline `back <term>`) constructing a value of that dependent type (such as `equal` proofs from `@fate/base/proof/equal`, using `sift` convoy elaboration or manual convoy helpers). A **`show` theorem** is a `rule` whose `hold` goal is closed by automatic solvers or explicit proof steps.

```term
load @fate/base/proof/equal
  find equal

rule symmetry-claim
  head a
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
      back make equal.refl, bind c, c

rule open-placeholder
  mark open
  take n, like number
  like number
```

```sh
term prove --lean
```

- **Claim rules vs `show` theorems**: `symmetry-claim` has no `show`, so `task symmetry-claim` proves it by building an `equal a y x` term (short proofs can write `back <term>` inline on `rule`). Executable code calling a `mark open` claim fails (`open-claim-used`), and `term prove` fails while any claim stays open.
- **Lean 4 export**: exports BOTH pure kernel claims AND discharged `show` theorems (together with their pure terminating helper definitions and `CertificateReplay.lean` replay bridge for certified linear, SOS, Sturm, and CAD proofs) into `.base/@fate/code/lean/hold.lean`, then invokes Lean (`TERM_LEAN`, else `lean` on `PATH`).
- **Strict axiom policy**: runs `#print axioms` on every exported claim and `show` theorem. Verdicts: `checked` (accepted with empty axioms, OR resting solely on Lean's canonical `Quot.sound` when the exported Term module explicitly uses `Quot`, with `Quot.sound` transparently recorded in the axiom audit), `checked, rests on <axioms>` (FAILS gate), `refused` (FAILS gate), `declined` (FAILS gate). `sorryAx`, `Classical.choice`, `propext`, and any custom `axiom` ALWAYS fail closed.
- **Current export scope**: exports pure kernel claims and discharged `show` theorems (arithmetic, ring, SOS, Sturm, CAD, `fold`, `sift`, `link`, and `CertificateReplay.lean` replay witnesses), drops native `dock` loads, and checks types rather than quantities.

## Exact trust boundary

Every `term prove` run prints three audit sections (`prove`, `trust`, `certify`):

| What is checked vs trusted | Mechanism | Trust / verification status |
| --- | --- | --- |
| Kernel claims, pure terms, and strict positivity | NbE dependent kernel with kernel-enforced `non-positive` inductive rejection (plus optional `--lean` dual check) | Verified (`Quot.sound` permitted under `--lean` only when the module explicitly uses `Quot`, and always recorded transparently in the axiom audit) |
| Linear cutting-plane, Farkas, and rational refutations | Independent certificate replay in isolated `cert-tcb.term` (mirrored in zero-sorry `CertificateReplay.lean`) | Verified in exact arbitrary-precision `big-integer` arithmetic (full `i64`/`u64` and beyond `2^53`, zero IEEE-754 rounding) |
| Pairwise product, ring, Horner, and SOS Gram proofs | Independent certificate replay in isolated `cert-tcb.term` | Verified in exact arbitrary-precision `big-integer` arithmetic |
| Sturm sequences & multivariate CAD | Independent certificate replay in isolated `cert-tcb.term` (`verify-sturm-sequence-exact`, `verify-sturm-sign-exact`, `verify-cad-sample-exact`) | Verified in exact arbitrary-precision `big-integer` arithmetic (Bezout resultants, Sturm sign variations, isolating intervals, and fiber signs replayed independently) |
| Recursive termination | Structural and `fall` measure checker | Enforced by default in `term prove` (opt out per task via `mark roam` or per run via `--no-strict-termination`) |
| Axioms (`mark base`), `mark roam` | Listed in `trust` ledger | Assumed without proof (rejected under `--strict`) |
| Impure native/async/bodyless tasks | Listed in `trust` (`impure tasks`) | Assumed: native code handed only scalars mutates no Term heap objects |
| Contracts (`lead`) at runtime | Erased before emit | Bypassed if called from untrusted FFI or `dynamic` values |
| Emitters & target compilers | Cross-backend testing | Trusted (`tsc`, `rustc`, `swiftc`, `kotlinc`) |
