import MicroKernel.Levels
import MicroKernel.Reduction
import MicroKernel.Preservation
import MicroKernel.Model
import MicroKernel.Checker

/-!
# End-to-End Soundness Corollaries and Axiom Audit

Scope:
- Connects the constructive executable typechecker (`MicroKernel.Checker`) to
  the semantic PER consistency model (`MicroKernel.Model`) to prove end-to-end
  corollaries (`checker_rejects_empty`, `checkDecl_rejects_empty`,
  `checker_rejects_bit0_eq_bit1`).
- Provides concrete non-vacuity computable witnesses for `bellmanFordAcyclic`
  (both satisfiable and cyclic negative control) and `checkDecl`.
- Audits the exact Lean 4 axiom footprint of every headline theorem via
  `#print axioms`, verifying zero `sorryAx` and only standard Lean axioms
  (`propext`, `Quot.sound`, `Classical.choice`, or zero axioms for the
  constructive theorems).

Does not prove:
- Trust in the Lean 4 kernel itself or hardware execution of the host compiler.
-/

namespace MicroKernel

/-! ## End-to-End Checker + Model Soundness Corollaries -/

/-- No closed expression accepted by `checkExpr` can ever inhabit `.empty`. -/
theorem checker_rejects_empty (fuel : Nat) (t : Expr) :
    checkExpr fuel [] t .empty ≠ .ok () := by
  intro h
  exact logical_consistency t (checker_sound h)

/-- No closed declaration with type `.empty` is ever accepted by `checkDecl`. -/
theorem checkDecl_rejects_empty (fuel : Nat) (d : Decl) (hty : d.ty = .empty) :
    checkDecl fuel d ≠ .ok () := by
  intro h
  have ht := checkDecl_sound h
  rw [hty] at ht
  exact logical_consistency d.body ht

/-- No closed proof accepted by `checkExpr` can ever equate `bit0` and `bit1`. -/
theorem checker_rejects_bit0_eq_bit1 (fuel : Nat) (p : Expr) :
    checkExpr fuel [] p (.id .bit .bit0 .bit1) ≠ .ok () := by
  intro h
  exact no_closed_bit0_eq_bit1 p (checker_sound h)

/-! ## Non-Vacuity Computable Witnesses -/

/-- Concrete satisfiable universe constraint: `a + 1 ≤ b`. -/
def sampleAcyclicConstraints : List LevelConstraint :=
  [ { fromLevel := "a", toLevel := "b", weight := 1 } ]

theorem sampleAcyclic_accepted : bellmanFordAcyclic sampleAcyclicConstraints = true := by
  decide

/-- Paired negative control: cyclic universe constraint `a + 1 ≤ a`. -/
def sampleCyclicConstraints : List LevelConstraint :=
  [ { fromLevel := "a", toLevel := "a", weight := 1 } ]

theorem sampleCyclic_rejected : bellmanFordAcyclic sampleCyclicConstraints = false := by
  decide

/-- Concrete closed declaration accepted by `checkDecl`. -/
def polyIdDecl : Decl :=
  { kind := .definition, name := "id", ty := polyIdType, body := polyIdExpr }

theorem polyIdDecl_accepted : checkDecl 30 polyIdDecl = .ok () := rfl

end MicroKernel

/-! ## Axiom Footprint Verification (`#print axioms`) -/

#print axioms MicroKernel.bellman_ford_sound
#print axioms MicroKernel.church_rosser
#print axioms MicroKernel.preservation
#print axioms MicroKernel.logical_consistency
#print axioms MicroKernel.no_closed_bit0_eq_bit1
#print axioms MicroKernel.checker_sound
#print axioms MicroKernel.checkDecl_sound
#print axioms MicroKernel.checker_rejects_empty
#print axioms MicroKernel.checker_rejects_bit0_eq_bit1
