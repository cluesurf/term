# Term Verification and Proofs Specification

Term verifies safety and mathematical invariants at build time across four tiers, with zero runtime overhead for proved contracts, theorems, and proof terms.

## Verification tiers and `term build` vs `term prove`

| Tier | Constructs | Checked during `term build` | Checked during `term prove` | Baselineable in `hold.json` |
| --- | --- | --- | --- | --- |
| Tier 0 | List `index`, divisor `zero`, loop `ends`, opt-in `width` | Summarized only (never fails) | Hard gate (exits 1 unless proven or baselined) | Yes |
| Tier 1 | `have` preconditions, `must` postconditions/invariants, `down` measures | Hard build error | Hard gate | No |
| Tier 2 | `rule` theorems (`seat`, `have`, `find`, `show`, `fold`, `cite`) | Hard build error | Hard gate | No |
| Tier 3 | Pure kernel `claim` rules (`rule` + matching `task` or inline `back`), `mark open` | Hard build error (`mark open` warns, fails under `--strict`) | Hard gate (`mark open` always fails), `--lean` re-checks in Lean 4 | No |

## Automatic tier-0 safety obligations

`term prove` verifies three obligations automatically with zero annotations (plus `width` when `TERM_WIDTH_RANGES=1` is set):

1. **`index`**: every list read (`xs.i`, `get(xs, i)`) or write stays within `0 <= i < xs.length`. Runtime bounds checks still remain in emitted code (`__termReadPast` on TS, native panic/exception on native targets).
2. **`zero`**: every integer `divide` or `modulo` has a non-zero divisor (does not apply to `float`). Unproved runtime div/mod by zero raises a catchable `defect` on TS/Kotlin and traps on Rust/Swift.
3. **`ends`**: every `walk test` loop terminates on a non-negative decreasing measure (auto-derived from conditions like `i < n` into `n - i`, or given via explicit `down`). `walk <list>` and `walk size` terminate structurally.
4. **`width` (opt-in `TERM_WIDTH_RANGES=1`)**: checks computed values against `u8`-`u32`, `i8`-`i32`, and `u64 >= 0` (`i64`/`u64` upper limits sit outside the `±(2^53 - 1)` linear solver bound). Integer overflow on `number` is NOT a tier-0 obligation: arithmetic halts uncatchably at `±(2^53 - 1)` (TS) or signed `i64` (native).

## Single-expression accessor lifting vs `have`/`must`

An **unannotated single-expression accessor** does not fail inside its own body. Instead, the checker lifts its parameter-only tier-0 obligations to every call site:

- **When lifting applies**: the task has `0` declared `have` preconditions, is not directly self-recursive, and its body consists of exactly one `back <expr>` statement whose `index`, `zero`, or `width` obligations reference ONLY the task's own parameters.
- **Effect**: the accessor body assumes its lifted parameter obligations, and every caller proves those obligations with call arguments substituted.
- **Contrast with `have`**: adding ANY `have` line turns lifting off. The body itself is checked under its `have` assumptions, and callers prove the declared `have` rather than raw internal body expressions.

```term
# Accessor lifting active: fails only at unsafe call sites
task first
  take xs, like list, like number
  like number
  back xs.0

# Explicit contract: lifting off, verified against `have` at boundary
task safe-last
  take xs, like list, like number
  have is-above xs.length, 0
  like number
  save at, subtract(xs.length, 1)
  back xs.{at}
```

### Contracts (`have`, `must`, `down`)

```term
task bounded-sum
  take n, like integer
  have is-minimum n, 0
  must is-equal back, add(n, n)
  like integer

  flex i, 0
  flex total, 0
  walk test
    must is-equal(total, add(i, i))
    must is-maximum(i, n)
    down subtract(n, i)
    hook test, is-below(i, n)
    hold
      save i, add(i, 1)
      save total, add(total, 2)
  back total
```

- **Task `have <cond>`**: assumed in the body, required at every call site (caller satisfies via `fork test`, own `have`, or prior `must`).
- **Task `must <cond>`**: uses `back` for the returned value, checked at every `back v`. Callers binding `firm x, f(args)` or `save x, f(args)` inherit `f`'s `must` (with `back` replaced by `x`) unless `args` reads the overwritten `x`.
- **Walk `must <inv>`**: checked before loop entry, assumed at turn start, checked at turn end, before every `turn next`, and before every `halt`, then assumed after the loop (together with negated loop condition when no `halt` exits the loop). Loop invariants are never inferred automatically.
- **Walk or recursive task `down <expr>`**: must be `>= 0` on entry/turn start and strictly smaller at turn end, `turn next`, or recursive self-call.

All `have`, `must`, and `down` lines are erased before backend emission. Calls arriving from untrusted FFI or `dynamic` values bypass `have` at runtime unless validated explicitly.

## Theorems, witnesses, and axioms (`rule`)

```term
rule square-at-least-double
  seat n, like integer
  have n-min, is-minimum n, 2
  show hold, is-minimum multiply(n, n), multiply(2, n)

rule witness-example
  find x
    like integer
    3
  show is-equal add(x, x), 6

rule no-root-of-two
  seat x, like integer
  base true
  show is-unequal multiply(x, x), 2
```

- `seat <name>, like <T>`: universally quantified theorem variable (never write `mark` inside a rule). `seat x, like natural-number` automatically adds `x >= 0`.
- `have <name>, <cond>`: named hypothesis. Under `rule`, `have` carries a label so steps can reference it.
- `find <x>` + type + value: existential witness checked at that concrete value.
- `show` / `show hold`: goal to prove (`show miss` asserts falsity, works directly on `is-unequal` and finite truth tables).
- `base true`: declares an axiom trusted without proof and logged under `axioms` in `term prove`'s `trust` ledger.

## Closed proof steps and automation

When automatic solvers cannot close a `show` or named local `hold` lemma, add explicit proof steps beneath it:

| Step | Action | Notes |
| --- | --- | --- |
| `calm` | Reduce both sides and compare (`calm hold` / `calm miss`) | Definitional computation |
| `melt` | Unfold `mark simp`/`mark ext` rules (`melt both` or `melt <lemma>`) | Equational unfolding |
| `fold <var>` | Structural/numeric induction (or `fold a b`) | Optional `case <ctor>` + `ih` + nested `cite` |
| `sift <var>` | Exhaustive case split over a form's cases | Explicit `case <ctor>` branches |
| `cite <rule>` | Apply proven rule or rewrite left-to-right | `cite r(x)`, `cite r in hx`, or arithmetic seat matching |
| `turn <rule>` | Rewrite right-to-left | Or `turn cite <rule>(args)` |
| `link` | Calculation chain over `cite` children or `base` / `line` blocks | Supports `mark mono` lemmas |
| `have <n>, <claim>` | Prove an inline sub-claim inside a multi-step proof | Adds local hypothesis |
| `find <witness>` | Supply concrete witness for existential goal | Body proves property at witness |
| `seek` | Bounded equality lemma search (depth 3) + compute | Equality goals only |
| `back <term>` | Provide explicit dependent proof term | Single-term kernel proofs |

Rule marks: `mark simp` (simplification), `mark ext` (extensionality), `mark mono` (monotonicity for `link` chains), `mark open` (unproven claim placeholder).

### Solvers and verdicts

- **Automatic routes**: 1-variable linear integer arithmetic (complete inside `±(2^53 - 1)`), multi-variable linear integer arithmetic (Fourier-Motzkin + GCD cuts, coefs `<= 2^53 - 1`), polynomial ring normalizer, finite truth-table enumeration (up to `16,384` branches), single-expression pure task unfolding (up to depth `32`, skipping recursion, free vars, and `natural-number` params), sum-of-squares (Newton basis `<= 8` monomials), degree-2 pairwise product search (`TERM_PROOF_BUDGET`, default `10^10` work units), univariate Sturm sequences, and multivariate CAD (`<= 4` vars, total degree `<= 6`, unconditional over reals ignoring `have`).
- **Diagnostics**: `unproven` (prints concrete counterexample via small-integer search up to 6 variables when found), `unchecked-hold` (outside automatic fragment), `invalid-proof` (bad tactic/step/missing lemma).

## Adopting on existing code (`hold.json`)

```sh
term prove --write     # writes/updates hold.json with current unproven tier-0 keys
term prove             # passes if every unproven tier-0 obligation is listed in hold.json
```

Each entry in `hold.json` keys an obligation by `"(file, task, kind, ordinal)"`, omitting line numbers so unrelated edits never churn the baseline. `hold.json` covers ONLY automatic tier-0 obligations (`index`, `zero`, `ends`, `width`). It NEVER excuses failing `have`/`must` contracts, failing `rule` theorems, or `mark open` claims.

## Intentional infinite loops (`mark roam`)

Servers and event loops that run until process exit declare `mark roam` on the `task`:

```term
task serve
  mark roam
  like void
  walk test
    hook test, true
    hold
      handle-next()
```

`term prove` skips termination obligations on `mark roam` tasks and records them under `marked roam` in the `trust` report.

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

A **claim** is a `rule` with no `show` line whose proof is a pure terminating `task` (or inline `back <term>`) constructing a value of that dependent type (such as `equal` proofs from `@term/base/proof/equal`, using `sift` convoy elaboration or manual convoy helpers).

```term
load @term/base/proof/equal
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
      link c
      back make equal.refl, bind c, c

rule open-placeholder
  mark open
  take n, like number
  like number
```

```sh
term prove --lean
```

- **Claim rules vs `show` rules**: `symmetry-claim` has no `show`, so `task symmetry-claim` proves it by building an `equal a y x` term (short proofs can write `back <term>` inline on `rule`). Executable code calling a `mark open` claim fails (`open-claim-used`), and `term prove` fails while any claim stays open.
- **Lean 4 export**: exports standalone kernel claims and their pure terminating helper definitions into `.base/@term/code/lean/hold.lean`, then invokes Lean (`TERM_LEAN`, else `lean` on `PATH`).
- **Strict zero-axiom check**: runs `#print axioms` on every exported claim. Four verdicts: `checked` (accepted, empty axioms), `checked, rests on <axioms>` (FAILS gate), `refused` (FAILS gate), `declined` (FAILS gate). ANY non-empty `#print axioms` list fails, including `propext`, `Classical.choice`, and `Quot.sound` (even though `Quot`/`quotLift` are Term kernel primitives).
- **Current export scope**: exports pure kernel claims only (does not export arithmetic/`fold` `show` theorems or tier-0 obligations, drops native `dock` loads, and checks types rather than quantities).

## Exact trust boundary

Every `term prove` run prints three audit sections (`prove`, `trust`, `certify`):

| What is checked vs trusted | Mechanism | Trust / verification status |
| --- | --- | --- |
| Kernel claims & pure terms | NbE dependent kernel (plus optional `--lean` dual check) | Verified (positivity/termination external to kernel checker, and `Quot.sound` rejected under `--lean`) |
| Linear cutting-plane refutations | Independent certificate replay | Verified in IEEE-754 double guarded at `±(2^53 - 1)` |
| Pairwise product & SOS Gram proofs | Independent certificate replay | Verified in exact `big-integer` arithmetic |
| Sturm sequences & multivariate CAD | Direct solver acceptance | Assumed without independent certificates (`Sturm and CAD are trusted as written`) |
| Axioms (`base true`), `mark roam`, unverified recursions | Listed in `trust` ledger | Assumed without proof |
| Impure `dock`/async/bodyless tasks | Listed in `trust` (`impure tasks`) | Assumed: native code handed only scalars mutates no Term heap objects |
| Contracts (`have`) at runtime | Erased before emit | Bypassed if called from untrusted FFI or `dynamic` values |
| Emitters & target compilers | Cross-backend testing | Trusted (`tsc`, `rustc`, `swiftc`, `kotlinc`) |
