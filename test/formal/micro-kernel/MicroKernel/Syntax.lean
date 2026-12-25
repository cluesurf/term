import MicroKernel.Levels

/-!
# Micro-Kernel De Bruijn AST, QTT Quantities, and Parallel Substitution

Scope:
- Formalizes the closed 8-primitive de Bruijn abstract syntax tree of the Fate
  micro-kernel (`sort`, `var`, `const`, `pi`, `lam`, `app`, `sigma`, `pair`,
  `fst`, `snd`, `empty`, `emptyElim`, `unit`, `star`, `unitElim`, `bit`, `bit0`,
  `bit1`, `bitElim`, `wtype`, `sup`, `wrec`, `id`, `refl`, `jElim`, `quot`,
  `qmk`, `qlift`, `qsound`) together with QTT multiplicities (`zero`, `one`,
  `many`).
- Defines computable parallel renaming (`rename`), parallel substitution
  (`subst`), weakening (`shift`, `shift1`), single-variable instantiation
  (`subst0`), and strengthening (`unShiftFrom`, `unShift0`).
- Proves the complete Autosubst equational algebra (`rename_id`, `rename_comp`,
  `subst_var`, `rename_subst_comm`, `subst_rename_comm`, `subst_comp`,
  `subst_subst0`, `rename_subst0`, `subst0_shift1`, `unShift0_sound`).

Does not prove:
- Reduction confluence (see `MicroKernel.Reduction`), typing judgments (see
  `MicroKernel.Typing`), or semantic soundness (see `MicroKernel.Model`).
-/

namespace MicroKernel

/-- Quantitative Type Theory binder multiplicities (`0`, `1`, `ω`). -/
inductive Quantity where
  | zero
  | one
  | many
  deriving DecidableEq, Repr, BEq

/--
Closed 8-primitive de Bruijn expression syntax mirroring `case/micro-kernel/code/kernel.fate`:
1. Stratified universes (`sort`)
2. Dependent functions with QTT quantities (`pi`, `lam`, `app`)
3. Dependent pairs (`sigma`, `pair`, `fst`, `snd`)
4. Finite types (`empty`, `emptyElim`, `unit`, `star`, `unitElim`, `bit`, `bit0`, `bit1`, `bitElim`)
5. Well-founded trees (`wtype`, `sup`, `wrec`)
6. Propositional identity (`id`, `refl`, `jElim`)
7. Built-in quotients (`quot`, `qmk`, `qlift`, `qsound`)
8. Variables and named constants (`var`, `const`)
-/
inductive Expr where
  | sort (u : Level)
  | var (idx : Nat)
  | const (name : String)
  | pi (q : Quantity) (dom : Expr) (cod : Expr)
  | lam (q : Quantity) (dom : Expr) (body : Expr)
  | app (fn : Expr) (arg : Expr)
  | sigma (fstTy : Expr) (sndTy : Expr)
  | pair (fst : Expr) (snd : Expr) (asTy : Expr)
  | fst (target : Expr)
  | snd (target : Expr)
  | empty
  | emptyElim (motive : Expr) (proof : Expr)
  | unit
  | star
  | unitElim (motive : Expr) (branch : Expr) (target : Expr)
  | bit
  | bit0
  | bit1
  | bitElim (motive : Expr) (zBranch : Expr) (oBranch : Expr) (target : Expr)
  | wtype (shape : Expr) (pos : Expr)
  | sup (shapeVal : Expr) (children : Expr) (asTy : Expr)
  | wrec (motive : Expr) (step : Expr) (target : Expr)
  | id (ty : Expr) (lhs : Expr) (rhs : Expr)
  | refl (ty : Expr) (val : Expr)
  | jElim (motive : Expr) (base : Expr) (proof : Expr)
  | quot (carrier : Expr) (rel : Expr)
  | qmk (quotTy : Expr) (val : Expr)
  | qlift (fn : Expr) (respect : Expr) (target : Expr)
  | qsound (quotTy : Expr) (lhs : Expr) (rhs : Expr) (related : Expr)
  deriving DecidableEq, Repr, BEq

/-! ## Parallel Renaming -/

/-- Lift a variable renaming under one de Bruijn binder. -/
def upRen (ξ : Nat → Nat) : Nat → Nat
  | 0 => 0
  | n + 1 => ξ n + 1

/-- Capture-avoiding parallel renaming on expressions. -/
def rename (ξ : Nat → Nat) : Expr → Expr
  | .sort u => .sort u
  | .var i => .var (ξ i)
  | .const name => .const name
  | .pi q dom cod => .pi q (rename ξ dom) (rename (upRen ξ) cod)
  | .lam q dom body => .lam q (rename ξ dom) (rename (upRen ξ) body)
  | .app fn arg => .app (rename ξ fn) (rename ξ arg)
  | .sigma a b => .sigma (rename ξ a) (rename (upRen ξ) b)
  | .pair a b ty => .pair (rename ξ a) (rename ξ b) (rename ξ ty)
  | .fst t => .fst (rename ξ t)
  | .snd t => .snd (rename ξ t)
  | .empty => .empty
  | .emptyElim m p => .emptyElim (rename ξ m) (rename ξ p)
  | .unit => .unit
  | .star => .star
  | .unitElim m b t => .unitElim (rename ξ m) (rename ξ b) (rename ξ t)
  | .bit => .bit
  | .bit0 => .bit0
  | .bit1 => .bit1
  | .bitElim m z o t => .bitElim (rename ξ m) (rename ξ z) (rename ξ o) (rename ξ t)
  | .wtype a b => .wtype (rename ξ a) (rename (upRen ξ) b)
  | .sup a f ty => .sup (rename ξ a) (rename ξ f) (rename ξ ty)
  | .wrec m s t => .wrec (rename ξ m) (rename ξ s) (rename ξ t)
  | .id ty l r => .id (rename ξ ty) (rename ξ l) (rename ξ r)
  | .refl ty v => .refl (rename ξ ty) (rename ξ v)
  | .jElim m b p => .jElim (rename ξ m) (rename ξ b) (rename ξ p)
  | .quot c r => .quot (rename ξ c) (rename ξ r)
  | .qmk q v => .qmk (rename ξ q) (rename ξ v)
  | .qlift f r t => .qlift (rename ξ f) (rename ξ r) (rename ξ t)
  | .qsound q l r p => .qsound (rename ξ q) (rename ξ l) (rename ξ r) (rename ξ p)

/-- Weaken an expression by shifting every free de Bruijn index up by `1`. -/
def shift1 (e : Expr) : Expr :=
  rename (· + 1) e

/-- Weaken an expression by shifting every free de Bruijn index up by `n`. -/
def shift (n : Nat) (e : Expr) : Expr :=
  rename (· + n) e

private theorem upRen_ext {ξ₁ ξ₂ : Nat → Nat} (h : ∀ n, ξ₁ n = ξ₂ n) :
    ∀ n, upRen ξ₁ n = upRen ξ₂ n
  | 0 => rfl
  | n + 1 => congrArg (· + 1) (h n)

theorem rename_ext {ξ₁ ξ₂ : Nat → Nat} (h : ∀ n, ξ₁ n = ξ₂ n) (e : Expr) :
    rename ξ₁ e = rename ξ₂ e := by
  induction e generalizing ξ₁ ξ₂ with
  | var i => exact congrArg Expr.var (h i)
  | sort _ | const _ | empty | unit | star | bit | bit0 | bit1 => rfl
  | pi q dom cod ihd ihc =>
      simp only [rename, ihd h, ihc (upRen_ext h)]
  | lam q dom body ihd ihb =>
      simp only [rename, ihd h, ihb (upRen_ext h)]
  | sigma a b iha ihb =>
      simp only [rename, iha h, ihb (upRen_ext h)]
  | wtype a b iha ihb =>
      simp only [rename, iha h, ihb (upRen_ext h)]
  | app fn arg ih1 ih2 => simp only [rename, ih1 h, ih2 h]
  | pair a b ty ih1 ih2 ih3 => simp only [rename, ih1 h, ih2 h, ih3 h]
  | fst t ih => simp only [rename, ih h]
  | snd t ih => simp only [rename, ih h]
  | emptyElim m p ih1 ih2 => simp only [rename, ih1 h, ih2 h]
  | unitElim m b t ih1 ih2 ih3 => simp only [rename, ih1 h, ih2 h, ih3 h]
  | bitElim m z o t ih1 ih2 ih3 ih4 => simp only [rename, ih1 h, ih2 h, ih3 h, ih4 h]
  | sup a f ty ih1 ih2 ih3 => simp only [rename, ih1 h, ih2 h, ih3 h]
  | wrec m s t ih1 ih2 ih3 => simp only [rename, ih1 h, ih2 h, ih3 h]
  | id ty l r ih1 ih2 ih3 => simp only [rename, ih1 h, ih2 h, ih3 h]
  | refl ty v ih1 ih2 => simp only [rename, ih1 h, ih2 h]
  | jElim m b p ih1 ih2 ih3 => simp only [rename, ih1 h, ih2 h, ih3 h]
  | quot c r ih1 ih2 => simp only [rename, ih1 h, ih2 h]
  | qmk q v ih1 ih2 => simp only [rename, ih1 h, ih2 h]
  | qlift f r t ih1 ih2 ih3 => simp only [rename, ih1 h, ih2 h, ih3 h]
  | qsound q l r p ih1 ih2 ih3 ih4 => simp only [rename, ih1 h, ih2 h, ih3 h, ih4 h]

private theorem upRen_id : ∀ n, upRen id n = id n
  | 0 => rfl
  | _ + 1 => rfl

theorem rename_id (e : Expr) : rename id e = e := by
  induction e with
  | var _ | sort _ | const _ | empty | unit | star | bit | bit0 | bit1 => rfl
  | pi q dom cod ihd ihc =>
      simp only [rename, ihd, rename_ext upRen_id, ihc]
  | lam q dom body ihd ihb =>
      simp only [rename, ihd, rename_ext upRen_id, ihb]
  | sigma a b iha ihb =>
      simp only [rename, iha, rename_ext upRen_id, ihb]
  | wtype a b iha ihb =>
      simp only [rename, iha, rename_ext upRen_id, ihb]
  | app _ _ ih1 ih2 => simp only [rename, ih1, ih2]
  | pair _ _ _ ih1 ih2 ih3 => simp only [rename, ih1, ih2, ih3]
  | fst _ ih => simp only [rename, ih]
  | snd _ ih => simp only [rename, ih]
  | emptyElim _ _ ih1 ih2 => simp only [rename, ih1, ih2]
  | unitElim _ _ _ ih1 ih2 ih3 => simp only [rename, ih1, ih2, ih3]
  | bitElim _ _ _ _ ih1 ih2 ih3 ih4 => simp only [rename, ih1, ih2, ih3, ih4]
  | sup _ _ _ ih1 ih2 ih3 => simp only [rename, ih1, ih2, ih3]
  | wrec _ _ _ ih1 ih2 ih3 => simp only [rename, ih1, ih2, ih3]
  | id _ _ _ ih1 ih2 ih3 => simp only [rename, ih1, ih2, ih3]
  | refl _ _ ih1 ih2 => simp only [rename, ih1, ih2]
  | jElim _ _ _ ih1 ih2 ih3 => simp only [rename, ih1, ih2, ih3]
  | quot _ _ ih1 ih2 => simp only [rename, ih1, ih2]
  | qmk _ _ ih1 ih2 => simp only [rename, ih1, ih2]
  | qlift _ _ _ ih1 ih2 ih3 => simp only [rename, ih1, ih2, ih3]
  | qsound _ _ _ _ ih1 ih2 ih3 ih4 => simp only [rename, ih1, ih2, ih3, ih4]

private theorem upRen_comp (ξ₁ ξ₂ : Nat → Nat) :
    ∀ n, upRen ξ₂ (upRen ξ₁ n) = upRen (fun k => ξ₂ (ξ₁ k)) n
  | 0 => rfl
  | _ + 1 => rfl

theorem rename_comp (ξ₁ ξ₂ : Nat → Nat) (e : Expr) :
    rename ξ₂ (rename ξ₁ e) = rename (fun k => ξ₂ (ξ₁ k)) e := by
  induction e generalizing ξ₁ ξ₂ with
  | var _ | sort _ | const _ | empty | unit | star | bit | bit0 | bit1 => rfl
  | pi q dom cod ihd ihc =>
      simp only [rename, ihd, ihc, rename_ext (upRen_comp ξ₁ ξ₂)]
  | lam q dom body ihd ihb =>
      simp only [rename, ihd, ihb, rename_ext (upRen_comp ξ₁ ξ₂)]
  | sigma a b iha ihb =>
      simp only [rename, iha, ihb, rename_ext (upRen_comp ξ₁ ξ₂)]
  | wtype a b iha ihb =>
      simp only [rename, iha, ihb, rename_ext (upRen_comp ξ₁ ξ₂)]
  | app _ _ ih1 ih2 => simp only [rename, ih1, ih2]
  | pair _ _ _ ih1 ih2 ih3 => simp only [rename, ih1, ih2, ih3]
  | fst _ ih => simp only [rename, ih]
  | snd _ ih => simp only [rename, ih]
  | emptyElim _ _ ih1 ih2 => simp only [rename, ih1, ih2]
  | unitElim _ _ _ ih1 ih2 ih3 => simp only [rename, ih1, ih2, ih3]
  | bitElim _ _ _ _ ih1 ih2 ih3 ih4 => simp only [rename, ih1, ih2, ih3, ih4]
  | sup _ _ _ ih1 ih2 ih3 => simp only [rename, ih1, ih2, ih3]
  | wrec _ _ _ ih1 ih2 ih3 => simp only [rename, ih1, ih2, ih3]
  | id _ _ _ ih1 ih2 ih3 => simp only [rename, ih1, ih2, ih3]
  | refl _ _ ih1 ih2 => simp only [rename, ih1, ih2]
  | jElim _ _ _ ih1 ih2 ih3 => simp only [rename, ih1, ih2, ih3]
  | quot _ _ ih1 ih2 => simp only [rename, ih1, ih2]
  | qmk _ _ ih1 ih2 => simp only [rename, ih1, ih2]
  | qlift _ _ _ ih1 ih2 ih3 => simp only [rename, ih1, ih2, ih3]
  | qsound _ _ _ _ ih1 ih2 ih3 ih4 => simp only [rename, ih1, ih2, ih3, ih4]

theorem shift_zero (e : Expr) : shift 0 e = e := by
  unfold shift
  rw [rename_ext (fun _ => rfl)]
  exact rename_id e

theorem shift_add (m n : Nat) (e : Expr) : shift m (shift n e) = shift (n + m) e := by
  unfold shift
  rw [rename_comp]
  exact rename_ext (fun k => Nat.add_assoc k n m) e

theorem shift1_shift (n : Nat) (e : Expr) : shift1 (shift n e) = shift (n + 1) e :=
  shift_add 1 n e

theorem rename_shift1_upRen (ξ : Nat → Nat) (e : Expr) :
    rename (upRen ξ) (shift1 e) = shift1 (rename ξ e) := by
  unfold shift1
  rw [rename_comp, rename_comp]
  exact rename_ext (fun _ => rfl) e

/-! ## Parallel Substitution -/

/-- Lift a parallel substitution under one de Bruijn binder. -/
def upSubst (σ : Nat → Expr) : Nat → Expr
  | 0 => .var 0
  | n + 1 => shift1 (σ n)

/-- Extend a substitution by mapping index `0` to `arg`. -/
def consSubst (arg : Expr) (σ : Nat → Expr) : Nat → Expr
  | 0 => arg
  | n + 1 => σ n

/-- Capture-avoiding parallel substitution on expressions. -/
def subst (σ : Nat → Expr) : Expr → Expr
  | .sort u => .sort u
  | .var i => σ i
  | .const name => .const name
  | .pi q dom cod => .pi q (subst σ dom) (subst (upSubst σ) cod)
  | .lam q dom body => .lam q (subst σ dom) (subst (upSubst σ) body)
  | .app fn arg => .app (subst σ fn) (subst σ arg)
  | .sigma a b => .sigma (subst σ a) (subst (upSubst σ) b)
  | .pair a b ty => .pair (subst σ a) (subst σ b) (subst σ ty)
  | .fst t => .fst (subst σ t)
  | .snd t => .snd (subst σ t)
  | .empty => .empty
  | .emptyElim m p => .emptyElim (subst σ m) (subst σ p)
  | .unit => .unit
  | .star => .star
  | .unitElim m b t => .unitElim (subst σ m) (subst σ b) (subst σ t)
  | .bit => .bit
  | .bit0 => .bit0
  | .bit1 => .bit1
  | .bitElim m z o t => .bitElim (subst σ m) (subst σ z) (subst σ o) (subst σ t)
  | .wtype a b => .wtype (subst σ a) (subst (upSubst σ) b)
  | .sup a f ty => .sup (subst σ a) (subst σ f) (subst σ ty)
  | .wrec m s t => .wrec (subst σ m) (subst σ s) (subst σ t)
  | .id ty l r => .id (subst σ ty) (subst σ l) (subst σ r)
  | .refl ty v => .refl (subst σ ty) (subst σ v)
  | .jElim m b p => .jElim (subst σ m) (subst σ b) (subst σ p)
  | .quot c r => .quot (subst σ c) (subst σ r)
  | .qmk q v => .qmk (subst σ q) (subst σ v)
  | .qlift f r t => .qlift (subst σ f) (subst σ r) (subst σ t)
  | .qsound q l r p => .qsound (subst σ q) (subst σ l) (subst σ r) (subst σ p)

/-- Instantiate de Bruijn index `0` in `body` with `arg`, shifting remaining indices down by `1`. -/
def subst0 (body arg : Expr) : Expr :=
  subst (consSubst arg .var) body

private theorem upSubst_ext {σ₁ σ₂ : Nat → Expr} (h : ∀ n, σ₁ n = σ₂ n) :
    ∀ n, upSubst σ₁ n = upSubst σ₂ n
  | 0 => rfl
  | n + 1 => congrArg shift1 (h n)

theorem subst_ext {σ₁ σ₂ : Nat → Expr} (h : ∀ n, σ₁ n = σ₂ n) (e : Expr) :
    subst σ₁ e = subst σ₂ e := by
  induction e generalizing σ₁ σ₂ with
  | var i => exact h i
  | sort _ | const _ | empty | unit | star | bit | bit0 | bit1 => rfl
  | pi q dom cod ihd ihc =>
      simp only [subst, ihd h, ihc (upSubst_ext h)]
  | lam q dom body ihd ihb =>
      simp only [subst, ihd h, ihb (upSubst_ext h)]
  | sigma a b iha ihb =>
      simp only [subst, iha h, ihb (upSubst_ext h)]
  | wtype a b iha ihb =>
      simp only [subst, iha h, ihb (upSubst_ext h)]
  | app _ _ ih1 ih2 => simp only [subst, ih1 h, ih2 h]
  | pair _ _ _ ih1 ih2 ih3 => simp only [subst, ih1 h, ih2 h, ih3 h]
  | fst _ ih => simp only [subst, ih h]
  | snd _ ih => simp only [subst, ih h]
  | emptyElim _ _ ih1 ih2 => simp only [subst, ih1 h, ih2 h]
  | unitElim _ _ _ ih1 ih2 ih3 => simp only [subst, ih1 h, ih2 h, ih3 h]
  | bitElim _ _ _ _ ih1 ih2 ih3 ih4 => simp only [subst, ih1 h, ih2 h, ih3 h, ih4 h]
  | sup _ _ _ ih1 ih2 ih3 => simp only [subst, ih1 h, ih2 h, ih3 h]
  | wrec _ _ _ ih1 ih2 ih3 => simp only [subst, ih1 h, ih2 h, ih3 h]
  | id _ _ _ ih1 ih2 ih3 => simp only [subst, ih1 h, ih2 h, ih3 h]
  | refl _ _ ih1 ih2 => simp only [subst, ih1 h, ih2 h]
  | jElim _ _ _ ih1 ih2 ih3 => simp only [subst, ih1 h, ih2 h, ih3 h]
  | quot _ _ ih1 ih2 => simp only [subst, ih1 h, ih2 h]
  | qmk _ _ ih1 ih2 => simp only [subst, ih1 h, ih2 h]
  | qlift _ _ _ ih1 ih2 ih3 => simp only [subst, ih1 h, ih2 h, ih3 h]
  | qsound _ _ _ _ ih1 ih2 ih3 ih4 => simp only [subst, ih1 h, ih2 h, ih3 h, ih4 h]

private theorem upSubst_var : ∀ n, upSubst Expr.var n = Expr.var n
  | 0 => rfl
  | _ + 1 => rfl

theorem subst_var (e : Expr) : subst Expr.var e = e := by
  induction e with
  | var _ | sort _ | const _ | empty | unit | star | bit | bit0 | bit1 => rfl
  | pi q dom cod ihd ihc =>
      simp only [subst, ihd, subst_ext upSubst_var, ihc]
  | lam q dom body ihd ihb =>
      simp only [subst, ihd, subst_ext upSubst_var, ihb]
  | sigma a b iha ihb =>
      simp only [subst, iha, subst_ext upSubst_var, ihb]
  | wtype a b iha ihb =>
      simp only [subst, iha, subst_ext upSubst_var, ihb]
  | app _ _ ih1 ih2 => simp only [subst, ih1, ih2]
  | pair _ _ _ ih1 ih2 ih3 => simp only [subst, ih1, ih2, ih3]
  | fst _ ih => simp only [subst, ih]
  | snd _ ih => simp only [subst, ih]
  | emptyElim _ _ ih1 ih2 => simp only [subst, ih1, ih2]
  | unitElim _ _ _ ih1 ih2 ih3 => simp only [subst, ih1, ih2, ih3]
  | bitElim _ _ _ _ ih1 ih2 ih3 ih4 => simp only [subst, ih1, ih2, ih3, ih4]
  | sup _ _ _ ih1 ih2 ih3 => simp only [subst, ih1, ih2, ih3]
  | wrec _ _ _ ih1 ih2 ih3 => simp only [subst, ih1, ih2, ih3]
  | id _ _ _ ih1 ih2 ih3 => simp only [subst, ih1, ih2, ih3]
  | refl _ _ ih1 ih2 => simp only [subst, ih1, ih2]
  | jElim _ _ _ ih1 ih2 ih3 => simp only [subst, ih1, ih2, ih3]
  | quot _ _ ih1 ih2 => simp only [subst, ih1, ih2]
  | qmk _ _ ih1 ih2 => simp only [subst, ih1, ih2]
  | qlift _ _ _ ih1 ih2 ih3 => simp only [subst, ih1, ih2, ih3]
  | qsound _ _ _ _ ih1 ih2 ih3 ih4 => simp only [subst, ih1, ih2, ih3, ih4]

theorem subst_rename_comm (σ : Nat → Expr) (ξ : Nat → Nat) (e : Expr) :
    subst σ (rename ξ e) = subst (fun k => σ (ξ k)) e := by
  induction e generalizing σ ξ with
  | var _ | sort _ | const _ | empty | unit | star | bit | bit0 | bit1 => rfl
  | pi q dom cod ihd ihc =>
      simp only [rename, subst, ihd, ihc]
      congr 1
      apply subst_ext
      intro n
      cases n with
      | zero => rfl
      | succ k => rfl
  | lam q dom body ihd ihb =>
      simp only [rename, subst, ihd, ihb]
      congr 1
      apply subst_ext
      intro n
      cases n with
      | zero => rfl
      | succ k => rfl
  | sigma a b iha ihb =>
      simp only [rename, subst, iha, ihb]
      congr 1
      apply subst_ext
      intro n
      cases n with
      | zero => rfl
      | succ k => rfl
  | wtype a b iha ihb =>
      simp only [rename, subst, iha, ihb]
      congr 1
      apply subst_ext
      intro n
      cases n with
      | zero => rfl
      | succ k => rfl
  | app _ _ ih1 ih2 => simp only [rename, subst, ih1, ih2]
  | pair _ _ _ ih1 ih2 ih3 => simp only [rename, subst, ih1, ih2, ih3]
  | fst _ ih => simp only [rename, subst, ih]
  | snd _ ih => simp only [rename, subst, ih]
  | emptyElim _ _ ih1 ih2 => simp only [rename, subst, ih1, ih2]
  | unitElim _ _ _ ih1 ih2 ih3 => simp only [rename, subst, ih1, ih2, ih3]
  | bitElim _ _ _ _ ih1 ih2 ih3 ih4 => simp only [rename, subst, ih1, ih2, ih3, ih4]
  | sup _ _ _ ih1 ih2 ih3 => simp only [rename, subst, ih1, ih2, ih3]
  | wrec _ _ _ ih1 ih2 ih3 => simp only [rename, subst, ih1, ih2, ih3]
  | id _ _ _ ih1 ih2 ih3 => simp only [rename, subst, ih1, ih2, ih3]
  | refl _ _ ih1 ih2 => simp only [rename, subst, ih1, ih2]
  | jElim _ _ _ ih1 ih2 ih3 => simp only [rename, subst, ih1, ih2, ih3]
  | quot _ _ ih1 ih2 => simp only [rename, subst, ih1, ih2]
  | qmk _ _ ih1 ih2 => simp only [rename, subst, ih1, ih2]
  | qlift _ _ _ ih1 ih2 ih3 => simp only [rename, subst, ih1, ih2, ih3]
  | qsound _ _ _ _ ih1 ih2 ih3 ih4 => simp only [rename, subst, ih1, ih2, ih3, ih4]

theorem rename_subst_comm (ξ : Nat → Nat) (σ : Nat → Expr) (e : Expr) :
    rename ξ (subst σ e) = subst (fun k => rename ξ (σ k)) e := by
  induction e generalizing ξ σ with
  | var _ | sort _ | const _ | empty | unit | star | bit | bit0 | bit1 => rfl
  | pi q dom cod ihd ihc =>
      simp only [rename, subst, ihd, ihc]
      congr 1
      apply subst_ext
      intro n
      cases n with
      | zero => rfl
      | succ k => exact rename_shift1_upRen ξ (σ k)
  | lam q dom body ihd ihb =>
      simp only [rename, subst, ihd, ihb]
      congr 1
      apply subst_ext
      intro n
      cases n with
      | zero => rfl
      | succ k => exact rename_shift1_upRen ξ (σ k)
  | sigma a b iha ihb =>
      simp only [rename, subst, iha, ihb]
      congr 1
      apply subst_ext
      intro n
      cases n with
      | zero => rfl
      | succ k => exact rename_shift1_upRen ξ (σ k)
  | wtype a b iha ihb =>
      simp only [rename, subst, iha, ihb]
      congr 1
      apply subst_ext
      intro n
      cases n with
      | zero => rfl
      | succ k => exact rename_shift1_upRen ξ (σ k)
  | app _ _ ih1 ih2 => simp only [rename, subst, ih1, ih2]
  | pair _ _ _ ih1 ih2 ih3 => simp only [rename, subst, ih1, ih2, ih3]
  | fst _ ih => simp only [rename, subst, ih]
  | snd _ ih => simp only [rename, subst, ih]
  | emptyElim _ _ ih1 ih2 => simp only [rename, subst, ih1, ih2]
  | unitElim _ _ _ ih1 ih2 ih3 => simp only [rename, subst, ih1, ih2, ih3]
  | bitElim _ _ _ _ ih1 ih2 ih3 ih4 => simp only [rename, subst, ih1, ih2, ih3, ih4]
  | sup _ _ _ ih1 ih2 ih3 => simp only [rename, subst, ih1, ih2, ih3]
  | wrec _ _ _ ih1 ih2 ih3 => simp only [rename, subst, ih1, ih2, ih3]
  | id _ _ _ ih1 ih2 ih3 => simp only [rename, subst, ih1, ih2, ih3]
  | refl _ _ ih1 ih2 => simp only [rename, subst, ih1, ih2]
  | jElim _ _ _ ih1 ih2 ih3 => simp only [rename, subst, ih1, ih2, ih3]
  | quot _ _ ih1 ih2 => simp only [rename, subst, ih1, ih2]
  | qmk _ _ ih1 ih2 => simp only [rename, subst, ih1, ih2]
  | qlift _ _ _ ih1 ih2 ih3 => simp only [rename, subst, ih1, ih2, ih3]
  | qsound _ _ _ _ ih1 ih2 ih3 ih4 => simp only [rename, subst, ih1, ih2, ih3, ih4]

theorem subst_upSubst_shift1 (σ : Nat → Expr) (e : Expr) :
    subst (upSubst σ) (shift1 e) = shift1 (subst σ e) := by
  unfold shift1
  rw [subst_rename_comm, rename_subst_comm]
  exact subst_ext (fun _ => rfl) e

theorem subst_comp (τ σ : Nat → Expr) (e : Expr) :
    subst τ (subst σ e) = subst (fun k => subst τ (σ k)) e := by
  induction e generalizing τ σ with
  | var _ | sort _ | const _ | empty | unit | star | bit | bit0 | bit1 => rfl
  | pi q dom cod ihd ihc =>
      simp only [subst, ihd, ihc]
      congr 1
      apply subst_ext
      intro n
      cases n with
      | zero => rfl
      | succ k => exact subst_upSubst_shift1 τ (σ k)
  | lam q dom body ihd ihb =>
      simp only [subst, ihd, ihb]
      congr 1
      apply subst_ext
      intro n
      cases n with
      | zero => rfl
      | succ k => exact subst_upSubst_shift1 τ (σ k)
  | sigma a b iha ihb =>
      simp only [subst, iha, ihb]
      congr 1
      apply subst_ext
      intro n
      cases n with
      | zero => rfl
      | succ k => exact subst_upSubst_shift1 τ (σ k)
  | wtype a b iha ihb =>
      simp only [subst, iha, ihb]
      congr 1
      apply subst_ext
      intro n
      cases n with
      | zero => rfl
      | succ k => exact subst_upSubst_shift1 τ (σ k)
  | app _ _ ih1 ih2 => simp only [subst, ih1, ih2]
  | pair _ _ _ ih1 ih2 ih3 => simp only [subst, ih1, ih2, ih3]
  | fst _ ih => simp only [subst, ih]
  | snd _ ih => simp only [subst, ih]
  | emptyElim _ _ ih1 ih2 => simp only [subst, ih1, ih2]
  | unitElim _ _ _ ih1 ih2 ih3 => simp only [subst, ih1, ih2, ih3]
  | bitElim _ _ _ _ ih1 ih2 ih3 ih4 => simp only [subst, ih1, ih2, ih3, ih4]
  | sup _ _ _ ih1 ih2 ih3 => simp only [subst, ih1, ih2, ih3]
  | wrec _ _ _ ih1 ih2 ih3 => simp only [subst, ih1, ih2, ih3]
  | id _ _ _ ih1 ih2 ih3 => simp only [subst, ih1, ih2, ih3]
  | refl _ _ ih1 ih2 => simp only [subst, ih1, ih2]
  | jElim _ _ _ ih1 ih2 ih3 => simp only [subst, ih1, ih2, ih3]
  | quot _ _ ih1 ih2 => simp only [subst, ih1, ih2]
  | qmk _ _ ih1 ih2 => simp only [subst, ih1, ih2]
  | qlift _ _ _ ih1 ih2 ih3 => simp only [subst, ih1, ih2, ih3]
  | qsound _ _ _ _ ih1 ih2 ih3 ih4 => simp only [subst, ih1, ih2, ih3, ih4]

theorem subst_consSubst_shift1 (a : Expr) (σ : Nat → Expr) (e : Expr) :
    subst (consSubst a σ) (shift1 e) = subst σ e := by
  unfold shift1
  rw [subst_rename_comm]
  exact subst_ext (fun _ => rfl) e

theorem subst0_shift1 (e arg : Expr) : subst0 (shift1 e) arg = e := by
  unfold subst0
  rw [subst_consSubst_shift1]
  exact subst_var e

theorem subst_subst0 (σ : Nat → Expr) (body arg : Expr) :
    subst σ (subst0 body arg) = subst0 (subst (upSubst σ) body) (subst σ arg) := by
  unfold subst0
  rw [subst_comp, subst_comp]
  apply subst_ext
  intro n
  cases n with
  | zero => rfl
  | succ k =>
      simp only [consSubst, upSubst]
      rw [subst_consSubst_shift1, subst_var]
      rfl

theorem rename_subst0 (ξ : Nat → Nat) (body arg : Expr) :
    rename ξ (subst0 body arg) = subst0 (rename (upRen ξ) body) (rename ξ arg) := by
  unfold subst0
  rw [rename_subst_comm, subst_rename_comm]
  apply subst_ext
  intro n
  cases n with
  | zero => rfl
  | succ k => rfl

theorem subst_as_rename (ξ : Nat → Nat) (e : Expr) :
    rename ξ e = subst (fun k => Expr.var (ξ k)) e := by
  have h := subst_rename_comm Expr.var ξ e
  rw [subst_var] at h
  exact h

/-! ## Strengthening (Unshifting Non-Mentioned Index 0) -/

/-- Renaming that opens a gap at de Bruijn cutoff `k`. -/
def liftShift (k : Nat) (i : Nat) : Nat :=
  if i < k then i else i + 1

private theorem upRen_liftShift (k : Nat) :
    ∀ i, upRen (liftShift k) i = liftShift (k + 1) i
  | 0 => rfl
  | n + 1 => by
      simp only [upRen, liftShift]
      by_cases h : n < k
      · have h1 : n + 1 < k + 1 := Nat.succ_lt_succ h
        simp only [h, h1, ↓reduceIte]
      · have h1 : ¬ (n + 1 < k + 1) := fun hc => h (Nat.lt_of_succ_lt_succ hc)
        simp only [h, h1, ↓reduceIte]

/--
Attempt to strengthen an expression by removing unused binder `k` and
decrementing all indices `> k`. Returns `none` if variable `k` occurs free.
-/
def unShiftFrom (k : Nat) : Expr → Option Expr
  | .sort u => some (.sort u)
  | .var i =>
      if i < k then some (.var i)
      else if i == k then none
      else some (.var (i - 1))
  | .const name => some (.const name)
  | .pi q dom cod => do
      let dom' ← unShiftFrom k dom
      let cod' ← unShiftFrom (k + 1) cod
      some (.pi q dom' cod')
  | .lam q dom body => do
      let dom' ← unShiftFrom k dom
      let body' ← unShiftFrom (k + 1) body
      some (.lam q dom' body')
  | .app fn arg => do
      let fn' ← unShiftFrom k fn
      let arg' ← unShiftFrom k arg
      some (.app fn' arg')
  | .sigma a b => do
      let a' ← unShiftFrom k a
      let b' ← unShiftFrom (k + 1) b
      some (.sigma a' b')
  | .pair a b ty => do
      let a' ← unShiftFrom k a
      let b' ← unShiftFrom k b
      let ty' ← unShiftFrom k ty
      some (.pair a' b' ty')
  | .fst t => do
      let t' ← unShiftFrom k t
      some (.fst t')
  | .snd t => do
      let t' ← unShiftFrom k t
      some (.snd t')
  | .empty => some .empty
  | .emptyElim m p => do
      let m' ← unShiftFrom k m
      let p' ← unShiftFrom k p
      some (.emptyElim m' p')
  | .unit => some .unit
  | .star => some .star
  | .unitElim m b t => do
      let m' ← unShiftFrom k m
      let b' ← unShiftFrom k b
      let t' ← unShiftFrom k t
      some (.unitElim m' b' t')
  | .bit => some .bit
  | .bit0 => some .bit0
  | .bit1 => some .bit1
  | .bitElim m z o t => do
      let m' ← unShiftFrom k m
      let z' ← unShiftFrom k z
      let o' ← unShiftFrom k o
      let t' ← unShiftFrom k t
      some (.bitElim m' z' o' t')
  | .wtype a b => do
      let a' ← unShiftFrom k a
      let b' ← unShiftFrom (k + 1) b
      some (.wtype a' b')
  | .sup a f ty => do
      let a' ← unShiftFrom k a
      let f' ← unShiftFrom k f
      let ty' ← unShiftFrom k ty
      some (.sup a' f' ty')
  | .wrec m s t => do
      let m' ← unShiftFrom k m
      let s' ← unShiftFrom k s
      let t' ← unShiftFrom k t
      some (.wrec m' s' t')
  | .id ty l r => do
      let ty' ← unShiftFrom k ty
      let l' ← unShiftFrom k l
      let r' ← unShiftFrom k r
      some (.id ty' l' r')
  | .refl ty v => do
      let ty' ← unShiftFrom k ty
      let v' ← unShiftFrom k v
      some (.refl ty' v')
  | .jElim m b p => do
      let m' ← unShiftFrom k m
      let b' ← unShiftFrom k b
      let p' ← unShiftFrom k p
      some (.jElim m' b' p')
  | .quot c r => do
      let c' ← unShiftFrom k c
      let r' ← unShiftFrom k r
      some (.quot c' r')
  | .qmk q v => do
      let q' ← unShiftFrom k q
      let v' ← unShiftFrom k v
      some (.qmk q' v')
  | .qlift f r t => do
      let f' ← unShiftFrom k f
      let r' ← unShiftFrom k r
      let t' ← unShiftFrom k t
      some (.qlift f' r' t')
  | .qsound q l r p => do
      let q' ← unShiftFrom k q
      let l' ← unShiftFrom k l
      let r' ← unShiftFrom k r
      let p' ← unShiftFrom k p
      some (.qsound q' l' r' p')

/-- Strengthen an expression that does not mention de Bruijn index `0`. -/
def unShift0 (e : Expr) : Option Expr :=
  unShiftFrom 0 e

private theorem option_bind_eq_some {α β : Type} {o : Option α} {f : α → Option β} {y : β}
    (h : o.bind f = some y) : ∃ x, o = some x ∧ f x = some y := by
  cases o with
  | none => cases h
  | some x => exact ⟨x, rfl, h⟩

theorem unShiftFrom_sound (k : Nat) (e e' : Expr) (h : unShiftFrom k e = some e') :
    e = rename (liftShift k) e' := by
  induction e generalizing k e' with
  | sort u =>
      cases h; rfl
  | const name =>
      cases h; rfl
  | empty => cases h; rfl
  | unit => cases h; rfl
  | star => cases h; rfl
  | bit => cases h; rfl
  | bit0 => cases h; rfl
  | bit1 => cases h; rfl
  | var i =>
      unfold unShiftFrom at h
      by_cases hlt : i < k
      · simp only [hlt, ↓reduceIte] at h
        cases h
        simp only [rename, liftShift, hlt, ↓reduceIte]
      · simp only [hlt, ↓reduceIte] at h
        by_cases heq : (i == k) = true
        · simp only [heq, ↓reduceIte] at h
          cases h
        · simp only [heq, Bool.false_eq_true, ↓reduceIte] at h
          cases h
          have hne : i ≠ k := fun hc => heq (beq_iff_eq.mpr hc)
          have hgt : k < i := by omega
          have hnotlt : ¬ (i - 1 < k) := by omega
          simp only [rename, liftShift, hnotlt, ↓reduceIte]
          congr 1
          omega
  | pi q dom cod ihd ihc =>
      unfold unShiftFrom at h
      rcases option_bind_eq_some h with ⟨d', hd, h⟩
      rcases option_bind_eq_some h with ⟨c', hc, h⟩
      cases h
      simp only [rename]
      rw [ihd k d' hd, rename_ext (upRen_liftShift k), ihc (k + 1) c' hc]
  | lam q dom body ihd ihb =>
      unfold unShiftFrom at h
      rcases option_bind_eq_some h with ⟨d', hd, h⟩
      rcases option_bind_eq_some h with ⟨b', hb, h⟩
      cases h
      simp only [rename]
      rw [ihd k d' hd, rename_ext (upRen_liftShift k), ihb (k + 1) b' hb]
  | sigma a b iha ihb =>
      unfold unShiftFrom at h
      rcases option_bind_eq_some h with ⟨a', ha, h⟩
      rcases option_bind_eq_some h with ⟨b', hb, h⟩
      cases h
      simp only [rename]
      rw [iha k a' ha, rename_ext (upRen_liftShift k), ihb (k + 1) b' hb]
  | wtype a b iha ihb =>
      unfold unShiftFrom at h
      rcases option_bind_eq_some h with ⟨a', ha, h⟩
      rcases option_bind_eq_some h with ⟨b', hb, h⟩
      cases h
      simp only [rename]
      rw [iha k a' ha, rename_ext (upRen_liftShift k), ihb (k + 1) b' hb]
  | app fn arg ih1 ih2 =>
      unfold unShiftFrom at h
      rcases option_bind_eq_some h with ⟨x1, h1, h⟩
      rcases option_bind_eq_some h with ⟨x2, h2, h⟩
      cases h
      simp only [rename, ← ih1 k x1 h1, ← ih2 k x2 h2]
  | pair a b ty ih1 ih2 ih3 =>
      unfold unShiftFrom at h
      rcases option_bind_eq_some h with ⟨x1, h1, h⟩
      rcases option_bind_eq_some h with ⟨x2, h2, h⟩
      rcases option_bind_eq_some h with ⟨x3, h3, h⟩
      cases h
      simp only [rename, ← ih1 k x1 h1, ← ih2 k x2 h2, ← ih3 k x3 h3]
  | fst t ih =>
      unfold unShiftFrom at h
      rcases option_bind_eq_some h with ⟨x1, h1, h⟩
      cases h
      simp only [rename, ← ih k x1 h1]
  | snd t ih =>
      unfold unShiftFrom at h
      rcases option_bind_eq_some h with ⟨x1, h1, h⟩
      cases h
      simp only [rename, ← ih k x1 h1]
  | emptyElim m p ih1 ih2 =>
      unfold unShiftFrom at h
      rcases option_bind_eq_some h with ⟨x1, h1, h⟩
      rcases option_bind_eq_some h with ⟨x2, h2, h⟩
      cases h
      simp only [rename, ← ih1 k x1 h1, ← ih2 k x2 h2]
  | unitElim m b t ih1 ih2 ih3 =>
      unfold unShiftFrom at h
      rcases option_bind_eq_some h with ⟨x1, h1, h⟩
      rcases option_bind_eq_some h with ⟨x2, h2, h⟩
      rcases option_bind_eq_some h with ⟨x3, h3, h⟩
      cases h
      simp only [rename, ← ih1 k x1 h1, ← ih2 k x2 h2, ← ih3 k x3 h3]
  | bitElim m z o t ih1 ih2 ih3 ih4 =>
      unfold unShiftFrom at h
      rcases option_bind_eq_some h with ⟨x1, h1, h⟩
      rcases option_bind_eq_some h with ⟨x2, h2, h⟩
      rcases option_bind_eq_some h with ⟨x3, h3, h⟩
      rcases option_bind_eq_some h with ⟨x4, h4, h⟩
      cases h
      simp only [rename, ← ih1 k x1 h1, ← ih2 k x2 h2, ← ih3 k x3 h3, ← ih4 k x4 h4]
  | sup a f ty ih1 ih2 ih3 =>
      unfold unShiftFrom at h
      rcases option_bind_eq_some h with ⟨x1, h1, h⟩
      rcases option_bind_eq_some h with ⟨x2, h2, h⟩
      rcases option_bind_eq_some h with ⟨x3, h3, h⟩
      cases h
      simp only [rename, ← ih1 k x1 h1, ← ih2 k x2 h2, ← ih3 k x3 h3]
  | wrec m s t ih1 ih2 ih3 =>
      unfold unShiftFrom at h
      rcases option_bind_eq_some h with ⟨x1, h1, h⟩
      rcases option_bind_eq_some h with ⟨x2, h2, h⟩
      rcases option_bind_eq_some h with ⟨x3, h3, h⟩
      cases h
      simp only [rename, ← ih1 k x1 h1, ← ih2 k x2 h2, ← ih3 k x3 h3]
  | id ty l r ih1 ih2 ih3 =>
      unfold unShiftFrom at h
      rcases option_bind_eq_some h with ⟨x1, h1, h⟩
      rcases option_bind_eq_some h with ⟨x2, h2, h⟩
      rcases option_bind_eq_some h with ⟨x3, h3, h⟩
      cases h
      simp only [rename, ← ih1 k x1 h1, ← ih2 k x2 h2, ← ih3 k x3 h3]
  | refl ty v ih1 ih2 =>
      unfold unShiftFrom at h
      rcases option_bind_eq_some h with ⟨x1, h1, h⟩
      rcases option_bind_eq_some h with ⟨x2, h2, h⟩
      cases h
      simp only [rename, ← ih1 k x1 h1, ← ih2 k x2 h2]
  | jElim m b p ih1 ih2 ih3 =>
      unfold unShiftFrom at h
      rcases option_bind_eq_some h with ⟨x1, h1, h⟩
      rcases option_bind_eq_some h with ⟨x2, h2, h⟩
      rcases option_bind_eq_some h with ⟨x3, h3, h⟩
      cases h
      simp only [rename, ← ih1 k x1 h1, ← ih2 k x2 h2, ← ih3 k x3 h3]
  | quot c r ih1 ih2 =>
      unfold unShiftFrom at h
      rcases option_bind_eq_some h with ⟨x1, h1, h⟩
      rcases option_bind_eq_some h with ⟨x2, h2, h⟩
      cases h
      simp only [rename, ← ih1 k x1 h1, ← ih2 k x2 h2]
  | qmk q v ih1 ih2 =>
      unfold unShiftFrom at h
      rcases option_bind_eq_some h with ⟨x1, h1, h⟩
      rcases option_bind_eq_some h with ⟨x2, h2, h⟩
      cases h
      simp only [rename, ← ih1 k x1 h1, ← ih2 k x2 h2]
  | qlift f r t ih1 ih2 ih3 =>
      unfold unShiftFrom at h
      rcases option_bind_eq_some h with ⟨x1, h1, h⟩
      rcases option_bind_eq_some h with ⟨x2, h2, h⟩
      rcases option_bind_eq_some h with ⟨x3, h3, h⟩
      cases h
      simp only [rename, ← ih1 k x1 h1, ← ih2 k x2 h2, ← ih3 k x3 h3]
  | qsound q l r p ih1 ih2 ih3 ih4 =>
      unfold unShiftFrom at h
      rcases option_bind_eq_some h with ⟨x1, h1, h⟩
      rcases option_bind_eq_some h with ⟨x2, h2, h⟩
      rcases option_bind_eq_some h with ⟨x3, h3, h⟩
      rcases option_bind_eq_some h with ⟨x4, h4, h⟩
      cases h
      simp only [rename, ← ih1 k x1 h1, ← ih2 k x2 h2, ← ih3 k x3 h3, ← ih4 k x4 h4]

theorem unShift0_sound (e e' : Expr) (h : unShift0 e = some e') :
    e = shift1 e' := by
  have hs := unShiftFrom_sound 0 e e' h
  unfold shift1
  rw [hs]
  apply rename_ext
  intro i
  simp only [liftShift]
  have hnotlt : ¬ (i < 0) := Nat.not_lt_zero i
  simp only [hnotlt, ↓reduceIte]

end MicroKernel
