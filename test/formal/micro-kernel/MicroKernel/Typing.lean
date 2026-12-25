import MicroKernel.Reduction

/-!
# Declarative Typing Judgment, QTT Usage Semiring, and Inversion Lemmas

Scope:
- Defines the QTT multiplicity semiring `(Quantity, qadd, qmul, qle)` and proves
  all commutative semiring and monotonicity laws.
- Defines computational usage counting (`UsageCount`, `countComputationalUses`,
  `qttUsageAllowed`) matching `case/micro-kernel/code/kernel.fate`.
- Defines the declarative typing judgment `HasType Γ t A` over all 8 primitives
  of the Fate micro-kernel (`sort`, `var`, `pi`, `lam`, `app`, `sigma`, `pair`,
  `fst`, `snd`, `empty`, `emptyElim`, `unit`, `star`, `unitElim`, `bit`, `bit0`,
  `bit1`, `bitElim`, `wtype`, `sup`, `wrec`, `id`, `refl`, `jElim`, `quot`,
  `qmk`, `qlift`, `qsound`) plus `conv` and context well-formedness `CtxWf`.
- Proves syntax-directed inversion lemmas for every term constructor.

Does not prove:
- Impredicative `Sort 0` (`Prop`) quantification over higher universes: `HasType`
  uses predicative `Level.max` for `pi` and universe-polymorphic `id` so that
  `MicroKernel.Model` proves logical consistency across all `ω` universe levels
  inside Lean 4 without custom axioms (avoiding the Gödel incompleteness barrier
  for impredicative `ω`-universe consistency).
- Compositional resource-context QTT preservation under reduction: `HasType`
  enforces `Quantity` agreement on `pi`/`lam` binders while `MicroKernel.Checker`
  additionally enforces the syntactic usage guard `qttUsageAllowed` mirroring
  `kernel.fate`.
-/

namespace MicroKernel

/-! ## QTT Multiplicity Semiring (`0`, `1`, `ω`) -/

/-- Addition on QTT multiplicities (`0 + q = q`, `1 + 1 = ω`, `ω + q = ω`). -/
def qadd : Quantity → Quantity → Quantity
  | .zero, q => q
  | q, .zero => q
  | .one, .one => .many
  | .many, _ => .many
  | _, .many => .many

/-- Multiplication on QTT multiplicities (`0 * q = 0`, `1 * q = q`, `ω * ω = ω`). -/
def qmul : Quantity → Quantity → Quantity
  | .zero, _ => .zero
  | _, .zero => .zero
  | .one, q => q
  | q, .one => q
  | .many, .many => .many

/-- Partial order on QTT multiplicities (`q ≤ q`, `0 ≤ ω`, `1 ≤ ω`). -/
def qle : Quantity → Quantity → Prop
  | _, .many => True
  | .zero, .zero => True
  | .one, .one => True
  | _, _ => False

theorem qadd_comm (a b : Quantity) : qadd a b = qadd b a := by
  cases a <;> cases b <;> rfl

theorem qadd_assoc (a b c : Quantity) : qadd (qadd a b) c = qadd a (qadd b c) := by
  cases a <;> cases b <;> cases c <;> rfl

theorem qzero_add (a : Quantity) : qadd .zero a = a := by
  cases a <;> rfl

theorem qadd_zero (a : Quantity) : qadd a .zero = a := by
  cases a <;> rfl

theorem qmul_comm (a b : Quantity) : qmul a b = qmul b a := by
  cases a <;> cases b <;> rfl

theorem qmul_assoc (a b c : Quantity) : qmul (qmul a b) c = qmul a (qmul b c) := by
  cases a <;> cases b <;> cases c <;> rfl

theorem qone_mul (a : Quantity) : qmul .one a = a := by
  cases a <;> rfl

theorem qmul_one (a : Quantity) : qmul a .one = a := by
  cases a <;> rfl

theorem qzero_mul (a : Quantity) : qmul .zero a = .zero := by
  cases a <;> rfl

theorem qmul_zero (a : Quantity) : qmul a .zero = .zero := by
  cases a <;> rfl

theorem qmul_add (a b c : Quantity) : qmul a (qadd b c) = qadd (qmul a b) (qmul a c) := by
  cases a <;> cases b <;> cases c <;> rfl

theorem qadd_mul (a b c : Quantity) : qmul (qadd a b) c = qadd (qmul a c) (qmul b c) := by
  cases a <;> cases b <;> cases c <;> rfl

theorem qle_refl (a : Quantity) : qle a a := by
  cases a <;> trivial

theorem qle_trans {a b c : Quantity} (h₁ : qle a b) (h₂ : qle b c) : qle a c := by
  cases a <;> cases b <;> cases c <;> first | trivial | cases h₁ | cases h₂

theorem qle_antisymm {a b : Quantity} (h₁ : qle a b) (h₂ : qle b a) : a = b := by
  cases a <;> cases b <;> first | rfl | exact False.elim h₁ | exact False.elim h₂

theorem qadd_mono {a a' b b' : Quantity} (ha : qle a a') (hb : qle b b') :
    qle (qadd a b) (qadd a' b') := by
  cases a <;> cases a' <;> cases b <;> cases b' <;> first | trivial | cases ha | cases hb

theorem qmul_mono {a a' b b' : Quantity} (ha : qle a a') (hb : qle b b') :
    qle (qmul a b) (qmul a' b') := by
  cases a <;> cases a' <;> cases b <;> cases b' <;> first | trivial | cases ha | cases hb

/-! ## Computational Usage Counting (Mirroring `kernel.fate`) -/

/-- Minimum and maximum computational use bounds for a bound variable. -/
structure UsageCount where
  minUses : Nat
  maxUses : Nat
  deriving DecidableEq, Repr, BEq

def UsageCount.combine (l r : UsageCount) : UsageCount :=
  { minUses := l.minUses + r.minUses, maxUses := l.maxUses + r.maxUses }

/-- Count computational occurrences of de Bruijn index `targetIdx` mirroring `kernel.fate`. -/
def countComputationalUses (subject : Expr) (targetIdx : Nat) : UsageCount :=
  match subject with
  | .var i =>
      if i == targetIdx then { minUses := 1, maxUses := 1 }
      else { minUses := 0, maxUses := 0 }
  | .lam _ _ body => countComputationalUses body (targetIdx + 1)
  | .app fn arg =>
      UsageCount.combine (countComputationalUses fn targetIdx) (countComputationalUses arg targetIdx)
  | .pair a b _ =>
      UsageCount.combine (countComputationalUses a targetIdx) (countComputationalUses b targetIdx)
  | .fst t => countComputationalUses t targetIdx
  | .snd t => countComputationalUses t targetIdx
  | .emptyElim _ p => countComputationalUses p targetIdx
  | .unitElim _ b t =>
      UsageCount.combine (countComputationalUses b targetIdx) (countComputationalUses t targetIdx)
  | .bitElim _ z o t =>
      let zs := countComputationalUses z targetIdx
      let os := countComputationalUses o targetIdx
      let branches : UsageCount := {
        minUses := Nat.min zs.minUses os.minUses
        maxUses := Nat.max zs.maxUses os.maxUses
      }
      UsageCount.combine branches (countComputationalUses t targetIdx)
  | .sup a f _ =>
      UsageCount.combine (countComputationalUses a targetIdx) (countComputationalUses f targetIdx)
  | .wrec _ step t =>
      let su := countComputationalUses step targetIdx
      let rep : UsageCount := { minUses := 0, maxUses := su.maxUses * 2 }
      UsageCount.combine (countComputationalUses t targetIdx) rep
  | .jElim _ b _ => countComputationalUses b targetIdx
  | .qmk _ v => countComputationalUses v targetIdx
  | .qlift f _ t =>
      UsageCount.combine (countComputationalUses f targetIdx) (countComputationalUses t targetIdx)
  | _ => { minUses := 0, maxUses := 0 }

/-- Syntactic QTT usage guard checked on lambda binders by the executable checker. -/
def qttUsageAllowed (q : Quantity) (body : Expr) (bodyLevel : Level) : Bool :=
  match q with
  | .many => true
  | .zero =>
      if evalClosedLevel bodyLevel == 0 then true
      else (countComputationalUses body 0).maxUses == 0
  | .one =>
      let u := countComputationalUses body 0
      u.minUses == 1 && u.maxUses == 1

/-! ## Helper Type Builders for `W-rec`, `J`, and `Quot.lift` -/

/-- Typing context: index `0` is the most recently pushed binder at the head. -/
abbrev Ctx := List Expr

/-- Expected step type for `wrec` over `W (x : A). B(x)` with motive `m`. -/
def wrecStepType (A B m : Expr) : Expr :=
  let targetTy := Expr.wtype A B
  let childrenTy := Expr.pi .many B (shift 2 targetTy)
  let hypBody := Expr.app (shift 3 m) (Expr.app (.var 1) (.var 0))
  let hypTy := Expr.pi .many (shift1 B) hypBody
  let witness := Expr.sup (.var 2) (.var 1) (shift 3 targetTy)
  let stepRet := Expr.app (shift 3 m) witness
  Expr.pi .many A (Expr.pi .many childrenTy (Expr.pi .many hypTy stepRet))

/-- Expected motive type for `J` elimination on `Id A l _`. -/
def jMotiveType (A l : Expr) (v : Level) : Expr :=
  Expr.pi .many A
    (Expr.pi .many (Expr.id (shift1 A) (shift1 l) (.var 0)) (.sort v))

/-- Expected relation-respect type for `Quot.lift`. -/
def quotRespectType (c rel f resTy : Expr) : Expr :=
  let relApp := Expr.app (Expr.app (shift 2 rel) (.var 1)) (.var 0)
  let eqBody := Expr.id (shift 3 resTy)
    (Expr.app (shift 3 f) (.var 2))
    (Expr.app (shift 3 f) (.var 1))
  Expr.pi .many c (Expr.pi .many (shift1 c) (Expr.pi .many relApp eqBody))

private theorem rename_shift2_upRen2 (ξ : Nat → Nat) (e : Expr) :
    rename (upRen (upRen ξ)) (shift 2 e) = shift 2 (rename ξ e) := by
  unfold shift
  rw [rename_comp, rename_comp]
  exact rename_ext (fun _ => rfl) e

private theorem rename_shift3_upRen3 (ξ : Nat → Nat) (e : Expr) :
    rename (upRen (upRen (upRen ξ))) (shift 3 e) = shift 3 (rename ξ e) := by
  unfold shift
  rw [rename_comp, rename_comp]
  exact rename_ext (fun _ => rfl) e

private theorem subst_shift2_upSubst2 (σ : Nat → Expr) (e : Expr) :
    subst (upSubst (upSubst σ)) (shift 2 e) = shift 2 (subst σ e) := by
  have h1 : shift 2 e = shift1 (shift1 e) := (shift1_shift 1 e).symm
  rw [h1, subst_upSubst_shift1, subst_upSubst_shift1]
  exact shift1_shift 1 (subst σ e)

private theorem subst_shift3_upSubst3 (σ : Nat → Expr) (e : Expr) :
    subst (upSubst (upSubst (upSubst σ))) (shift 3 e) = shift 3 (subst σ e) := by
  have h1 : shift 3 e = shift1 (shift 2 e) := (shift1_shift 2 e).symm
  rw [h1, subst_upSubst_shift1, subst_shift2_upSubst2]
  exact shift1_shift 2 (subst σ e)

theorem rename_wrecStepType (ξ : Nat → Nat) (A B m : Expr) :
    rename ξ (wrecStepType A B m) =
      wrecStepType (rename ξ A) (rename (upRen ξ) B) (rename ξ m) := by
  unfold wrecStepType
  simp only [rename, upRen, rename_shift2_upRen2, rename_shift1_upRen, rename_shift3_upRen3]

theorem subst_wrecStepType (σ : Nat → Expr) (A B m : Expr) :
    subst σ (wrecStepType A B m) =
      wrecStepType (subst σ A) (subst (upSubst σ) B) (subst σ m) := by
  unfold wrecStepType
  simp only [subst, upSubst, subst_shift2_upSubst2, subst_upSubst_shift1, subst_shift3_upSubst3]
  rfl

theorem rename_jMotiveType (ξ : Nat → Nat) (A l : Expr) (v : Level) :
    rename ξ (jMotiveType A l v) = jMotiveType (rename ξ A) (rename ξ l) v := by
  unfold jMotiveType
  simp only [rename, upRen, rename_shift1_upRen]

theorem subst_jMotiveType (σ : Nat → Expr) (A l : Expr) (v : Level) :
    subst σ (jMotiveType A l v) = jMotiveType (subst σ A) (subst σ l) v := by
  unfold jMotiveType
  simp only [subst, upSubst, subst_upSubst_shift1]

theorem rename_quotRespectType (ξ : Nat → Nat) (c rel f resTy : Expr) :
    rename ξ (quotRespectType c rel f resTy) =
      quotRespectType (rename ξ c) (rename ξ rel) (rename ξ f) (rename ξ resTy) := by
  unfold quotRespectType
  simp only [rename, upRen, rename_shift1_upRen, rename_shift2_upRen2, rename_shift3_upRen3]

theorem subst_quotRespectType (σ : Nat → Expr) (c rel f resTy : Expr) :
    subst σ (quotRespectType c rel f resTy) =
      quotRespectType (subst σ c) (subst σ rel) (subst σ f) (subst σ resTy) := by
  unfold quotRespectType
  simp only [subst, upSubst, subst_upSubst_shift1, subst_shift2_upSubst2, subst_shift3_upSubst3]
  rfl

/-! ## Declarative Typing Judgment -/

/-- Declarative typing judgment `Γ ⊢ t : A` for the 8-primitive micro-kernel. -/
inductive HasType : Ctx → Expr → Expr → Prop where
  | var {Γ idx A} :
      Γ[idx]? = some A →
      HasType Γ (.var idx) (shift (idx + 1) A)
  | sort {Γ} (u : Level) :
      HasType Γ (.sort u) (.sort (.succ u))
  | pi {Γ q A B u v} :
      HasType Γ A (.sort u) →
      HasType (A :: Γ) B (.sort v) →
      HasType Γ (.pi q A B) (.sort (.max u v))
  | lam {Γ q A b B u v} :
      HasType Γ A (.sort u) →
      HasType (A :: Γ) B (.sort v) →
      HasType (A :: Γ) b B →
      HasType Γ (.lam q A b) (.pi q A B)
  | app {Γ q f a A B} :
      HasType Γ f (.pi q A B) →
      HasType Γ a A →
      HasType Γ (.app f a) (subst0 B a)
  | sigma {Γ A B u v} :
      HasType Γ A (.sort u) →
      HasType (A :: Γ) B (.sort v) →
      HasType Γ (.sigma A B) (.sort (.max u v))
  | pair {Γ a b asTy A B w u v} :
      HasType Γ asTy (.sort w) →
      Conv asTy (.sigma A B) →
      HasType Γ A (.sort u) →
      HasType (A :: Γ) B (.sort v) →
      HasType Γ a A →
      HasType Γ b (subst0 B a) →
      HasType Γ (.pair a b asTy) asTy
  | fst {Γ t A B} :
      HasType Γ t (.sigma A B) →
      HasType Γ (.fst t) A
  | snd {Γ t A B} :
      HasType Γ t (.sigma A B) →
      HasType Γ (.snd t) (subst0 B (.fst t))
  | empty {Γ} :
      HasType Γ .empty (.sort (.succ .zero))
  | emptyElim {Γ m p u} :
      HasType Γ m (.sort u) →
      HasType Γ p .empty →
      HasType Γ (.emptyElim m p) m
  | unit {Γ} :
      HasType Γ .unit (.sort (.succ .zero))
  | star {Γ} :
      HasType Γ .star .unit
  | unitElim {Γ m b t u} :
      HasType Γ t .unit →
      HasType Γ m (.pi .many .unit (.sort u)) →
      HasType Γ b (.app m .star) →
      HasType Γ (.unitElim m b t) (.app m t)
  | bit {Γ} :
      HasType Γ .bit (.sort (.succ .zero))
  | bit0 {Γ} :
      HasType Γ .bit0 .bit
  | bit1 {Γ} :
      HasType Γ .bit1 .bit
  | bitElim {Γ m z o t u} :
      HasType Γ t .bit →
      HasType Γ m (.pi .many .bit (.sort u)) →
      HasType Γ z (.app m .bit0) →
      HasType Γ o (.app m .bit1) →
      HasType Γ (.bitElim m z o t) (.app m t)
  | wtype {Γ A B u v} :
      HasType Γ A (.sort u) →
      HasType (A :: Γ) B (.sort v) →
      HasType Γ (.wtype A B) (.sort (.max (.succ .zero) (.max u v)))
  | sup {Γ a f asTy A B w u v} :
      HasType Γ asTy (.sort w) →
      Conv asTy (.wtype A B) →
      HasType Γ A (.sort u) →
      HasType (A :: Γ) B (.sort v) →
      HasType Γ a A →
      HasType Γ f (.pi .many (subst0 B a) (shift1 asTy)) →
      HasType Γ (.sup a f asTy) asTy
  | wrec {Γ m step target A B u} :
      HasType Γ target (.wtype A B) →
      HasType Γ m (.pi .many (.wtype A B) (.sort u)) →
      HasType Γ step (wrecStepType A B m) →
      HasType Γ (.wrec m step target) (.app m target)
  | id {Γ A l r u} :
      HasType Γ A (.sort u) →
      HasType Γ l A →
      HasType Γ r A →
      HasType Γ (.id A l r) (.sort u)
  | refl {Γ A v u} :
      HasType Γ A (.sort u) →
      HasType Γ v A →
      HasType Γ (.refl A v) (.id A v v)
  | jElim {Γ m base proof A l r v} :
      HasType Γ proof (.id A l r) →
      HasType Γ m (jMotiveType A l v) →
      HasType Γ base (.app (.app m l) (.refl A l)) →
      HasType Γ (.jElim m base proof) (.app (.app m r) proof)
  | quot {Γ c rel u v} :
      HasType Γ c (.sort u) →
      HasType Γ rel (.pi .many c (.pi .many (shift1 c) (.sort v))) →
      HasType Γ (.quot c rel) (.sort (.max u v))
  | qmk {Γ qTy val c rel w u} :
      HasType Γ qTy (.sort w) →
      Conv qTy (.quot c rel) →
      HasType Γ c (.sort u) →
      HasType Γ val c →
      HasType Γ (.qmk qTy val) qTy
  | qlift {Γ f resp target c rel resTy u} :
      HasType Γ target (.quot c rel) →
      HasType Γ resTy (.sort u) →
      HasType Γ f (.pi .many c (shift1 resTy)) →
      HasType Γ resp (quotRespectType c rel f resTy) →
      HasType Γ (.qlift f resp target) resTy
  | qsound {Γ qTy l r related c rel w u v} :
      HasType Γ qTy (.sort w) →
      Conv qTy (.quot c rel) →
      HasType Γ c (.sort u) →
      HasType Γ rel (.pi .many c (.pi .many (shift1 c) (.sort v))) →
      HasType Γ l c →
      HasType Γ r c →
      HasType Γ related (.app (.app rel l) r) →
      HasType Γ (.qsound qTy l r related) (.id qTy (.qmk qTy l) (.qmk qTy r))
  | conv {Γ t A B u} :
      HasType Γ t A →
      HasType Γ B (.sort u) →
      Conv A B →
      HasType Γ t B

/-- Well-formedness of a typing context: every entry is a well-typed sort in its prefix. -/
inductive CtxWf : Ctx → Prop where
  | nil : CtxWf []
  | cons {Γ A u} : CtxWf Γ → HasType Γ A (.sort u) → CtxWf (A :: Γ)

/-! ## Syntax-Directed Inversion Lemmas -/

theorem inv_var {Γ idx T} (h : HasType Γ (.var idx) T) :
    ∃ A, Γ[idx]? = some A ∧ Conv (shift (idx + 1) A) T := by
  generalize heq : Expr.var idx = e at h
  induction h with
  | var hget =>
      cases heq
      exact ⟨_, hget, conv_refl _⟩
  | conv _ _ hc ih =>
      rcases ih heq with ⟨A, hget, hc'⟩
      exact ⟨A, hget, conv_trans hc' hc⟩
  | _ => cases heq

theorem inv_sort {Γ u T} (h : HasType Γ (.sort u) T) :
    Conv (.sort (.succ u)) T := by
  generalize heq : Expr.sort u = e at h
  induction h with
  | sort _ =>
      cases heq
      exact conv_refl _
  | conv _ _ hc ih =>
      exact conv_trans (ih heq) hc
  | _ => cases heq

theorem inv_pi {Γ q A B T} (h : HasType Γ (.pi q A B) T) :
    ∃ u v, HasType Γ A (.sort u) ∧ HasType (A :: Γ) B (.sort v) ∧
      Conv (.sort (.max u v)) T := by
  generalize heq : Expr.pi q A B = e at h
  induction h with
  | pi hA hB =>
      cases heq
      exact ⟨_, _, hA, hB, conv_refl _⟩
  | conv _ _ hc ih =>
      rcases ih heq with ⟨u, v, hA, hB, hc'⟩
      exact ⟨u, v, hA, hB, conv_trans hc' hc⟩
  | _ => cases heq

theorem inv_lam {Γ q A b T} (h : HasType Γ (.lam q A b) T) :
    ∃ B u v, HasType Γ A (.sort u) ∧ HasType (A :: Γ) B (.sort v) ∧
      HasType (A :: Γ) b B ∧ Conv (.pi q A B) T := by
  generalize heq : Expr.lam q A b = e at h
  induction h with
  | lam hA hB hb =>
      cases heq
      exact ⟨_, _, _, hA, hB, hb, conv_refl _⟩
  | conv _ _ hc ih =>
      rcases ih heq with ⟨B, u, v, hA, hB, hb, hc'⟩
      exact ⟨B, u, v, hA, hB, hb, conv_trans hc' hc⟩
  | _ => cases heq

theorem inv_app {Γ f a T} (h : HasType Γ (.app f a) T) :
    ∃ q A B, HasType Γ f (.pi q A B) ∧ HasType Γ a A ∧ Conv (subst0 B a) T := by
  generalize heq : Expr.app f a = e at h
  induction h with
  | app hf ha =>
      cases heq
      exact ⟨_, _, _, hf, ha, conv_refl _⟩
  | conv _ _ hc ih =>
      rcases ih heq with ⟨q, A, B, hf, ha, hc'⟩
      exact ⟨q, A, B, hf, ha, conv_trans hc' hc⟩
  | _ => cases heq

theorem inv_sigma {Γ A B T} (h : HasType Γ (.sigma A B) T) :
    ∃ u v, HasType Γ A (.sort u) ∧ HasType (A :: Γ) B (.sort v) ∧
      Conv (.sort (.max u v)) T := by
  generalize heq : Expr.sigma A B = e at h
  induction h with
  | sigma hA hB =>
      cases heq
      exact ⟨_, _, hA, hB, conv_refl _⟩
  | conv _ _ hc ih =>
      rcases ih heq with ⟨u, v, hA, hB, hc'⟩
      exact ⟨u, v, hA, hB, conv_trans hc' hc⟩
  | _ => cases heq

theorem inv_pair {Γ a b asTy T} (h : HasType Γ (.pair a b asTy) T) :
    ∃ A B w u v, HasType Γ asTy (.sort w) ∧ Conv asTy (.sigma A B) ∧
      HasType Γ A (.sort u) ∧ HasType (A :: Γ) B (.sort v) ∧
      HasType Γ a A ∧ HasType Γ b (subst0 B a) ∧ Conv asTy T := by
  generalize heq : Expr.pair a b asTy = e at h
  induction h with
  | pair hty hc hA hB ha hb =>
      cases heq
      exact ⟨_, _, _, _, _, hty, hc, hA, hB, ha, hb, conv_refl _⟩
  | conv _ _ hc ih =>
      rcases ih heq with ⟨A, B, w, u, v, hty, hc1, hA, hB, ha, hb, hc2⟩
      exact ⟨A, B, w, u, v, hty, hc1, hA, hB, ha, hb, conv_trans hc2 hc⟩
  | _ => cases heq

theorem inv_fst {Γ t T} (h : HasType Γ (.fst t) T) :
    ∃ A B, HasType Γ t (.sigma A B) ∧ Conv A T := by
  generalize heq : Expr.fst t = e at h
  induction h with
  | fst ht =>
      cases heq
      exact ⟨_, _, ht, conv_refl _⟩
  | conv _ _ hc ih =>
      rcases ih heq with ⟨A, B, ht, hc'⟩
      exact ⟨A, B, ht, conv_trans hc' hc⟩
  | _ => cases heq

theorem inv_snd {Γ t T} (h : HasType Γ (.snd t) T) :
    ∃ A B, HasType Γ t (.sigma A B) ∧ Conv (subst0 B (.fst t)) T := by
  generalize heq : Expr.snd t = e at h
  induction h with
  | snd ht =>
      cases heq
      exact ⟨_, _, ht, conv_refl _⟩
  | conv _ _ hc ih =>
      rcases ih heq with ⟨A, B, ht, hc'⟩
      exact ⟨A, B, ht, conv_trans hc' hc⟩
  | _ => cases heq

theorem inv_empty {Γ T} (h : HasType Γ .empty T) :
    Conv (.sort (.succ .zero)) T := by
  generalize heq : Expr.empty = e at h
  induction h with
  | empty => exact conv_refl _
  | conv _ _ hc ih => exact conv_trans (ih heq) hc
  | _ => cases heq

theorem inv_emptyElim {Γ m p T} (h : HasType Γ (.emptyElim m p) T) :
    ∃ u, HasType Γ m (.sort u) ∧ HasType Γ p .empty ∧ Conv m T := by
  generalize heq : Expr.emptyElim m p = e at h
  induction h with
  | emptyElim hm hp =>
      cases heq
      exact ⟨_, hm, hp, conv_refl _⟩
  | conv _ _ hc ih =>
      rcases ih heq with ⟨u, hm, hp, hc'⟩
      exact ⟨u, hm, hp, conv_trans hc' hc⟩
  | _ => cases heq

theorem inv_unit {Γ T} (h : HasType Γ .unit T) :
    Conv (.sort (.succ .zero)) T := by
  generalize heq : Expr.unit = e at h
  induction h with
  | unit => exact conv_refl _
  | conv _ _ hc ih => exact conv_trans (ih heq) hc
  | _ => cases heq

theorem inv_star {Γ T} (h : HasType Γ .star T) : Conv .unit T := by
  generalize heq : Expr.star = e at h
  induction h with
  | star => exact conv_refl _
  | conv _ _ hc ih => exact conv_trans (ih heq) hc
  | _ => cases heq

theorem inv_unitElim {Γ m b t T} (h : HasType Γ (.unitElim m b t) T) :
    ∃ u, HasType Γ t .unit ∧ HasType Γ m (.pi .many .unit (.sort u)) ∧
      HasType Γ b (.app m .star) ∧ Conv (.app m t) T := by
  generalize heq : Expr.unitElim m b t = e at h
  induction h with
  | unitElim ht hm hb =>
      cases heq
      exact ⟨_, ht, hm, hb, conv_refl _⟩
  | conv _ _ hc ih =>
      rcases ih heq with ⟨u, ht, hm, hb, hc'⟩
      exact ⟨u, ht, hm, hb, conv_trans hc' hc⟩
  | _ => cases heq

theorem inv_bit {Γ T} (h : HasType Γ .bit T) :
    Conv (.sort (.succ .zero)) T := by
  generalize heq : Expr.bit = e at h
  induction h with
  | bit => exact conv_refl _
  | conv _ _ hc ih => exact conv_trans (ih heq) hc
  | _ => cases heq

theorem inv_bit0 {Γ T} (h : HasType Γ .bit0 T) : Conv .bit T := by
  generalize heq : Expr.bit0 = e at h
  induction h with
  | bit0 => exact conv_refl _
  | conv _ _ hc ih => exact conv_trans (ih heq) hc
  | _ => cases heq

theorem inv_bit1 {Γ T} (h : HasType Γ .bit1 T) : Conv .bit T := by
  generalize heq : Expr.bit1 = e at h
  induction h with
  | bit1 => exact conv_refl _
  | conv _ _ hc ih => exact conv_trans (ih heq) hc
  | _ => cases heq

theorem inv_bitElim {Γ m z o t T} (h : HasType Γ (.bitElim m z o t) T) :
    ∃ u, HasType Γ t .bit ∧ HasType Γ m (.pi .many .bit (.sort u)) ∧
      HasType Γ z (.app m .bit0) ∧ HasType Γ o (.app m .bit1) ∧ Conv (.app m t) T := by
  generalize heq : Expr.bitElim m z o t = e at h
  induction h with
  | bitElim ht hm hz ho =>
      cases heq
      exact ⟨_, ht, hm, hz, ho, conv_refl _⟩
  | conv _ _ hc ih =>
      rcases ih heq with ⟨u, ht, hm, hz, ho, hc'⟩
      exact ⟨u, ht, hm, hz, ho, conv_trans hc' hc⟩
  | _ => cases heq

theorem inv_wtype {Γ A B T} (h : HasType Γ (.wtype A B) T) :
    ∃ u v, HasType Γ A (.sort u) ∧ HasType (A :: Γ) B (.sort v) ∧
      Conv (.sort (.max (.succ .zero) (.max u v))) T := by
  generalize heq : Expr.wtype A B = e at h
  induction h with
  | wtype hA hB =>
      cases heq
      exact ⟨_, _, hA, hB, conv_refl _⟩
  | conv _ _ hc ih =>
      rcases ih heq with ⟨u, v, hA, hB, hc'⟩
      exact ⟨u, v, hA, hB, conv_trans hc' hc⟩
  | _ => cases heq

theorem inv_sup {Γ a f asTy T} (h : HasType Γ (.sup a f asTy) T) :
    ∃ A B w u v, HasType Γ asTy (.sort w) ∧ Conv asTy (.wtype A B) ∧
      HasType Γ A (.sort u) ∧ HasType (A :: Γ) B (.sort v) ∧
      HasType Γ a A ∧ HasType Γ f (.pi .many (subst0 B a) (shift1 asTy)) ∧ Conv asTy T := by
  generalize heq : Expr.sup a f asTy = e at h
  induction h with
  | sup hty hc hA hB ha hf =>
      cases heq
      exact ⟨_, _, _, _, _, hty, hc, hA, hB, ha, hf, conv_refl _⟩
  | conv _ _ hc ih =>
      rcases ih heq with ⟨A, B, w, u, v, hty, hc1, hA, hB, ha, hf, hc2⟩
      exact ⟨A, B, w, u, v, hty, hc1, hA, hB, ha, hf, conv_trans hc2 hc⟩
  | _ => cases heq

theorem inv_wrec {Γ m step target T} (h : HasType Γ (.wrec m step target) T) :
    ∃ A B u, HasType Γ target (.wtype A B) ∧
      HasType Γ m (.pi .many (.wtype A B) (.sort u)) ∧
      HasType Γ step (wrecStepType A B m) ∧ Conv (.app m target) T := by
  generalize heq : Expr.wrec m step target = e at h
  induction h with
  | wrec ht hm hs =>
      cases heq
      exact ⟨_, _, _, ht, hm, hs, conv_refl _⟩
  | conv _ _ hc ih =>
      rcases ih heq with ⟨A, B, u, ht, hm, hs, hc'⟩
      exact ⟨A, B, u, ht, hm, hs, conv_trans hc' hc⟩
  | _ => cases heq

theorem inv_id {Γ A l r T} (h : HasType Γ (.id A l r) T) :
    ∃ u, HasType Γ A (.sort u) ∧ HasType Γ l A ∧ HasType Γ r A ∧ Conv (.sort u) T := by
  generalize heq : Expr.id A l r = e at h
  induction h with
  | id hA hl hr =>
      cases heq
      exact ⟨_, hA, hl, hr, conv_refl _⟩
  | conv _ _ hc ih =>
      rcases ih heq with ⟨u, hA, hl, hr, hc'⟩
      exact ⟨u, hA, hl, hr, conv_trans hc' hc⟩
  | _ => cases heq

theorem inv_refl {Γ A v T} (h : HasType Γ (.refl A v) T) :
    ∃ u, HasType Γ A (.sort u) ∧ HasType Γ v A ∧ Conv (.id A v v) T := by
  generalize heq : Expr.refl A v = e at h
  induction h with
  | refl hA hv =>
      cases heq
      exact ⟨_, hA, hv, conv_refl _⟩
  | conv _ _ hc ih =>
      rcases ih heq with ⟨u, hA, hv, hc'⟩
      exact ⟨u, hA, hv, conv_trans hc' hc⟩
  | _ => cases heq

theorem inv_jElim {Γ m base proof T} (h : HasType Γ (.jElim m base proof) T) :
    ∃ A l r v, HasType Γ proof (.id A l r) ∧ HasType Γ m (jMotiveType A l v) ∧
      HasType Γ base (.app (.app m l) (.refl A l)) ∧ Conv (.app (.app m r) proof) T := by
  generalize heq : Expr.jElim m base proof = e at h
  induction h with
  | jElim hp hm hb =>
      cases heq
      exact ⟨_, _, _, _, hp, hm, hb, conv_refl _⟩
  | conv _ _ hc ih =>
      rcases ih heq with ⟨A, l, r, v, hp, hm, hb, hc'⟩
      exact ⟨A, l, r, v, hp, hm, hb, conv_trans hc' hc⟩
  | _ => cases heq

theorem inv_quot {Γ c rel T} (h : HasType Γ (.quot c rel) T) :
    ∃ u v, HasType Γ c (.sort u) ∧
      HasType Γ rel (.pi .many c (.pi .many (shift1 c) (.sort v))) ∧
      Conv (.sort (.max u v)) T := by
  generalize heq : Expr.quot c rel = e at h
  induction h with
  | quot hc hr =>
      cases heq
      exact ⟨_, _, hc, hr, conv_refl _⟩
  | conv _ _ hc ih =>
      rcases ih heq with ⟨u, v, hc', hr, hcv⟩
      exact ⟨u, v, hc', hr, conv_trans hcv hc⟩
  | _ => cases heq

theorem inv_qmk {Γ qTy val T} (h : HasType Γ (.qmk qTy val) T) :
    ∃ c rel w u, HasType Γ qTy (.sort w) ∧ Conv qTy (.quot c rel) ∧
      HasType Γ c (.sort u) ∧ HasType Γ val c ∧ Conv qTy T := by
  generalize heq : Expr.qmk qTy val = e at h
  induction h with
  | qmk hq hc hcar hv =>
      cases heq
      exact ⟨_, _, _, _, hq, hc, hcar, hv, conv_refl _⟩
  | conv _ _ hc ih =>
      rcases ih heq with ⟨c, rel, w, u, hq, hc1, hcar, hv, hc2⟩
      exact ⟨c, rel, w, u, hq, hc1, hcar, hv, conv_trans hc2 hc⟩
  | _ => cases heq

theorem inv_qlift {Γ f resp target T} (h : HasType Γ (.qlift f resp target) T) :
    ∃ c rel resTy u, HasType Γ target (.quot c rel) ∧ HasType Γ resTy (.sort u) ∧
      HasType Γ f (.pi .many c (shift1 resTy)) ∧
      HasType Γ resp (quotRespectType c rel f resTy) ∧ Conv resTy T := by
  generalize heq : Expr.qlift f resp target = e at h
  induction h with
  | qlift ht hres hf hresp =>
      cases heq
      exact ⟨_, _, _, _, ht, hres, hf, hresp, conv_refl _⟩
  | conv _ _ hc ih =>
      rcases ih heq with ⟨c, rel, resTy, u, ht, hres, hf, hresp, hc'⟩
      exact ⟨c, rel, resTy, u, ht, hres, hf, hresp, conv_trans hc' hc⟩
  | _ => cases heq

theorem inv_qsound {Γ qTy l r related T} (h : HasType Γ (.qsound qTy l r related) T) :
    ∃ c rel w u v, HasType Γ qTy (.sort w) ∧ Conv qTy (.quot c rel) ∧
      HasType Γ c (.sort u) ∧
      HasType Γ rel (.pi .many c (.pi .many (shift1 c) (.sort v))) ∧
      HasType Γ l c ∧ HasType Γ r c ∧
      HasType Γ related (.app (.app rel l) r) ∧
      Conv (.id qTy (.qmk qTy l) (.qmk qTy r)) T := by
  generalize heq : Expr.qsound qTy l r related = e at h
  induction h with
  | qsound hq hc hcar hrelty hl hr hrel =>
      cases heq
      exact ⟨_, _, _, _, _, hq, hc, hcar, hrelty, hl, hr, hrel, conv_refl _⟩
  | conv _ _ hc ih =>
      rcases ih heq with ⟨c, rel, w, u, v, hq, hc1, hcar, hrelty, hl, hr, hrel, hc2⟩
      exact ⟨c, rel, w, u, v, hq, hc1, hcar, hrelty, hl, hr, hrel, conv_trans hc2 hc⟩
  | _ => cases heq

end MicroKernel
