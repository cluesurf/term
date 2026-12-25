import MicroKernel.Typing

/-!
# Weakening, Parallel Substitution, Context Conversion, Validity, and Type Preservation

Scope:
- Proves the renaming lemma (`typing_rename`), weakening (`weakening`,
  `weakening_many`), parallel substitution (`substitution`, `subst0_typing`),
  context conversion (`ctx_conv`, `ctx_conv_head`), and typing validity
  (`validity`).
- Proves one-step and multi-step syntactic type preservation (`preservation_step`,
  `preservation`, `preservation_closed`) for every reduction rule of the
  8-primitive micro-kernel (`sortNorm`, `beta`, `fstPair`, `sndPair`, `unitBeta`,
  `bit0Beta`, `bit1Beta`, `wrecBeta`, `jBeta`, `qliftBeta`, and all congruences).

Does not prove:
- Strong normalization or logical consistency (see `MicroKernel.Model`).
- Progress for open terms or stuck `jElim` over `qsound` (standard for kernels
  with built-in `Quot.sound`).
-/

namespace MicroKernel

/-! ## Renaming and Weakening -/

/-- A variable renaming `ξ` maps every binding in `Γ` to a matching binding in `Δ`. -/
def RenTyping (Δ : Ctx) (ξ : Nat → Nat) (Γ : Ctx) : Prop :=
  ∀ idx A, Γ[idx]? = some A →
    ∃ B, Δ[ξ idx]? = some B ∧ shift (ξ idx + 1) B = rename ξ (shift (idx + 1) A)

private theorem renTyping_up {Δ Γ : Ctx} {ξ : Nat → Nat} {T : Expr}
    (hξ : RenTyping Δ ξ Γ) :
    RenTyping (rename ξ T :: Δ) (upRen ξ) (T :: Γ) := by
  intro idx A hget
  cases idx with
  | zero =>
      simp only [List.getElem?_cons_zero] at hget
      cases hget
      refine ⟨rename ξ T, by simp only [upRen, List.getElem?_cons_zero], ?_⟩
      exact (rename_shift1_upRen ξ T).symm
  | succ k =>
      simp only [List.getElem?_cons_succ] at hget
      rcases hξ k A hget with ⟨B, hB, heq⟩
      refine ⟨B, by simp only [upRen, List.getElem?_cons_succ]; exact hB, ?_⟩
      simp only [upRen]
      rw [← shift1_shift (ξ k + 1) B, heq, ← shift1_shift (k + 1) A, rename_shift1_upRen]

theorem typing_rename {Γ Δ : Ctx} {ξ : Nat → Nat} {t A : Expr}
    (ht : HasType Γ t A) (hξ : RenTyping Δ ξ Γ) :
    HasType Δ (rename ξ t) (rename ξ A) := by
  induction ht generalizing Δ ξ with
  | var hget =>
      rcases hξ _ _ hget with ⟨B, hB, heq⟩
      rw [← heq]
      exact .var hB
  | sort u => exact .sort u
  | pi _ _ ihA ihB =>
      exact .pi (ihA hξ) (ihB (renTyping_up hξ))
  | lam _ _ _ ihA ihB ihb =>
      exact .lam (ihA hξ) (ihB (renTyping_up hξ)) (ihb (renTyping_up hξ))
  | app _ _ ihf iha =>
      simp only [rename, rename_subst0]
      exact .app (ihf hξ) (iha hξ)
  | sigma _ _ ihA ihB =>
      exact .sigma (ihA hξ) (ihB (renTyping_up hξ))
  | pair _ hc _ _ _ _ ihty ihA ihB iha ihb =>
      have ihb' := ihb hξ
      rw [rename_subst0] at ihb'
      exact .pair (ihty hξ) (conv_rename ξ hc) (ihA hξ) (ihB (renTyping_up hξ)) (iha hξ) ihb'
  | fst _ iht => exact .fst (iht hξ)
  | snd _ iht =>
      simp only [rename, rename_subst0]
      exact .snd (iht hξ)
  | empty => exact .empty
  | emptyElim _ _ ihm ihp => exact .emptyElim (ihm hξ) (ihp hξ)
  | unit => exact .unit
  | star => exact .star
  | unitElim _ _ _ iht ihm ihb => exact .unitElim (iht hξ) (ihm hξ) (ihb hξ)
  | bit => exact .bit
  | bit0 => exact .bit0
  | bit1 => exact .bit1
  | bitElim _ _ _ _ iht ihm ihz iho => exact .bitElim (iht hξ) (ihm hξ) (ihz hξ) (iho hξ)
  | wtype _ _ ihA ihB => exact .wtype (ihA hξ) (ihB (renTyping_up hξ))
  | sup _ hc _ _ _ _ ihty ihA ihB iha ihf =>
      have ihf' := ihf hξ
      simp only [rename, rename_subst0, rename_shift1_upRen] at ihf'
      exact .sup (ihty hξ) (conv_rename ξ hc) (ihA hξ) (ihB (renTyping_up hξ)) (iha hξ) ihf'
  | wrec _ _ _ iht ihm ihs =>
      have ihs' := ihs hξ
      rw [rename_wrecStepType] at ihs'
      exact .wrec (iht hξ) (ihm hξ) ihs'
  | id _ _ _ ihA ihl ihr => exact .id (ihA hξ) (ihl hξ) (ihr hξ)
  | refl _ _ ihA ihv => exact .refl (ihA hξ) (ihv hξ)
  | jElim _ _ _ ihp ihm ihb =>
      have ihm' := ihm hξ
      rw [rename_jMotiveType] at ihm'
      exact .jElim (ihp hξ) ihm' (ihb hξ)
  | quot _ _ ihc ihr =>
      have ihr' := ihr hξ
      simp only [rename, rename_shift1_upRen] at ihr'
      exact .quot (ihc hξ) ihr'
  | qmk _ hc _ _ ihq ihc ihv =>
      exact .qmk (ihq hξ) (conv_rename ξ hc) (ihc hξ) (ihv hξ)
  | qlift _ _ _ _ iht ihres ihf ihresp =>
      have ihf' := ihf hξ
      simp only [rename, rename_shift1_upRen] at ihf'
      have ihresp' := ihresp hξ
      rw [rename_quotRespectType] at ihresp'
      exact .qlift (iht hξ) (ihres hξ) ihf' ihresp'
  | qsound _ hc _ _ _ _ _ ihq ihc ihrelty ihl ihr ihrel =>
      have ihrelty' := ihrelty hξ
      simp only [rename, rename_shift1_upRen] at ihrelty'
      exact .qsound (ihq hξ) (conv_rename ξ hc) (ihc hξ) ihrelty' (ihl hξ) (ihr hξ) (ihrel hξ)
  | conv _ _ hc iht ihB =>
      exact .conv (iht hξ) (ihB hξ) (conv_rename ξ hc)

theorem weakening {Γ : Ctx} {B t A : Expr} (ht : HasType Γ t A) :
    HasType (B :: Γ) (shift1 t) (shift1 A) := by
  apply typing_rename ht
  intro idx T hget
  refine ⟨T, by simp only [List.getElem?_cons_succ]; exact hget, ?_⟩
  exact (shift1_shift (idx + 1) T).symm

theorem weakening_many {Γ Δ : Ctx} {t A : Expr} (ht : HasType Γ t A) :
    HasType (Δ ++ Γ) (shift Δ.length t) (shift Δ.length A) := by
  induction Δ with
  | nil =>
      simp only [List.nil_append, List.length_nil, shift_zero]
      exact ht
  | cons B ds ih =>
      simp only [List.cons_append, List.length_cons]
      rw [← shift1_shift ds.length t, ← shift1_shift ds.length A]
      exact weakening ih

/-! ## Parallel Substitution Lemma -/

/-- A parallel substitution `σ` maps every variable of `Γ` to a well-typed term in `Δ`. -/
def SubstTyping (Δ : Ctx) (σ : Nat → Expr) (Γ : Ctx) : Prop :=
  ∀ idx A, Γ[idx]? = some A → HasType Δ (σ idx) (subst σ (shift (idx + 1) A))

private theorem substTyping_up {Δ Γ : Ctx} {σ : Nat → Expr} {T : Expr}
    (hσ : SubstTyping Δ σ Γ) :
    SubstTyping (subst σ T :: Δ) (upSubst σ) (T :: Γ) := by
  intro idx A hget
  cases idx with
  | zero =>
      simp only [List.getElem?_cons_zero] at hget
      cases hget
      simp only [upSubst]
      have hsh : shift 1 T = shift1 T := rfl
      rw [hsh, subst_upSubst_shift1]
      exact .var (by simp only [List.getElem?_cons_zero])
  | succ k =>
      simp only [List.getElem?_cons_succ] at hget
      simp only [upSubst]
      have hprev := hσ k A hget
      have hw := weakening (B := subst σ T) hprev
      have hsh : shift (k + 1 + 1) A = shift1 (shift (k + 1) A) := (shift1_shift (k + 1) A).symm
      rw [hsh, subst_upSubst_shift1]
      exact hw

/-- **Parallel Substitution Lemma**: well-typed substitutions preserve typing. -/
theorem substitution {Γ Δ : Ctx} {σ : Nat → Expr} {t A : Expr}
    (ht : HasType Γ t A) (hσ : SubstTyping Δ σ Γ) :
    HasType Δ (subst σ t) (subst σ A) := by
  induction ht generalizing Δ σ with
  | var hget => exact hσ _ _ hget
  | sort u => exact .sort u
  | pi _ _ ihA ihB =>
      exact .pi (ihA hσ) (ihB (substTyping_up hσ))
  | lam _ _ _ ihA ihB ihb =>
      exact .lam (ihA hσ) (ihB (substTyping_up hσ)) (ihb (substTyping_up hσ))
  | app _ _ ihf iha =>
      simp only [subst, subst_subst0]
      exact .app (ihf hσ) (iha hσ)
  | sigma _ _ ihA ihB =>
      exact .sigma (ihA hσ) (ihB (substTyping_up hσ))
  | pair _ hc _ _ _ _ ihty ihA ihB iha ihb =>
      have ihb' := ihb hσ
      rw [subst_subst0] at ihb'
      exact .pair (ihty hσ) (conv_subst σ hc) (ihA hσ) (ihB (substTyping_up hσ)) (iha hσ) ihb'
  | fst _ iht => exact .fst (iht hσ)
  | snd _ iht =>
      simp only [subst, subst_subst0]
      exact .snd (iht hσ)
  | empty => exact .empty
  | emptyElim _ _ ihm ihp => exact .emptyElim (ihm hσ) (ihp hσ)
  | unit => exact .unit
  | star => exact .star
  | unitElim _ _ _ iht ihm ihb => exact .unitElim (iht hσ) (ihm hσ) (ihb hσ)
  | bit => exact .bit
  | bit0 => exact .bit0
  | bit1 => exact .bit1
  | bitElim _ _ _ _ iht ihm ihz iho => exact .bitElim (iht hσ) (ihm hσ) (ihz hσ) (iho hσ)
  | wtype _ _ ihA ihB => exact .wtype (ihA hσ) (ihB (substTyping_up hσ))
  | sup _ hc _ _ _ _ ihty ihA ihB iha ihf =>
      have ihf' := ihf hσ
      simp only [subst, subst_subst0, subst_upSubst_shift1] at ihf'
      exact .sup (ihty hσ) (conv_subst σ hc) (ihA hσ) (ihB (substTyping_up hσ)) (iha hσ) ihf'
  | wrec _ _ _ iht ihm ihs =>
      have ihs' := ihs hσ
      rw [subst_wrecStepType] at ihs'
      exact .wrec (iht hσ) (ihm hσ) ihs'
  | id _ _ _ ihA ihl ihr => exact .id (ihA hσ) (ihl hσ) (ihr hσ)
  | refl _ _ ihA ihv => exact .refl (ihA hσ) (ihv hσ)
  | jElim _ _ _ ihp ihm ihb =>
      have ihm' := ihm hσ
      rw [subst_jMotiveType] at ihm'
      exact .jElim (ihp hσ) ihm' (ihb hσ)
  | quot _ _ ihc ihr =>
      have ihr' := ihr hσ
      simp only [subst, subst_upSubst_shift1] at ihr'
      exact .quot (ihc hσ) ihr'
  | qmk _ hc _ _ ihq ihc ihv =>
      exact .qmk (ihq hσ) (conv_subst σ hc) (ihc hσ) (ihv hσ)
  | qlift _ _ _ _ iht ihres ihf ihresp =>
      have ihf' := ihf hσ
      simp only [subst, subst_upSubst_shift1] at ihf'
      have ihresp' := ihresp hσ
      rw [subst_quotRespectType] at ihresp'
      exact .qlift (iht hσ) (ihres hσ) ihf' ihresp'
  | qsound _ hc _ _ _ _ _ ihq ihc ihrelty ihl ihr ihrel =>
      have ihrelty' := ihrelty hσ
      simp only [subst, subst_upSubst_shift1] at ihrelty'
      exact .qsound (ihq hσ) (conv_subst σ hc) (ihc hσ) ihrelty' (ihl hσ) (ihr hσ) (ihrel hσ)
  | conv _ _ hc iht ihB =>
      exact .conv (iht hσ) (ihB hσ) (conv_subst σ hc)

/-- Single-variable instantiation preserves typing. -/
theorem subst0_typing {Γ : Ctx} {A b B a : Expr}
    (hb : HasType (A :: Γ) b B) (ha : HasType Γ a A) :
    HasType Γ (subst0 b a) (subst0 B a) := by
  apply substitution hb
  intro idx T hget
  cases idx with
  | zero =>
      simp only [List.getElem?_cons_zero] at hget
      cases hget
      simp only [consSubst]
      have hsh : shift 1 A = shift1 A := rfl
      rw [hsh, subst_consSubst_shift1, subst_var]
      exact ha
  | succ k =>
      simp only [List.getElem?_cons_succ] at hget
      simp only [consSubst]
      have hsh : shift (k + 1 + 1) T = shift1 (shift (k + 1) T) := (shift1_shift (k + 1) T).symm
      rw [hsh, subst_consSubst_shift1, subst_var]
      exact .var hget

/-! ## Context Conversion and Typing Validity -/

/-- Pointwise convertible contexts where every source entry is a valid sort in the target prefix. -/
inductive CtxConv : Ctx → Ctx → Prop where
  | nil : CtxConv [] []
  | cons {Γ Γ' A A' u} :
      CtxConv Γ Γ' → Conv A A' → HasType Γ' A (.sort u) → CtxConv (A :: Γ) (A' :: Γ')

private theorem ctxConv_refl {Γ : Ctx} (hwf : CtxWf Γ) : CtxConv Γ Γ := by
  induction hwf with
  | nil => exact .nil
  | cons _ hA ih => exact .cons ih (conv_refl _) hA

private theorem ctxConv_var {Γ Γ' : Ctx} {idx : Nat} {A : Expr}
    (hcc : CtxConv Γ Γ') (hget : Γ[idx]? = some A) :
    HasType Γ' (.var idx) (shift (idx + 1) A) := by
  induction hcc generalizing idx A with
  | nil => cases hget
  | @cons Γ₁ Γ₁' B₁ B₁' u₁ _ hc hA ih =>
      cases idx with
      | zero =>
          simp only [List.getElem?_cons_zero] at hget
          cases hget
          have hvar : HasType (B₁' :: Γ₁') (.var 0) (shift 1 B₁') :=
            .var (by simp only [List.getElem?_cons_zero])
          have hB₁_sort : HasType (B₁' :: Γ₁') (shift 1 B₁) (.sort u₁) :=
            weakening (B := B₁') hA
          exact .conv hvar hB₁_sort (conv_rename (· + 1) (conv_symm hc))
      | succ k =>
          simp only [List.getElem?_cons_succ] at hget
          have hw := weakening (B := B₁') (ih hget)
          rw [shift1_shift (k + 1) A] at hw
          exact hw

theorem ctx_conv {Γ Γ' : Ctx} {t A : Expr}
    (ht : HasType Γ t A) (hcc : CtxConv Γ Γ') :
    HasType Γ' t A := by
  induction ht generalizing Γ' with
  | var hget => exact ctxConv_var hcc hget
  | sort u => exact .sort u
  | pi _ _ ihA ihB =>
      have hA' := ihA hcc
      exact .pi hA' (ihB (.cons hcc (conv_refl _) hA'))
  | lam _ _ _ ihA ihB ihb =>
      have hA' := ihA hcc
      exact .lam hA' (ihB (.cons hcc (conv_refl _) hA')) (ihb (.cons hcc (conv_refl _) hA'))
  | app _ _ ihf iha => exact .app (ihf hcc) (iha hcc)
  | sigma _ _ ihA ihB =>
      have hA' := ihA hcc
      exact .sigma hA' (ihB (.cons hcc (conv_refl _) hA'))
  | pair _ hc _ _ _ _ ihty ihA ihB iha ihb =>
      have hA' := ihA hcc
      exact .pair (ihty hcc) hc hA' (ihB (.cons hcc (conv_refl _) hA')) (iha hcc) (ihb hcc)
  | fst _ iht => exact .fst (iht hcc)
  | snd _ iht => exact .snd (iht hcc)
  | empty => exact .empty
  | emptyElim _ _ ihm ihp => exact .emptyElim (ihm hcc) (ihp hcc)
  | unit => exact .unit
  | star => exact .star
  | unitElim _ _ _ iht ihm ihb => exact .unitElim (iht hcc) (ihm hcc) (ihb hcc)
  | bit => exact .bit
  | bit0 => exact .bit0
  | bit1 => exact .bit1
  | bitElim _ _ _ _ iht ihm ihz iho => exact .bitElim (iht hcc) (ihm hcc) (ihz hcc) (iho hcc)
  | wtype _ _ ihA ihB =>
      have hA' := ihA hcc
      exact .wtype hA' (ihB (.cons hcc (conv_refl _) hA'))
  | sup _ hc _ _ _ _ ihty ihA ihB iha ihf =>
      have hA' := ihA hcc
      exact .sup (ihty hcc) hc hA' (ihB (.cons hcc (conv_refl _) hA')) (iha hcc) (ihf hcc)
  | wrec _ _ _ iht ihm ihs => exact .wrec (iht hcc) (ihm hcc) (ihs hcc)
  | id _ _ _ ihA ihl ihr => exact .id (ihA hcc) (ihl hcc) (ihr hcc)
  | refl _ _ ihA ihv => exact .refl (ihA hcc) (ihv hcc)
  | jElim _ _ _ ihp ihm ihb => exact .jElim (ihp hcc) (ihm hcc) (ihb hcc)
  | quot _ _ ihc ihr => exact .quot (ihc hcc) (ihr hcc)
  | qmk _ hc _ _ ihq ihc ihv => exact .qmk (ihq hcc) hc (ihc hcc) (ihv hcc)
  | qlift _ _ _ _ iht ihres ihf ihresp =>
      exact .qlift (iht hcc) (ihres hcc) (ihf hcc) (ihresp hcc)
  | qsound _ hc _ _ _ _ _ ihq ihc ihrelty ihl ihr ihrel =>
      exact .qsound (ihq hcc) hc (ihc hcc) (ihrelty hcc) (ihl hcc) (ihr hcc) (ihrel hcc)
  | conv _ _ hc iht ihB => exact .conv (iht hcc) (ihB hcc) hc

theorem ctx_conv_head {Γ : Ctx} {A A' t T : Expr} {u : Level}
    (hwf : CtxWf Γ) (ht : HasType (A :: Γ) t T)
    (hA : HasType Γ A (.sort u)) (hc : Conv A A') :
    HasType (A' :: Γ) t T :=
  ctx_conv ht (.cons (ctxConv_refl hwf) hc hA)

private theorem ctxWf_lookup {Γ : Ctx} {idx : Nat} {A : Expr}
    (hwf : CtxWf Γ) (hget : Γ[idx]? = some A) :
    ∃ u, HasType Γ (shift (idx + 1) A) (.sort u) := by
  induction hwf generalizing idx A with
  | nil => cases hget
  | @cons Γ₁ T₁ u₁ _ hT ih =>
      cases idx with
      | zero =>
          simp only [List.getElem?_cons_zero] at hget
          cases hget
          exact ⟨u₁, weakening (B := T₁) hT⟩
      | succ k =>
          simp only [List.getElem?_cons_succ] at hget
          rcases ih hget with ⟨u, hu⟩
          refine ⟨u, ?_⟩
          have hw := weakening (B := T₁) hu
          rw [shift1_shift (k + 1) A] at hw
          exact hw

theorem subst0_jMotive_app (A l r : Expr) (v : Level) :
    subst0 (.pi .many (.id (shift1 A) (shift1 l) (.var 0)) (.sort v)) r =
      .pi .many (.id A l r) (.sort v) := by
  unfold subst0
  simp only [subst, consSubst, subst_consSubst_shift1, subst_var]

/-- **Validity of Typing**: every well-typed term in a well-formed context has a well-sorted type. -/
theorem validity {Γ : Ctx} {t A : Expr} (hwf : CtxWf Γ) (ht : HasType Γ t A) :
    ∃ u, HasType Γ A (.sort u) := by
  induction ht with
  | var hget => exact ctxWf_lookup hwf hget
  | sort u => exact ⟨.succ (.succ u), .sort (.succ u)⟩
  | pi _ _ _ _ => exact ⟨.succ _, .sort _⟩
  | lam hA hB _ _ _ _ => exact ⟨_, .pi hA hB⟩
  | app _ ha ihf _ =>
      rcases ihf hwf with ⟨_, hpi⟩
      rcases inv_pi hpi with ⟨_, v, _, hB, _⟩
      exact ⟨v, subst0_typing hB ha⟩
  | sigma _ _ _ _ => exact ⟨.succ _, .sort _⟩
  | pair hty _ _ _ _ _ _ _ _ _ _ => exact ⟨_, hty⟩
  | fst _ iht =>
      rcases iht hwf with ⟨_, hsig⟩
      rcases inv_sigma hsig with ⟨u, _, hA, _, _⟩
      exact ⟨u, hA⟩
  | snd ht iht =>
      rcases iht hwf with ⟨_, hsig⟩
      rcases inv_sigma hsig with ⟨_, v, _, hB, _⟩
      exact ⟨v, subst0_typing hB (.fst ht)⟩
  | empty => exact ⟨.succ (.succ .zero), .sort (.succ .zero)⟩
  | emptyElim hm _ _ _ => exact ⟨_, hm⟩
  | unit => exact ⟨.succ (.succ .zero), .sort (.succ .zero)⟩
  | star => exact ⟨.succ .zero, .unit⟩
  | unitElim ht hm _ _ _ _ => exact ⟨_, .app hm ht⟩
  | bit => exact ⟨.succ (.succ .zero), .sort (.succ .zero)⟩
  | bit0 => exact ⟨.succ .zero, .bit⟩
  | bit1 => exact ⟨.succ .zero, .bit⟩
  | bitElim ht hm _ _ _ _ _ _ => exact ⟨_, .app hm ht⟩
  | wtype _ _ _ _ => exact ⟨.succ _, .sort _⟩
  | sup hty _ _ _ _ _ _ _ _ _ _ => exact ⟨_, hty⟩
  | wrec ht hm _ _ _ _ => exact ⟨_, .app hm ht⟩
  | id _ _ _ _ _ _ => exact ⟨.succ _, .sort _⟩
  | refl hA hv _ _ => exact ⟨_, .id hA hv hv⟩
  | jElim hp hm _ ihp _ _ =>
      rcases ihp hwf with ⟨_, hid⟩
      rcases inv_id hid with ⟨_, _, _, hr, _⟩
      have hm_r := HasType.app hm hr
      rw [subst0_jMotive_app] at hm_r
      exact ⟨_, .app hm_r hp⟩
  | quot _ _ _ _ => exact ⟨.succ _, .sort _⟩
  | qmk hq _ _ _ _ _ _ => exact ⟨_, hq⟩
  | qlift _ hres _ _ _ _ _ _ => exact ⟨_, hres⟩
  | qsound hq hc hcar _ hl hr _ _ _ _ _ _ _ =>
      exact ⟨_, .id hq (.qmk hq hc hcar hl) (.qmk hq hc hcar hr)⟩
  | conv _ hB _ _ _ => exact ⟨_, hB⟩

/-! ## Helper Equations for `W-rec` Instantiation -/

private theorem subst0_shift2 (e arg : Expr) :
    subst (upSubst (consSubst arg Expr.var)) (shift 2 e) = shift1 e := by
  have h : shift 2 e = shift1 (shift1 e) := (shift1_shift 1 e).symm
  rw [h, subst_upSubst_shift1, subst_consSubst_shift1, subst_var]

private theorem subst0_shift3_up2 (e arg : Expr) :
    subst (upSubst (upSubst (consSubst arg Expr.var))) (shift 3 e) = shift 2 e := by
  have h1 : shift 3 e = shift1 (shift 2 e) := (shift1_shift 2 e).symm
  rw [h1, subst_upSubst_shift1, subst0_shift2]
  exact shift1_shift 1 e

theorem subst0_wrecStep_1 (A B m a : Expr) :
    subst0
      (.pi .many (.pi .many B (shift 2 (.wtype A B)))
        (.pi .many (.pi .many (shift1 B) (.app (shift 3 m) (.app (.var 1) (.var 0))))
          (.app (shift 3 m) (.sup (.var 2) (.var 1) (shift 3 (.wtype A B))))))
      a =
      .pi .many (.pi .many (subst0 B a) (shift1 (.wtype A B)))
        (.pi .many (.pi .many (shift1 (subst0 B a)) (.app (shift 2 m) (.app (.var 1) (.var 0))))
          (.app (shift 2 m) (.sup (shift 2 a) (.var 1) (shift 2 (.wtype A B))))) := by
  unfold subst0
  simp only [subst, upSubst, consSubst, subst0_shift2, subst_upSubst_shift1, subst0_shift3_up2]
  have h2a : shift1 (shift1 a) = shift 2 a := shift1_shift 1 a
  rw [h2a]
  rfl

theorem subst0_wrecStep_2 (A B m a f : Expr) :
    subst0
      (.pi .many (.pi .many (shift1 (subst0 B a)) (.app (shift 2 m) (.app (.var 1) (.var 0))))
        (.app (shift 2 m) (.sup (shift 2 a) (.var 1) (shift 2 (.wtype A B)))))
      f =
      .pi .many (.pi .many (subst0 B a) (.app (shift1 m) (.app (shift1 f) (.var 0))))
        (.app (shift1 m) (.sup (shift1 a) (shift1 f) (shift1 (.wtype A B)))) := by
  unfold subst0
  simp only [subst, upSubst, consSubst, subst_consSubst_shift1, subst_var, subst0_shift2]

theorem subst0_wrecStep_3 (A B m a f ih : Expr) :
    subst0 (.app (shift1 m) (.sup (shift1 a) (shift1 f) (shift1 (.wtype A B)))) ih =
      .app m (.sup a f (.wtype A B)) := by
  unfold subst0
  simp only [subst]
  rw [subst_consSubst_shift1, subst_consSubst_shift1, subst_consSubst_shift1,
    subst_consSubst_shift1, subst_var, subst_var, subst_var, subst_var]

/-! ## Syntactic Type Preservation (Subject Reduction) -/

theorem conv_wrecStepType {A A' B B' m m' : Expr}
    (hA : Conv A A') (hB : Conv B B') (hm : Conv m m') :
    Conv (wrecStepType A B m) (wrecStepType A' B' m') := by
  unfold wrecStepType
  have hw := conv_wtype hA hB
  exact conv_pi hA
    (conv_pi (conv_pi hB (conv_rename (· + 2) hw))
      (conv_pi (conv_pi (conv_rename (· + 1) hB)
        (conv_app (conv_rename (· + 3) hm) (conv_refl _)))
        (conv_app (conv_rename (· + 3) hm)
          (conv_sup (conv_refl _) (conv_refl _) (conv_rename (· + 3) hw)))))

theorem conv_jMotiveType {A A' l l' : Expr} {v : Level}
    (hA : Conv A A') (hl : Conv l l') :
    Conv (jMotiveType A l v) (jMotiveType A' l' v) := by
  unfold jMotiveType
  exact conv_pi hA (conv_pi (conv_id (conv_rename (· + 1) hA) (conv_rename (· + 1) hl) (conv_refl _)) (conv_refl _))

theorem conv_quotRespectType {c c' rel rel' f f' resTy resTy' : Expr}
    (hc : Conv c c') (hrel : Conv rel rel') (hf : Conv f f') (hres : Conv resTy resTy') :
    Conv (quotRespectType c rel f resTy) (quotRespectType c' rel' f' resTy') := by
  unfold quotRespectType
  exact conv_pi hc
    (conv_pi (conv_rename (· + 1) hc)
      (conv_pi (conv_app (conv_app (conv_rename (· + 2) hrel) (conv_refl _)) (conv_refl _))
        (conv_id (conv_rename (· + 3) hres)
          (conv_app (conv_rename (· + 3) hf) (conv_refl _))
          (conv_app (conv_rename (· + 3) hf) (conv_refl _)))))

/-- **One-Step Syntactic Type Preservation**: single reduction steps preserve typing. -/
theorem preservation_step {Γ : Ctx} {t t' A : Expr}
    (hwf : CtxWf Γ) (ht : HasType Γ t A) (hs : Step t t') :
    HasType Γ t' A := by
  induction ht generalizing t' with
  | var _ => cases hs
  | sort u =>
      cases hs with
      | sortNorm _ =>
          apply HasType.conv (.sort (Level.ofNat (evalClosedLevel u))) (.sort (.succ u))
          apply conv_sort_of_levelEq
          simp only [evalClosedLevel, evalLevel, evalLevel_ofNat]
  | pi hA hB ihA ihB =>
      cases hs with
      | piDom hda =>
          have hA' := ihA hwf hda
          have hB' := ctx_conv_head hwf hB hA (conv_of_step hda)
          exact .pi hA' hB'
      | piCod hdb =>
          exact .pi hA (ihB (.cons hwf hA) hdb)
  | lam hA hB hb ihA ihB ihb =>
      cases hs with
      | lamDom hda =>
          have hA' := ihA hwf hda
          have hB' := ctx_conv_head hwf hB hA (conv_of_step hda)
          have hb' := ctx_conv_head hwf hb hA (conv_of_step hda)
          exact .conv (.lam hA' hB' hb') (.pi hA hB) (conv_pi (conv_symm (conv_of_step hda)) (conv_refl _))
      | lamBody hdb =>
          exact .lam hA hB (ihb (.cons hwf hA) hdb)
  | @app _ _ _ arg _ _ hf ha ihf iha =>
      cases hs with
      | beta q dom body =>
          rcases inv_lam hf with ⟨B_lam, u_dom, _, hdom, _, hbody, hpi_conv⟩
          rcases pi_inj hpi_conv with ⟨_, hdom_conv, hcod_conv⟩
          have ha_dom : HasType _ arg dom := .conv ha hdom (conv_symm hdom_conv)
          have hsub : HasType _ (subst0 body arg) (subst0 B_lam arg) := subst0_typing hbody ha_dom
          rcases validity hwf (.app hf ha) with ⟨w, hw⟩
          exact .conv hsub hw (conv_subst0 hcod_conv (conv_refl arg))
      | appFn hdf =>
          exact .app (ihf hwf hdf) ha
      | appArg hda =>
          have ha' := iha hwf hda
          rcases validity hwf (.app hf ha) with ⟨w, hw⟩
          exact .conv (.app hf ha') hw (conv_subst0 (conv_refl _) (conv_symm (conv_of_step hda)))
  | sigma hA hB ihA ihB =>
      cases hs with
      | sigmaFst hda =>
          have hA' := ihA hwf hda
          have hB' := ctx_conv_head hwf hB hA (conv_of_step hda)
          exact .sigma hA' hB'
      | sigmaSnd hdb =>
          exact .sigma hA (ihB (.cons hwf hA) hdb)
  | pair hty hc hA hB ha hb ihty _ _ iha ihb =>
      cases hs with
      | pairFst hda =>
          have ha' := iha hwf hda
          have hBa' : HasType _ (subst0 _ _) (.sort _) := subst0_typing hB ha'
          have hb' : HasType _ _ (subst0 _ _) := .conv hb hBa' (conv_subst0 (conv_refl _) (conv_of_step hda))
          exact .pair hty hc hA hB ha' hb'
      | pairSnd hdb =>
          exact .pair hty hc hA hB ha (ihb hwf hdb)
      | pairTy hdt =>
          have hty' := ihty hwf hdt
          have hc' := conv_trans (conv_symm (conv_of_step hdt)) hc
          exact .conv (.pair hty' hc' hA hB ha hb) hty (conv_symm (conv_of_step hdt))
  | fst ht iht =>
      cases hs with
      | fstPair _ _ =>
          rcases inv_pair ht with ⟨A₁, B₁, _, _, _, _, hcas, _, _, ha, _, hct⟩
          have hsig := conv_trans (conv_symm hcas) hct
          rcases sigma_inj hsig with ⟨hA_conv, _⟩
          rcases validity hwf (.fst ht) with ⟨w, hw⟩
          exact .conv ha hw hA_conv
      | fstCong hdt =>
          exact .fst (iht hwf hdt)
  | snd ht iht =>
      cases hs with
      | sndPair =>
          rcases inv_pair ht with ⟨A₁, B₁, _, _, _, _, hcas, _, _, _, hb, hct⟩
          have hsig := conv_trans (conv_symm hcas) hct
          rcases sigma_inj hsig with ⟨_, hB_conv⟩
          rcases validity hwf (.snd ht) with ⟨w, hw⟩
          exact .conv hb hw (conv_subst0 hB_conv (conv_symm (conv_of_step (.fstPair _ _ _))))
      | sndCong hdt =>
          have ht' := iht hwf hdt
          rcases validity hwf (.snd ht) with ⟨w, hw⟩
          exact .conv (.snd ht') hw (conv_subst0 (conv_refl _) (conv_fst (conv_symm (conv_of_step hdt))))
  | empty => cases hs
  | emptyElim hm hp ihm ihp =>
      cases hs with
      | emptyElimMotive hdm =>
          exact .conv (.emptyElim (ihm hwf hdm) hp) hm (conv_symm (conv_of_step hdm))
      | emptyElimProof hdp =>
          exact .emptyElim hm (ihp hwf hdp)
  | unit => cases hs
  | star => cases hs
  | unitElim ht hm hb iht ihm ihb =>
      cases hs with
      | unitBeta _ _ => exact hb
      | unitElimMotive hdm =>
          have hm' := ihm hwf hdm
          have hms : HasType _ (.app _ .star) (.sort _) := .app hm' .star
          have hb' : HasType _ _ (.app _ .star) := .conv hb hms (conv_app (conv_of_step hdm) (conv_refl _))
          exact .conv (.unitElim ht hm' hb') (.app hm ht) (conv_app (conv_symm (conv_of_step hdm)) (conv_refl _))
      | unitElimBranch hdb =>
          exact .unitElim ht hm (ihb hwf hdb)
      | unitElimTarget hdt =>
          have ht' := iht hwf hdt
          exact .conv (.unitElim ht' hm hb) (.app hm ht) (conv_app (conv_refl _) (conv_symm (conv_of_step hdt)))
  | bit => cases hs
  | bit0 => cases hs
  | bit1 => cases hs
  | bitElim ht hm hz ho iht ihm ihz iho =>
      cases hs with
      | bit0Beta _ _ _ => exact hz
      | bit1Beta _ _ _ => exact ho
      | bitElimMotive hdm =>
          have hm' := ihm hwf hdm
          have hz' : HasType _ _ (.app _ .bit0) :=
            .conv hz (.app hm' .bit0) (conv_app (conv_of_step hdm) (conv_refl _))
          have ho' : HasType _ _ (.app _ .bit1) :=
            .conv ho (.app hm' .bit1) (conv_app (conv_of_step hdm) (conv_refl _))
          exact .conv (.bitElim ht hm' hz' ho') (.app hm ht) (conv_app (conv_symm (conv_of_step hdm)) (conv_refl _))
      | bitElimZero hdz => exact .bitElim ht hm (ihz hwf hdz) ho
      | bitElimOne hdo => exact .bitElim ht hm hz (iho hwf hdo)
      | bitElimTarget hdt =>
          have ht' := iht hwf hdt
          exact .conv (.bitElim ht' hm hz ho) (.app hm ht) (conv_app (conv_refl _) (conv_symm (conv_of_step hdt)))
  | wtype hA hB ihA ihB =>
      cases hs with
      | wtypeShape hda =>
          have hA' := ihA hwf hda
          have hB' := ctx_conv_head hwf hB hA (conv_of_step hda)
          exact .wtype hA' hB'
      | wtypePos hdb =>
          exact .wtype hA (ihB (.cons hwf hA) hdb)
  | sup hty hc hA hB ha hf ihty _ _ iha ihf =>
      cases hs with
      | supShape hda =>
          have ha' := iha hwf hda
          have hBa' := subst0_typing hB ha'
          have hpi' : HasType _ (.pi .many (subst0 _ _) (shift1 _)) (.sort _) :=
            .pi hBa' (weakening hty)
          have hf' := HasType.conv hf hpi' (conv_pi (conv_subst0 (conv_refl _) (conv_of_step hda)) (conv_refl _))
          exact .sup hty hc hA hB ha' hf'
      | supChildren hdf =>
          exact .sup hty hc hA hB ha (ihf hwf hdf)
      | supTy hdt =>
          have hty' := ihty hwf hdt
          have hc' := conv_trans (conv_symm (conv_of_step hdt)) hc
          have hBa := subst0_typing hB ha
          have hpi' : HasType _ (.pi .many (subst0 _ _) (shift1 _)) (.sort _) :=
            .pi hBa (weakening hty')
          have hf' := HasType.conv hf hpi' (conv_pi (conv_refl _) (conv_rename (· + 1) (conv_of_step hdt)))
          exact .conv (.sup hty' hc' hA hB ha hf') hty (conv_symm (conv_of_step hdt))
  | @wrec Γ_w m s _ A_w B_w u_m ht hm hstep iht ihm ihs =>
      cases hs with
      | @wrecBeta _ _ a f shape pos =>
          rcases inv_sup ht with ⟨A₁, B₁, _, u₁, v₁, hsup_ty, hcas, hA₁, hB₁, ha₁, hf₁, hcw⟩
          rcases inv_wtype hsup_ty with ⟨u_sh, v_pos, hshape, hpos, _⟩
          rcases validity hwf ht with ⟨_, hw_sort⟩
          rcases inv_wtype hw_sort with ⟨u_Aw, v_Bw, hAw, hBw, _⟩
          rcases wtype_inj hcas with ⟨hsh_A₁, hpos_B₁⟩
          rcases wtype_inj hcw with ⟨hsh_Aw, hpos_Bw⟩
          have hA₁_Aw : Conv A₁ A_w := conv_trans (conv_symm hsh_A₁) hsh_Aw
          have hB₁_Bw : Conv B₁ B_w := conv_trans (conv_symm hpos_B₁) hpos_Bw
          have ha_Aw : HasType Γ_w a A_w := .conv ha₁ hAw hA₁_Aw
          have ha_sh : HasType Γ_w a shape := .conv ha₁ hshape (conv_symm hsh_A₁)
          have hBwa_sort : HasType Γ_w (subst0 B_w a) (.sort v_Bw) := subst0_typing hBw ha_Aw
          have hpi_f_sort : HasType Γ_w (.pi .many (subst0 B_w a) (shift1 (.wtype A_w B_w))) (.sort _) :=
            .pi hBwa_sort (weakening (.wtype hAw hBw))
          have hf_Aw : HasType Γ_w f (.pi .many (subst0 B_w a) (shift1 (.wtype A_w B_w))) :=
            .conv hf₁ hpi_f_sort (conv_pi (conv_subst0 hB₁_Bw (conv_refl a)) (conv_rename (· + 1) hcw))
          have hpos_a_sort : HasType Γ_w (subst0 pos a) (.sort v_pos) := subst0_typing hpos ha_sh
          have hm_w : HasType (subst0 pos a :: Γ_w) (shift1 m) (.pi .many (shift1 (.wtype A_w B_w)) (.sort u_m)) :=
            weakening hm
          have hstep_w : HasType (subst0 pos a :: Γ_w) (shift1 s) (wrecStepType (shift1 A_w) (rename (upRen (· + 1)) B_w) (shift1 m)) := by
            have hsw := weakening (B := subst0 pos a) hstep
            change HasType _ _ (rename (· + 1) (wrecStepType A_w B_w m)) at hsw
            rw [rename_wrecStepType] at hsw
            exact hsw
          have hf_w : HasType (subst0 pos a :: Γ_w) (shift1 f) (.pi .many (shift1 (subst0 B_w a)) (shift1 (shift1 (.wtype A_w B_w)))) := by
            have h := weakening (B := subst0 pos a) hf_Aw
            change HasType _ _ (.pi .many (shift1 (subst0 B_w a)) (rename (upRen (· + 1)) (shift1 (.wtype A_w B_w)))) at h
            rw [rename_shift1_upRen] at h
            exact h
          have hvar0_pos : HasType (subst0 pos a :: Γ_w) (.var 0) (shift1 (subst0 pos a)) :=
            .var (by simp only [List.getElem?_cons_zero])
          have hvar0_Bw : HasType (subst0 pos a :: Γ_w) (.var 0) (shift1 (subst0 B_w a)) :=
            .conv hvar0_pos (weakening hBwa_sort) (conv_rename (· + 1) (conv_subst0 hpos_Bw (conv_refl a)))
          have hfb_raw : HasType (subst0 pos a :: Γ_w) (.app (shift1 f) (.var 0))
              (subst0 (shift1 (shift1 (.wtype A_w B_w))) (.var 0)) := .app hf_w hvar0_Bw
          have hfb : HasType (subst0 pos a :: Γ_w) (.app (shift1 f) (.var 0)) (shift1 (.wtype A_w B_w)) := by
            rw [subst0_shift1] at hfb_raw
            exact hfb_raw
          have hwrec_rec : HasType (subst0 pos a :: Γ_w)
              (.wrec (shift1 m) (shift1 s) (.app (shift1 f) (.var 0)))
              (.app (shift1 m) (.app (shift1 f) (.var 0))) :=
            .wrec hfb hm_w hstep_w
          have hrec_ty_sort : HasType (subst0 pos a :: Γ_w)
              (.app (shift1 m) (.app (shift1 f) (.var 0))) (.sort u_m) :=
            .app hm_w hfb
          have hihLam_pos : HasType Γ_w
              (.lam .many (subst0 pos a) (.wrec (shift1 m) (shift1 s) (.app (shift1 f) (.var 0))))
              (.pi .many (subst0 pos a) (.app (shift1 m) (.app (shift1 f) (.var 0)))) :=
            .lam hpos_a_sort hrec_ty_sort hwrec_rec
          have hrec_ty_sort_Bw : HasType (subst0 B_w a :: Γ_w)
              (.app (shift1 m) (.app (shift1 f) (.var 0))) (.sort u_m) :=
            ctx_conv_head hwf hrec_ty_sort hpos_a_sort (conv_subst0 hpos_Bw (conv_refl a))
          have hihLam_ty_sort : HasType Γ_w
              (.pi .many (subst0 B_w a) (.app (shift1 m) (.app (shift1 f) (.var 0)))) (.sort _) :=
            .pi hBwa_sort hrec_ty_sort_Bw
          have hihLam_Bw : HasType Γ_w
              (.lam .many (subst0 pos a) (.wrec (shift1 m) (shift1 s) (.app (shift1 f) (.var 0))))
              (.pi .many (subst0 B_w a) (.app (shift1 m) (.app (shift1 f) (.var 0)))) :=
            .conv hihLam_pos hihLam_ty_sort (conv_pi (conv_subst0 hpos_Bw (conv_refl a)) (conv_refl _))
          have hstep1 := HasType.app hstep ha_Aw
          rw [subst0_wrecStep_1] at hstep1
          have hstep2 := HasType.app hstep1 hf_Aw
          rw [subst0_wrecStep_2] at hstep2
          have hstep3 := HasType.app hstep2 hihLam_Bw
          rw [subst0_wrecStep_3] at hstep3
          exact .conv hstep3 (.app hm ht) (conv_app (conv_refl m) (conv_sup (conv_refl a) (conv_refl f) (conv_symm hcw)))
      | @wrecMotive _ m' _ _ hdm =>
          have hm' := ihm hwf hdm
          rcases validity hwf ht with ⟨_, hw_sort⟩
          rcases inv_wtype hw_sort with ⟨u_Aw, v_Bw, hAw, hBw, _⟩
          have hstep_sort' : ∃ ws, HasType Γ_w (wrecStepType A_w B_w m') (.sort ws) := by
            let uW := Level.max (.succ .zero) (.max u_Aw v_Bw)
            have hW : HasType Γ_w (.wtype A_w B_w) (.sort uW) := .wtype hAw hBw
            let chTy := Expr.pi .many B_w (shift 2 (.wtype A_w B_w))
            have hw2 : HasType (B_w :: A_w :: Γ_w) (shift 2 (.wtype A_w B_w)) (.sort uW) :=
              weakening_many (Δ := [B_w, A_w]) hW
            have hch : HasType (A_w :: Γ_w) chTy (.sort (.max v_Bw uW)) := .pi hBw hw2
            have hm3 : HasType (shift1 B_w :: chTy :: A_w :: Γ_w)
                (shift 3 m') (.pi .many (shift 3 (.wtype A_w B_w)) (.sort u_m)) :=
              weakening_many (Δ := [shift1 B_w, chTy, A_w]) hm'
            have hvar1 : HasType (shift1 B_w :: chTy :: A_w :: Γ_w)
                (.var 1) (shift 2 chTy) :=
              .var (by simp only [List.getElem?_cons_succ, List.getElem?_cons_zero])
            have hvar0 : HasType (shift1 B_w :: chTy :: A_w :: Γ_w)
                (.var 0) (shift 1 (shift1 B_w)) :=
              .var (by simp only [List.getElem?_cons_zero])
            have hfb_app : HasType (shift1 B_w :: chTy :: A_w :: Γ_w)
                (.app (.var 1) (.var 0)) (shift 3 (.wtype A_w B_w)) := by
              have hsh0 : shift 1 (shift1 B_w) = shift 2 B_w := shift1_shift 1 B_w
              rw [hsh0] at hvar0
              have happ := HasType.app hvar1 hvar0
              have hsub_eq : subst0 (rename (upRen (· + 2)) (shift 2 (.wtype A_w B_w))) (.var 0) = shift 3 (.wtype A_w B_w) := by
                unfold subst0 shift
                rw [rename_comp, subst_rename_comm]
                apply Eq.trans (subst_ext (fun _ => rfl) _)
                exact (subst_as_rename (· + 3) (.wtype A_w B_w)).symm
              rw [hsub_eq] at happ
              exact happ
            have hhypBody_sort : HasType (shift1 B_w :: chTy :: A_w :: Γ_w)
                (.app (shift 3 m') (.app (.var 1) (.var 0))) (.sort u_m) :=
              .app hm3 hfb_app
            let hypTy := Expr.pi .many (shift1 B_w) (.app (shift 3 m') (.app (.var 1) (.var 0)))
            have hhyp_sort : HasType (chTy :: A_w :: Γ_w) hypTy (.sort (.max v_Bw u_m)) :=
              .pi (weakening hBw) hhypBody_sort
            have hm3_ret : HasType (hypTy :: chTy :: A_w :: Γ_w) (shift 3 m') (.pi .many (shift 3 (.wtype A_w B_w)) (.sort u_m)) :=
              weakening_many (Δ := [hypTy, chTy, A_w]) hm'
            have hW3 : HasType (hypTy :: chTy :: A_w :: Γ_w) (shift 3 (.wtype A_w B_w)) (.sort uW) :=
              weakening_many (Δ := [hypTy, chTy, A_w]) hW
            have hA3 : HasType (hypTy :: chTy :: A_w :: Γ_w) (shift 3 A_w) (.sort u_Aw) :=
              weakening_many (Δ := [hypTy, chTy, A_w]) hAw
            have hB3 : HasType (shift 3 A_w :: hypTy :: chTy :: A_w :: Γ_w) (rename (upRen (· + 3)) B_w) (.sort v_Bw) := by
              have h := typing_rename hBw (Δ := shift 3 A_w :: hypTy :: chTy :: A_w :: Γ_w) (ξ := upRen (· + 3)) (by
                intro idx T hget
                cases idx with
                | zero =>
                    simp only [List.getElem?_cons_zero] at hget
                    cases hget
                    refine ⟨shift 3 A_w, by simp only [upRen, List.getElem?_cons_zero], ?_⟩
                    exact (rename_shift1_upRen (· + 3) A_w).symm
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
              exact h
            have hvar2_a : HasType (hypTy :: chTy :: A_w :: Γ_w) (.var 2) (shift 3 A_w) :=
              .var (by simp only [List.getElem?_cons_succ, List.getElem?_cons_zero])
            have hvar1_f : HasType (hypTy :: chTy :: A_w :: Γ_w) (.var 1) (shift 2 chTy) :=
              .var (by simp only [List.getElem?_cons_succ, List.getElem?_cons_zero])
            have hvar1_f' : HasType (hypTy :: chTy :: A_w :: Γ_w) (.var 1)
                (.pi .many (subst0 (rename (upRen (· + 3)) B_w) (.var 2)) (shift1 (shift 3 (.wtype A_w B_w)))) := by
              have heq1 : subst0 (rename (upRen (· + 3)) B_w) (.var 2) = shift 2 B_w := by
                unfold subst0 shift
                rw [subst_rename_comm]
                rw [subst_as_rename (· + 2) B_w]
                apply subst_ext
                intro n
                cases n with
                | zero => rfl
                | succ _ => rfl
              have heq2 : shift1 (shift 3 (.wtype A_w B_w)) = rename (upRen (· + 2)) (shift 2 (.wtype A_w B_w)) := by
                unfold shift1 shift
                rw [rename_comp, rename_comp]
                exact rename_ext (fun _ => rfl) _
              rw [heq1, heq2]
              exact hvar1_f
            have hwit : HasType (hypTy :: chTy :: A_w :: Γ_w)
                (.sup (.var 2) (.var 1) (shift 3 (.wtype A_w B_w))) (shift 3 (.wtype A_w B_w)) :=
              .sup hW3 (conv_refl _) hA3 hB3 hvar2_a hvar1_f'
            have hret_sort : HasType (hypTy :: chTy :: A_w :: Γ_w)
                (.app (shift 3 m') (.sup (.var 2) (.var 1) (shift 3 (.wtype A_w B_w)))) (.sort u_m) :=
              .app hm3_ret hwit
            exact ⟨_, .pi hAw (.pi hch (.pi hhyp_sort hret_sort))⟩
          rcases hstep_sort' with ⟨_, hss'⟩
          have hstep' := HasType.conv hstep hss' (conv_wrecStepType (conv_refl _) (conv_refl _) (conv_of_step hdm))
          exact .conv (.wrec ht hm' hstep') (.app hm ht) (conv_app (conv_symm (conv_of_step hdm)) (conv_refl _))
      | wrecStep hds =>
          exact .wrec ht hm (ihs hwf hds)
      | wrecTarget hdt =>
          have ht' := iht hwf hdt
          exact .conv (.wrec ht' hm hstep) (.app hm ht) (conv_app (conv_refl _) (conv_symm (conv_of_step hdt)))
  | id hA hl hr ihA ihl ihr =>
      cases hs with
      | idTy hda =>
          have hA' := ihA hwf hda
          exact .id hA' (.conv hl hA' (conv_of_step hda)) (.conv hr hA' (conv_of_step hda))
      | idLhs hdl => exact .id hA (ihl hwf hdl) hr
      | idRhs hdr => exact .id hA hl (ihr hwf hdr)
  | refl hA hv ihA ihv =>
      cases hs with
      | reflTy hda =>
          have hA' := ihA hwf hda
          have hv' := HasType.conv hv hA' (conv_of_step hda)
          exact .conv (.refl hA' hv') (.id hA hv hv) (conv_id (conv_symm (conv_of_step hda)) (conv_refl _) (conv_refl _))
      | reflVal hdv =>
          have hv' := ihv hwf hdv
          exact .conv (.refl hA hv') (.id hA hv hv) (conv_id (conv_refl _) (conv_symm (conv_of_step hdv)) (conv_symm (conv_of_step hdv)))
  | @jElim _ m _ _ _ _ _ _ hp hm hb ihp ihm ihb =>
      cases hs with
      | @jBeta _ _ ty val =>
          rcases inv_refl hp with ⟨_, _, _, hc_id⟩
          rcases id_inj hc_id with ⟨hA_c, hl_c, hr_c⟩
          rcases validity hwf (.jElim hp hm hb) with ⟨w, hw⟩
          have hbase_conv : Conv (.app (.app m _) (.refl _ _)) (.app (.app m _) (.refl ty val)) :=
            conv_app (conv_app (conv_refl m) (conv_trans (conv_symm hl_c) hr_c))
              (conv_reflExpr (conv_symm hA_c) (conv_symm hl_c))
          exact .conv hb hw hbase_conv
      | jElimMotive hdm =>
          have hm' := ihm hwf hdm
          rcases validity hwf hp with ⟨_, hid⟩
          rcases inv_id hid with ⟨_, hA, hl, hr, _⟩
          have hm'_l := HasType.app hm' hl
          rw [subst0_jMotive_app] at hm'_l
          have hbase_ty' : HasType _ (.app (.app _ _) (.refl _ _)) (.sort _) := .app hm'_l (.refl hA hl)
          have hb' := HasType.conv hb hbase_ty' (conv_app (conv_app (conv_of_step hdm) (conv_refl _)) (conv_refl _))
          rcases validity hwf (.jElim hp hm hb) with ⟨w, hw⟩
          exact .conv (.jElim hp hm' hb') hw (conv_app (conv_app (conv_symm (conv_of_step hdm)) (conv_refl _)) (conv_refl _))
      | jElimBase hdb =>
          exact .jElim hp hm (ihb hwf hdb)
      | jElimProof hdp =>
          have hp' := ihp hwf hdp
          rcases validity hwf (.jElim hp hm hb) with ⟨w, hw⟩
          exact .conv (.jElim hp' hm hb) hw (conv_app (conv_refl _) (conv_symm (conv_of_step hdp)))
  | @quot _ _ _ _ v_q hc hr ihc ihr =>
      cases hs with
      | quotCarrier hdc =>
          have hc' := ihc hwf hdc
          have hpi' := HasType.pi (q := .many) hc' (.pi (q := .many) (weakening (B := _) hc') (.sort v_q))
          have hr' := HasType.conv hr hpi' (conv_pi (conv_of_step hdc) (conv_pi (conv_rename (· + 1) (conv_of_step hdc)) (conv_refl _)))
          exact .quot hc' hr'
      | quotRel hdr =>
          exact .quot hc (ihr hwf hdr)
  | qmk hq hc hcar hv ihq _ ihv =>
      cases hs with
      | qmkTy hdq =>
          have hq' := ihq hwf hdq
          have hc' := conv_trans (conv_symm (conv_of_step hdq)) hc
          exact .conv (.qmk hq' hc' hcar hv) hq (conv_symm (conv_of_step hdq))
      | qmkVal hdv =>
          exact .qmk hq hc hcar (ihv hwf hdv)
  | @qlift Γ_q _ _ _ c_q rel_q resTy u_res ht hres hf hresp iht _ ihf ihresp =>
      cases hs with
      | @qliftBeta _ _ _ val =>
          rcases inv_qmk ht with ⟨c', rel', _, _, _, hcq, _, hval, hct⟩
          have hq_conv := conv_trans (conv_symm hcq) hct
          rcases quot_inj hq_conv with ⟨hc_conv, _⟩
          rcases validity hwf ht with ⟨_, hq_sort⟩
          rcases inv_quot hq_sort with ⟨_, _, hc_sort, _, _⟩
          have hval_c : HasType Γ_q val c_q := .conv hval hc_sort hc_conv
          have happ := HasType.app hf hval_c
          rw [subst0_shift1] at happ
          exact happ
      | @qliftFn _ f' _ _ hdf =>
          have hf' := ihf hwf hdf
          rcases validity hwf ht with ⟨_, hq_sort⟩
          rcases inv_quot hq_sort with ⟨_, v_rel, hc_sort, hrel_ty, _⟩
          have hresp_sort' : ∃ ws, HasType Γ_q (quotRespectType c_q rel_q f' resTy) (.sort ws) := by
            have hc1 := weakening (B := c_q) hc_sort
            have hrel2 : HasType (shift1 c_q :: c_q :: Γ_q) (shift 2 rel_q)
                (.pi .many (shift 2 c_q) (.pi .many (shift 3 c_q) (.sort v_rel))) := by
              have h := weakening_many (Δ := [shift1 c_q, c_q]) hrel_ty
              have hsh3 : rename (upRen (· + 2)) (shift1 c_q) = shift 3 c_q := by
                unfold shift1 shift
                rw [rename_comp]
                exact rename_ext (fun _ => rfl) c_q
              change HasType _ _ (.pi .many (shift 2 c_q) (.pi .many (rename (upRen (· + 2)) (shift1 c_q)) (.sort v_rel))) at h
              rw [hsh3] at h
              exact h
            have hv1 : HasType (shift1 c_q :: c_q :: Γ_q) (.var 1) (shift 2 c_q) :=
              .var (by simp only [List.getElem?_cons_succ, List.getElem?_cons_zero])
            have hv0 : HasType (shift1 c_q :: c_q :: Γ_q) (.var 0) (shift 2 c_q) := by
              have h := HasType.var (Γ := shift1 c_q :: c_q :: Γ_q) (idx := 0) (A := shift1 c_q) rfl
              have hsh : shift 1 (shift1 c_q) = shift 2 c_q := shift1_shift 1 c_q
              rw [hsh] at h
              exact h
            have hrel_x := HasType.app hrel2 hv1
            have hrel_x' : HasType (shift1 c_q :: c_q :: Γ_q) (.app (shift 2 rel_q) (.var 1))
                (.pi .many (shift 2 c_q) (.sort v_rel)) := by
              have heq : subst0 (.pi .many (shift 3 c_q) (.sort v_rel)) (.var 1) = .pi .many (shift 2 c_q) (.sort v_rel) := by
                unfold subst0
                simp only [subst]
                congr 1
                have h3 : shift 3 c_q = shift1 (shift 2 c_q) := (shift1_shift 2 c_q).symm
                rw [h3, subst_consSubst_shift1, subst_var]
              rw [heq] at hrel_x
              exact hrel_x
            have hrelApp_sort : HasType (shift1 c_q :: c_q :: Γ_q)
                (.app (.app (shift 2 rel_q) (.var 1)) (.var 0)) (.sort v_rel) :=
              .app hrel_x' hv0
            let relApp := Expr.app (.app (shift 2 rel_q) (.var 1)) (.var 0)
            have hres3 : HasType (relApp :: shift1 c_q :: c_q :: Γ_q) (shift 3 resTy) (.sort u_res) :=
              weakening_many (Δ := [relApp, shift1 c_q, c_q]) hres
            have hf3 : HasType (relApp :: shift1 c_q :: c_q :: Γ_q) (shift 3 f')
                (.pi .many (shift 3 c_q) (shift 4 resTy)) := by
              have h := weakening_many (Δ := [relApp, shift1 c_q, c_q]) hf'
              have hsh4 : rename (upRen (· + 3)) (shift1 resTy) = shift 4 resTy := by
                unfold shift1 shift
                rw [rename_comp]
                exact rename_ext (fun _ => rfl) resTy
              change HasType _ _ (.pi .many (shift 3 c_q) (rename (upRen (· + 3)) (shift1 resTy))) at h
              rw [hsh4] at h
              exact h
            have hv2 : HasType (relApp :: shift1 c_q :: c_q :: Γ_q) (.var 2) (shift 3 c_q) :=
              .var (by simp only [List.getElem?_cons_succ, List.getElem?_cons_zero])
            have hv1' : HasType (relApp :: shift1 c_q :: c_q :: Γ_q) (.var 1) (shift 3 c_q) := by
              have h := HasType.var (Γ := relApp :: shift1 c_q :: c_q :: Γ_q) (idx := 1) (A := shift1 c_q) rfl
              have heq : shift 2 (shift1 c_q) = shift 3 c_q := shift_add 2 1 c_q
              rw [heq] at h
              exact h
            have hfx : HasType (relApp :: shift1 c_q :: c_q :: Γ_q) (.app (shift 3 f') (.var 2)) (shift 3 resTy) := by
              have h := HasType.app hf3 hv2
              have h4 : shift 4 resTy = shift1 (shift 3 resTy) := (shift1_shift 3 resTy).symm
              rw [h4, subst0_shift1] at h
              exact h
            have hfy : HasType (relApp :: shift1 c_q :: c_q :: Γ_q) (.app (shift 3 f') (.var 1)) (shift 3 resTy) := by
              have h := HasType.app hf3 hv1'
              have h4 : shift 4 resTy = shift1 (shift 3 resTy) := (shift1_shift 3 resTy).symm
              rw [h4, subst0_shift1] at h
              exact h
            have heq_sort : HasType (relApp :: shift1 c_q :: c_q :: Γ_q)
                (.id (shift 3 resTy) (.app (shift 3 f') (.var 2)) (.app (shift 3 f') (.var 1))) (.sort u_res) :=
              .id hres3 hfx hfy
            exact ⟨_, .pi hc_sort (.pi hc1 (.pi hrelApp_sort heq_sort))⟩
          rcases hresp_sort' with ⟨_, hrs'⟩
          have hresp' := HasType.conv hresp hrs'
            (conv_quotRespectType (conv_refl _) (conv_refl _) (conv_of_step hdf) (conv_refl _))
          exact .qlift ht hres hf' hresp'
      | qliftRespect hdr => exact .qlift ht hres hf (ihresp hwf hdr)
      | qliftTarget hdt => exact .qlift (iht hwf hdt) hres hf hresp
  | @qsound _ _ l_q _ _ c_q _ _ _ v_q hq hc hcar hrelty hl hr hrel ihq _ _ ihl ihr ihrel =>
      cases hs with
      | qsoundTy hdq =>
          have hq' := ihq hwf hdq
          have hc' := conv_trans (conv_symm (conv_of_step hdq)) hc
          have hqs' := HasType.qsound hq' hc' hcar hrelty hl hr hrel
          have hid_sort := HasType.id hq (.qmk hq hc hcar hl) (.qmk hq hc hcar hr)
          exact .conv hqs' hid_sort
            (conv_id (conv_symm (conv_of_step hdq))
              (conv_qmk (conv_symm (conv_of_step hdq)) (conv_refl _))
              (conv_qmk (conv_symm (conv_of_step hdq)) (conv_refl _)))
      | @qsoundLhs _ _ l' _ _ hdl =>
          have hl' := ihl hwf hdl
          have hrel_l' := HasType.app hrelty hl'
          have hrel_l'_eq : subst0 (.pi .many (shift1 c_q) (.sort v_q)) l' = .pi .many c_q (.sort v_q) := by
            unfold subst0; simp only [subst, subst_consSubst_shift1, subst_var]
          rw [hrel_l'_eq] at hrel_l'
          have hrel_lr' := HasType.app hrel_l' hr
          have hrel' := HasType.conv hrel hrel_lr'
            (conv_app (conv_app (conv_refl _) (conv_of_step hdl)) (conv_refl _))
          have hid_sort := HasType.id hq (.qmk hq hc hcar hl) (.qmk hq hc hcar hr)
          exact .conv (.qsound hq hc hcar hrelty hl' hr hrel') hid_sort
            (conv_id (conv_refl _) (conv_qmk (conv_refl _) (conv_symm (conv_of_step hdl))) (conv_refl _))
      | @qsoundRhs _ _ _ _ _ hdr =>
          have hr' := ihr hwf hdr
          have hrel_l := HasType.app hrelty hl
          have hrel_l_eq : subst0 (.pi .many (shift1 c_q) (.sort v_q)) l_q = .pi .many c_q (.sort v_q) := by
            unfold subst0; simp only [subst, subst_consSubst_shift1, subst_var]
          rw [hrel_l_eq] at hrel_l
          have hrel_lr' := HasType.app hrel_l hr'
          have hrel' := HasType.conv hrel hrel_lr'
            (conv_app (conv_refl _) (conv_of_step hdr))
          have hid_sort := HasType.id hq (.qmk hq hc hcar hl) (.qmk hq hc hcar hr)
          exact .conv (.qsound hq hc hcar hrelty hl hr' hrel') hid_sort
            (conv_id (conv_refl _) (conv_refl _) (conv_qmk (conv_refl _) (conv_symm (conv_of_step hdr))))
      | qsoundRel hdrel => exact .qsound hq hc hcar hrelty hl hr (ihrel hwf hdrel)
  | conv ht hB hc iht _ =>
      exact .conv (iht hwf hs) hB hc

/-- **Syntactic Type Preservation**: multi-step reduction preserves typing. -/
theorem preservation {Γ : Ctx} {t t' A : Expr}
    (hwf : CtxWf Γ) (ht : HasType Γ t A) (hm : MultiStep t t') :
    HasType Γ t' A := by
  induction hm with
  | refl _ => exact ht
  | step hs _ ih => exact ih (preservation_step hwf ht hs)

/-- Syntactic type preservation for closed terms (`Γ = []`). -/
theorem preservation_closed {t t' A : Expr}
    (ht : HasType [] t A) (hm : MultiStep t t') :
    HasType [] t' A :=
  preservation .nil ht hm

end MicroKernel
