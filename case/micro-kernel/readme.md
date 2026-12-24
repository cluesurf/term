# Minimal Dependent Proof Kernel

A self-contained, zero-compiler-dependency dependent type kernel written in pure Term using only `@fate/base/*`. It replaces a multi-thousand-line native inductive datatype engine with one strictly positive `W`-type eliminator (`W-rec`), proving `0 != 1`, function extensionality from quotients, natural number induction, and length-indexed vectors via fording with zero axioms.

## Eight Orthogonal Primitives

| Primitive | Representation in `code/kernel.term` | Role |
| --- | --- | --- |
| Stratified universes | `sort(level)` with `level-zero` (`Prop`), `level-successor`, `level-maximum`, `level-imax` | Impredicative `Prop` (`Sort 0`), predicative `Type u` (`Sort (u + 1)`), blocks `Type : Type` |
| Dependent functions with QTT | `pi`, `lambda`, `apply` with `quantity` (`zero`, `one`, `many`) | Erased type/proof binders, linear resources, and unrestricted functions |
| Dependent pairs | `sigma`, `pair`, `first`, `second` | Records, multi-field constructors, tagged sums, and fording pairs |
| Finite types | `empty`, `absurd`, `unit`, `star`, `unit-eliminate`, `bit`, `bit-zero`, `bit-one`, `bit-eliminate` | Large elimination `bit -> Sort u` directly proves `0 != 1` |
| Well-founded trees | `well-founded`, `supremum`, `well-founded-eliminate` (`W-rec`) | Strictly positive structural recursion replacing native inductive datatypes |
| Propositional equality | `identity`, `reflexive`, `identity-eliminate` (`J`) | Equality reasoning in `Prop` with large elimination and index fording |
| Built-in quotients | `quotient`, `quotient-make`, `quotient-lift`, `quotient-sound` | Derives `function-extensionality` constructively with zero classical axioms |
| Explicit axiom policy ledger | `kernel-environment` with `enforce-pure-constructive`, `allowed-axioms`, `axiom-ledger` | Refuses unapproved axioms and audits every admitted axiom |

## How One `W-rec` Rule Replaces Native Inductives

The kernel has no `inductive` declaration checker, no positivity analyzer, and no mutual recursion engine. Instead, `well-founded-eliminate` implements one computation rule in `whnf-raw` and one typing rule in `infer-raw`:

```text
# Computation rule (WHNF)
W-rec motive step (supremum a f)
  ---> step a f (lambda (b : B(a)). W-rec motive step (f b))

# Typing rule
target : W (x : A). B(x)
motive : (w : W A B) -> Sort u
step   : (a : A) -> (f : B(a) -> W A B) ->
         ((b : B(a)) -> motive (f b)) -> motive (supremum a f)
------------------------------------------------------------
W-rec motive step target : motive target
```

Every inductive family is encoded directly on top of `code/kernel.term` in `code/encodings.term` without modifying the kernel:

| Derived Type | Encoding Built on `W` + `Sigma` + `bit` + `Id` |
| --- | --- |
| `Nat` | `W (b : bit). bit-eliminate (lambda _. Type 0) empty unit b` with `Zero = sup 0 (absurd)` and `Succ n = sup 1 (const n)` |
| `nat-add` and `nat-induction` | `W-rec` over `Nat` combined with `function-extensionality` from `Quot.sound` to prove `add n Zero = n` |
| `List A` | `W (tag : Sigma b : bit. bit-eliminate _ unit A b). bit-eliminate _ empty unit (first tag)` |
| `Vec A n` | Fording: `Sigma (xs : List A). Id Nat n (list-length A xs)`, with `vec-nil`, `vec-cons`, `vec-nil-forded`, and `vec-cons-forded` |

## Run and Test

From inside `case/micro-kernel/`:

```sh
term run
term test
```
