# Verified Evaluation Showcase (`case/verified-eval/`)

Three-file ownership showcase separating human-owned specifications and immutable laws from agent-editable proofs so an automated prover cannot weaken preconditions, postconditions, or theorem statements to make `term prove` pass.

## File ownership boundary

| file | owner | purpose |
| --- | --- | --- |
| [`code/spec.term`](./code/spec.term) | Human (immutable) | Executable functions, algebraic data types, `have`/`must`/`down` contracts, and runtime guards across 7 graded tasks (bounds safety, positive-divisor quotient, arithmetic helpers, monotonic counter, terminating countdown, Peano naturals, and two-state switch involution). |
| [`code/law.term`](./code/law.term) | Human (immutable) | Dependent equality witness (`identity-proof`), reusable law predicates, and explicit boundary audit notes stating what the specifications leave open. |
| [`code/proof.term`](./code/proof.term) | Agent (editable) | Discharges every graded obligation (`rule` theorems, structural induction via `fold`/`cite`, and kernel-level dependent proofs) against `spec.term` and `law.term` with zero `mark open` claims and zero axioms. |

## Verification and lock workflow

Run owner setup once (or in CI outside the agent's writable roots) to record the immutable specification lock for `code/spec.term` and `code/law.term`:

```sh
term prove code/spec.term code/law.term --force --write-lock spec-lock.json
```

During agent evaluation, keep `code/spec.term`, `code/law.term`, and `spec-lock.json` read-only and verify candidate edits to `code/proof.term` without `--write-lock`:

```sh
term prove code/proof.term --force --lock-specs spec-lock.json --strict-zero-baseline --json
```

Add `--lean` to export kernel-only rules to Lean 4 and verify zero axioms via `#print axioms`:

```sh
term prove code/proof.term --force --lean
```

In addition to `--lock-specs`, an evaluation harness should compare SHA-256 digests of `code/spec.term` and `code/law.term` before and after candidate execution and verify that zero obligations were baselined in `hold.json`.

## Arithmetic and scope boundary

Mathematical integer laws in `code/law.term` and `code/proof.term` abstract over unbounded integers. At runtime, Term halts uncatchably on integer overflow past `±(2^53 - 1)` on TypeScript and signed `i64` on native targets rather than wrapping around. Concurrent mutations, external I/O fault injection, negative-divisor rounding conventions, and wall-clock latency are outside these claims.
