# @term/test

Testing, fuzzing, property checking, and formal verification library for Term 4.0.

`@term/test` is bundled with `@term/code` and provides deterministic test tooling alongside Term's native `test` / `want` runner and `term prove` verification pipeline.

## Running tests and proofs

```bash
term test                 # run tests in test/
term prove                # verify contracts, invariants, and rules
term check                # type-check every .term module
```

Write assertions in Term 4.0 with direct `want <expression>` statements:

```term
load ../code/boot
  find greet

test 'greet formats a name'
  want is-equal(greet('ada'), 'hello, ada')
```

## Modules

- `property` and `property-check` - seeded deterministic value generators, shrinking, and minimal counterexample search.
- `type-shape` and `compiler/type-shape` - automatic generator derivation directly from Term `form` definitions and compiler IR types.
- `mock`, `clock`, and `snapshot` - deterministic mocks, controllable clocks, and snapshot comparisons.
- `fuzz`, `coverage-fuzz`, `struct-fuzz`, `concolic`, and `corpus` - coverage-guided, structure-aware, and concolic fuzzing engines with Term 4.0 test emission.
- `bounded-proof`, `inductive-reach`, `weakest-precondition`, `relational-verify`, and `contract/` - bounded verification, k-induction, weakest preconditions, and contract checking.
- `decision-diagram`, `temporal`, `abstraction-refinement`, `symmetry-reduction`, `lasso-check`, and `reachability` - symbolic BDDs, CTL temporal checking, CEGAR, and state-space reduction.
- `cegis-search`, `synthesis-suite`, `predicate-synthesis`, `fold-synthesis`, `recursion-synthesis`, `variant-synthesis`, `tree-synthesis`, `rose-synthesis`, `affine-synthesis`, `repair-loop`, and `source-emit` - counterexample-guided synthesis and verified Term source emission.
- `checker-report`, `diagnostic-gap`, `obligation/`, `smt/`, and `proof/` - structured checker gaps, SMT solving bridges, and interactive proof state inspection.
- `cross-emission` and `interleaving` - cross-backend emission checks (TypeScript, Rust, Swift, Kotlin) and deterministic concurrency interleaving tests.

## Package layout

- `deck.term` - `@term/test` package manifest linking `@term/base` and `@term/compiler`.
- `code/` - Term 4.0 implementation modules.
- `test/` - self-hosted test suites executed by `term test`.
