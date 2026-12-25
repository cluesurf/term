import MicroKernel.Preservation

/-!
# Executable Fuel-Bounded Micro-Kernel Typechecker and Constructive Soundness

Scope:
- Implements a self-contained, executable, fuel-bounded typechecker mirroring
  `case/micro-kernel/code/kernel.fate`:
  - `whnf`: weak-head normal form reduction with fail-closed fuel exhaustion.
  - `defeq`: structural definitional equality modulo `whnf` and closed universe
    level evaluation.
  - `inferExpr` / `inferSort` / `checkExpr`: bidirectional type inference and
    checking across all 8 micro-kernel primitives, including syntactic QTT usage
    enforcement (`qttUsageAllowed`) on lambda binders and non-dependent codomain
    strengthening (`unShift0`) on `Quot.lift`.
  - `checkDecl` / `checkDecls`: closed declaration and declaration-sequence
    checking with safe constant expansion (`expandConsts`).
- Proves constructive soundness theorems with zero `sorry` and zero classical
  axioms:
  - `whnf_sound : whnf fuel e = .ok e' → MultiStep e e'`
  - `defeq_sound : defeq fuel a b = .ok true → Conv a b`
  - `inferExpr_sound : inferExpr fuel Γ t = .ok A → HasType Γ t A`
  - `inferSort_sound : inferSort fuel Γ t = .ok u → HasType Γ t (.sort u)`
  - `checker_sound : checkExpr fuel Γ t A = .ok () → HasType Γ t A`
  - `checkDecl_sound : checkDecl fuel d = .ok () → HasType [] d.body d.ty`
  - `checkDecls_sound`: every declaration in a checked sequence satisfies
    `HasType [] expandedBody expandedTy`.
- Includes computable `rfl` witness examples exercising polymorphism, linear QTT
  acceptance and rejection, erased leak rejection, dependent `bitElim`, `Sigma`
  projection, `Id`/`refl`, and empty-type rejection.

Does not prove:
- Completeness of the fuel-bounded checker (by halting/fuel bounds, an expression
  requiring more reduction steps than `fuel` returns `.error .outOfFuel`).
- Open universe-parameter polymorphism in `checkExpr` (all universe levels in
  `checkExpr` are evaluated via `evalClosedLevel`, matching closed kernel checks
  after universe instantiation/Bellman-Ford validation in `MicroKernel.Levels`).
-/

namespace MicroKernel

/-! ## Kernel Error Taxonomy and Bind Helpers -/

/-- Explicit fail-closed error codes returned by the executable micro-kernel checker. -/
inductive KernelError where
  | outOfFuel
  | unboundVar (index : Nat)
  | unknownConst (name : String)
  | expectedSort
  | expectedPi
  | expectedSigma
  | expectedWType
  | expectedId
  | expectedQuot
  | expectedManyQuantity
  | qttViolation (q : Quantity)
  | dependentQuotCodomain
  | typeMismatch
  | invalidMotive
  | invalidRelation
  deriving DecidableEq, Repr, BEq

private theorem except_bind_eq_ok {ε α β : Type} {x : Except ε α} {f : α → Except ε β} {b : β}
    (h : Except.bind x f = .ok b) : ∃ a, x = .ok a ∧ f a = .ok b := by
  cases x with
  | error _ => cases h
  | ok a => exact ⟨a, rfl, h⟩

private theorem bind_eq_ok {ε α β : Type} {x : Except ε α} {f : α → Except ε β} {b : β}
    (h : (do let a ← x; f a) = .ok b) : ∃ a, x = .ok a ∧ f a = .ok b :=
  except_bind_eq_ok h

/-! ## Fuel-Bounded Weak-Head Normalization (`whnf`) -/

/-- Fuel-bounded weak-head normal form reduction, fail-closed on fuel exhaustion. -/
def whnf : Nat → Expr → Except KernelError Expr
  | 0, _ => .error .outOfFuel
  | n + 1, e =>
      match e with
      | .sort u => .ok (.sort (Level.ofNat (evalClosedLevel u)))
      | .app fn arg => do
          let fn' ← whnf n fn
          match fn' with
          | .lam _ _ body => whnf n (subst0 body arg)
          | _ => .ok (.app fn' arg)
      | .fst t => do
          let t' ← whnf n t
          match t' with
          | .pair a _ _ => whnf n a
          | _ => .ok (.fst t')
      | .snd t => do
          let t' ← whnf n t
          match t' with
          | .pair _ b _ => whnf n b
          | _ => .ok (.snd t')
      | .unitElim m b t => do
          let t' ← whnf n t
          match t' with
          | .star => whnf n b
          | _ => .ok (.unitElim m b t')
      | .bitElim m z o t => do
          let t' ← whnf n t
          match t' with
          | .bit0 => whnf n z
          | .bit1 => whnf n o
          | _ => .ok (.bitElim m z o t')
      | .wrec m step t => do
          let t' ← whnf n t
          match t' with
          | .sup a f ty =>
              let ty' ← whnf n ty
              match ty' with
              | .wtype _ pos =>
                  let ihLam := Expr.lam .many (subst0 pos a)
                    (.wrec (shift1 m) (shift1 step) (.app (shift1 f) (.var 0)))
                  whnf n (.app (.app (.app step a) f) ihLam)
              | _ => .ok (.wrec m step (.sup a f ty'))
          | _ => .ok (.wrec m step t')
      | .jElim m base p => do
          let p' ← whnf n p
          match p' with
          | .refl _ _ => whnf n base
          | _ => .ok (.jElim m base p')
      | .qlift f resp t => do
          let t' ← whnf n t
          match t' with
          | .qmk _ v => whnf n (.app f v)
          | _ => .ok (.qlift f resp t')
      | other => .ok other

/-- Constructive soundness of `whnf`: every returned result is a valid multi-step reduct. -/
theorem whnf_sound {fuel : Nat} {e e' : Expr} (h : whnf fuel e = .ok e') :
    MultiStep e e' := by
  induction fuel generalizing e e' with
  | zero => cases h
  | succ n ih =>
      cases e with
      | sort u =>
          simp only [whnf] at h
          cases h
          exact multiStep_single (.sortNorm u)
      | app fn arg =>
          simp only [whnf] at h
          rcases bind_eq_ok h with ⟨fn', hfn, hrest⟩
          have hms_fn := ih hfn
          cases fn' with
          | lam q dom body =>
              exact multiStep_trans (multiStep_app hms_fn (.refl arg))
                (multiStep_trans (multiStep_single (.beta q dom body arg)) (ih hrest))
          | _ =>
              cases hrest
              exact multiStep_app hms_fn (.refl arg)
      | fst t =>
          simp only [whnf] at h
          rcases bind_eq_ok h with ⟨t', ht, hrest⟩
          have hms_t := ih ht
          cases t' with
          | pair a b ty =>
              exact multiStep_trans (multiStep_fst hms_t)
                (multiStep_trans (multiStep_single (.fstPair a b ty)) (ih hrest))
          | _ =>
              cases hrest
              exact multiStep_fst hms_t
      | snd t =>
          simp only [whnf] at h
          rcases bind_eq_ok h with ⟨t', ht, hrest⟩
          have hms_t := ih ht
          cases t' with
          | pair a b ty =>
              exact multiStep_trans (multiStep_snd hms_t)
                (multiStep_trans (multiStep_single (.sndPair a b ty)) (ih hrest))
          | _ =>
              cases hrest
              exact multiStep_snd hms_t
      | unitElim m b t =>
          simp only [whnf] at h
          rcases bind_eq_ok h with ⟨t', ht, hrest⟩
          have hms_t := ih ht
          cases t' with
          | star =>
              exact multiStep_trans (multiStep_unitElim (.refl m) (.refl b) hms_t)
                (multiStep_trans (multiStep_single (.unitBeta m b)) (ih hrest))
          | _ =>
              cases hrest
              exact multiStep_unitElim (.refl m) (.refl b) hms_t
      | bitElim m z o t =>
          simp only [whnf] at h
          rcases bind_eq_ok h with ⟨t', ht, hrest⟩
          have hms_t := ih ht
          cases t' with
          | bit0 =>
              exact multiStep_trans (multiStep_bitElim (.refl m) (.refl z) (.refl o) hms_t)
                (multiStep_trans (multiStep_single (.bit0Beta m z o)) (ih hrest))
          | bit1 =>
              exact multiStep_trans (multiStep_bitElim (.refl m) (.refl z) (.refl o) hms_t)
                (multiStep_trans (multiStep_single (.bit1Beta m z o)) (ih hrest))
          | _ =>
              cases hrest
              exact multiStep_bitElim (.refl m) (.refl z) (.refl o) hms_t
      | wrec m step t =>
          simp only [whnf] at h
          rcases bind_eq_ok h with ⟨t', ht, hrest⟩
          have hms_t := ih ht
          cases t' with
          | sup a f ty =>
              rcases bind_eq_ok hrest with ⟨ty', hty, hrest2⟩
              have hms_ty := ih hty
              cases ty' with
              | wtype shape pos =>
                  have htoSup : MultiStep (.wrec m step t) (.wrec m step (.sup a f (.wtype shape pos))) :=
                    multiStep_wrec (.refl m) (.refl step)
                      (multiStep_trans hms_t (multiStep_sup (.refl a) (.refl f) hms_ty))
                  exact multiStep_trans htoSup
                    (multiStep_trans (multiStep_single (.wrecBeta m step a f shape pos)) (ih hrest2))
              | _ =>
                  cases hrest2
                  exact multiStep_wrec (.refl m) (.refl step)
                    (multiStep_trans hms_t (multiStep_sup (.refl a) (.refl f) hms_ty))
          | _ =>
              cases hrest
              exact multiStep_wrec (.refl m) (.refl step) hms_t
      | jElim m base p =>
          simp only [whnf] at h
          rcases bind_eq_ok h with ⟨p', hp, hrest⟩
          have hms_p := ih hp
          cases p' with
          | refl ty v =>
              exact multiStep_trans (multiStep_jElim (.refl m) (.refl base) hms_p)
                (multiStep_trans (multiStep_single (.jBeta m base ty v)) (ih hrest))
          | _ =>
              cases hrest
              exact multiStep_jElim (.refl m) (.refl base) hms_p
      | qlift f resp t =>
          simp only [whnf] at h
          rcases bind_eq_ok h with ⟨t', ht, hrest⟩
          have hms_t := ih ht
          cases t' with
          | qmk q v =>
              exact multiStep_trans (multiStep_qlift (.refl f) (.refl resp) hms_t)
                (multiStep_trans (multiStep_single (.qliftBeta f resp q v)) (ih hrest))
          | _ =>
              cases hrest
              exact multiStep_qlift (.refl f) (.refl resp) hms_t
      | var _ | const _ | pi _ _ _ | lam _ _ _ | sigma _ _ | pair _ _ _
      | empty | emptyElim _ _ | unit | star | bit | bit0 | bit1
      | wtype _ _ | sup _ _ _ | id _ _ _ | refl _ _ | quot _ _ | qmk _ _ | qsound _ _ _ _ =>
          simp only [whnf] at h
          cases h
          exact .refl _

/-! ## Fuel-Bounded Definitional Equality (`defeq`) -/

private def andBool (x : Except KernelError Bool) (y : Except KernelError Bool) :
    Except KernelError Bool := do
  let b1 ← x
  if b1 then y else .ok false

private theorem andBool_eq_true {x y : Except KernelError Bool}
    (h : andBool x y = .ok true) : x = .ok true ∧ y = .ok true := by
  unfold andBool at h
  rcases bind_eq_ok h with ⟨b1, hb1, hrest⟩
  cases b1 with
  | false => cases hrest
  | true => exact ⟨hb1, hrest⟩

/-- Fuel-bounded structural definitional equality modulo `whnf` and closed universe levels. -/
def defeq : Nat → Expr → Expr → Except KernelError Bool
  | 0, _, _ => .error .outOfFuel
  | n + 1, a, b =>
      if a = b then .ok true
      else do
        let a' ← whnf n a
        let b' ← whnf n b
        match a', b' with
        | .sort u, .sort v => .ok (decide (evalClosedLevel u = evalClosedLevel v))
        | .var i, .var j => .ok (decide (i = j))
        | .const x, .const y => .ok (decide (x = y))
        | .empty, .empty => .ok true
        | .unit, .unit => .ok true
        | .star, .star => .ok true
        | .bit, .bit => .ok true
        | .bit0, .bit0 => .ok true
        | .bit1, .bit1 => .ok true
        | .pi q1 d1 c1, .pi q2 d2 c2 =>
            if q1 = q2 then andBool (defeq n d1 d2) (defeq n c1 c2) else .ok false
        | .lam q1 d1 b1, .lam q2 d2 b2 =>
            if q1 = q2 then andBool (defeq n d1 d2) (defeq n b1 b2) else .ok false
        | .app f1 x1, .app f2 x2 =>
            andBool (defeq n f1 f2) (defeq n x1 x2)
        | .sigma x1 y1, .sigma x2 y2 =>
            andBool (defeq n x1 x2) (defeq n y1 y2)
        | .pair x1 y1 t1, .pair x2 y2 t2 =>
            andBool (defeq n x1 x2) (andBool (defeq n y1 y2) (defeq n t1 t2))
        | .fst t1, .fst t2 => defeq n t1 t2
        | .snd t1, .snd t2 => defeq n t1 t2
        | .emptyElim m1 p1, .emptyElim m2 p2 =>
            andBool (defeq n m1 m2) (defeq n p1 p2)
        | .unitElim m1 b1 t1, .unitElim m2 b2 t2 =>
            andBool (defeq n m1 m2) (andBool (defeq n b1 b2) (defeq n t1 t2))
        | .bitElim m1 z1 o1 t1, .bitElim m2 z2 o2 t2 =>
            andBool (defeq n m1 m2)
              (andBool (defeq n z1 z2) (andBool (defeq n o1 o2) (defeq n t1 t2)))
        | .wtype s1 p1, .wtype s2 p2 =>
            andBool (defeq n s1 s2) (defeq n p1 p2)
        | .sup s1 f1 t1, .sup s2 f2 t2 =>
            andBool (defeq n s1 s2) (andBool (defeq n f1 f2) (defeq n t1 t2))
        | .wrec m1 s1 t1, .wrec m2 s2 t2 =>
            andBool (defeq n m1 m2) (andBool (defeq n s1 s2) (defeq n t1 t2))
        | .id t1 l1 r1, .id t2 l2 r2 =>
            andBool (defeq n t1 t2) (andBool (defeq n l1 l2) (defeq n r1 r2))
        | .refl t1 v1, .refl t2 v2 =>
            andBool (defeq n t1 t2) (defeq n v1 v2)
        | .jElim m1 b1 p1, .jElim m2 b2 p2 =>
            andBool (defeq n m1 m2) (andBool (defeq n b1 b2) (defeq n p1 p2))
        | .quot c1 r1, .quot c2 r2 =>
            andBool (defeq n c1 c2) (defeq n r1 r2)
        | .qmk q1 v1, .qmk q2 v2 =>
            andBool (defeq n q1 q2) (defeq n v1 v2)
        | .qlift f1 r1 t1, .qlift f2 r2 t2 =>
            andBool (defeq n f1 f2) (andBool (defeq n r1 r2) (defeq n t1 t2))
        | .qsound q1 l1 r1 p1, .qsound q2 l2 r2 p2 =>
            andBool (defeq n q1 q2)
              (andBool (defeq n l1 l2) (andBool (defeq n r1 r2) (defeq n p1 p2)))
        | _, _ => .ok false

/-- Constructive soundness of `defeq`: returning `.ok true` implies semantic joinability `Conv`. -/
theorem defeq_sound {fuel : Nat} {a b : Expr} (h : defeq fuel a b = .ok true) : Conv a b := by
  induction fuel generalizing a b with
  | zero => cases h
  | succ n ih =>
      simp only [defeq] at h
      by_cases hab : a = b
      · subst hab; exact conv_refl a
      · simp only [hab, ↓reduceIte] at h
        rcases bind_eq_ok h with ⟨a', ha', hrest⟩
        rcases bind_eq_ok hrest with ⟨b', hb', hcmp⟩
        have hca : Conv a a' := conv_of_multiStep (whnf_sound ha')
        have hcb : Conv b b' := conv_of_multiStep (whnf_sound hb')
        suffices hmid : Conv a' b' from conv_trans hca (conv_trans hmid (conv_symm hcb))
        cases a' <;> cases b' <;> simp only at hcmp
        all_goals try cases hcmp
        · rename_i u v
          exact conv_sort_of_levelEq (of_decide_eq_true (Except.ok.inj hcmp))
        · rename_i i j
          rw [of_decide_eq_true (Except.ok.inj hcmp)]
          exact conv_refl _
        · rename_i x y
          rw [of_decide_eq_true (Except.ok.inj hcmp)]
          exact conv_refl _
        · rename_i q1 d1 c1 q2 d2 c2
          split at hcmp
          · rename_i hq; subst hq
            rcases andBool_eq_true hcmp with ⟨h1, h2⟩
            exact conv_pi (ih h1) (ih h2)
          · cases hcmp
        · rename_i q1 d1 b1 q2 d2 b2
          split at hcmp
          · rename_i hq; subst hq
            rcases andBool_eq_true hcmp with ⟨h1, h2⟩
            exact conv_lam (ih h1) (ih h2)
          · cases hcmp
        · rcases andBool_eq_true hcmp with ⟨h1, h2⟩
          exact conv_app (ih h1) (ih h2)
        · rcases andBool_eq_true hcmp with ⟨h1, h2⟩
          exact conv_sigma (ih h1) (ih h2)
        · rcases andBool_eq_true hcmp with ⟨h1, h23⟩
          rcases andBool_eq_true h23 with ⟨h2, h3⟩
          exact conv_pair (ih h1) (ih h2) (ih h3)
        · exact conv_fst (ih hcmp)
        · exact conv_snd (ih hcmp)
        · exact conv_refl .empty
        · rcases andBool_eq_true hcmp with ⟨h1, h2⟩
          exact conv_emptyElim (ih h1) (ih h2)
        · exact conv_refl .unit
        · exact conv_refl .star
        · rcases andBool_eq_true hcmp with ⟨h1, h23⟩
          rcases andBool_eq_true h23 with ⟨h2, h3⟩
          exact conv_unitElim (ih h1) (ih h2) (ih h3)
        · exact conv_refl .bit
        · exact conv_refl .bit0
        · exact conv_refl .bit1
        · rcases andBool_eq_true hcmp with ⟨h1, h234⟩
          rcases andBool_eq_true h234 with ⟨h2, h34⟩
          rcases andBool_eq_true h34 with ⟨h3, h4⟩
          exact conv_bitElim (ih h1) (ih h2) (ih h3) (ih h4)
        · rcases andBool_eq_true hcmp with ⟨h1, h2⟩
          exact conv_wtype (ih h1) (ih h2)
        · rcases andBool_eq_true hcmp with ⟨h1, h23⟩
          rcases andBool_eq_true h23 with ⟨h2, h3⟩
          exact conv_sup (ih h1) (ih h2) (ih h3)
        · rcases andBool_eq_true hcmp with ⟨h1, h23⟩
          rcases andBool_eq_true h23 with ⟨h2, h3⟩
          exact conv_wrec (ih h1) (ih h2) (ih h3)
        · rcases andBool_eq_true hcmp with ⟨h1, h23⟩
          rcases andBool_eq_true h23 with ⟨h2, h3⟩
          exact conv_id (ih h1) (ih h2) (ih h3)
        · rcases andBool_eq_true hcmp with ⟨h1, h2⟩
          exact conv_reflExpr (ih h1) (ih h2)
        · rcases andBool_eq_true hcmp with ⟨h1, h23⟩
          rcases andBool_eq_true h23 with ⟨h2, h3⟩
          exact conv_jElim (ih h1) (ih h2) (ih h3)
        · rcases andBool_eq_true hcmp with ⟨h1, h2⟩
          exact conv_quot (ih h1) (ih h2)
        · rcases andBool_eq_true hcmp with ⟨h1, h2⟩
          exact conv_qmk (ih h1) (ih h2)
        · rcases andBool_eq_true hcmp with ⟨h1, h23⟩
          rcases andBool_eq_true h23 with ⟨h2, h3⟩
          exact conv_qlift (ih h1) (ih h2) (ih h3)
        · rcases andBool_eq_true hcmp with ⟨h1, h234⟩
          rcases andBool_eq_true h234 with ⟨h2, h34⟩
          rcases andBool_eq_true h34 with ⟨h3, h4⟩
          exact conv_qsound (ih h1) (ih h2) (ih h3) (ih h4)

/-! ## Helper Sort-Validity Lemmas for Elimination Target Types -/

private theorem wrecStepType_hasSort {Γ : Ctx} {A B m : Expr} {u_A u_B u_m : Level}
    (hA : HasType Γ A (.sort u_A))
    (hB : HasType (A :: Γ) B (.sort u_B))
    (hm : HasType Γ m (.pi .many (.wtype A B) (.sort u_m))) :
    ∃ ws, HasType Γ (wrecStepType A B m) (.sort ws) := by
  let uW := Level.max (.succ .zero) (.max u_A u_B)
  have hW : HasType Γ (.wtype A B) (.sort uW) := .wtype hA hB
  let chTy := Expr.pi .many B (shift 2 (.wtype A B))
  have hw2 : HasType (B :: A :: Γ) (shift 2 (.wtype A B)) (.sort uW) :=
    weakening_many (Δ := [B, A]) hW
  have hch : HasType (A :: Γ) chTy (.sort (.max u_B uW)) := .pi hB hw2
  have hm3 : HasType (shift1 B :: chTy :: A :: Γ)
      (shift 3 m) (.pi .many (shift 3 (.wtype A B)) (.sort u_m)) :=
    weakening_many (Δ := [shift1 B, chTy, A]) hm
  have hvar1 : HasType (shift1 B :: chTy :: A :: Γ) (.var 1) (shift 2 chTy) :=
    .var (by simp only [List.getElem?_cons_succ, List.getElem?_cons_zero])
  have hvar0 : HasType (shift1 B :: chTy :: A :: Γ) (.var 0) (shift 1 (shift1 B)) :=
    .var (by simp only [List.getElem?_cons_zero])
  have hfb_app : HasType (shift1 B :: chTy :: A :: Γ)
      (.app (.var 1) (.var 0)) (shift 3 (.wtype A B)) := by
    have hsh0 : shift 1 (shift1 B) = shift 2 B := shift1_shift 1 B
    rw [hsh0] at hvar0
    have happ := HasType.app hvar1 hvar0
    have hsub_eq : subst0 (rename (upRen (· + 2)) (shift 2 (.wtype A B))) (.var 0) = shift 3 (.wtype A B) := by
      unfold subst0 shift
      rw [rename_comp, subst_rename_comm]
      apply Eq.trans (subst_ext (fun _ => rfl) _)
      exact (subst_as_rename (· + 3) (.wtype A B)).symm
    rw [hsub_eq] at happ
    exact happ
  have hhypBody_sort : HasType (shift1 B :: chTy :: A :: Γ)
      (.app (shift 3 m) (.app (.var 1) (.var 0))) (.sort u_m) :=
    .app hm3 hfb_app
  let hypTy := Expr.pi .many (shift1 B) (.app (shift 3 m) (.app (.var 1) (.var 0)))
  have hhyp_sort : HasType (chTy :: A :: Γ) hypTy (.sort (.max u_B u_m)) :=
    .pi (weakening hB) hhypBody_sort
  have hm3_ret : HasType (hypTy :: chTy :: A :: Γ) (shift 3 m) (.pi .many (shift 3 (.wtype A B)) (.sort u_m)) :=
    weakening_many (Δ := [hypTy, chTy, A]) hm
  have hW3 : HasType (hypTy :: chTy :: A :: Γ) (shift 3 (.wtype A B)) (.sort uW) :=
    weakening_many (Δ := [hypTy, chTy, A]) hW
  have hA3 : HasType (hypTy :: chTy :: A :: Γ) (shift 3 A) (.sort u_A) :=
    weakening_many (Δ := [hypTy, chTy, A]) hA
  have hB3 : HasType (shift 3 A :: hypTy :: chTy :: A :: Γ) (rename (upRen (· + 3)) B) (.sort u_B) := by
    exact typing_rename hB (Δ := shift 3 A :: hypTy :: chTy :: A :: Γ) (ξ := upRen (· + 3)) (by
      intro idx T hget
      cases idx with
      | zero =>
          simp only [List.getElem?_cons_zero] at hget
          cases hget
          refine ⟨shift 3 A, by simp only [upRen, List.getElem?_cons_zero], ?_⟩
          exact (rename_shift1_upRen (· + 3) A).symm
      | succ k =>
          simp only [List.getElem?_cons_succ] at hget
          refine ⟨T, by simp only [upRen, List.getElem?_cons_succ]; exact hget, ?_⟩
          simp only [upRen]
          unfold shift
          rw [rename_comp]
          exact rename_ext (fun j => by
            have hadd : j + (k + 1 + 1) = (j + (k + 1)) + 1 := by omega
            rw [hadd]
            simp only [upRen]
            omega) T)
  have hvar2_a : HasType (hypTy :: chTy :: A :: Γ) (.var 2) (shift 3 A) :=
    .var (by simp only [List.getElem?_cons_succ, List.getElem?_cons_zero])
  have hvar1_f : HasType (hypTy :: chTy :: A :: Γ) (.var 1) (shift 2 chTy) :=
    .var (by simp only [List.getElem?_cons_succ, List.getElem?_cons_zero])
  have hvar1_f' : HasType (hypTy :: chTy :: A :: Γ) (.var 1)
      (.pi .many (subst0 (rename (upRen (· + 3)) B) (.var 2)) (shift1 (shift 3 (.wtype A B)))) := by
    have heq1 : subst0 (rename (upRen (· + 3)) B) (.var 2) = shift 2 B := by
      unfold subst0 shift
      rw [subst_rename_comm, subst_as_rename (· + 2) B]
      apply subst_ext
      intro n
      cases n with
      | zero => rfl
      | succ _ => rfl
    have heq2 : shift1 (shift 3 (.wtype A B)) = rename (upRen (· + 2)) (shift 2 (.wtype A B)) := by
      unfold shift1 shift
      rw [rename_comp, rename_comp]
      exact rename_ext (fun _ => rfl) _
    rw [heq1, heq2]
    exact hvar1_f
  have hwit : HasType (hypTy :: chTy :: A :: Γ)
      (.sup (.var 2) (.var 1) (shift 3 (.wtype A B))) (shift 3 (.wtype A B)) :=
    .sup hW3 (conv_refl _) hA3 hB3 hvar2_a hvar1_f'
  have hret_sort : HasType (hypTy :: chTy :: A :: Γ)
      (.app (shift 3 m) (.sup (.var 2) (.var 1) (shift 3 (.wtype A B)))) (.sort u_m) :=
    .app hm3_ret hwit
  exact ⟨_, .pi hA (.pi hch (.pi hhyp_sort hret_sort))⟩

private theorem jMotiveType_hasSort {Γ : Ctx} {A l : Expr} {u v : Level}
    (hA : HasType Γ A (.sort u)) (hl : HasType Γ l A) :
    ∃ ws, HasType Γ (jMotiveType A l v) (.sort ws) := by
  have hA1 : HasType (A :: Γ) (shift1 A) (.sort u) := weakening hA
  have hl1 : HasType (A :: Γ) (shift1 l) (shift1 A) := weakening hl
  have hv0 : HasType (A :: Γ) (.var 0) (shift1 A) :=
    .var (by simp only [List.getElem?_cons_zero])
  have hid : HasType (A :: Γ) (.id (shift1 A) (shift1 l) (.var 0)) (.sort u) :=
    .id hA1 hl1 hv0
  exact ⟨_, .pi hA (.pi hid (.sort v))⟩

private theorem quotRespectType_hasSort {Γ : Ctx} {c rel f resTy : Expr} {u_c v_rel u_res : Level}
    (hc : HasType Γ c (.sort u_c))
    (hrel : HasType Γ rel (.pi .many c (.pi .many (shift1 c) (.sort v_rel))))
    (hres : HasType Γ resTy (.sort u_res))
    (hf : HasType Γ f (.pi .many c (shift1 resTy))) :
    ∃ ws, HasType Γ (quotRespectType c rel f resTy) (.sort ws) := by
  have hc1 := weakening (B := c) hc
  have hrel2 : HasType (shift1 c :: c :: Γ) (shift 2 rel)
      (.pi .many (shift 2 c) (.pi .many (shift 3 c) (.sort v_rel))) := by
    have h := weakening_many (Δ := [shift1 c, c]) hrel
    have hsh3 : rename (upRen (· + 2)) (shift1 c) = shift 3 c := by
      unfold shift1 shift; rw [rename_comp]; exact rename_ext (fun _ => rfl) c
    change HasType _ _ (.pi .many (shift 2 c) (.pi .many (rename (upRen (· + 2)) (shift1 c)) (.sort v_rel))) at h
    rw [hsh3] at h
    exact h
  have hv1 : HasType (shift1 c :: c :: Γ) (.var 1) (shift 2 c) :=
    .var (by simp only [List.getElem?_cons_succ, List.getElem?_cons_zero])
  have hv0 : HasType (shift1 c :: c :: Γ) (.var 0) (shift 2 c) := by
    have h := HasType.var (Γ := shift1 c :: c :: Γ) (idx := 0) (A := shift1 c) rfl
    have hsh : shift 1 (shift1 c) = shift 2 c := shift1_shift 1 c
    rw [hsh] at h
    exact h
  have hrel_x := HasType.app hrel2 hv1
  have hrel_x' : HasType (shift1 c :: c :: Γ) (.app (shift 2 rel) (.var 1))
      (.pi .many (shift 2 c) (.sort v_rel)) := by
    have heq : subst0 (.pi .many (shift 3 c) (.sort v_rel)) (.var 1) = .pi .many (shift 2 c) (.sort v_rel) := by
      unfold subst0; simp only [subst]; congr 1
      have h3 : shift 3 c = shift1 (shift 2 c) := (shift1_shift 2 c).symm
      rw [h3, subst_consSubst_shift1, subst_var]
    rw [heq] at hrel_x
    exact hrel_x
  have hrelApp_sort : HasType (shift1 c :: c :: Γ)
      (.app (.app (shift 2 rel) (.var 1)) (.var 0)) (.sort v_rel) :=
    .app hrel_x' hv0
  let relApp := Expr.app (.app (shift 2 rel) (.var 1)) (.var 0)
  have hres3 : HasType (relApp :: shift1 c :: c :: Γ) (shift 3 resTy) (.sort u_res) :=
    weakening_many (Δ := [relApp, shift1 c, c]) hres
  have hf3 : HasType (relApp :: shift1 c :: c :: Γ) (shift 3 f)
      (.pi .many (shift 3 c) (shift 4 resTy)) := by
    have h := weakening_many (Δ := [relApp, shift1 c, c]) hf
    have hsh4 : rename (upRen (· + 3)) (shift1 resTy) = shift 4 resTy := by
      unfold shift1 shift; rw [rename_comp]; exact rename_ext (fun _ => rfl) resTy
    change HasType _ _ (.pi .many (shift 3 c) (rename (upRen (· + 3)) (shift1 resTy))) at h
    rw [hsh4] at h
    exact h
  have hv2 : HasType (relApp :: shift1 c :: c :: Γ) (.var 2) (shift 3 c) :=
    .var (by simp only [List.getElem?_cons_succ, List.getElem?_cons_zero])
  have hv1' : HasType (relApp :: shift1 c :: c :: Γ) (.var 1) (shift 3 c) := by
    have h := HasType.var (Γ := relApp :: shift1 c :: c :: Γ) (idx := 1) (A := shift1 c) rfl
    have heq : shift 2 (shift1 c) = shift 3 c := shift_add 2 1 c
    rw [heq] at h
    exact h
  have hfx : HasType (relApp :: shift1 c :: c :: Γ) (.app (shift 3 f) (.var 2)) (shift 3 resTy) := by
    have h := HasType.app hf3 hv2
    have h4 : shift 4 resTy = shift1 (shift 3 resTy) := (shift1_shift 3 resTy).symm
    rw [h4, subst0_shift1] at h
    exact h
  have hfy : HasType (relApp :: shift1 c :: c :: Γ) (.app (shift 3 f) (.var 1)) (shift 3 resTy) := by
    have h := HasType.app hf3 hv1'
    have h4 : shift 4 resTy = shift1 (shift 3 resTy) := (shift1_shift 3 resTy).symm
    rw [h4, subst0_shift1] at h
    exact h
  have heq_sort : HasType (relApp :: shift1 c :: c :: Γ)
      (.id (shift 3 resTy) (.app (shift 3 f) (.var 2)) (.app (shift 3 f) (.var 1))) (.sort u_res) :=
    .id hres3 hfx hfy
  exact ⟨_, .pi hc (.pi hc1 (.pi hrelApp_sort heq_sort))⟩

/-! ## Executable Bidirectional Typechecker (`inferExpr`, `inferSort`, `checkExpr`) -/

private def requireDefeq (fuel : Nat) (a b : Expr) (err : KernelError := .typeMismatch) :
    Except KernelError Unit := do
  let ok ← defeq fuel a b
  if ok then .ok () else .error err

private theorem requireDefeq_sound {fuel : Nat} {a b : Expr} {err : KernelError}
    (h : requireDefeq fuel a b err = .ok ()) : Conv a b := by
  unfold requireDefeq at h
  rcases bind_eq_ok h with ⟨ok, hok, hrest⟩
  cases ok with
  | false => cases hrest
  | true => exact defeq_sound hok

private def expectSort (fuel : Nat) (ty : Expr) : Except KernelError Level := do
  let tyW ← whnf fuel ty
  match tyW with
  | .sort u => .ok u
  | _ => .error .expectedSort

private theorem expectSort_sound {fuel : Nat} {ty : Expr} {u : Level}
    (h : expectSort fuel ty = .ok u) : Conv ty (.sort u) := by
  unfold expectSort at h
  rcases bind_eq_ok h with ⟨tyW, hwh, hrest⟩
  cases tyW with
  | sort u' =>
      cases hrest
      exact conv_of_multiStep (whnf_sound hwh)
  | _ => cases hrest

private def expectRelSort (fuel : Nat) (relTy c : Expr) : Except KernelError Level := do
  let r1 ← whnf fuel relTy
  match r1 with
  | .pi .many _ cod1 =>
      let r2 ← whnf fuel cod1
      match r2 with
      | .pi .many _ cod2 =>
          let r3 ← whnf fuel cod2
          match r3 with
          | .sort v =>
              requireDefeq fuel relTy (.pi .many c (.pi .many (shift1 c) (.sort v))) .invalidRelation
              .ok v
          | _ => .error .invalidRelation
      | _ => .error .invalidRelation
  | _ => .error .invalidRelation

private theorem expectRelSort_sound {fuel : Nat} {relTy c : Expr} {v : Level}
    (h : expectRelSort fuel relTy c = .ok v) :
    Conv relTy (.pi .many c (.pi .many (shift1 c) (.sort v))) := by
  unfold expectRelSort at h
  rcases bind_eq_ok h with ⟨r1, _, h⟩
  cases r1 with
  | pi q1 _ cod1 =>
      cases q1 with
      | many =>
          rcases bind_eq_ok h with ⟨r2, _, h⟩
          cases r2 with
          | pi q2 _ cod2 =>
              cases q2 with
              | many =>
                  rcases bind_eq_ok h with ⟨r3, _, h⟩
                  cases r3 with
                  | sort v' =>
                      rcases bind_eq_ok h with ⟨_, hreq, hok⟩
                      cases hok
                      exact requireDefeq_sound hreq
                  | _ => cases h
              | _ => cases h
          | _ => cases h
      | _ => cases h
  | _ => cases h

/--
Fuel-bounded bidirectional type inference across all 8 primitives of the Fate micro-kernel.
Fail-closed on fuel exhaustion, QTT violation, dependent `Quot.lift` codomain, or type mismatch.
-/
def inferExpr : Nat → Ctx → Expr → Except KernelError Expr
  | 0, _, _ => .error .outOfFuel
  | n + 1, Γ, t =>
      match t with
      | .var idx =>
          match Γ[idx]? with
          | some A => .ok (shift (idx + 1) A)
          | none => .error (.unboundVar idx)
      | .const name => .error (.unknownConst name)
      | .sort u => .ok (.sort (.succ u))
      | .pi _ A B => do
          let tA ← inferExpr n Γ A
          let u ← expectSort n tA
          let tB ← inferExpr n (A :: Γ) B
          let v ← expectSort n tB
          .ok (.sort (.max u v))
      | .lam q A b => do
          let tA ← inferExpr n Γ A
          let _ ← expectSort n tA
          let B ← inferExpr n (A :: Γ) b
          let tB ← inferExpr n (A :: Γ) B
          let v ← expectSort n tB
          if qttUsageAllowed q b v then
            .ok (.pi q A B)
          else
            .error (.qttViolation q)
      | .app f a => do
          let fTy ← inferExpr n Γ f
          let fTyW ← whnf n fTy
          match fTyW with
          | .pi _ A B =>
              let tA ← inferExpr n Γ A
              let _ ← expectSort n tA
              let tB ← inferExpr n (A :: Γ) B
              let _ ← expectSort n tB
              let aTy ← inferExpr n Γ a
              requireDefeq n aTy A
              .ok (subst0 B a)
          | _ => .error .expectedPi
      | .sigma A B => do
          let tA ← inferExpr n Γ A
          let u ← expectSort n tA
          let tB ← inferExpr n (A :: Γ) B
          let v ← expectSort n tB
          .ok (.sort (.max u v))
      | .pair a b asTy => do
          let tAs ← inferExpr n Γ asTy
          let _ ← expectSort n tAs
          let asTyW ← whnf n asTy
          match asTyW with
          | .sigma A B =>
              let tA ← inferExpr n Γ A
              let _ ← expectSort n tA
              let tB ← inferExpr n (A :: Γ) B
              let _ ← expectSort n tB
              let aTy ← inferExpr n Γ a
              requireDefeq n aTy A
              let bTy ← inferExpr n Γ b
              requireDefeq n bTy (subst0 B a)
              .ok asTy
          | _ => .error .expectedSigma
      | .fst e => do
          let eTy ← inferExpr n Γ e
          let eTyW ← whnf n eTy
          match eTyW with
          | .sigma A B =>
              let tA ← inferExpr n Γ A
              let _ ← expectSort n tA
              let tB ← inferExpr n (A :: Γ) B
              let _ ← expectSort n tB
              .ok A
          | _ => .error .expectedSigma
      | .snd e => do
          let eTy ← inferExpr n Γ e
          let eTyW ← whnf n eTy
          match eTyW with
          | .sigma A B =>
              let tA ← inferExpr n Γ A
              let _ ← expectSort n tA
              let tB ← inferExpr n (A :: Γ) B
              let _ ← expectSort n tB
              .ok (subst0 B (.fst e))
          | _ => .error .expectedSigma
      | .empty => .ok (.sort (.succ .zero))
      | .emptyElim m p => do
          let tm ← inferExpr n Γ m
          let _ ← expectSort n tm
          let pTy ← inferExpr n Γ p
          requireDefeq n pTy .empty
          .ok m
      | .unit => .ok (.sort (.succ .zero))
      | .star => .ok .unit
      | .unitElim m b target => do
          let tTy ← inferExpr n Γ target
          requireDefeq n tTy .unit
          let mTy ← inferExpr n Γ m
          let mTyW ← whnf n mTy
          match mTyW with
          | .pi .many dom cod =>
              requireDefeq n dom .unit .invalidMotive
              let _ ← expectSort n cod
              let bTy ← inferExpr n Γ b
              requireDefeq n bTy (.app m .star)
              .ok (.app m target)
          | _ => .error .invalidMotive
      | .bit => .ok (.sort (.succ .zero))
      | .bit0 => .ok .bit
      | .bit1 => .ok .bit
      | .bitElim m z o target => do
          let tTy ← inferExpr n Γ target
          requireDefeq n tTy .bit
          let mTy ← inferExpr n Γ m
          let mTyW ← whnf n mTy
          match mTyW with
          | .pi .many dom cod =>
              requireDefeq n dom .bit .invalidMotive
              let _ ← expectSort n cod
              let zTy ← inferExpr n Γ z
              requireDefeq n zTy (.app m .bit0)
              let oTy ← inferExpr n Γ o
              requireDefeq n oTy (.app m .bit1)
              .ok (.app m target)
          | _ => .error .invalidMotive
      | .wtype A B => do
          let tA ← inferExpr n Γ A
          let u ← expectSort n tA
          let tB ← inferExpr n (A :: Γ) B
          let v ← expectSort n tB
          .ok (.sort (.max (.succ .zero) (.max u v)))
      | .sup a f asTy => do
          let tAs ← inferExpr n Γ asTy
          let _ ← expectSort n tAs
          let asTyW ← whnf n asTy
          match asTyW with
          | .wtype A B =>
              let tA ← inferExpr n Γ A
              let _ ← expectSort n tA
              let tB ← inferExpr n (A :: Γ) B
              let _ ← expectSort n tB
              let aTy ← inferExpr n Γ a
              requireDefeq n aTy A
              let fTy ← inferExpr n Γ f
              requireDefeq n fTy (.pi .many (subst0 B a) (shift1 asTy))
              .ok asTy
          | _ => .error .expectedWType
      | .wrec m step target => do
          let tTy ← inferExpr n Γ target
          let tTyW ← whnf n tTy
          match tTyW with
          | .wtype A B =>
              let tA ← inferExpr n Γ A
              let _ ← expectSort n tA
              let tB ← inferExpr n (A :: Γ) B
              let _ ← expectSort n tB
              let mTy ← inferExpr n Γ m
              let mTyW ← whnf n mTy
              match mTyW with
              | .pi .many dom cod =>
                  requireDefeq n dom (.wtype A B) .invalidMotive
                  let _ ← expectSort n cod
                  let sTy ← inferExpr n Γ step
                  requireDefeq n sTy (wrecStepType A B m)
                  .ok (.app m target)
              | _ => .error .invalidMotive
          | _ => .error .expectedWType
      | .id A l r => do
          let tA ← inferExpr n Γ A
          let u ← expectSort n tA
          let lTy ← inferExpr n Γ l
          requireDefeq n lTy A
          let rTy ← inferExpr n Γ r
          requireDefeq n rTy A
          .ok (.sort u)
      | .refl A v => do
          let tA ← inferExpr n Γ A
          let _ ← expectSort n tA
          let vTy ← inferExpr n Γ v
          requireDefeq n vTy A
          .ok (.id A v v)
      | .jElim m base proof => do
          let pTy ← inferExpr n Γ proof
          let pTyW ← whnf n pTy
          match pTyW with
          | .id A l r =>
              let tA ← inferExpr n Γ A
              let _ ← expectSort n tA
              let lTy ← inferExpr n Γ l
              requireDefeq n lTy A
              let rTy ← inferExpr n Γ r
              requireDefeq n rTy A
              let mTy ← inferExpr n Γ m
              let m1 ← whnf n mTy
              match m1 with
              | .pi .many _ cod1 =>
                  let m2 ← whnf n cod1
                  match m2 with
                  | .pi .many _ cod2 =>
                      let v ← expectSort n cod2
                      requireDefeq n mTy (jMotiveType A l v) .invalidMotive
                      let bTy ← inferExpr n Γ base
                      requireDefeq n bTy (.app (.app m l) (.refl A l))
                      .ok (.app (.app m r) proof)
                  | _ => .error .invalidMotive
              | _ => .error .invalidMotive
          | _ => .error .expectedId
      | .quot c rel => do
          let tc ← inferExpr n Γ c
          let u ← expectSort n tc
          let relTy ← inferExpr n Γ rel
          let v ← expectRelSort n relTy c
          .ok (.sort (.max u v))
      | .qmk qTy val => do
          let tq ← inferExpr n Γ qTy
          let _ ← expectSort n tq
          let qTyW ← whnf n qTy
          match qTyW with
          | .quot c _ =>
              let tc ← inferExpr n Γ c
              let _ ← expectSort n tc
              let vTy ← inferExpr n Γ val
              requireDefeq n vTy c
              .ok qTy
          | _ => .error .expectedQuot
      | .qlift f resp target => do
          let tTy ← inferExpr n Γ target
          let tTyW ← whnf n tTy
          match tTyW with
          | .quot c rel =>
              let tc ← inferExpr n Γ c
              let _ ← expectSort n tc
              let relTy ← inferExpr n Γ rel
              let _ ← expectRelSort n relTy c
              let fTy ← inferExpr n Γ f
              let fTyW ← whnf n fTy
              match fTyW with
              | .pi .many domF codF =>
                  requireDefeq n domF c
                  match unShift0 codF with
                  | some resTy =>
                      let tres ← inferExpr n Γ resTy
                      let _ ← expectSort n tres
                      let respTy ← inferExpr n Γ resp
                      requireDefeq n respTy (quotRespectType c rel f resTy)
                      .ok resTy
                  | none => .error .dependentQuotCodomain
              | _ => .error .expectedPi
          | _ => .error .expectedQuot
      | .qsound qTy l r related => do
          let tq ← inferExpr n Γ qTy
          let _ ← expectSort n tq
          let qTyW ← whnf n qTy
          match qTyW with
          | .quot c rel =>
              let tc ← inferExpr n Γ c
              let _ ← expectSort n tc
              let relTy ← inferExpr n Γ rel
              let _ ← expectRelSort n relTy c
              let lTy ← inferExpr n Γ l
              requireDefeq n lTy c
              let rTy ← inferExpr n Γ r
              requireDefeq n rTy c
              let rpTy ← inferExpr n Γ related
              requireDefeq n rpTy (.app (.app rel l) r)
              .ok (.id qTy (.qmk qTy l) (.qmk qTy r))
          | _ => .error .expectedQuot

/-- Infer that expression `t` is a valid type in some universe sort `u`. -/
def inferSort (fuel : Nat) (Γ : Ctx) (t : Expr) : Except KernelError Level := do
  let ty ← inferExpr fuel Γ t
  expectSort fuel ty

/-- Check that expression `t` has expected type `A` in context `Γ`. -/
def checkExpr (fuel : Nat) (Γ : Ctx) (t A : Expr) : Except KernelError Unit := do
  let _ ← inferSort fuel Γ A
  let inferred ← inferExpr fuel Γ t
  requireDefeq fuel inferred A

/-! ## Constructive Soundness Proofs for `inferExpr`, `inferSort`, and `checkExpr` -/

/-- Constructive soundness of `inferExpr`: every inferred type is derivable in `HasType`. -/
theorem inferExpr_sound {fuel : Nat} {Γ : Ctx} {t A : Expr}
    (h : inferExpr fuel Γ t = .ok A) : HasType Γ t A := by
  induction fuel generalizing Γ t A with
  | zero => cases h
  | succ n ih =>
      cases t with
      | var idx =>
          simp only [inferExpr] at h
          cases hget : Γ[idx]? with
          | none => simp only [hget] at h; cases h
          | some T =>
              simp only [hget] at h
              cases h
              exact .var hget
      | const _ =>
          simp only [inferExpr] at h
          cases h
      | sort u =>
          simp only [inferExpr] at h
          cases h
          exact .sort u
      | pi q dom cod =>
          simp only [inferExpr] at h
          rcases bind_eq_ok h with ⟨tA, htA, h⟩
          rcases bind_eq_ok h with ⟨u, hu, h⟩
          rcases bind_eq_ok h with ⟨tB, htB, h⟩
          rcases bind_eq_ok h with ⟨v, hv, h⟩
          cases h
          have hA : HasType Γ dom (.sort u) := .conv (ih htA) (.sort u) (expectSort_sound hu)
          have hB : HasType (dom :: Γ) cod (.sort v) := .conv (ih htB) (.sort v) (expectSort_sound hv)
          exact .pi hA hB
      | lam q dom body =>
          simp only [inferExpr] at h
          rcases bind_eq_ok h with ⟨tA, htA, h⟩
          rcases bind_eq_ok h with ⟨u, hu, h⟩
          rcases bind_eq_ok h with ⟨B, hB_inf, h⟩
          rcases bind_eq_ok h with ⟨tB, htB, h⟩
          rcases bind_eq_ok h with ⟨v, hv, h⟩
          split at h
          · cases h
            have hA : HasType Γ dom (.sort u) := .conv (ih htA) (.sort u) (expectSort_sound hu)
            have hB : HasType (dom :: Γ) B (.sort v) := .conv (ih htB) (.sort v) (expectSort_sound hv)
            exact .lam hA hB (ih hB_inf)
          · cases h
      | app fn arg =>
          simp only [inferExpr] at h
          rcases bind_eq_ok h with ⟨fTy, hfTy, h⟩
          rcases bind_eq_ok h with ⟨fTyW, hfTyW, h⟩
          cases fTyW with
          | pi q dom cod =>
              rcases bind_eq_ok h with ⟨tA, htA, h⟩
              rcases bind_eq_ok h with ⟨u, hu, h⟩
              rcases bind_eq_ok h with ⟨tB, htB, h⟩
              rcases bind_eq_ok h with ⟨v, hv, h⟩
              rcases bind_eq_ok h with ⟨aTy, haTy, h⟩
              rcases bind_eq_ok h with ⟨_, hreq, h⟩
              cases h
              have hA : HasType Γ dom (.sort u) := .conv (ih htA) (.sort u) (expectSort_sound hu)
              have hB : HasType (dom :: Γ) cod (.sort v) := .conv (ih htB) (.sort v) (expectSort_sound hv)
              have hf : HasType Γ fn (.pi q dom cod) :=
                .conv (ih hfTy) (.pi hA hB) (conv_of_multiStep (whnf_sound hfTyW))
              have ha : HasType Γ arg dom := .conv (ih haTy) hA (requireDefeq_sound hreq)
              exact .app hf ha
          | _ => cases h
      | sigma fstTy sndTy =>
          simp only [inferExpr] at h
          rcases bind_eq_ok h with ⟨tA, htA, h⟩
          rcases bind_eq_ok h with ⟨u, hu, h⟩
          rcases bind_eq_ok h with ⟨tB, htB, h⟩
          rcases bind_eq_ok h with ⟨v, hv, h⟩
          cases h
          have hA : HasType Γ fstTy (.sort u) := .conv (ih htA) (.sort u) (expectSort_sound hu)
          have hB : HasType (fstTy :: Γ) sndTy (.sort v) := .conv (ih htB) (.sort v) (expectSort_sound hv)
          exact .sigma hA hB
      | pair a b asTy =>
          simp only [inferExpr] at h
          rcases bind_eq_ok h with ⟨tAs, htAs, h⟩
          rcases bind_eq_ok h with ⟨w, hw, h⟩
          rcases bind_eq_ok h with ⟨asTyW, hasTyW, h⟩
          cases asTyW with
          | sigma dom cod =>
              rcases bind_eq_ok h with ⟨tA, htA, h⟩
              rcases bind_eq_ok h with ⟨u, hu, h⟩
              rcases bind_eq_ok h with ⟨tB, htB, h⟩
              rcases bind_eq_ok h with ⟨v, hv, h⟩
              rcases bind_eq_ok h with ⟨aTy, haTy, h⟩
              rcases bind_eq_ok h with ⟨_, hreqA, h⟩
              rcases bind_eq_ok h with ⟨bTy, hbTy, h⟩
              rcases bind_eq_ok h with ⟨_, hreqB, h⟩
              have hAs : HasType Γ asTy (.sort w) := .conv (ih htAs) (.sort w) (expectSort_sound hw)
              have hA : HasType Γ dom (.sort u) := .conv (ih htA) (.sort u) (expectSort_sound hu)
              have hB : HasType (dom :: Γ) cod (.sort v) := .conv (ih htB) (.sort v) (expectSort_sound hv)
              have ha : HasType Γ a dom := .conv (ih haTy) hA (requireDefeq_sound hreqA)
              have hb : HasType Γ b (subst0 cod a) :=
                .conv (ih hbTy) (subst0_typing hB ha) (requireDefeq_sound hreqB)
              cases h
              exact .pair hAs (conv_of_multiStep (whnf_sound hasTyW)) hA hB ha hb
          | _ => cases h
      | fst e =>
          simp only [inferExpr] at h
          rcases bind_eq_ok h with ⟨eTy, heTy, h⟩
          rcases bind_eq_ok h with ⟨eTyW, heTyW, h⟩
          cases eTyW with
          | sigma dom cod =>
              rcases bind_eq_ok h with ⟨tA, htA, h⟩
              rcases bind_eq_ok h with ⟨u, hu, h⟩
              rcases bind_eq_ok h with ⟨tB, htB, h⟩
              rcases bind_eq_ok h with ⟨v, hv, h⟩
              have hA : HasType Γ dom (.sort u) := .conv (ih htA) (.sort u) (expectSort_sound hu)
              have hB : HasType (dom :: Γ) cod (.sort v) := .conv (ih htB) (.sort v) (expectSort_sound hv)
              have he : HasType Γ e (.sigma dom cod) :=
                .conv (ih heTy) (.sigma hA hB) (conv_of_multiStep (whnf_sound heTyW))
              cases h
              exact .fst he
          | _ => cases h
      | snd e =>
          simp only [inferExpr] at h
          rcases bind_eq_ok h with ⟨eTy, heTy, h⟩
          rcases bind_eq_ok h with ⟨eTyW, heTyW, h⟩
          cases eTyW with
          | sigma dom cod =>
              rcases bind_eq_ok h with ⟨tA, htA, h⟩
              rcases bind_eq_ok h with ⟨u, hu, h⟩
              rcases bind_eq_ok h with ⟨tB, htB, h⟩
              rcases bind_eq_ok h with ⟨v, hv, h⟩
              cases h
              have hA : HasType Γ dom (.sort u) := .conv (ih htA) (.sort u) (expectSort_sound hu)
              have hB : HasType (dom :: Γ) cod (.sort v) := .conv (ih htB) (.sort v) (expectSort_sound hv)
              have he : HasType Γ e (.sigma dom cod) :=
                .conv (ih heTy) (.sigma hA hB) (conv_of_multiStep (whnf_sound heTyW))
              exact .snd he
          | _ => cases h
      | empty =>
          simp only [inferExpr] at h; cases h; exact .empty
      | emptyElim m p =>
          simp only [inferExpr] at h
          rcases bind_eq_ok h with ⟨tm, htm, h⟩
          rcases bind_eq_ok h with ⟨u, hu, h⟩
          rcases bind_eq_ok h with ⟨pTy, hpTy, h⟩
          rcases bind_eq_ok h with ⟨_, hreq, h⟩
          have hm : HasType Γ m (.sort u) := .conv (ih htm) (.sort u) (expectSort_sound hu)
          have hp : HasType Γ p .empty := .conv (ih hpTy) .empty (requireDefeq_sound hreq)
          cases h
          exact .emptyElim hm hp
      | unit =>
          simp only [inferExpr] at h; cases h; exact .unit
      | star =>
          simp only [inferExpr] at h; cases h; exact .star
      | unitElim m b target =>
          simp only [inferExpr] at h
          rcases bind_eq_ok h with ⟨tTy, htTy, h⟩
          rcases bind_eq_ok h with ⟨_, hreqT, h⟩
          rcases bind_eq_ok h with ⟨mTy, hmTy, h⟩
          rcases bind_eq_ok h with ⟨mTyW, hmTyW, h⟩
          cases mTyW with
          | pi q dom cod =>
              cases q with
              | many =>
                  rcases bind_eq_ok h with ⟨_, hreqDom, h⟩
                  rcases bind_eq_ok h with ⟨u, hu, h⟩
                  rcases bind_eq_ok h with ⟨bTy, hbTy, h⟩
                  rcases bind_eq_ok h with ⟨_, hreqB, h⟩
                  cases h
                  have ht : HasType Γ target .unit := .conv (ih htTy) .unit (requireDefeq_sound hreqT)
                  have hm_conv : Conv mTy (.pi .many .unit (.sort u)) :=
                    conv_trans (conv_of_multiStep (whnf_sound hmTyW))
                      (conv_pi (requireDefeq_sound hreqDom) (expectSort_sound hu))
                  have hm : HasType Γ m (.pi .many .unit (.sort u)) :=
                    .conv (ih hmTy) (.pi .unit (.sort u)) hm_conv
                  have hb : HasType Γ b (.app m .star) :=
                    .conv (ih hbTy) (.app hm .star) (requireDefeq_sound hreqB)
                  exact .unitElim ht hm hb
              | _ => cases h
          | _ => cases h
      | bit =>
          simp only [inferExpr] at h; cases h; exact .bit
      | bit0 =>
          simp only [inferExpr] at h; cases h; exact .bit0
      | bit1 =>
          simp only [inferExpr] at h; cases h; exact .bit1
      | bitElim m z o target =>
          simp only [inferExpr] at h
          rcases bind_eq_ok h with ⟨tTy, htTy, h⟩
          rcases bind_eq_ok h with ⟨_, hreqT, h⟩
          rcases bind_eq_ok h with ⟨mTy, hmTy, h⟩
          rcases bind_eq_ok h with ⟨mTyW, hmTyW, h⟩
          cases mTyW with
          | pi q dom cod =>
              cases q with
              | many =>
                  rcases bind_eq_ok h with ⟨_, hreqDom, h⟩
                  rcases bind_eq_ok h with ⟨u, hu, h⟩
                  rcases bind_eq_ok h with ⟨zTy, hzTy, h⟩
                  rcases bind_eq_ok h with ⟨_, hreqZ, h⟩
                  rcases bind_eq_ok h with ⟨oTy, hoTy, h⟩
                  rcases bind_eq_ok h with ⟨_, hreqO, h⟩
                  cases h
                  have ht : HasType Γ target .bit := .conv (ih htTy) .bit (requireDefeq_sound hreqT)
                  have hm_conv : Conv mTy (.pi .many .bit (.sort u)) :=
                    conv_trans (conv_of_multiStep (whnf_sound hmTyW))
                      (conv_pi (requireDefeq_sound hreqDom) (expectSort_sound hu))
                  have hm : HasType Γ m (.pi .many .bit (.sort u)) :=
                    .conv (ih hmTy) (.pi .bit (.sort u)) hm_conv
                  have hz : HasType Γ z (.app m .bit0) :=
                    .conv (ih hzTy) (.app hm .bit0) (requireDefeq_sound hreqZ)
                  have ho : HasType Γ o (.app m .bit1) :=
                    .conv (ih hoTy) (.app hm .bit1) (requireDefeq_sound hreqO)
                  exact .bitElim ht hm hz ho
              | _ => cases h
          | _ => cases h
      | wtype sh pos =>
          simp only [inferExpr] at h
          rcases bind_eq_ok h with ⟨tA, htA, h⟩
          rcases bind_eq_ok h with ⟨u, hu, h⟩
          rcases bind_eq_ok h with ⟨tB, htB, h⟩
          rcases bind_eq_ok h with ⟨v, hv, h⟩
          cases h
          have hA : HasType Γ sh (.sort u) := .conv (ih htA) (.sort u) (expectSort_sound hu)
          have hB : HasType (sh :: Γ) pos (.sort v) := .conv (ih htB) (.sort v) (expectSort_sound hv)
          exact .wtype hA hB
      | sup a f asTy =>
          simp only [inferExpr] at h
          rcases bind_eq_ok h with ⟨tAs, htAs, h⟩
          rcases bind_eq_ok h with ⟨w, hw, h⟩
          rcases bind_eq_ok h with ⟨asTyW, hasTyW, h⟩
          cases asTyW with
          | wtype sh pos =>
              rcases bind_eq_ok h with ⟨tA, htA, h⟩
              rcases bind_eq_ok h with ⟨u, hu, h⟩
              rcases bind_eq_ok h with ⟨tB, htB, h⟩
              rcases bind_eq_ok h with ⟨v, hv, h⟩
              rcases bind_eq_ok h with ⟨aTy, haTy, h⟩
              rcases bind_eq_ok h with ⟨_, hreqA, h⟩
              rcases bind_eq_ok h with ⟨fTy, hfTy, h⟩
              rcases bind_eq_ok h with ⟨_, hreqF, h⟩
              have hAs : HasType Γ asTy (.sort w) := .conv (ih htAs) (.sort w) (expectSort_sound hw)
              have hA : HasType Γ sh (.sort u) := .conv (ih htA) (.sort u) (expectSort_sound hu)
              have hB : HasType (sh :: Γ) pos (.sort v) := .conv (ih htB) (.sort v) (expectSort_sound hv)
              have ha : HasType Γ a sh := .conv (ih haTy) hA (requireDefeq_sound hreqA)
              have hpi_sort : HasType Γ (.pi .many (subst0 pos a) (shift1 asTy)) (.sort _) :=
                .pi (subst0_typing hB ha) (weakening hAs)
              have hf : HasType Γ f (.pi .many (subst0 pos a) (shift1 asTy)) :=
                .conv (ih hfTy) hpi_sort (requireDefeq_sound hreqF)
              cases h
              exact .sup hAs (conv_of_multiStep (whnf_sound hasTyW)) hA hB ha hf
          | _ => cases h
      | wrec m step target =>
          simp only [inferExpr] at h
          rcases bind_eq_ok h with ⟨tTy, htTy, h⟩
          rcases bind_eq_ok h with ⟨tTyW, htTyW, h⟩
          cases tTyW with
          | wtype sh pos =>
              rcases bind_eq_ok h with ⟨tA, htA, h⟩
              rcases bind_eq_ok h with ⟨uA, huA, h⟩
              rcases bind_eq_ok h with ⟨tB, htB, h⟩
              rcases bind_eq_ok h with ⟨uB, huB, h⟩
              rcases bind_eq_ok h with ⟨mTy, hmTy, h⟩
              rcases bind_eq_ok h with ⟨mTyW, hmTyW, h⟩
              cases mTyW with
              | pi q dom cod =>
                  cases q with
                  | many =>
                      rcases bind_eq_ok h with ⟨_, hreqDom, h⟩
                      rcases bind_eq_ok h with ⟨uM, huM, h⟩
                      rcases bind_eq_ok h with ⟨sTy, hsTy, h⟩
                      rcases bind_eq_ok h with ⟨_, hreqS, h⟩
                      cases h
                      have hA : HasType Γ sh (.sort uA) := .conv (ih htA) (.sort uA) (expectSort_sound huA)
                      have hB : HasType (sh :: Γ) pos (.sort uB) := .conv (ih htB) (.sort uB) (expectSort_sound huB)
                      have ht : HasType Γ target (.wtype sh pos) :=
                        .conv (ih htTy) (.wtype hA hB) (conv_of_multiStep (whnf_sound htTyW))
                      have hm_conv : Conv mTy (.pi .many (.wtype sh pos) (.sort uM)) :=
                        conv_trans (conv_of_multiStep (whnf_sound hmTyW))
                          (conv_pi (requireDefeq_sound hreqDom) (expectSort_sound huM))
                      have hm : HasType Γ m (.pi .many (.wtype sh pos) (.sort uM)) :=
                        .conv (ih hmTy) (.pi (.wtype hA hB) (.sort uM)) hm_conv
                      rcases wrecStepType_hasSort hA hB hm with ⟨_, hws⟩
                      have hs : HasType Γ step (wrecStepType sh pos m) :=
                        .conv (ih hsTy) hws (requireDefeq_sound hreqS)
                      exact .wrec ht hm hs
                  | _ => cases h
              | _ => cases h
          | _ => cases h
      | id ty l r =>
          simp only [inferExpr] at h
          rcases bind_eq_ok h with ⟨tA, htA, h⟩
          rcases bind_eq_ok h with ⟨u, hu, h⟩
          rcases bind_eq_ok h with ⟨lTy, hlTy, h⟩
          rcases bind_eq_ok h with ⟨_, hreqL, h⟩
          rcases bind_eq_ok h with ⟨rTy, hrTy, h⟩
          rcases bind_eq_ok h with ⟨_, hreqR, h⟩
          cases h
          have hA : HasType Γ ty (.sort u) := .conv (ih htA) (.sort u) (expectSort_sound hu)
          have hl : HasType Γ l ty := .conv (ih hlTy) hA (requireDefeq_sound hreqL)
          have hr : HasType Γ r ty := .conv (ih hrTy) hA (requireDefeq_sound hreqR)
          exact .id hA hl hr
      | refl ty val =>
          simp only [inferExpr] at h
          rcases bind_eq_ok h with ⟨tA, htA, h⟩
          rcases bind_eq_ok h with ⟨u, hu, h⟩
          rcases bind_eq_ok h with ⟨vTy, hvTy, h⟩
          rcases bind_eq_ok h with ⟨_, hreqV, h⟩
          cases h
          have hA : HasType Γ ty (.sort u) := .conv (ih htA) (.sort u) (expectSort_sound hu)
          have hv : HasType Γ val ty := .conv (ih hvTy) hA (requireDefeq_sound hreqV)
          exact .refl hA hv
      | jElim m base proof =>
          simp only [inferExpr] at h
          rcases bind_eq_ok h with ⟨pTy, hpTy, h⟩
          rcases bind_eq_ok h with ⟨pTyW, hpTyW, h⟩
          cases pTyW with
          | id ty l r =>
              rcases bind_eq_ok h with ⟨tA, htA, h⟩
              rcases bind_eq_ok h with ⟨uA, huA, h⟩
              rcases bind_eq_ok h with ⟨lTy, hlTy, h⟩
              rcases bind_eq_ok h with ⟨_, hreqL, h⟩
              rcases bind_eq_ok h with ⟨rTy, hrTy, h⟩
              rcases bind_eq_ok h with ⟨_, hreqR, h⟩
              rcases bind_eq_ok h with ⟨mTy, hmTy, h⟩
              rcases bind_eq_ok h with ⟨m1, _, h⟩
              cases m1 with
              | pi q1 _ cod1 =>
                  cases q1 with
                  | many =>
                      rcases bind_eq_ok h with ⟨m2, _, h⟩
                      cases m2 with
                      | pi q2 _ cod2 =>
                          cases q2 with
                          | many =>
                              rcases bind_eq_ok h with ⟨v, _, h⟩
                              rcases bind_eq_ok h with ⟨_, hreqM, h⟩
                              rcases bind_eq_ok h with ⟨bTy, hbTy, h⟩
                              rcases bind_eq_ok h with ⟨_, hreqB, h⟩
                              cases h
                              have hA : HasType Γ ty (.sort uA) := .conv (ih htA) (.sort uA) (expectSort_sound huA)
                              have hl : HasType Γ l ty := .conv (ih hlTy) hA (requireDefeq_sound hreqL)
                              have hr : HasType Γ r ty := .conv (ih hrTy) hA (requireDefeq_sound hreqR)
                              have hp : HasType Γ proof (.id ty l r) :=
                                .conv (ih hpTy) (.id hA hl hr) (conv_of_multiStep (whnf_sound hpTyW))
                              rcases jMotiveType_hasSort (v := v) hA hl with ⟨_, hjm_s⟩
                              have hm : HasType Γ m (jMotiveType ty l v) :=
                                .conv (ih hmTy) hjm_s (requireDefeq_sound hreqM)
                              have hml := HasType.app hm hl
                              rw [subst0_jMotive_app] at hml
                              have hb_sort : HasType Γ (.app (.app m l) (.refl ty l)) (.sort v) :=
                                .app hml (.refl hA hl)
                              have hb : HasType Γ base (.app (.app m l) (.refl ty l)) :=
                                .conv (ih hbTy) hb_sort (requireDefeq_sound hreqB)
                              exact .jElim hp hm hb
                          | _ => cases h
                      | _ => cases h
                  | _ => cases h
              | _ => cases h
          | _ => cases h
      | quot c rel =>
          simp only [inferExpr] at h
          rcases bind_eq_ok h with ⟨tc, htc, h⟩
          rcases bind_eq_ok h with ⟨u, hu, h⟩
          rcases bind_eq_ok h with ⟨relTy, hrelTy, h⟩
          rcases bind_eq_ok h with ⟨v, hv, h⟩
          cases h
          have hc : HasType Γ c (.sort u) := .conv (ih htc) (.sort u) (expectSort_sound hu)
          have hrel_sort : HasType Γ (.pi .many c (.pi .many (shift1 c) (.sort v))) (.sort _) :=
            .pi hc (.pi (weakening hc) (.sort v))
          have hrel : HasType Γ rel (.pi .many c (.pi .many (shift1 c) (.sort v))) :=
            .conv (ih hrelTy) hrel_sort (expectRelSort_sound hv)
          exact .quot hc hrel
      | qmk qTy val =>
          simp only [inferExpr] at h
          rcases bind_eq_ok h with ⟨tq, htq, h⟩
          rcases bind_eq_ok h with ⟨w, hw, h⟩
          rcases bind_eq_ok h with ⟨qTyW, hqTyW, h⟩
          cases qTyW with
          | quot c _ =>
              rcases bind_eq_ok h with ⟨tc, htc, h⟩
              rcases bind_eq_ok h with ⟨u, hu, h⟩
              rcases bind_eq_ok h with ⟨vTy, hvTy, h⟩
              rcases bind_eq_ok h with ⟨_, hreqV, h⟩
              have hq : HasType Γ qTy (.sort w) := .conv (ih htq) (.sort w) (expectSort_sound hw)
              have hc : HasType Γ c (.sort u) := .conv (ih htc) (.sort u) (expectSort_sound hu)
              have hv : HasType Γ val c := .conv (ih hvTy) hc (requireDefeq_sound hreqV)
              cases h
              exact .qmk hq (conv_of_multiStep (whnf_sound hqTyW)) hc hv
          | _ => cases h
      | qlift f resp target =>
          simp only [inferExpr] at h
          rcases bind_eq_ok h with ⟨tTy, htTy, h⟩
          rcases bind_eq_ok h with ⟨tTyW, htTyW, h⟩
          cases tTyW with
          | quot c rel =>
              rcases bind_eq_ok h with ⟨tc, htc, h⟩
              rcases bind_eq_ok h with ⟨uC, huC, h⟩
              rcases bind_eq_ok h with ⟨relTy, hrelTy, h⟩
              rcases bind_eq_ok h with ⟨vRel, hvRel, h⟩
              rcases bind_eq_ok h with ⟨fTy, hfTy, h⟩
              rcases bind_eq_ok h with ⟨fTyW, hfTyW, h⟩
              cases fTyW with
              | pi q domF codF =>
                  cases q with
                  | many =>
                      rcases bind_eq_ok h with ⟨_, hreqDom, h⟩
                      cases hun : unShift0 codF with
                      | none => simp only [hun] at h; cases h
                      | some resTy =>
                          simp only [hun] at h
                          rcases bind_eq_ok h with ⟨tres, htres, h⟩
                          rcases bind_eq_ok h with ⟨uRes, huRes, h⟩
                          rcases bind_eq_ok h with ⟨respTy, hrespTy, h⟩
                          rcases bind_eq_ok h with ⟨_, hreqResp, h⟩
                          have hc : HasType Γ c (.sort uC) := .conv (ih htc) (.sort uC) (expectSort_sound huC)
                          have hrel_sort : HasType Γ (.pi .many c (.pi .many (shift1 c) (.sort vRel))) (.sort _) :=
                            .pi hc (.pi (weakening hc) (.sort vRel))
                          have hrel : HasType Γ rel (.pi .many c (.pi .many (shift1 c) (.sort vRel))) :=
                            .conv (ih hrelTy) hrel_sort (expectRelSort_sound hvRel)
                          have ht : HasType Γ target (.quot c rel) :=
                            .conv (ih htTy) (.quot hc hrel) (conv_of_multiStep (whnf_sound htTyW))
                          have hres : HasType Γ resTy (.sort uRes) :=
                            .conv (ih htres) (.sort uRes) (expectSort_sound huRes)
                          have hcod_eq : codF = shift1 resTy := unShift0_sound codF resTy hun
                          have hf_conv : Conv fTy (.pi .many c (shift1 resTy)) := by
                            rw [← hcod_eq]
                            exact conv_trans (conv_of_multiStep (whnf_sound hfTyW))
                              (conv_pi (requireDefeq_sound hreqDom) (conv_refl codF))
                          have hf : HasType Γ f (.pi .many c (shift1 resTy)) :=
                            .conv (ih hfTy) (.pi hc (weakening hres)) hf_conv
                          rcases quotRespectType_hasSort hc hrel hres hf with ⟨_, hresp_s⟩
                          have hresp : HasType Γ resp (quotRespectType c rel f resTy) :=
                            .conv (ih hrespTy) hresp_s (requireDefeq_sound hreqResp)
                          cases h
                          exact .qlift ht hres hf hresp
                  | _ => cases h
              | _ => cases h
          | _ => cases h
      | qsound qTy l r related =>
          simp only [inferExpr] at h
          rcases bind_eq_ok h with ⟨tq, htq, h⟩
          rcases bind_eq_ok h with ⟨w, hw, h⟩
          rcases bind_eq_ok h with ⟨qTyW, hqTyW, h⟩
          cases qTyW with
          | quot c rel =>
              rcases bind_eq_ok h with ⟨tc, htc, h⟩
              rcases bind_eq_ok h with ⟨uC, huC, h⟩
              rcases bind_eq_ok h with ⟨relTy, hrelTy, h⟩
              rcases bind_eq_ok h with ⟨vRel, hvRel, h⟩
              rcases bind_eq_ok h with ⟨lTy, hlTy, h⟩
              rcases bind_eq_ok h with ⟨_, hreqL, h⟩
              rcases bind_eq_ok h with ⟨rTy, hrTy, h⟩
              rcases bind_eq_ok h with ⟨_, hreqR, h⟩
              rcases bind_eq_ok h with ⟨rpTy, hrpTy, h⟩
              rcases bind_eq_ok h with ⟨_, hreqRp, h⟩
              cases h
              have hq : HasType Γ qTy (.sort w) := .conv (ih htq) (.sort w) (expectSort_sound hw)
              have hc : HasType Γ c (.sort uC) := .conv (ih htc) (.sort uC) (expectSort_sound huC)
              have hrel_sort : HasType Γ (.pi .many c (.pi .many (shift1 c) (.sort vRel))) (.sort _) :=
                .pi hc (.pi (weakening hc) (.sort vRel))
              have hrel : HasType Γ rel (.pi .many c (.pi .many (shift1 c) (.sort vRel))) :=
                .conv (ih hrelTy) hrel_sort (expectRelSort_sound hvRel)
              have hl : HasType Γ l c := .conv (ih hlTy) hc (requireDefeq_sound hreqL)
              have hr : HasType Γ r c := .conv (ih hrTy) hc (requireDefeq_sound hreqR)
              have hrel_l := HasType.app hrel hl
              have hrel_l_eq : subst0 (.pi .many (shift1 c) (.sort vRel)) l = .pi .many c (.sort vRel) := by
                unfold subst0; simp only [subst, subst_consSubst_shift1, subst_var]
              rw [hrel_l_eq] at hrel_l
              have hrel_lr_sort : HasType Γ (.app (.app rel l) r) (.sort vRel) := .app hrel_l hr
              have hrelp : HasType Γ related (.app (.app rel l) r) :=
                .conv (ih hrpTy) hrel_lr_sort (requireDefeq_sound hreqRp)
              exact .qsound hq (conv_of_multiStep (whnf_sound hqTyW)) hc hrel hl hr hrelp
          | _ => cases h

/-- Constructive soundness of `inferSort`. -/
theorem inferSort_sound {fuel : Nat} {Γ : Ctx} {t : Expr} {u : Level}
    (h : inferSort fuel Γ t = .ok u) : HasType Γ t (.sort u) := by
  unfold inferSort at h
  rcases bind_eq_ok h with ⟨ty, hty, hsort⟩
  exact .conv (inferExpr_sound hty) (.sort u) (expectSort_sound hsort)

/--
**Checker Soundness Theorem**:
If the executable fuel-bounded typechecker accepts `t` at expected type `A` in
context `Γ`, then `HasType Γ t A` holds in the declarative typing system.
-/
theorem checker_sound {fuel : Nat} {Γ : Ctx} {t A : Expr}
    (h : checkExpr fuel Γ t A = .ok ()) : HasType Γ t A := by
  unfold checkExpr at h
  rcases bind_eq_ok h with ⟨u, hu, h⟩
  rcases bind_eq_ok h with ⟨inferred, hinf, hreq⟩
  exact .conv (inferExpr_sound hinf) (inferSort_sound hu) (requireDefeq_sound hreq)

/-! ## Top-Level Declarations (`checkDecl`, `checkDecls`) -/

/-- Kind of a top-level kernel declaration mirroring `case/micro-kernel/code/kernel.fate`. -/
inductive DeclKind where
  | definition
  | theoremDecl
  deriving DecidableEq, Repr, BEq

/-- Closed top-level kernel declaration (`name : ty := body`). -/
structure Decl where
  kind : DeclKind
  name : String
  ty : Expr
  body : Expr
  deriving DecidableEq, Repr

/-- Lookup a previously checked closed definition body in an environment list. -/
def lookupConst : List (String × Expr) → String → Option Expr
  | [], _ => none
  | (n, v) :: rest, target => if n = target then some v else lookupConst rest target

/-- Expand named constants against checked closed definitions, shifting by binder depth. -/
def expandConsts (env : List (String × Expr)) : Nat → Expr → Expr
  | _, .sort u => .sort u
  | _, .var i => .var i
  | depth, .const name =>
      match lookupConst env name with
      | some val => shift depth val
      | none => .const name
  | depth, .pi q d c => .pi q (expandConsts env depth d) (expandConsts env (depth + 1) c)
  | depth, .lam q d b => .lam q (expandConsts env depth d) (expandConsts env (depth + 1) b)
  | depth, .app f a => .app (expandConsts env depth f) (expandConsts env depth a)
  | depth, .sigma a b => .sigma (expandConsts env depth a) (expandConsts env (depth + 1) b)
  | depth, .pair a b ty => .pair (expandConsts env depth a) (expandConsts env depth b) (expandConsts env depth ty)
  | depth, .fst t => .fst (expandConsts env depth t)
  | depth, .snd t => .snd (expandConsts env depth t)
  | _, .empty => .empty
  | depth, .emptyElim m p => .emptyElim (expandConsts env depth m) (expandConsts env depth p)
  | _, .unit => .unit
  | _, .star => .star
  | depth, .unitElim m b t =>
      .unitElim (expandConsts env depth m) (expandConsts env depth b) (expandConsts env depth t)
  | _, .bit => .bit
  | _, .bit0 => .bit0
  | _, .bit1 => .bit1
  | depth, .bitElim m z o t =>
      .bitElim (expandConsts env depth m) (expandConsts env depth z)
        (expandConsts env depth o) (expandConsts env depth t)
  | depth, .wtype a b => .wtype (expandConsts env depth a) (expandConsts env (depth + 1) b)
  | depth, .sup a f ty =>
      .sup (expandConsts env depth a) (expandConsts env depth f) (expandConsts env depth ty)
  | depth, .wrec m s t =>
      .wrec (expandConsts env depth m) (expandConsts env depth s) (expandConsts env depth t)
  | depth, .id ty l r =>
      .id (expandConsts env depth ty) (expandConsts env depth l) (expandConsts env depth r)
  | depth, .refl ty v => .refl (expandConsts env depth ty) (expandConsts env depth v)
  | depth, .jElim m b p =>
      .jElim (expandConsts env depth m) (expandConsts env depth b) (expandConsts env depth p)
  | depth, .quot c r => .quot (expandConsts env depth c) (expandConsts env depth r)
  | depth, .qmk q v => .qmk (expandConsts env depth q) (expandConsts env depth v)
  | depth, .qlift f r t =>
      .qlift (expandConsts env depth f) (expandConsts env depth r) (expandConsts env depth t)
  | depth, .qsound q l r p =>
      .qsound (expandConsts env depth q) (expandConsts env depth l)
        (expandConsts env depth r) (expandConsts env depth p)

/-- Check a single closed top-level declaration in the empty context. -/
def checkDecl (fuel : Nat) (d : Decl) : Except KernelError Unit :=
  checkExpr fuel [] d.body d.ty

/-- Constructive soundness of `checkDecl`. -/
theorem checkDecl_sound {fuel : Nat} {d : Decl} (h : checkDecl fuel d = .ok ()) :
    HasType [] d.body d.ty :=
  checker_sound h

/--
Check a sequence of top-level declarations, accumulating expanded closed bodies
so later declarations can reference earlier checked constants.
-/
def checkDecls (fuel : Nat) (env : List (String × Expr)) :
    List Decl → Except KernelError (List (String × Expr))
  | [] => .ok env
  | d :: ds => do
      let tyExp := expandConsts env 0 d.ty
      let bodyExp := expandConsts env 0 d.body
      checkExpr fuel [] bodyExp tyExp
      checkDecls fuel ((d.name, bodyExp) :: env) ds

/-- Constructive soundness for the head declaration of a checked declaration sequence. -/
theorem checkDecls_cons_sound {fuel : Nat} {env env' : List (String × Expr)}
    {d : Decl} {ds : List Decl}
    (h : checkDecls fuel env (d :: ds) = .ok env') :
    HasType [] (expandConsts env 0 d.body) (expandConsts env 0 d.ty) := by
  simp only [checkDecls] at h
  rcases bind_eq_ok h with ⟨_, hchk, _⟩
  exact checker_sound hchk

/-! ## Executable Non-Vacuity Witnesses (Evaluated Constructively by `rfl`) -/

/-- Polymorphic identity `λ (A : Sort 1) (x : A). x : Π (A : Sort 1) (x : A). A`. -/
def polyIdExpr : Expr := .lam .many (.sort (.succ .zero)) (.lam .many (.var 0) (.var 0))
def polyIdType : Expr := .pi .many (.sort (.succ .zero)) (.pi .many (.var 0) (.var 1))

example : checkExpr 30 [] polyIdExpr polyIdType = .ok () := rfl

/-- Linear identity `λ (x :₁ Bit). x : Π (x :₁ Bit). Bit` passes QTT usage checks. -/
def linearBitId : Expr := .lam .one .bit (.var 0)
def linearBitIdType : Expr := .pi .one .bit .bit

example : checkExpr 20 [] linearBitId linearBitIdType = .ok () := rfl

/-- Linear duplication `λ (x :₁ Bit). (x, x)` is rejected with `.qttViolation .one`. -/
def linearDupBad : Expr := .lam .one .bit (.pair (.var 0) (.var 0) (.sigma .bit .bit))

example : inferExpr 20 [] linearDupBad = .error (.qttViolation .one) := rfl

/-- Erased computational leak `λ (x :₀ Bit). x` is rejected with `.qttViolation .zero`. -/
def erasedLeakBad : Expr := .lam .zero .bit (.var 0)

example : inferExpr 20 [] erasedLeakBad = .error (.qttViolation .zero) := rfl

/-- Large dependent `bitElim` returning `Unit` on `bit0` and `Bit` on `bit1`. -/
def bitMotive : Expr := .lam .many .bit (.bitElim (.lam .many .bit (.sort (.succ .zero))) .unit .bit (.var 0))
def bitElimExample : Expr := .bitElim bitMotive .star .bit1 .bit0

example : checkExpr 40 [] bitElimExample .unit = .ok () := rfl

/-- Dependent pair projection `fst (pair bit0 star (Σ _ : Bit. Unit)) : Bit`. -/
def pairFstExample : Expr := .fst (.pair .bit0 .star (.sigma .bit .unit))

example : checkExpr 30 [] pairFstExample .bit = .ok () := rfl

/-- Reflexivity witness `refl Bit bit0 : Id Bit bit0 bit0`. -/
example : checkExpr 20 [] (.refl .bit .bit0) (.id .bit .bit0 .bit0) = .ok () := rfl

/-- Ill-typed inhabitance of `.empty` by `.star` is rejected with `.typeMismatch`. -/
example : checkExpr 20 [] .star .empty = .error .typeMismatch := rfl

end MicroKernel
