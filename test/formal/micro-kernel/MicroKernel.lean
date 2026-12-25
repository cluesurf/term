import MicroKernel.Levels
import MicroKernel.Syntax
import MicroKernel.Reduction
import MicroKernel.Typing
import MicroKernel.Preservation
import MicroKernel.Model
import MicroKernel.Checker
import MicroKernel.AxiomAudit

/-!
# Fate Micro-Kernel Mechanized Metatheory (Lean 4)

Scope:
- Top-level library aggregator importing the complete standalone zero-Mathlib
  Lean 4 formalization of Fate's 8-primitive micro-kernel:
  1. `MicroKernel.Levels`: universe algebra and `bellman_ford_sound`.
  2. `MicroKernel.Syntax`: closed 8-primitive de Bruijn AST, QTT quantities,
     and Autosubst parallel substitution algebra.
  3. `MicroKernel.Reduction`: one-step/multi-step reduction, Takahashi complete
     development, `church_rosser`, and type-former injectivity.
  4. `MicroKernel.Typing`: QTT semiring laws, syntactic usage counter,
     declarative `HasType`, and syntax-directed inversion lemmas.
  5. `MicroKernel.Preservation`: weakening, parallel `substitution`, context
     conversion, `validity`, and syntactic `preservation`.
  6. `MicroKernel.Model`: explicit Lean semantic carriers, erased `QStep`/`QConv`
     confluence, universe-stratified binary PER model across all `ω` levels,
     `typing_sound`, `logical_consistency`, and `no_closed_bit0_eq_bit1`.
  7. `MicroKernel.Checker`: executable fuel-bounded typechecker (`whnf`, `defeq`,
     `inferExpr`, `checkExpr`, `checkDecl`, `checkDecls`) and constructive
     `checker_sound` / `checkDecl_sound`.
  8. `MicroKernel.AxiomAudit`: end-to-end rejection corollaries, non-vacuity
     witnesses, and `#print axioms` audit.

Does not prove:
- Impredicative `Sort 0` (`Prop`) over all `ω` universes simultaneously (see
  `MicroKernel.Typing` and `MicroKernel.Model`).
- Completeness of the fuel-bounded executable checker (`MicroKernel.Checker`).
-/
