import MicroKernel.Preservation

/-!
# Semantic Model in Lean's Type Universe Hierarchy and Logical Consistency

Scope:
- Provides explicit Lean-universe semantic carriers (`WTree`, `Sigma`, `PUnit`,
  `PEmpty`, `Bool`, `Eq`, `Quot`) illustrating the type-theoretic semantics
  of the base micro-kernel primitives.
- Defines an erased conversion relation `QStep` / `QConv` extending `Step` with
  proof-erased `J`-reduction (`jElim m base proof ⟶ base`), proving Church-Rosser
  confluence (`qChurchRosser`) and head-form injectivity/disjointness so built-in
  `Quot.sound` and `jElim` work seamlessly together.
- Defines the universe-stratified binary type equivalence relation `EqTy u A₁ A₂ R`
  (with `QConv`-closed PERs `R` across all `ω` universe levels `u : Nat`), proving
  monotonicity, symmetry, transitivity, PER laws, and uniqueness (`eqTy_trans`,
  `eqTy_unique_any`).
- Proves the Fundamental Soundness Theorem (`typing_sound`) for `HasType` over
  all 8 primitives (`Sort`, `Pi`, `Sigma`, `Empty`, `Unit`, `Bit` with large
  elimination, `W` with `sup`/`wrec`, `Id` with `refl`/`J`, `Quot` with
  `qmk`/`qlift`/`qsound`).
- Proves **Logical Consistency** (`logical_consistency : ∀ t, ¬ HasType [] t .empty`,
  `logical_consistency_not_nonempty`) and **Bit Discrimination Soundness**
  (`no_closed_bit0_eq_bit1 : ∀ p, ¬ HasType [] p (.id .bit .bit0 .bit1)`).

Does not prove:
- Impredicative `Sort 0` (`Prop`) over all `ω` universes simultaneously (which
  is unprovable inside Lean 4 without custom axioms by Gödel's Second
  Incompleteness Theorem; see `MicroKernel.Typing`).
- Strong normalization of open or stuck terms.
-/

namespace MicroKernel

/-! ## Explicit Semantic Carriers in Lean's Type Universe Hierarchy -/

/-- Well-founded trees (`W`-types) in Lean's `Type u` universe hierarchy. -/
inductive WTree (A : Type u) (B : A → Type u) : Type u where
  | sup (shape : A) (children : B shape → WTree A B) : WTree A B

/-- Structural recursion principle on `WTree` mirroring `W-rec`. -/
def WTree.recW {A : Type u} {B : A → Type u} {P : WTree A B → Type v}
    (step : ∀ (a : A) (f : B a → WTree A B), (∀ b, P (f b)) → P (.sup a f)) :
    ∀ w, P w
  | .sup a f => step a f (fun b => WTree.recW step (f b))

/-- Exact `W-rec` β-computation law for `WTree.recW`. -/
theorem WTree.recW_sup {A : Type u} {B : A → Type u} {P : WTree A B → Type v}
    (step : ∀ (a : A) (f : B a → WTree A B), (∀ b, P (f b)) → P (.sup a f))
    (a : A) (f : B a → WTree A B) :
    WTree.recW step (.sup a f) = step a f (fun b => WTree.recW step (f b)) := rfl

/-- Canonical Lean `Type u` interpretations of the base micro-kernel type formers. -/
abbrev SemEmpty.{u} : Type u := PEmpty.{u + 1}
abbrev SemUnit.{u} : Type u := PUnit.{u + 1}
abbrev SemBit : Type := Bool
abbrev SemSigma (A : Type u) (B : A → Type v) : Type (max u v) := Sigma B
abbrev SemW (A : Type u) (B : A → Type u) : Type u := WTree A B
abbrev SemId {A : Type u} (x y : A) : Prop := Eq x y
abbrev SemQuot {A : Type u} (r : A → A → Prop) : Type u := Quot r

def semEmpty_elim {α : Sort v} (e : SemEmpty.{u}) : α := PEmpty.elim e
theorem semBit_discrim : (false : SemBit) ≠ true := Bool.false_ne_true

/-! ## Proof-Erased Reduction `QStep` and Confluence for `Quot.sound` Compatibility -/

/--
One-step reduction extended with proof-erased `J`-reduction (`jElim m base p ⟶ base`).
Used inside the semantic model so `jElim` over `qsound` reduces cleanly without
breaking Church-Rosser confluence or `bit0 ≠ bit1`.
-/
inductive QStep : Expr → Expr → Prop where
  | sortNorm (u : Level) :
      QStep (.sort u) (.sort (Level.ofNat (evalClosedLevel u)))
  | beta (q : Quantity) (dom body arg : Expr) :
      QStep (.app (.lam q dom body) arg) (subst0 body arg)
  | fstPair (a b ty : Expr) :
      QStep (.fst (.pair a b ty)) a
  | sndPair (a b ty : Expr) :
      QStep (.snd (.pair a b ty)) b
  | unitBeta (motive branch : Expr) :
      QStep (.unitElim motive branch .star) branch
  | bit0Beta (motive zBranch oBranch : Expr) :
      QStep (.bitElim motive zBranch oBranch .bit0) zBranch
  | bit1Beta (motive zBranch oBranch : Expr) :
      QStep (.bitElim motive zBranch oBranch .bit1) oBranch
  | wrecBeta (motive step a f shape pos : Expr) :
      QStep (.wrec motive step (.sup a f (.wtype shape pos)))
        (.app (.app (.app step a) f)
          (.lam .many (subst0 pos a)
            (.wrec (shift1 motive) (shift1 step) (.app (shift1 f) (.var 0)))))
  | jErased (motive base proof : Expr) :
      QStep (.jElim motive base proof) base
  | qliftBeta (fn respect quotTy val : Expr) :
      QStep (.qlift fn respect (.qmk quotTy val)) (.app fn val)
  | piDom {q dom dom' cod} : QStep dom dom' → QStep (.pi q dom cod) (.pi q dom' cod)
  | piCod {q dom cod cod'} : QStep cod cod' → QStep (.pi q dom cod) (.pi q dom cod')
  | lamDom {q dom dom' body} : QStep dom dom' → QStep (.lam q dom body) (.lam q dom' body)
  | lamBody {q dom body body'} : QStep body body' → QStep (.lam q dom body) (.lam q dom body')
  | appFn {fn fn' arg} : QStep fn fn' → QStep (.app fn arg) (.app fn' arg)
  | appArg {fn arg arg'} : QStep arg arg' → QStep (.app fn arg) (.app fn arg')
  | sigmaFst {a a' b} : QStep a a' → QStep (.sigma a b) (.sigma a' b)
  | sigmaSnd {a b b'} : QStep b b' → QStep (.sigma a b) (.sigma a b')
  | pairFst {a a' b ty} : QStep a a' → QStep (.pair a b ty) (.pair a' b ty)
  | pairSnd {a b b' ty} : QStep b b' → QStep (.pair a b ty) (.pair a b' ty)
  | pairTy {a b ty ty'} : QStep ty ty' → QStep (.pair a b ty) (.pair a b ty')
  | fstCong {t t'} : QStep t t' → QStep (.fst t) (.fst t')
  | sndCong {t t'} : QStep t t' → QStep (.snd t) (.snd t')
  | emptyElimMotive {m m' p} : QStep m m' → QStep (.emptyElim m p) (.emptyElim m' p)
  | emptyElimProof {m p p'} : QStep p p' → QStep (.emptyElim m p) (.emptyElim m p')
  | unitElimMotive {m m' b t} : QStep m m' → QStep (.unitElim m b t) (.unitElim m' b t)
  | unitElimBranch {m b b' t} : QStep b b' → QStep (.unitElim m b t) (.unitElim m b' t)
  | unitElimTarget {m b t t'} : QStep t t' → QStep (.unitElim m b t) (.unitElim m b t')
  | bitElimMotive {m m' z o t} : QStep m m' → QStep (.bitElim m z o t) (.bitElim m' z o t)
  | bitElimZero {m z z' o t} : QStep z z' → QStep (.bitElim m z o t) (.bitElim m z' o t)
  | bitElimOne {m z o o' t} : QStep o o' → QStep (.bitElim m z o t) (.bitElim m z o' t)
  | bitElimTarget {m z o t t'} : QStep t t' → QStep (.bitElim m z o t) (.bitElim m z o t')
  | wtypeShape {a a' b} : QStep a a' → QStep (.wtype a b) (.wtype a' b)
  | wtypePos {a b b'} : QStep b b' → QStep (.wtype a b) (.wtype a b')
  | supShape {a a' f ty} : QStep a a' → QStep (.sup a f ty) (.sup a' f ty)
  | supChildren {a f f' ty} : QStep f f' → QStep (.sup a f ty) (.sup a f' ty)
  | supTy {a f ty ty'} : QStep ty ty' → QStep (.sup a f ty) (.sup a f ty')
  | wrecMotive {m m' s t} : QStep m m' → QStep (.wrec m s t) (.wrec m' s t)
  | wrecStep {m s s' t} : QStep s s' → QStep (.wrec m s t) (.wrec m s' t)
  | wrecTarget {m s t t'} : QStep t t' → QStep (.wrec m s t) (.wrec m s t')
  | idTy {ty ty' l r} : QStep ty ty' → QStep (.id ty l r) (.id ty' l r)
  | idLhs {ty l l' r} : QStep l l' → QStep (.id ty l r) (.id ty l' r)
  | idRhs {ty l r r'} : QStep r r' → QStep (.id ty l r) (.id ty l r')
  | reflTy {ty ty' v} : QStep ty ty' → QStep (.refl ty v) (.refl ty' v)
  | reflVal {ty v v'} : QStep v v' → QStep (.refl ty v) (.refl ty v')
  | jElimMotive {m m' b p} : QStep m m' → QStep (.jElim m b p) (.jElim m' b p)
  | jElimBase {m b b' p} : QStep b b' → QStep (.jElim m b p) (.jElim m b' p)
  | jElimProof {m b p p'} : QStep p p' → QStep (.jElim m b p) (.jElim m b p')
  | quotCarrier {c c' r} : QStep c c' → QStep (.quot c r) (.quot c' r)
  | quotRel {c r r'} : QStep r r' → QStep (.quot c r) (.quot c r')
  | qmkTy {q q' v} : QStep q q' → QStep (.qmk q v) (.qmk q' v)
  | qmkVal {q v v'} : QStep v v' → QStep (.qmk q v) (.qmk q v')
  | qliftFn {f f' r t} : QStep f f' → QStep (.qlift f r t) (.qlift f' r t)
  | qliftRespect {f r r' t} : QStep r r' → QStep (.qlift f r t) (.qlift f r' t)
  | qliftTarget {f r t t'} : QStep t t' → QStep (.qlift f r t) (.qlift f r t')
  | qsoundTy {q q' l r p} : QStep q q' → QStep (.qsound q l r p) (.qsound q' l r p)
  | qsoundLhs {q l l' r p} : QStep l l' → QStep (.qsound q l r p) (.qsound q l' r p)
  | qsoundRhs {q l r r' p} : QStep r r' → QStep (.qsound q l r p) (.qsound q l r' p)
  | qsoundRel {q l r p p'} : QStep p p' → QStep (.qsound q l r p) (.qsound q l r p')

private inductive QMultiStep : Expr → Expr → Prop where
  | refl (e : Expr) : QMultiStep e e
  | step {a b c : Expr} : QStep a b → QMultiStep b c → QMultiStep a c

private theorem qMultiStep_single {a b : Expr} (h : QStep a b) : QMultiStep a b :=
  .step h (.refl b)

private theorem qMultiStep_trans {a b c : Expr} (h₁ : QMultiStep a b) (h₂ : QMultiStep b c) :
    QMultiStep a c := by
  induction h₁ with
  | refl _ => exact h₂
  | step hs _ ih => exact .step hs (ih h₂)

private theorem qMultiStep_lift {f : Expr → Expr}
    (hf : ∀ {x y}, QStep x y → QStep (f x) (f y))
    {a b : Expr} (h : QMultiStep a b) : QMultiStep (f a) (f b) := by
  induction h with
  | refl _ => exact .refl _
  | step hs _ ih => exact .step (hf hs) ih

private theorem qMultiStep_pi {q a a' b b'} (ha : QMultiStep a a') (hb : QMultiStep b b') :
    QMultiStep (.pi q a b) (.pi q a' b') :=
  qMultiStep_trans (qMultiStep_lift QStep.piDom ha) (qMultiStep_lift QStep.piCod hb)

private theorem qMultiStep_lam {q a a' b b'} (ha : QMultiStep a a') (hb : QMultiStep b b') :
    QMultiStep (.lam q a b) (.lam q a' b') :=
  qMultiStep_trans (qMultiStep_lift QStep.lamDom ha) (qMultiStep_lift QStep.lamBody hb)

private theorem qMultiStep_app {f f' a a'} (hf : QMultiStep f f') (ha : QMultiStep a a') :
    QMultiStep (.app f a) (.app f' a') :=
  qMultiStep_trans (qMultiStep_lift QStep.appFn hf) (qMultiStep_lift QStep.appArg ha)

private theorem qMultiStep_sigma {a a' b b'} (ha : QMultiStep a a') (hb : QMultiStep b b') :
    QMultiStep (.sigma a b) (.sigma a' b') :=
  qMultiStep_trans (qMultiStep_lift QStep.sigmaFst ha) (qMultiStep_lift QStep.sigmaSnd hb)

private theorem qMultiStep_pair {a a' b b' ty ty'}
    (ha : QMultiStep a a') (hb : QMultiStep b b') (ht : QMultiStep ty ty') :
    QMultiStep (.pair a b ty) (.pair a' b' ty') :=
  qMultiStep_trans (qMultiStep_lift QStep.pairFst ha)
    (qMultiStep_trans (qMultiStep_lift QStep.pairSnd hb) (qMultiStep_lift QStep.pairTy ht))

private theorem qMultiStep_fst {t t'} (h : QMultiStep t t') : QMultiStep (.fst t) (.fst t') :=
  qMultiStep_lift QStep.fstCong h

private theorem qMultiStep_snd {t t'} (h : QMultiStep t t') : QMultiStep (.snd t) (.snd t') :=
  qMultiStep_lift QStep.sndCong h

private theorem qMultiStep_emptyElim {m m' p p'} (hm : QMultiStep m m') (hp : QMultiStep p p') :
    QMultiStep (.emptyElim m p) (.emptyElim m' p') :=
  qMultiStep_trans (qMultiStep_lift QStep.emptyElimMotive hm) (qMultiStep_lift QStep.emptyElimProof hp)

private theorem qMultiStep_unitElim {m m' b b' t t'}
    (hm : QMultiStep m m') (hb : QMultiStep b b') (ht : QMultiStep t t') :
    QMultiStep (.unitElim m b t) (.unitElim m' b' t') :=
  qMultiStep_trans (qMultiStep_lift QStep.unitElimMotive hm)
    (qMultiStep_trans (qMultiStep_lift QStep.unitElimBranch hb) (qMultiStep_lift QStep.unitElimTarget ht))

private theorem qMultiStep_bitElim {m m' z z' o o' t t'}
    (hm : QMultiStep m m') (hz : QMultiStep z z') (ho : QMultiStep o o') (ht : QMultiStep t t') :
    QMultiStep (.bitElim m z o t) (.bitElim m' z' o' t') :=
  qMultiStep_trans (qMultiStep_lift QStep.bitElimMotive hm)
    (qMultiStep_trans (qMultiStep_lift QStep.bitElimZero hz)
      (qMultiStep_trans (qMultiStep_lift QStep.bitElimOne ho) (qMultiStep_lift QStep.bitElimTarget ht)))

private theorem qMultiStep_wtype {a a' b b'} (ha : QMultiStep a a') (hb : QMultiStep b b') :
    QMultiStep (.wtype a b) (.wtype a' b') :=
  qMultiStep_trans (qMultiStep_lift QStep.wtypeShape ha) (qMultiStep_lift QStep.wtypePos hb)

private theorem qMultiStep_sup {a a' f f' ty ty'}
    (ha : QMultiStep a a') (hf : QMultiStep f f') (ht : QMultiStep ty ty') :
    QMultiStep (.sup a f ty) (.sup a' f' ty') :=
  qMultiStep_trans (qMultiStep_lift QStep.supShape ha)
    (qMultiStep_trans (qMultiStep_lift QStep.supChildren hf) (qMultiStep_lift QStep.supTy ht))

private theorem qMultiStep_wrec {m m' s s' t t'}
    (hm : QMultiStep m m') (hs : QMultiStep s s') (ht : QMultiStep t t') :
    QMultiStep (.wrec m s t) (.wrec m' s' t') :=
  qMultiStep_trans (qMultiStep_lift QStep.wrecMotive hm)
    (qMultiStep_trans (qMultiStep_lift QStep.wrecStep hs) (qMultiStep_lift QStep.wrecTarget ht))

private theorem qMultiStep_id {ty ty' l l' r r'}
    (ht : QMultiStep ty ty') (hl : QMultiStep l l') (hr : QMultiStep r r') :
    QMultiStep (.id ty l r) (.id ty' l' r') :=
  qMultiStep_trans (qMultiStep_lift QStep.idTy ht)
    (qMultiStep_trans (qMultiStep_lift QStep.idLhs hl) (qMultiStep_lift QStep.idRhs hr))

private theorem qMultiStep_reflExpr {ty ty' v v'} (ht : QMultiStep ty ty') (hv : QMultiStep v v') :
    QMultiStep (.refl ty v) (.refl ty' v') :=
  qMultiStep_trans (qMultiStep_lift QStep.reflTy ht) (qMultiStep_lift QStep.reflVal hv)

private theorem qMultiStep_jElim {m m' b b' p p'}
    (hm : QMultiStep m m') (hb : QMultiStep b b') (hp : QMultiStep p p') :
    QMultiStep (.jElim m b p) (.jElim m' b' p') :=
  qMultiStep_trans (qMultiStep_lift QStep.jElimMotive hm)
    (qMultiStep_trans (qMultiStep_lift QStep.jElimBase hb) (qMultiStep_lift QStep.jElimProof hp))

private theorem qMultiStep_quot {c c' r r'} (hc : QMultiStep c c') (hr : QMultiStep r r') :
    QMultiStep (.quot c r) (.quot c' r') :=
  qMultiStep_trans (qMultiStep_lift QStep.quotCarrier hc) (qMultiStep_lift QStep.quotRel hr)

private theorem qMultiStep_qmk {q q' v v'} (hq : QMultiStep q q') (hv : QMultiStep v v') :
    QMultiStep (.qmk q v) (.qmk q' v') :=
  qMultiStep_trans (qMultiStep_lift QStep.qmkTy hq) (qMultiStep_lift QStep.qmkVal hv)

private theorem qMultiStep_qlift {f f' r r' t t'}
    (hf : QMultiStep f f') (hr : QMultiStep r r') (ht : QMultiStep t t') :
    QMultiStep (.qlift f r t) (.qlift f' r' t') :=
  qMultiStep_trans (qMultiStep_lift QStep.qliftFn hf)
    (qMultiStep_trans (qMultiStep_lift QStep.qliftRespect hr) (qMultiStep_lift QStep.qliftTarget ht))

private theorem qMultiStep_qsound {q q' l l' r r' p p'}
    (hq : QMultiStep q q') (hl : QMultiStep l l') (hr : QMultiStep r r') (hp : QMultiStep p p') :
    QMultiStep (.qsound q l r p) (.qsound q' l' r' p') :=
  qMultiStep_trans (qMultiStep_lift QStep.qsoundTy hq)
    (qMultiStep_trans (qMultiStep_lift QStep.qsoundLhs hl)
      (qMultiStep_trans (qMultiStep_lift QStep.qsoundRhs hr) (qMultiStep_lift QStep.qsoundRel hp)))

private inductive QParRed : Expr → Expr → Prop where
  | var (i : Nat) : QParRed (.var i) (.var i)
  | const (name : String) : QParRed (.const name) (.const name)
  | sortRefl (u : Level) : QParRed (.sort u) (.sort u)
  | sortNorm (u : Level) : QParRed (.sort u) (.sort (Level.ofNat (evalClosedLevel u)))
  | empty : QParRed .empty .empty
  | unit : QParRed .unit .unit
  | star : QParRed .star .star
  | bit : QParRed .bit .bit
  | bit0 : QParRed .bit0 .bit0
  | bit1 : QParRed .bit1 .bit1
  | pi {q dom dom' cod cod'} :
      QParRed dom dom' → QParRed cod cod' → QParRed (.pi q dom cod) (.pi q dom' cod')
  | lam {q dom dom' body body'} :
      QParRed dom dom' → QParRed body body' → QParRed (.lam q dom body) (.lam q dom' body')
  | app {fn fn' arg arg'} :
      QParRed fn fn' → QParRed arg arg' → QParRed (.app fn arg) (.app fn' arg')
  | sigma {a a' b b'} :
      QParRed a a' → QParRed b b' → QParRed (.sigma a b) (.sigma a' b')
  | pair {a a' b b' ty ty'} :
      QParRed a a' → QParRed b b' → QParRed ty ty' → QParRed (.pair a b ty) (.pair a' b' ty')
  | fst {t t'} : QParRed t t' → QParRed (.fst t) (.fst t')
  | snd {t t'} : QParRed t t' → QParRed (.snd t) (.snd t')
  | emptyElim {m m' p p'} :
      QParRed m m' → QParRed p p' → QParRed (.emptyElim m p) (.emptyElim m' p')
  | unitElim {m m' b b' t t'} :
      QParRed m m' → QParRed b b' → QParRed t t' → QParRed (.unitElim m b t) (.unitElim m' b' t')
  | bitElim {m m' z z' o o' t t'} :
      QParRed m m' → QParRed z z' → QParRed o o' → QParRed t t' →
      QParRed (.bitElim m z o t) (.bitElim m' z' o' t')
  | wtype {a a' b b'} :
      QParRed a a' → QParRed b b' → QParRed (.wtype a b) (.wtype a' b')
  | sup {a a' f f' ty ty'} :
      QParRed a a' → QParRed f f' → QParRed ty ty' → QParRed (.sup a f ty) (.sup a' f' ty')
  | wrec {m m' s s' t t'} :
      QParRed m m' → QParRed s s' → QParRed t t' → QParRed (.wrec m s t) (.wrec m' s' t')
  | id {ty ty' l l' r r'} :
      QParRed ty ty' → QParRed l l' → QParRed r r' → QParRed (.id ty l r) (.id ty' l' r')
  | refl {ty ty' v v'} :
      QParRed ty ty' → QParRed v v' → QParRed (.refl ty v) (.refl ty' v')
  | jElim {m m' b b' p p'} :
      QParRed m m' → QParRed b b' → QParRed p p' → QParRed (.jElim m b p) (.jElim m' b' p')
  | quot {c c' r r'} :
      QParRed c c' → QParRed r r' → QParRed (.quot c r) (.quot c' r')
  | qmk {q q' v v'} :
      QParRed q q' → QParRed v v' → QParRed (.qmk q v) (.qmk q' v')
  | qlift {f f' r r' t t'} :
      QParRed f f' → QParRed r r' → QParRed t t' → QParRed (.qlift f r t) (.qlift f' r' t')
  | qsound {q q' l l' r r' p p'} :
      QParRed q q' → QParRed l l' → QParRed r r' → QParRed p p' →
      QParRed (.qsound q l r p) (.qsound q' l' r' p')
  | beta {q dom body body' arg arg'} :
      QParRed body body' → QParRed arg arg' →
      QParRed (.app (.lam q dom body) arg) (subst0 body' arg')
  | fstPair {a a' b ty} : QParRed a a' → QParRed (.fst (.pair a b ty)) a'
  | sndPair {a b b' ty} : QParRed b b' → QParRed (.snd (.pair a b ty)) b'
  | unitBeta {m b b'} : QParRed b b' → QParRed (.unitElim m b .star) b'
  | bit0Beta {m z z' o} : QParRed z z' → QParRed (.bitElim m z o .bit0) z'
  | bit1Beta {m z o o'} : QParRed o o' → QParRed (.bitElim m z o .bit1) o'
  | wrecBeta {m m' s s' a a' f f' shape pos pos'} :
      QParRed m m' → QParRed s s' → QParRed a a' → QParRed f f' → QParRed pos pos' →
      QParRed (.wrec m s (.sup a f (.wtype shape pos)))
        (.app (.app (.app s' a') f')
          (.lam .many (subst0 pos' a')
            (.wrec (shift1 m') (shift1 s') (.app (shift1 f') (.var 0)))))
  | jErased {m b b' p} : QParRed b b' → QParRed (.jElim m b p) b'
  | qliftBeta {f f' r qTy v v'} :
      QParRed f f' → QParRed v v' → QParRed (.qlift f r (.qmk qTy v)) (.app f' v')

private theorem qParRed_refl (e : Expr) : QParRed e e := by
  induction e with
  | var i => exact .var i
  | const name => exact .const name
  | sort u => exact .sortRefl u
  | empty => exact .empty
  | unit => exact .unit
  | star => exact .star
  | bit => exact .bit
  | bit0 => exact .bit0
  | bit1 => exact .bit1
  | pi _ _ _ ih1 ih2 => exact .pi ih1 ih2
  | lam _ _ _ ih1 ih2 => exact .lam ih1 ih2
  | app _ _ ih1 ih2 => exact .app ih1 ih2
  | sigma _ _ ih1 ih2 => exact .sigma ih1 ih2
  | pair _ _ _ ih1 ih2 ih3 => exact .pair ih1 ih2 ih3
  | fst _ ih => exact .fst ih
  | snd _ ih => exact .snd ih
  | emptyElim _ _ ih1 ih2 => exact .emptyElim ih1 ih2
  | unitElim _ _ _ ih1 ih2 ih3 => exact .unitElim ih1 ih2 ih3
  | bitElim _ _ _ _ ih1 ih2 ih3 ih4 => exact .bitElim ih1 ih2 ih3 ih4
  | wtype _ _ ih1 ih2 => exact .wtype ih1 ih2
  | sup _ _ _ ih1 ih2 ih3 => exact .sup ih1 ih2 ih3
  | wrec _ _ _ ih1 ih2 ih3 => exact .wrec ih1 ih2 ih3
  | id _ _ _ ih1 ih2 ih3 => exact .id ih1 ih2 ih3
  | refl _ _ ih1 ih2 => exact .refl ih1 ih2
  | jElim _ _ _ ih1 ih2 ih3 => exact .jElim ih1 ih2 ih3
  | quot _ _ ih1 ih2 => exact .quot ih1 ih2
  | qmk _ _ ih1 ih2 => exact .qmk ih1 ih2
  | qlift _ _ _ ih1 ih2 ih3 => exact .qlift ih1 ih2 ih3
  | qsound _ _ _ _ ih1 ih2 ih3 ih4 => exact .qsound ih1 ih2 ih3 ih4

private theorem qStep_to_qParRed {a b : Expr} (h : QStep a b) : QParRed a b := by
  induction h with
  | sortNorm u => exact .sortNorm u
  | beta _ _ _ _ => exact .beta (qParRed_refl _) (qParRed_refl _)
  | fstPair _ _ _ => exact .fstPair (qParRed_refl _)
  | sndPair _ _ _ => exact .sndPair (qParRed_refl _)
  | unitBeta _ _ => exact .unitBeta (qParRed_refl _)
  | bit0Beta _ _ _ => exact .bit0Beta (qParRed_refl _)
  | bit1Beta _ _ _ => exact .bit1Beta (qParRed_refl _)
  | wrecBeta _ _ _ _ _ _ =>
      exact .wrecBeta (qParRed_refl _) (qParRed_refl _) (qParRed_refl _) (qParRed_refl _) (qParRed_refl _)
  | jErased _ _ _ => exact .jErased (qParRed_refl _)
  | qliftBeta _ _ _ _ => exact .qliftBeta (qParRed_refl _) (qParRed_refl _)
  | piDom _ ih => exact .pi ih (qParRed_refl _)
  | piCod _ ih => exact .pi (qParRed_refl _) ih
  | lamDom _ ih => exact .lam ih (qParRed_refl _)
  | lamBody _ ih => exact .lam (qParRed_refl _) ih
  | appFn _ ih => exact .app ih (qParRed_refl _)
  | appArg _ ih => exact .app (qParRed_refl _) ih
  | sigmaFst _ ih => exact .sigma ih (qParRed_refl _)
  | sigmaSnd _ ih => exact .sigma (qParRed_refl _) ih
  | pairFst _ ih => exact .pair ih (qParRed_refl _) (qParRed_refl _)
  | pairSnd _ ih => exact .pair (qParRed_refl _) ih (qParRed_refl _)
  | pairTy _ ih => exact .pair (qParRed_refl _) (qParRed_refl _) ih
  | fstCong _ ih => exact .fst ih
  | sndCong _ ih => exact .snd ih
  | emptyElimMotive _ ih => exact .emptyElim ih (qParRed_refl _)
  | emptyElimProof _ ih => exact .emptyElim (qParRed_refl _) ih
  | unitElimMotive _ ih => exact .unitElim ih (qParRed_refl _) (qParRed_refl _)
  | unitElimBranch _ ih => exact .unitElim (qParRed_refl _) ih (qParRed_refl _)
  | unitElimTarget _ ih => exact .unitElim (qParRed_refl _) (qParRed_refl _) ih
  | bitElimMotive _ ih => exact .bitElim ih (qParRed_refl _) (qParRed_refl _) (qParRed_refl _)
  | bitElimZero _ ih => exact .bitElim (qParRed_refl _) ih (qParRed_refl _) (qParRed_refl _)
  | bitElimOne _ ih => exact .bitElim (qParRed_refl _) (qParRed_refl _) ih (qParRed_refl _)
  | bitElimTarget _ ih => exact .bitElim (qParRed_refl _) (qParRed_refl _) (qParRed_refl _) ih
  | wtypeShape _ ih => exact .wtype ih (qParRed_refl _)
  | wtypePos _ ih => exact .wtype (qParRed_refl _) ih
  | supShape _ ih => exact .sup ih (qParRed_refl _) (qParRed_refl _)
  | supChildren _ ih => exact .sup (qParRed_refl _) ih (qParRed_refl _)
  | supTy _ ih => exact .sup (qParRed_refl _) (qParRed_refl _) ih
  | wrecMotive _ ih => exact .wrec ih (qParRed_refl _) (qParRed_refl _)
  | wrecStep _ ih => exact .wrec (qParRed_refl _) ih (qParRed_refl _)
  | wrecTarget _ ih => exact .wrec (qParRed_refl _) (qParRed_refl _) ih
  | idTy _ ih => exact .id ih (qParRed_refl _) (qParRed_refl _)
  | idLhs _ ih => exact .id (qParRed_refl _) ih (qParRed_refl _)
  | idRhs _ ih => exact .id (qParRed_refl _) (qParRed_refl _) ih
  | reflTy _ ih => exact .refl ih (qParRed_refl _)
  | reflVal _ ih => exact .refl (qParRed_refl _) ih
  | jElimMotive _ ih => exact .jElim ih (qParRed_refl _) (qParRed_refl _)
  | jElimBase _ ih => exact .jElim (qParRed_refl _) ih (qParRed_refl _)
  | jElimProof _ ih => exact .jElim (qParRed_refl _) (qParRed_refl _) ih
  | quotCarrier _ ih => exact .quot ih (qParRed_refl _)
  | quotRel _ ih => exact .quot (qParRed_refl _) ih
  | qmkTy _ ih => exact .qmk ih (qParRed_refl _)
  | qmkVal _ ih => exact .qmk (qParRed_refl _) ih
  | qliftFn _ ih => exact .qlift ih (qParRed_refl _) (qParRed_refl _)
  | qliftRespect _ ih => exact .qlift (qParRed_refl _) ih (qParRed_refl _)
  | qliftTarget _ ih => exact .qlift (qParRed_refl _) (qParRed_refl _) ih
  | qsoundTy _ ih => exact .qsound ih (qParRed_refl _) (qParRed_refl _) (qParRed_refl _)
  | qsoundLhs _ ih => exact .qsound (qParRed_refl _) ih (qParRed_refl _) (qParRed_refl _)
  | qsoundRhs _ ih => exact .qsound (qParRed_refl _) (qParRed_refl _) ih (qParRed_refl _)
  | qsoundRel _ ih => exact .qsound (qParRed_refl _) (qParRed_refl _) (qParRed_refl _) ih

private theorem qParRed_to_qMultiStep {a b : Expr} (h : QParRed a b) : QMultiStep a b := by
  induction h with
  | var _ | const _ | sortRefl _ | empty | unit | star | bit | bit0 | bit1 => exact .refl _
  | sortNorm u => exact qMultiStep_single (.sortNorm u)
  | pi _ _ ih1 ih2 => exact qMultiStep_pi ih1 ih2
  | lam _ _ ih1 ih2 => exact qMultiStep_lam ih1 ih2
  | app _ _ ih1 ih2 => exact qMultiStep_app ih1 ih2
  | sigma _ _ ih1 ih2 => exact qMultiStep_sigma ih1 ih2
  | pair _ _ _ ih1 ih2 ih3 => exact qMultiStep_pair ih1 ih2 ih3
  | fst _ ih => exact qMultiStep_fst ih
  | snd _ ih => exact qMultiStep_snd ih
  | emptyElim _ _ ih1 ih2 => exact qMultiStep_emptyElim ih1 ih2
  | unitElim _ _ _ ih1 ih2 ih3 => exact qMultiStep_unitElim ih1 ih2 ih3
  | bitElim _ _ _ _ ih1 ih2 ih3 ih4 => exact qMultiStep_bitElim ih1 ih2 ih3 ih4
  | wtype _ _ ih1 ih2 => exact qMultiStep_wtype ih1 ih2
  | sup _ _ _ ih1 ih2 ih3 => exact qMultiStep_sup ih1 ih2 ih3
  | wrec _ _ _ ih1 ih2 ih3 => exact qMultiStep_wrec ih1 ih2 ih3
  | id _ _ _ ih1 ih2 ih3 => exact qMultiStep_id ih1 ih2 ih3
  | refl _ _ ih1 ih2 => exact qMultiStep_reflExpr ih1 ih2
  | jElim _ _ _ ih1 ih2 ih3 => exact qMultiStep_jElim ih1 ih2 ih3
  | quot _ _ ih1 ih2 => exact qMultiStep_quot ih1 ih2
  | qmk _ _ ih1 ih2 => exact qMultiStep_qmk ih1 ih2
  | qlift _ _ _ ih1 ih2 ih3 => exact qMultiStep_qlift ih1 ih2 ih3
  | qsound _ _ _ _ ih1 ih2 ih3 ih4 => exact qMultiStep_qsound ih1 ih2 ih3 ih4
  | beta _ _ ihb iha =>
      exact qMultiStep_trans (qMultiStep_app (qMultiStep_lam (.refl _) ihb) iha) (qMultiStep_single (.beta _ _ _ _))
  | fstPair _ ih =>
      exact qMultiStep_trans (qMultiStep_fst (qMultiStep_pair ih (.refl _) (.refl _))) (qMultiStep_single (.fstPair _ _ _))
  | sndPair _ ih =>
      exact qMultiStep_trans (qMultiStep_snd (qMultiStep_pair (.refl _) ih (.refl _))) (qMultiStep_single (.sndPair _ _ _))
  | unitBeta _ ih =>
      exact qMultiStep_trans (qMultiStep_unitElim (.refl _) ih (.refl _)) (qMultiStep_single (.unitBeta _ _))
  | bit0Beta _ ih =>
      exact qMultiStep_trans (qMultiStep_bitElim (.refl _) ih (.refl _) (.refl _)) (qMultiStep_single (.bit0Beta _ _ _))
  | bit1Beta _ ih =>
      exact qMultiStep_trans (qMultiStep_bitElim (.refl _) (.refl _) ih (.refl _)) (qMultiStep_single (.bit1Beta _ _ _))
  | wrecBeta _ _ _ _ _ ihm ihs iha ihf ihp =>
      exact qMultiStep_trans
        (qMultiStep_wrec ihm ihs (qMultiStep_sup iha ihf (qMultiStep_wtype (.refl _) ihp)))
        (qMultiStep_single (.wrecBeta _ _ _ _ _ _))
  | jErased _ ih =>
      exact qMultiStep_trans (qMultiStep_jElim (.refl _) ih (.refl _)) (qMultiStep_single (.jErased _ _ _))
  | qliftBeta _ _ ihf ihv =>
      exact qMultiStep_trans (qMultiStep_qlift ihf (.refl _) (qMultiStep_qmk (.refl _) ihv)) (qMultiStep_single (.qliftBeta _ _ _ _))

private theorem qParRed_rename (ξ : Nat → Nat) {a b : Expr} (h : QParRed a b) :
    QParRed (rename ξ a) (rename ξ b) := by
  induction h generalizing ξ with
  | var i => exact .var (ξ i)
  | const name => exact .const name
  | sortRefl u => exact .sortRefl u
  | sortNorm u => exact .sortNorm u
  | empty => exact .empty
  | unit => exact .unit
  | star => exact .star
  | bit => exact .bit
  | bit0 => exact .bit0
  | bit1 => exact .bit1
  | pi _ _ ih1 ih2 => exact .pi (ih1 ξ) (ih2 (upRen ξ))
  | lam _ _ ih1 ih2 => exact .lam (ih1 ξ) (ih2 (upRen ξ))
  | app _ _ ih1 ih2 => exact .app (ih1 ξ) (ih2 ξ)
  | sigma _ _ ih1 ih2 => exact .sigma (ih1 ξ) (ih2 (upRen ξ))
  | pair _ _ _ ih1 ih2 ih3 => exact .pair (ih1 ξ) (ih2 ξ) (ih3 ξ)
  | fst _ ih => exact .fst (ih ξ)
  | snd _ ih => exact .snd (ih ξ)
  | emptyElim _ _ ih1 ih2 => exact .emptyElim (ih1 ξ) (ih2 ξ)
  | unitElim _ _ _ ih1 ih2 ih3 => exact .unitElim (ih1 ξ) (ih2 ξ) (ih3 ξ)
  | bitElim _ _ _ _ ih1 ih2 ih3 ih4 => exact .bitElim (ih1 ξ) (ih2 ξ) (ih3 ξ) (ih4 ξ)
  | wtype _ _ ih1 ih2 => exact .wtype (ih1 ξ) (ih2 (upRen ξ))
  | sup _ _ _ ih1 ih2 ih3 => exact .sup (ih1 ξ) (ih2 ξ) (ih3 ξ)
  | wrec _ _ _ ih1 ih2 ih3 => exact .wrec (ih1 ξ) (ih2 ξ) (ih3 ξ)
  | id _ _ _ ih1 ih2 ih3 => exact .id (ih1 ξ) (ih2 ξ) (ih3 ξ)
  | refl _ _ ih1 ih2 => exact .refl (ih1 ξ) (ih2 ξ)
  | jElim _ _ _ ih1 ih2 ih3 => exact .jElim (ih1 ξ) (ih2 ξ) (ih3 ξ)
  | quot _ _ ih1 ih2 => exact .quot (ih1 ξ) (ih2 ξ)
  | qmk _ _ ih1 ih2 => exact .qmk (ih1 ξ) (ih2 ξ)
  | qlift _ _ _ ih1 ih2 ih3 => exact .qlift (ih1 ξ) (ih2 ξ) (ih3 ξ)
  | qsound _ _ _ _ ih1 ih2 ih3 ih4 => exact .qsound (ih1 ξ) (ih2 ξ) (ih3 ξ) (ih4 ξ)
  | beta _ _ ihb iha => simp only [rename, rename_subst0]; exact .beta (ihb (upRen ξ)) (iha ξ)
  | fstPair _ ih => exact .fstPair (ih ξ)
  | sndPair _ ih => exact .sndPair (ih ξ)
  | unitBeta _ ih => exact .unitBeta (ih ξ)
  | bit0Beta _ ih => exact .bit0Beta (ih ξ)
  | bit1Beta _ ih => exact .bit1Beta (ih ξ)
  | wrecBeta _ _ _ _ _ ihm ihs iha ihf ihp =>
      simp only [rename, rename_subst0, rename_shift1_upRen, upRen]
      exact .wrecBeta (ihm ξ) (ihs ξ) (iha ξ) (ihf ξ) (ihp (upRen ξ))
  | jErased _ ih => exact .jErased (ih ξ)
  | qliftBeta _ _ ihf ihv => exact .qliftBeta (ihf ξ) (ihv ξ)

private theorem qParRed_upSubst {σ₁ σ₂ : Nat → Expr}
    (h : ∀ n, QParRed (σ₁ n) (σ₂ n)) : ∀ n, QParRed (upSubst σ₁ n) (upSubst σ₂ n)
  | 0 => .var 0
  | n + 1 => qParRed_rename (· + 1) (h n)

private theorem qParRed_subst {σ₁ σ₂ : Nat → Expr} (hσ : ∀ n, QParRed (σ₁ n) (σ₂ n))
    {a b : Expr} (h : QParRed a b) : QParRed (subst σ₁ a) (subst σ₂ b) := by
  induction h generalizing σ₁ σ₂ with
  | var i => exact hσ i
  | const name => exact .const name
  | sortRefl u => exact .sortRefl u
  | sortNorm u => exact .sortNorm u
  | empty => exact .empty
  | unit => exact .unit
  | star => exact .star
  | bit => exact .bit
  | bit0 => exact .bit0
  | bit1 => exact .bit1
  | pi _ _ ih1 ih2 => exact .pi (ih1 hσ) (ih2 (qParRed_upSubst hσ))
  | lam _ _ ih1 ih2 => exact .lam (ih1 hσ) (ih2 (qParRed_upSubst hσ))
  | app _ _ ih1 ih2 => exact .app (ih1 hσ) (ih2 hσ)
  | sigma _ _ ih1 ih2 => exact .sigma (ih1 hσ) (ih2 (qParRed_upSubst hσ))
  | pair _ _ _ ih1 ih2 ih3 => exact .pair (ih1 hσ) (ih2 hσ) (ih3 hσ)
  | fst _ ih => exact .fst (ih hσ)
  | snd _ ih => exact .snd (ih hσ)
  | emptyElim _ _ ih1 ih2 => exact .emptyElim (ih1 hσ) (ih2 hσ)
  | unitElim _ _ _ ih1 ih2 ih3 => exact .unitElim (ih1 hσ) (ih2 hσ) (ih3 hσ)
  | bitElim _ _ _ _ ih1 ih2 ih3 ih4 => exact .bitElim (ih1 hσ) (ih2 hσ) (ih3 hσ) (ih4 hσ)
  | wtype _ _ ih1 ih2 => exact .wtype (ih1 hσ) (ih2 (qParRed_upSubst hσ))
  | sup _ _ _ ih1 ih2 ih3 => exact .sup (ih1 hσ) (ih2 hσ) (ih3 hσ)
  | wrec _ _ _ ih1 ih2 ih3 => exact .wrec (ih1 hσ) (ih2 hσ) (ih3 hσ)
  | id _ _ _ ih1 ih2 ih3 => exact .id (ih1 hσ) (ih2 hσ) (ih3 hσ)
  | refl _ _ ih1 ih2 => exact .refl (ih1 hσ) (ih2 hσ)
  | jElim _ _ _ ih1 ih2 ih3 => exact .jElim (ih1 hσ) (ih2 hσ) (ih3 hσ)
  | quot _ _ ih1 ih2 => exact .quot (ih1 hσ) (ih2 hσ)
  | qmk _ _ ih1 ih2 => exact .qmk (ih1 hσ) (ih2 hσ)
  | qlift _ _ _ ih1 ih2 ih3 => exact .qlift (ih1 hσ) (ih2 hσ) (ih3 hσ)
  | qsound _ _ _ _ ih1 ih2 ih3 ih4 => exact .qsound (ih1 hσ) (ih2 hσ) (ih3 hσ) (ih4 hσ)
  | beta _ _ ihb iha => simp only [subst, subst_subst0]; exact .beta (ihb (qParRed_upSubst hσ)) (iha hσ)
  | fstPair _ ih => exact .fstPair (ih hσ)
  | sndPair _ ih => exact .sndPair (ih hσ)
  | unitBeta _ ih => exact .unitBeta (ih hσ)
  | bit0Beta _ ih => exact .bit0Beta (ih hσ)
  | bit1Beta _ ih => exact .bit1Beta (ih hσ)
  | wrecBeta _ _ _ _ _ ihm ihs iha ihf ihp =>
      simp only [subst, subst_subst0, subst_upSubst_shift1, upSubst]
      exact .wrecBeta (ihm hσ) (ihs hσ) (iha hσ) (ihf hσ) (ihp (qParRed_upSubst hσ))
  | jErased _ ih => exact .jErased (ih hσ)
  | qliftBeta _ _ ihf ihv => exact .qliftBeta (ihf hσ) (ihv hσ)

private theorem qParRed_subst0 {b b' a a' : Expr} (hb : QParRed b b') (ha : QParRed a a') :
    QParRed (subst0 b a) (subst0 b' a') := by
  apply qParRed_subst _ hb
  intro n
  cases n with
  | zero => exact ha
  | succ k => exact .var k

private def qdev : Expr → Expr
  | .sort u => .sort (Level.ofNat (evalClosedLevel u))
  | .var i => .var i
  | .const name => .const name
  | .empty => .empty
  | .unit => .unit
  | .star => .star
  | .bit => .bit
  | .bit0 => .bit0
  | .bit1 => .bit1
  | .pi q dom cod => .pi q (qdev dom) (qdev cod)
  | .lam q dom body => .lam q (qdev dom) (qdev body)
  | .app (.lam _ _ body) arg => subst0 (qdev body) (qdev arg)
  | .app fn arg => .app (qdev fn) (qdev arg)
  | .sigma a b => .sigma (qdev a) (qdev b)
  | .pair a b ty => .pair (qdev a) (qdev b) (qdev ty)
  | .fst (.pair a _ _) => qdev a
  | .fst t => .fst (qdev t)
  | .snd (.pair _ b _) => qdev b
  | .snd t => .snd (qdev t)
  | .emptyElim m p => .emptyElim (qdev m) (qdev p)
  | .unitElim _ b .star => qdev b
  | .unitElim m b t => .unitElim (qdev m) (qdev b) (qdev t)
  | .bitElim _ z _ .bit0 => qdev z
  | .bitElim _ _ o .bit1 => qdev o
  | .bitElim m z o t => .bitElim (qdev m) (qdev z) (qdev o) (qdev t)
  | .wtype a b => .wtype (qdev a) (qdev b)
  | .sup a f ty => .sup (qdev a) (qdev f) (qdev ty)
  | .wrec m s (.sup a f (.wtype _ pos)) =>
      .app (.app (.app (qdev s) (qdev a)) (qdev f))
        (.lam .many (subst0 (qdev pos) (qdev a))
          (.wrec (shift1 (qdev m)) (shift1 (qdev s)) (.app (shift1 (qdev f)) (.var 0))))
  | .wrec m s t => .wrec (qdev m) (qdev s) (qdev t)
  | .id ty l r => .id (qdev ty) (qdev l) (qdev r)
  | .refl ty v => .refl (qdev ty) (qdev v)
  | .jElim _ b _ => qdev b
  | .quot c r => .quot (qdev c) (qdev r)
  | .qmk q v => .qmk (qdev q) (qdev v)
  | .qlift f _ (.qmk _ v) => .app (qdev f) (qdev v)
  | .qlift f r t => .qlift (qdev f) (qdev r) (qdev t)
  | .qsound q l r p => .qsound (qdev q) (qdev l) (qdev r) (qdev p)

private theorem qParRed_triangle {a b : Expr} (h : QParRed a b) : QParRed b (qdev a) := by
  induction h with
  | var i => exact .var i
  | const name => exact .const name
  | sortRefl u => exact .sortNorm u
  | sortNorm _ => simp only [qdev]; exact .sortRefl _
  | empty => exact .empty
  | unit => exact .unit
  | star => exact .star
  | bit => exact .bit
  | bit0 => exact .bit0
  | bit1 => exact .bit1
  | pi _ _ ih1 ih2 => exact .pi ih1 ih2
  | lam _ _ ih1 ih2 => exact .lam ih1 ih2
  | sigma _ _ ih1 ih2 => exact .sigma ih1 ih2
  | pair _ _ _ ih1 ih2 ih3 => exact .pair ih1 ih2 ih3
  | emptyElim _ _ ih1 ih2 => exact .emptyElim ih1 ih2
  | wtype _ _ ih1 ih2 => exact .wtype ih1 ih2
  | sup _ _ _ ih1 ih2 ih3 => exact .sup ih1 ih2 ih3
  | id _ _ _ ih1 ih2 ih3 => exact .id ih1 ih2 ih3
  | refl _ _ ih1 ih2 => exact .refl ih1 ih2
  | quot _ _ ih1 ih2 => exact .quot ih1 ih2
  | qmk _ _ ih1 ih2 => exact .qmk ih1 ih2
  | qsound _ _ _ _ ih1 ih2 ih3 ih4 => exact .qsound ih1 ih2 ih3 ih4
  | app hfn _ ihfn iharg =>
      cases hfn with
      | lam _ _ =>
          cases ihfn with
          | lam _ ihbody => simp only [qdev]; exact .beta ihbody iharg
      | _ => exact .app ihfn iharg
  | fst ht iht =>
      cases ht with
      | pair _ _ _ =>
          cases iht with
          | pair iha _ _ => simp only [qdev]; exact .fstPair iha
      | _ => exact .fst iht
  | snd ht iht =>
      cases ht with
      | pair _ _ _ =>
          cases iht with
          | pair _ ihb _ => simp only [qdev]; exact .sndPair ihb
      | _ => exact .snd iht
  | unitElim _ _ ht ihm ihb iht =>
      cases ht with
      | star => simp only [qdev]; exact .unitBeta ihb
      | _ => exact .unitElim ihm ihb iht
  | bitElim _ _ _ ht ihm ihz iho iht =>
      cases ht with
      | bit0 => simp only [qdev]; exact .bit0Beta ihz
      | bit1 => simp only [qdev]; exact .bit1Beta iho
      | _ => exact .bitElim ihm ihz iho iht
  | wrec _ _ ht ihm ihs iht =>
      cases ht with
      | sup _ _ hty =>
          cases hty with
          | wtype _ _ =>
              cases iht with
              | sup iha ihf ihty =>
                  cases ihty with
                  | wtype _ ihpos => simp only [qdev]; exact .wrecBeta ihm ihs iha ihf ihpos
          | _ => exact .wrec ihm ihs iht
      | _ => exact .wrec ihm ihs iht
  | jElim _ _ _ _ ihb _ =>
      simp only [qdev]
      exact .jErased ihb
  | qlift _ _ ht ihf ihr iht =>
      cases ht with
      | qmk _ _ =>
          cases iht with
          | qmk _ ihv => simp only [qdev]; exact .qliftBeta ihf ihv
      | _ => exact .qlift ihf ihr iht
  | beta _ _ ihb iha => simp only [qdev]; exact qParRed_subst0 ihb iha
  | fstPair _ iha => simp only [qdev]; exact iha
  | sndPair _ ihb => simp only [qdev]; exact ihb
  | unitBeta _ ihb => simp only [qdev]; exact ihb
  | bit0Beta _ ihz => simp only [qdev]; exact ihz
  | bit1Beta _ iho => simp only [qdev]; exact iho
  | wrecBeta _ _ _ _ _ ihm ihs iha ihf ihp =>
      simp only [qdev]
      exact .app (.app (.app ihs iha) ihf)
        (.lam (qParRed_subst0 ihp iha)
          (.wrec (qParRed_rename (· + 1) ihm) (qParRed_rename (· + 1) ihs)
            (.app (qParRed_rename (· + 1) ihf) (.var 0))))
  | jErased _ ihb => simp only [qdev]; exact ihb
  | qliftBeta _ _ ihf ihv => simp only [qdev]; exact .app ihf ihv

private inductive QMultiPar : Expr → Expr → Prop where
  | refl (e : Expr) : QMultiPar e e
  | step {a b c : Expr} : QParRed a b → QMultiPar b c → QMultiPar a c

private theorem qMultiPar_strip {a b c : Expr} (hab : QParRed a b) (hac : QMultiPar a c) :
    ∃ d, QMultiPar b d ∧ QParRed c d := by
  induction hac generalizing b with
  | refl _ => exact ⟨b, .refl b, hab⟩
  | step h1 _ ih =>
      rcases ih (qParRed_triangle h1) with ⟨d, hmd, hcd⟩
      exact ⟨d, .step (qParRed_triangle hab) hmd, hcd⟩

private theorem qMultiPar_diamond {a b c : Expr} (hab : QMultiPar a b) (hac : QMultiPar a c) :
    ∃ d, QMultiPar b d ∧ QMultiPar c d := by
  induction hab generalizing c with
  | refl _ => exact ⟨c, hac, .refl c⟩
  | step h1 _ ih =>
      rcases qMultiPar_strip h1 hac with ⟨m, hbm, hcm⟩
      rcases ih hbm with ⟨d, hbd, hmd⟩
      exact ⟨d, hbd, .step hcm hmd⟩

private theorem qMultiStep_to_qMultiPar {a b : Expr} (h : QMultiStep a b) : QMultiPar a b := by
  induction h with
  | refl e => exact .refl e
  | step hs _ ih => exact .step (qStep_to_qParRed hs) ih

private theorem qMultiPar_to_qMultiStep {a b : Expr} (h : QMultiPar a b) : QMultiStep a b := by
  induction h with
  | refl e => exact .refl e
  | step hp _ ih => exact qMultiStep_trans (qParRed_to_qMultiStep hp) ih

private theorem qChurchRosser {a b c : Expr} (hab : QMultiStep a b) (hac : QMultiStep a c) :
    ∃ d, QMultiStep b d ∧ QMultiStep c d := by
  rcases qMultiPar_diamond (qMultiStep_to_qMultiPar hab) (qMultiStep_to_qMultiPar hac) with ⟨d, h1, h2⟩
  exact ⟨d, qMultiPar_to_qMultiStep h1, qMultiPar_to_qMultiStep h2⟩

/-- Erased joinability conversion used by the semantic PER model. -/
def QConv (a b : Expr) : Prop :=
  ∃ c, QMultiStep a c ∧ QMultiStep b c

private theorem qConv_refl (a : Expr) : QConv a a := ⟨a, .refl a, .refl a⟩
private theorem qConv_symm {a b : Expr} (h : QConv a b) : QConv b a :=
  let ⟨c, h1, h2⟩ := h; ⟨c, h2, h1⟩

private theorem qConv_trans {a b c : Expr} (h₁ : QConv a b) (h₂ : QConv b c) : QConv a c := by
  rcases h₁ with ⟨m₁, ham₁, hbm₁⟩
  rcases h₂ with ⟨m₂, hbm₂, hcm₂⟩
  rcases qChurchRosser hbm₁ hbm₂ with ⟨d, hm₁d, hm₂d⟩
  exact ⟨d, qMultiStep_trans ham₁ hm₁d, qMultiStep_trans hcm₂ hm₂d⟩

private theorem qConv_of_step {a b : Expr} (h : QStep a b) : QConv a b :=
  ⟨b, qMultiStep_single h, .refl b⟩

private theorem step_to_qStep {a b : Expr} (h : Step a b) : QStep a b := by
  induction h with
  | sortNorm u => exact .sortNorm u
  | beta q d b a => exact .beta q d b a
  | fstPair a b t => exact .fstPair a b t
  | sndPair a b t => exact .sndPair a b t
  | unitBeta m b => exact .unitBeta m b
  | bit0Beta m z o => exact .bit0Beta m z o
  | bit1Beta m z o => exact .bit1Beta m z o
  | wrecBeta m s a f sh p => exact .wrecBeta m s a f sh p
  | jBeta m b ty val => exact .jErased m b (.refl ty val)
  | qliftBeta f r q v => exact .qliftBeta f r q v
  | piDom _ ih => exact .piDom ih
  | piCod _ ih => exact .piCod ih
  | lamDom _ ih => exact .lamDom ih
  | lamBody _ ih => exact .lamBody ih
  | appFn _ ih => exact .appFn ih
  | appArg _ ih => exact .appArg ih
  | sigmaFst _ ih => exact .sigmaFst ih
  | sigmaSnd _ ih => exact .sigmaSnd ih
  | pairFst _ ih => exact .pairFst ih
  | pairSnd _ ih => exact .pairSnd ih
  | pairTy _ ih => exact .pairTy ih
  | fstCong _ ih => exact .fstCong ih
  | sndCong _ ih => exact .sndCong ih
  | emptyElimMotive _ ih => exact .emptyElimMotive ih
  | emptyElimProof _ ih => exact .emptyElimProof ih
  | unitElimMotive _ ih => exact .unitElimMotive ih
  | unitElimBranch _ ih => exact .unitElimBranch ih
  | unitElimTarget _ ih => exact .unitElimTarget ih
  | bitElimMotive _ ih => exact .bitElimMotive ih
  | bitElimZero _ ih => exact .bitElimZero ih
  | bitElimOne _ ih => exact .bitElimOne ih
  | bitElimTarget _ ih => exact .bitElimTarget ih
  | wtypeShape _ ih => exact .wtypeShape ih
  | wtypePos _ ih => exact .wtypePos ih
  | supShape _ ih => exact .supShape ih
  | supChildren _ ih => exact .supChildren ih
  | supTy _ ih => exact .supTy ih
  | wrecMotive _ ih => exact .wrecMotive ih
  | wrecStep _ ih => exact .wrecStep ih
  | wrecTarget _ ih => exact .wrecTarget ih
  | idTy _ ih => exact .idTy ih
  | idLhs _ ih => exact .idLhs ih
  | idRhs _ ih => exact .idRhs ih
  | reflTy _ ih => exact .reflTy ih
  | reflVal _ ih => exact .reflVal ih
  | jElimMotive _ ih => exact .jElimMotive ih
  | jElimBase _ ih => exact .jElimBase ih
  | jElimProof _ ih => exact .jElimProof ih
  | quotCarrier _ ih => exact .quotCarrier ih
  | quotRel _ ih => exact .quotRel ih
  | qmkTy _ ih => exact .qmkTy ih
  | qmkVal _ ih => exact .qmkVal ih
  | qliftFn _ ih => exact .qliftFn ih
  | qliftRespect _ ih => exact .qliftRespect ih
  | qliftTarget _ ih => exact .qliftTarget ih
  | qsoundTy _ ih => exact .qsoundTy ih
  | qsoundLhs _ ih => exact .qsoundLhs ih
  | qsoundRhs _ ih => exact .qsoundRhs ih
  | qsoundRel _ ih => exact .qsoundRel ih

private theorem multiStep_to_qMultiStep {a b : Expr} (h : MultiStep a b) : QMultiStep a b := by
  induction h with
  | refl e => exact .refl e
  | step hs _ ih => exact .step (step_to_qStep hs) ih

private theorem conv_to_qConv {a b : Expr} (h : Conv a b) : QConv a b :=
  let ⟨c, h1, h2⟩ := h
  ⟨c, multiStep_to_qMultiStep h1, multiStep_to_qMultiStep h2⟩

private theorem qMultiStep_rename (ξ : Nat → Nat) {a b : Expr} (h : QMultiStep a b) :
    QMultiStep (rename ξ a) (rename ξ b) := by
  induction h with
  | refl _ => exact .refl _
  | step hs _ ih => exact qMultiStep_trans (qParRed_to_qMultiStep (qParRed_rename ξ (qStep_to_qParRed hs))) ih

private theorem qMultiStep_subst_env {σ₁ σ₂ : Nat → Expr}
    (hσ : ∀ n, QMultiStep (σ₁ n) (σ₂ n)) (b : Expr) :
    QMultiStep (subst σ₁ b) (subst σ₂ b) := by
  induction b generalizing σ₁ σ₂ with
  | var i => exact hσ i
  | sort _ | const _ | empty | unit | star | bit | bit0 | bit1 => exact .refl _
  | pi _ _ _ ih1 ih2 =>
      apply qMultiStep_pi (ih1 hσ)
      apply ih2
      intro n
      cases n with
      | zero => exact .refl _
      | succ k => exact qMultiStep_rename (· + 1) (hσ k)
  | lam _ _ _ ih1 ih2 =>
      apply qMultiStep_lam (ih1 hσ)
      apply ih2
      intro n
      cases n with
      | zero => exact .refl _
      | succ k => exact qMultiStep_rename (· + 1) (hσ k)
  | sigma _ _ ih1 ih2 =>
      apply qMultiStep_sigma (ih1 hσ)
      apply ih2
      intro n
      cases n with
      | zero => exact .refl _
      | succ k => exact qMultiStep_rename (· + 1) (hσ k)
  | wtype _ _ ih1 ih2 =>
      apply qMultiStep_wtype (ih1 hσ)
      apply ih2
      intro n
      cases n with
      | zero => exact .refl _
      | succ k => exact qMultiStep_rename (· + 1) (hσ k)
  | app _ _ ih1 ih2 => exact qMultiStep_app (ih1 hσ) (ih2 hσ)
  | pair _ _ _ ih1 ih2 ih3 => exact qMultiStep_pair (ih1 hσ) (ih2 hσ) (ih3 hσ)
  | fst _ ih => exact qMultiStep_fst (ih hσ)
  | snd _ ih => exact qMultiStep_snd (ih hσ)
  | emptyElim _ _ ih1 ih2 => exact qMultiStep_emptyElim (ih1 hσ) (ih2 hσ)
  | unitElim _ _ _ ih1 ih2 ih3 => exact qMultiStep_unitElim (ih1 hσ) (ih2 hσ) (ih3 hσ)
  | bitElim _ _ _ _ ih1 ih2 ih3 ih4 => exact qMultiStep_bitElim (ih1 hσ) (ih2 hσ) (ih3 hσ) (ih4 hσ)
  | sup _ _ _ ih1 ih2 ih3 => exact qMultiStep_sup (ih1 hσ) (ih2 hσ) (ih3 hσ)
  | wrec _ _ _ ih1 ih2 ih3 => exact qMultiStep_wrec (ih1 hσ) (ih2 hσ) (ih3 hσ)
  | id _ _ _ ih1 ih2 ih3 => exact qMultiStep_id (ih1 hσ) (ih2 hσ) (ih3 hσ)
  | refl _ _ ih1 ih2 => exact qMultiStep_reflExpr (ih1 hσ) (ih2 hσ)
  | jElim _ _ _ ih1 ih2 ih3 => exact qMultiStep_jElim (ih1 hσ) (ih2 hσ) (ih3 hσ)
  | quot _ _ ih1 ih2 => exact qMultiStep_quot (ih1 hσ) (ih2 hσ)
  | qmk _ _ ih1 ih2 => exact qMultiStep_qmk (ih1 hσ) (ih2 hσ)
  | qlift _ _ _ ih1 ih2 ih3 => exact qMultiStep_qlift (ih1 hσ) (ih2 hσ) (ih3 hσ)
  | qsound _ _ _ _ ih1 ih2 ih3 ih4 => exact qMultiStep_qsound (ih1 hσ) (ih2 hσ) (ih3 hσ) (ih4 hσ)

private theorem qMultiStep_subst {σ₁ σ₂ : Nat → Expr}
    (hσ : ∀ n, QMultiStep (σ₁ n) (σ₂ n)) {a b : Expr} (hab : QMultiStep a b) :
    QMultiStep (subst σ₁ a) (subst σ₂ b) := by
  have h1 : QMultiStep (subst σ₁ a) (subst σ₁ b) := by
    induction hab with
    | refl _ => exact .refl _
    | step hs _ ih =>
        exact qMultiStep_trans
          (qParRed_to_qMultiStep (qParRed_subst (fun n => qParRed_refl (σ₁ n)) (qStep_to_qParRed hs)))
          ih
  exact qMultiStep_trans h1 (qMultiStep_subst_env hσ b)

private theorem qConv_subst0 {b b' a a' : Expr} (hb : QConv b b') (ha : QConv a a') :
    QConv (subst0 b a) (subst0 b' a') := by
  rcases hb with ⟨bc, h1, h2⟩
  rcases ha with ⟨ac, h3, h4⟩
  refine ⟨subst0 bc ac, ?_, ?_⟩
  · apply qMultiStep_subst _ h1; intro n; cases n with | zero => exact h3 | succ _ => exact .refl _
  · apply qMultiStep_subst _ h2; intro n; cases n with | zero => exact h4 | succ _ => exact .refl _

private theorem qConv_app {f f' a a'} (hf : QConv f f') (ha : QConv a a') :
    QConv (.app f a) (.app f' a') := by
  rcases hf with ⟨fc, h1, h2⟩; rcases ha with ⟨ac, h3, h4⟩
  exact ⟨.app fc ac, qMultiStep_app h1 h3, qMultiStep_app h2 h4⟩

private theorem qConv_fst {t t'} (h : QConv t t') : QConv (.fst t) (.fst t') :=
  let ⟨c, h1, h2⟩ := h; ⟨.fst c, qMultiStep_fst h1, qMultiStep_fst h2⟩

private theorem qConv_snd {t t'} (h : QConv t t') : QConv (.snd t) (.snd t') :=
  let ⟨c, h1, h2⟩ := h; ⟨.snd c, qMultiStep_snd h1, qMultiStep_snd h2⟩

private theorem qConv_unitElim {m m' b b' t t'}
    (hm : QConv m m') (hb : QConv b b') (ht : QConv t t') :
    QConv (.unitElim m b t) (.unitElim m' b' t') := by
  rcases hm with ⟨mc, h1, h2⟩; rcases hb with ⟨bc, h3, h4⟩; rcases ht with ⟨tc, h5, h6⟩
  exact ⟨.unitElim mc bc tc, qMultiStep_unitElim h1 h3 h5, qMultiStep_unitElim h2 h4 h6⟩

private theorem qConv_bitElim {m m' z z' o o' t t'}
    (hm : QConv m m') (hz : QConv z z') (ho : QConv o o') (ht : QConv t t') :
    QConv (.bitElim m z o t) (.bitElim m' z' o' t') := by
  rcases hm with ⟨mc, h1, h2⟩; rcases hz with ⟨zc, h3, h4⟩
  rcases ho with ⟨oc, h5, h6⟩; rcases ht with ⟨tc, h7, h8⟩
  exact ⟨.bitElim mc zc oc tc, qMultiStep_bitElim h1 h3 h5 h7, qMultiStep_bitElim h2 h4 h6 h8⟩

private theorem qConv_wrec {m m' s s' t t'}
    (hm : QConv m m') (hs : QConv s s') (ht : QConv t t') :
    QConv (.wrec m s t) (.wrec m' s' t') := by
  rcases hm with ⟨mc, h1, h2⟩; rcases hs with ⟨sc, h3, h4⟩; rcases ht with ⟨tc, h5, h6⟩
  exact ⟨.wrec mc sc tc, qMultiStep_wrec h1 h3 h5, qMultiStep_wrec h2 h4 h6⟩

private theorem qConv_sup {a a' f f' ty ty'}
    (ha : QConv a a') (hf : QConv f f') (ht : QConv ty ty') :
    QConv (.sup a f ty) (.sup a' f' ty') := by
  rcases ha with ⟨ac, h1, h2⟩; rcases hf with ⟨fc, h3, h4⟩; rcases ht with ⟨tc, h5, h6⟩
  exact ⟨.sup ac fc tc, qMultiStep_sup h1 h3 h5, qMultiStep_sup h2 h4 h6⟩

private theorem qConv_qlift {f f' r r' t t'}
    (hf : QConv f f') (hr : QConv r r') (ht : QConv t t') :
    QConv (.qlift f r t) (.qlift f' r' t') := by
  rcases hf with ⟨fc, h1, h2⟩; rcases hr with ⟨rc, h3, h4⟩; rcases ht with ⟨tc, h5, h6⟩
  exact ⟨.qlift fc rc tc, qMultiStep_qlift h1 h3 h5, qMultiStep_qlift h2 h4 h6⟩

/-! ## Head-Form Inversions for `QMultiStep` -/

private theorem qMultiStep_sort_inv {u : Level} {t : Expr} (h : QMultiStep (.sort u) t) :
    ∃ v, t = .sort v ∧ evalClosedLevel u = evalClosedLevel v := by
  generalize heq : Expr.sort u = s at h
  induction h generalizing u with
  | refl _ => exact ⟨u, heq.symm, rfl⟩
  | step hs _ ih =>
      subst heq
      cases hs with
      | sortNorm _ =>
          rcases ih rfl with ⟨v, htv, hev⟩
          refine ⟨v, htv, ?_⟩
          rw [← hev, evalClosedLevel_ofNat]

private theorem qMultiStep_pi_inv {q : Quantity} {a b t : Expr} (h : QMultiStep (.pi q a b) t) :
    ∃ a' b', t = .pi q a' b' ∧ QMultiStep a a' ∧ QMultiStep b b' := by
  generalize heq : Expr.pi q a b = s at h
  induction h generalizing a b with
  | refl _ => exact ⟨a, b, heq.symm, .refl a, .refl b⟩
  | step hs _ ih =>
      subst heq
      cases hs with
      | piDom hd => rcases ih rfl with ⟨a', b', ht, ha', hb'⟩; exact ⟨a', b', ht, .step hd ha', hb'⟩
      | piCod hd => rcases ih rfl with ⟨a', b', ht, ha', hb'⟩; exact ⟨a', b', ht, ha', .step hd hb'⟩

private theorem qMultiStep_sigma_inv {a b t : Expr} (h : QMultiStep (.sigma a b) t) :
    ∃ a' b', t = .sigma a' b' ∧ QMultiStep a a' ∧ QMultiStep b b' := by
  generalize heq : Expr.sigma a b = s at h
  induction h generalizing a b with
  | refl _ => exact ⟨a, b, heq.symm, .refl a, .refl b⟩
  | step hs _ ih =>
      subst heq
      cases hs with
      | sigmaFst hd => rcases ih rfl with ⟨a', b', ht, ha', hb'⟩; exact ⟨a', b', ht, .step hd ha', hb'⟩
      | sigmaSnd hd => rcases ih rfl with ⟨a', b', ht, ha', hb'⟩; exact ⟨a', b', ht, ha', .step hd hb'⟩

private theorem qMultiStep_wtype_inv {a b t : Expr} (h : QMultiStep (.wtype a b) t) :
    ∃ a' b', t = .wtype a' b' ∧ QMultiStep a a' ∧ QMultiStep b b' := by
  generalize heq : Expr.wtype a b = s at h
  induction h generalizing a b with
  | refl _ => exact ⟨a, b, heq.symm, .refl a, .refl b⟩
  | step hs _ ih =>
      subst heq
      cases hs with
      | wtypeShape hd => rcases ih rfl with ⟨a', b', ht, ha', hb'⟩; exact ⟨a', b', ht, .step hd ha', hb'⟩
      | wtypePos hd => rcases ih rfl with ⟨a', b', ht, ha', hb'⟩; exact ⟨a', b', ht, ha', .step hd hb'⟩

private theorem qMultiStep_sup_inv {a f ty t : Expr} (h : QMultiStep (.sup a f ty) t) :
    ∃ a' f' ty', t = .sup a' f' ty' ∧ QMultiStep a a' ∧ QMultiStep f f' ∧ QMultiStep ty ty' := by
  generalize heq : Expr.sup a f ty = s at h
  induction h generalizing a f ty with
  | refl _ => exact ⟨a, f, ty, heq.symm, .refl a, .refl f, .refl ty⟩
  | step hs _ ih =>
      subst heq
      cases hs with
      | supShape hd => rcases ih rfl with ⟨a', f', ty', ht, h1, h2, h3⟩; exact ⟨a', f', ty', ht, .step hd h1, h2, h3⟩
      | supChildren hd => rcases ih rfl with ⟨a', f', ty', ht, h1, h2, h3⟩; exact ⟨a', f', ty', ht, h1, .step hd h2, h3⟩
      | supTy hd => rcases ih rfl with ⟨a', f', ty', ht, h1, h2, h3⟩; exact ⟨a', f', ty', ht, h1, h2, .step hd h3⟩

private theorem qMultiStep_id_inv {ty l r t : Expr} (h : QMultiStep (.id ty l r) t) :
    ∃ ty' l' r', t = .id ty' l' r' ∧ QMultiStep ty ty' ∧ QMultiStep l l' ∧ QMultiStep r r' := by
  generalize heq : Expr.id ty l r = s at h
  induction h generalizing ty l r with
  | refl _ => exact ⟨ty, l, r, heq.symm, .refl ty, .refl l, .refl r⟩
  | step hs _ ih =>
      subst heq
      cases hs with
      | idTy hd => rcases ih rfl with ⟨ty', l', r', ht, h1, h2, h3⟩; exact ⟨ty', l', r', ht, .step hd h1, h2, h3⟩
      | idLhs hd => rcases ih rfl with ⟨ty', l', r', ht, h1, h2, h3⟩; exact ⟨ty', l', r', ht, h1, .step hd h2, h3⟩
      | idRhs hd => rcases ih rfl with ⟨ty', l', r', ht, h1, h2, h3⟩; exact ⟨ty', l', r', ht, h1, h2, .step hd h3⟩

private theorem qMultiStep_quot_inv {c r t : Expr} (h : QMultiStep (.quot c r) t) :
    ∃ c' r', t = .quot c' r' ∧ QMultiStep c c' ∧ QMultiStep r r' := by
  generalize heq : Expr.quot c r = s at h
  induction h generalizing c r with
  | refl _ => exact ⟨c, r, heq.symm, .refl c, .refl r⟩
  | step hs _ ih =>
      subst heq
      cases hs with
      | quotCarrier hd => rcases ih rfl with ⟨c', r', ht, h1, h2⟩; exact ⟨c', r', ht, .step hd h1, h2⟩
      | quotRel hd => rcases ih rfl with ⟨c', r', ht, h1, h2⟩; exact ⟨c', r', ht, h1, .step hd h2⟩

private theorem qMultiStep_qmk_inv {q v t : Expr} (h : QMultiStep (.qmk q v) t) :
    ∃ q' v', t = .qmk q' v' ∧ QMultiStep q q' ∧ QMultiStep v v' := by
  generalize heq : Expr.qmk q v = s at h
  induction h generalizing q v with
  | refl _ => exact ⟨q, v, heq.symm, .refl q, .refl v⟩
  | step hs _ ih =>
      subst heq
      cases hs with
      | qmkTy hd => rcases ih rfl with ⟨q', v', ht, h1, h2⟩; exact ⟨q', v', ht, .step hd h1, h2⟩
      | qmkVal hd => rcases ih rfl with ⟨q', v', ht, h1, h2⟩; exact ⟨q', v', ht, h1, .step hd h2⟩

private theorem qMultiStep_empty_inv {t : Expr} (h : QMultiStep .empty t) : t = .empty := by
  cases h with | refl => rfl | step hs _ => cases hs

private theorem qMultiStep_unit_inv {t : Expr} (h : QMultiStep .unit t) : t = .unit := by
  cases h with | refl => rfl | step hs _ => cases hs

private theorem qMultiStep_bit_inv {t : Expr} (h : QMultiStep .bit t) : t = .bit := by
  cases h with | refl => rfl | step hs _ => cases hs

private theorem qMultiStep_bit0_inv {t : Expr} (h : QMultiStep .bit0 t) : t = .bit0 := by
  cases h with | refl => rfl | step hs _ => cases hs

private theorem qMultiStep_bit1_inv {t : Expr} (h : QMultiStep .bit1 t) : t = .bit1 := by
  cases h with | refl => rfl | step hs _ => cases hs

private theorem qConv_bit0_ne_bit1 : ¬ QConv .bit0 .bit1 := by
  rintro ⟨c, h1, h2⟩
  rw [qMultiStep_bit0_inv h1] at h2
  have := qMultiStep_bit1_inv h2
  cases this

private theorem qConv_sup_inj {a₁ f₁ ty₁ a₂ f₂ ty₂ : Expr}
    (h : QConv (.sup a₁ f₁ ty₁) (.sup a₂ f₂ ty₂)) :
    QConv a₁ a₂ ∧ QConv f₁ f₂ ∧ QConv ty₁ ty₂ := by
  rcases h with ⟨c, h1, h2⟩
  rcases qMultiStep_sup_inv h1 with ⟨a₁', f₁', ty₁', hc1, ha1, hf1, ht1⟩
  rcases qMultiStep_sup_inv h2 with ⟨a₂', f₂', ty₂', hc2, ha2, hf2, ht2⟩
  rw [hc1] at hc2
  cases hc2
  exact ⟨⟨a₁', ha1, ha2⟩, ⟨f₁', hf1, hf2⟩, ⟨ty₁', ht1, ht2⟩⟩

private theorem qConv_qmk_inj {q₁ v₁ q₂ v₂ : Expr}
    (h : QConv (.qmk q₁ v₁) (.qmk q₂ v₂)) :
    QConv q₁ q₂ ∧ QConv v₁ v₂ := by
  rcases h with ⟨c, h1, h2⟩
  rcases qMultiStep_qmk_inv h1 with ⟨q₁', v₁', hc1, hq1, hv1⟩
  rcases qMultiStep_qmk_inv h2 with ⟨q₂', v₂', hc2, hq2, hv2⟩
  rw [hc1] at hc2
  cases hc2
  exact ⟨⟨q₁', hq1, hq2⟩, ⟨v₁', hv1, hv2⟩⟩

private theorem qConv_pi_inj {q₁ q₂ : Quantity} {d₁ c₁ d₂ c₂ : Expr}
    (h : QConv (.pi q₁ d₁ c₁) (.pi q₂ d₂ c₂)) :
    q₁ = q₂ ∧ QConv d₁ d₂ ∧ QConv c₁ c₂ := by
  rcases h with ⟨w, m1, m2⟩
  rcases qMultiStep_pi_inv m1 with ⟨d₁', c₁', h1, hd1, hc1⟩
  rcases qMultiStep_pi_inv m2 with ⟨d₂', c₂', h2, hd2, hc2⟩
  rw [h1] at h2; cases h2
  exact ⟨rfl, ⟨d₁', hd1, hd2⟩, ⟨c₁', hc1, hc2⟩⟩

private theorem qConv_sigma_inj {a₁ b₁ a₂ b₂ : Expr}
    (h : QConv (.sigma a₁ b₁) (.sigma a₂ b₂)) :
    QConv a₁ a₂ ∧ QConv b₁ b₂ := by
  rcases h with ⟨w, m1, m2⟩
  rcases qMultiStep_sigma_inv m1 with ⟨a₁', b₁', h1, ha1, hb1⟩
  rcases qMultiStep_sigma_inv m2 with ⟨a₂', b₂', h2, ha2, hb2⟩
  rw [h1] at h2; cases h2
  exact ⟨⟨a₁', ha1, ha2⟩, ⟨b₁', hb1, hb2⟩⟩

private theorem qConv_wtype_inj {a₁ b₁ a₂ b₂ : Expr}
    (h : QConv (.wtype a₁ b₁) (.wtype a₂ b₂)) :
    QConv a₁ a₂ ∧ QConv b₁ b₂ := by
  rcases h with ⟨w, m1, m2⟩
  rcases qMultiStep_wtype_inv m1 with ⟨a₁', b₁', h1, ha1, hb1⟩
  rcases qMultiStep_wtype_inv m2 with ⟨a₂', b₂', h2, ha2, hb2⟩
  rw [h1] at h2; cases h2
  exact ⟨⟨a₁', ha1, ha2⟩, ⟨b₁', hb1, hb2⟩⟩

private theorem qConv_id_inj {t₁ l₁ r₁ t₂ l₂ r₂ : Expr}
    (h : QConv (.id t₁ l₁ r₁) (.id t₂ l₂ r₂)) :
    QConv t₁ t₂ ∧ QConv l₁ l₂ ∧ QConv r₁ r₂ := by
  rcases h with ⟨w, m1, m2⟩
  rcases qMultiStep_id_inv m1 with ⟨t₁', l₁', r₁', h1, ht1, hl1, hr1⟩
  rcases qMultiStep_id_inv m2 with ⟨t₂', l₂', r₂', h2, ht2, hl2, hr2⟩
  rw [h1] at h2; cases h2
  exact ⟨⟨t₁', ht1, ht2⟩, ⟨l₁', hl1, hl2⟩, ⟨r₁', hr1, hr2⟩⟩

private theorem qConv_quot_inj {c₁ r₁ c₂ r₂ : Expr}
    (h : QConv (.quot c₁ r₁) (.quot c₂ r₂)) :
    QConv c₁ c₂ ∧ QConv r₁ r₂ := by
  rcases h with ⟨w, m1, m2⟩
  rcases qMultiStep_quot_inv m1 with ⟨c₁', r₁', h1, hc1, hr1⟩
  rcases qMultiStep_quot_inv m2 with ⟨c₂', r₂', h2, hc2, hr2⟩
  rw [h1] at h2; cases h2
  exact ⟨⟨c₁', hc1, hc2⟩, ⟨r₁', hr1, hr2⟩⟩

/-! ## Universe-Stratified Binary Type Equivalence and PER Model -/

/-- A binary relation on expressions representing a semantic type's PER. -/
abbrev Per := Expr → Expr → Prop

/-- Partial equivalence relation closed under erased conversion `QConv`. -/
structure IsPer (R : Per) : Prop where
  symm : ∀ {a b}, R a b → R b a
  trans : ∀ {a b c}, R a b → R b c → R a c
  qconv : ∀ {a a' b b'}, QConv a a' → QConv b b' → R a b → R a' b'

private theorem isPer_refl_left {R : Per} (hR : IsPer R) {a b : Expr} (hab : R a b) : R a a :=
  hR.trans hab (hR.symm hab)

private theorem isPer_refl_right {R : Per} (hR : IsPer R) {a b : Expr} (hab : R a b) : R b b :=
  hR.trans (hR.symm hab) hab

/-- Well-founded tree PER interpreting `W (x : A). B(x)`. -/
inductive WPer (R_A : Per) (F_B : Expr → Per) : Per where
  | sup (e₁ e₂ a₁ a₂ f₁ f₂ sh₁ pos₁ sh₂ pos₂ : Expr)
        (hc1 : QConv e₁ (.sup a₁ f₁ (.wtype sh₁ pos₁)))
        (hc2 : QConv e₂ (.sup a₂ f₂ (.wtype sh₂ pos₂)))
        (ha : R_A a₁ a₂)
        (hf : ∀ b₁ b₂, F_B a₁ b₁ b₂ → WPer R_A F_B (.app f₁ b₁) (.app f₂ b₂)) :
        WPer R_A F_B e₁ e₂

private theorem wPer_isPer {R_A : Per} {F_B : Expr → Per}
    (hRA : IsPer R_A)
    (hFB : ∀ a, R_A a a → IsPer (F_B a))
    (hext : ∀ a₁ a₂, R_A a₁ a₂ → F_B a₁ = F_B a₂) :
    IsPer (WPer R_A F_B) where
  symm := by
    intro x y h
    induction h with
    | sup e₁ e₂ a₁ a₂ f₁ f₂ sh₁ pos₁ sh₂ pos₂ hc1 hc2 ha _ ih =>
        refine .sup e₂ e₁ a₂ a₁ f₂ f₁ sh₂ pos₂ sh₁ pos₁ hc2 hc1 (hRA.symm ha) ?_
        intro b₁ b₂ hb
        rw [← hext a₁ a₂ ha] at hb
        exact ih b₂ b₁ ((hFB a₁ (isPer_refl_left hRA ha)).symm hb)
  trans := by
    intro x y z h1 h2
    induction h1 generalizing z with
    | sup e₁ e₂ a₁ a₂ f₁ f₂ sh₁ pos₁ sh₂ pos₂ hc1 hc2 ha _ ih =>
        cases h2 with
        | sup _ _ a₂' a₃ f₂' f₃ sh₂' pos₂' sh₃ pos₃ hc2' hc3 ha' hf' =>
            rcases qConv_sup_inj (qConv_trans (qConv_symm hc2) hc2') with ⟨ha2_eq, hf2_eq, _⟩
            have ha12' : R_A a₁ a₂' := hRA.qconv (qConv_refl a₁) ha2_eq ha
            have ha13 : R_A a₁ a₃ := hRA.trans ha12' ha'
            refine .sup e₁ z a₁ a₃ f₁ f₃ sh₁ pos₁ sh₃ pos₃ hc1 hc3 ha13 ?_
            intro b₁ b₂ hb
            have hFB_a1 := hFB a₁ (isPer_refl_left hRA ha)
            have hb22 : F_B a₁ b₂ b₂ := isPer_refl_right hFB_a1 hb
            have hb22' : F_B a₂' b₂ b₂ := by rw [← hext a₁ a₂' ha12']; exact hb22
            have hstep2 := hf' b₂ b₂ hb22'
            have hstep2_q : WPer R_A F_B (.app f₂ b₂) (.app f₃ b₂) := by
              cases hstep2 with
              | sup _ _ x₁ x₂ g₁ g₂ s1 p1 s2 p2 u1 u2 hx hg =>
                  exact .sup _ _ x₁ x₂ g₁ g₂ s1 p1 s2 p2
                    (qConv_trans (qConv_app hf2_eq (qConv_refl b₂)) u1) u2 hx hg
            exact ih b₁ b₂ hb hstep2_q
  qconv := by
    intro a a' b b' ha hb h
    cases h with
    | sup _ _ a₁ a₂ f₁ f₂ sh₁ pos₁ sh₂ pos₂ hc1 hc2 ha' hf =>
        exact .sup a' b' a₁ a₂ f₁ f₂ sh₁ pos₁ sh₂ pos₂
          (qConv_trans (qConv_symm ha) hc1) (qConv_trans (qConv_symm hb) hc2) ha' hf

private theorem wPer_ext {R₁ R₂ : Per} {F₁ F₂ : Expr → Per}
    (hR : R₁ = R₂) (hF : ∀ a, R₁ a a → F₁ a = F₂ a) (hR1 : IsPer R₁) :
    WPer R₁ F₁ = WPer R₂ F₂ := by
  subst hR
  funext e₁ e₂
  apply propext
  constructor
  · intro h
    induction h with
    | sup e₁ e₂ a₁ a₂ f₁ f₂ sh₁ pos₁ sh₂ pos₂ hc1 hc2 ha _ ih =>
        refine .sup e₁ e₂ a₁ a₂ f₁ f₂ sh₁ pos₁ sh₂ pos₂ hc1 hc2 ha ?_
        intro b₁ b₂ hb
        rw [← hF a₁ (isPer_refl_left hR1 ha)] at hb
        exact ih b₁ b₂ hb
  · intro h
    induction h with
    | sup e₁ e₂ a₁ a₂ f₁ f₂ sh₁ pos₁ sh₂ pos₂ hc1 hc2 ha _ ih =>
        refine .sup e₁ e₂ a₁ a₂ f₁ f₂ sh₁ pos₁ sh₂ pos₂ hc1 hc2 ha ?_
        intro b₁ b₂ hb
        rw [hF a₁ (isPer_refl_left hR1 ha)] at hb
        exact ih b₁ b₂ hb

/-- Equivalence closure of `R_c` and the semantic relation `F_rel` for `Quot`. -/
inductive QuotEquiv (R_c : Per) (F_rel : Expr → Expr → Per) : Per where
  | base {a₁ a₂} : R_c a₁ a₂ → QuotEquiv R_c F_rel a₁ a₂
  | rel {a₁ a₂ p} : R_c a₁ a₁ → R_c a₂ a₂ → F_rel a₁ a₂ p p → QuotEquiv R_c F_rel a₁ a₂
  | symm {a₁ a₂} : QuotEquiv R_c F_rel a₁ a₂ → QuotEquiv R_c F_rel a₂ a₁
  | trans {a₁ a₂ a₃} : QuotEquiv R_c F_rel a₁ a₂ → QuotEquiv R_c F_rel a₂ a₃ → QuotEquiv R_c F_rel a₁ a₃

/-- PER interpreting `Quot c rel`. -/
def QuotPer (R_c : Per) (F_rel : Expr → Expr → Per) : Per :=
  fun q₁ q₂ => ∃ Q₁ Q₂ a₁ a₂, QConv q₁ (.qmk Q₁ a₁) ∧ QConv q₂ (.qmk Q₂ a₂) ∧ QuotEquiv R_c F_rel a₁ a₂

private theorem quotEquiv_dom {R_c : Per} {F_rel : Expr → Expr → Per} (hRc : IsPer R_c)
    {a₁ a₂ : Expr} (h : QuotEquiv R_c F_rel a₁ a₂) :
    R_c a₁ a₁ ∧ R_c a₂ a₂ := by
  induction h with
  | base hr => exact ⟨isPer_refl_left hRc hr, isPer_refl_right hRc hr⟩
  | rel h1 h2 _ => exact ⟨h1, h2⟩
  | symm _ ih => exact ⟨ih.2, ih.1⟩
  | trans _ _ ih1 ih2 => exact ⟨ih1.1, ih2.2⟩

private theorem quotPer_isPer {R_c : Per} {F_rel : Expr → Expr → Per} (hRc : IsPer R_c) :
    IsPer (QuotPer R_c F_rel) where
  symm := by
    rintro q₁ q₂ ⟨Q₁, Q₂, a₁, a₂, h1, h2, heq⟩
    exact ⟨Q₂, Q₁, a₂, a₁, h2, h1, .symm heq⟩
  trans := by
    rintro q₁ q₂ q₃ ⟨Q₁, Q₂, a₁, a₂, h1, h2, heq1⟩ ⟨Q₂', Q₃, a₂', a₃, h2', h3, heq2⟩
    have ha2_eq := (qConv_qmk_inj (qConv_trans (qConv_symm h2) h2')).2
    have ha2_r : R_c a₂ a₂ := (quotEquiv_dom hRc heq1).2
    have ha2_rel : R_c a₂ a₂' := hRc.qconv (qConv_refl a₂) ha2_eq ha2_r
    exact ⟨Q₁, Q₃, a₁, a₃, h1, h3, .trans heq1 (.trans (.base ha2_rel) heq2)⟩
  qconv := by
    rintro q₁ q₁' q₂ q₂' h1 h2 ⟨Q₁, Q₂, a₁, a₂, hc1, hc2, heq⟩
    exact ⟨Q₁, Q₂, a₁, a₂, qConv_trans (qConv_symm h1) hc1, qConv_trans (qConv_symm h2) hc2, heq⟩

private theorem quotPer_ext {R₁ R₂ : Per} {F₁ F₂ : Expr → Expr → Per}
    (hR : R₁ = R₂) (hF : ∀ x y, R₁ x x → R₁ y y → F₁ x y = F₂ x y) :
    QuotPer R₁ F₁ = QuotPer R₂ F₂ := by
  subst hR
  have heq_iff : ∀ a₁ a₂, QuotEquiv R₁ F₁ a₁ a₂ ↔ QuotEquiv R₁ F₂ a₁ a₂ := by
    intro a₁ a₂
    constructor
    · intro h
      induction h with
      | base hr => exact .base hr
      | rel h1 h2 hp => rw [hF _ _ h1 h2] at hp; exact .rel h1 h2 hp
      | symm _ ih => exact .symm ih
      | trans _ _ ih1 ih2 => exact .trans ih1 ih2
    · intro h
      induction h with
      | base hr => exact .base hr
      | rel h1 h2 hp => rw [← hF _ _ h1 h2] at hp; exact .rel h1 h2 hp
      | symm _ ih => exact .symm ih
      | trans _ _ ih1 ih2 => exact .trans ih1 ih2
  funext q₁ q₂
  apply propext
  unfold QuotPer
  constructor
  · rintro ⟨Q₁, Q₂, a₁, a₂, h1, h2, h⟩; exact ⟨Q₁, Q₂, a₁, a₂, h1, h2, (heq_iff a₁ a₂).mp h⟩
  · rintro ⟨Q₁, Q₂, a₁, a₂, h1, h2, h⟩; exact ⟨Q₁, Q₂, a₁, a₂, h1, h2, (heq_iff a₁ a₂).mpr h⟩

/-- One universe level of the binary type equivalence and PER interpretation. -/
inductive EqTyStep (prev : Nat → Expr → Expr → Per → Prop) (u : Nat)
    : Expr → Expr → Per → Prop where
  | sort (A₁ A₂ : Expr) (k₁ k₂ : Level)
      (hlt : evalClosedLevel k₁ < u) (hk : evalClosedLevel k₁ = evalClosedLevel k₂)
      (hc₁ : QConv A₁ (.sort k₁)) (hc₂ : QConv A₂ (.sort k₂)) :
      EqTyStep prev u A₁ A₂ (fun T₁ T₂ => ∃ R, prev (evalClosedLevel k₁) T₁ T₂ R)
  | empty (A₁ A₂ : Expr) (hpos : 1 ≤ u) (hc₁ : QConv A₁ .empty) (hc₂ : QConv A₂ .empty) :
      EqTyStep prev u A₁ A₂ (fun _ _ => False)
  | unit (A₁ A₂ : Expr) (hpos : 1 ≤ u) (hc₁ : QConv A₁ .unit) (hc₂ : QConv A₂ .unit) :
      EqTyStep prev u A₁ A₂ (fun e₁ e₂ => QConv e₁ .star ∧ QConv e₂ .star)
  | bit (A₁ A₂ : Expr) (hpos : 1 ≤ u) (hc₁ : QConv A₁ .bit) (hc₂ : QConv A₂ .bit) :
      EqTyStep prev u A₁ A₂
        (fun e₁ e₂ => (QConv e₁ .bit0 ∧ QConv e₂ .bit0) ∨ (QConv e₁ .bit1 ∧ QConv e₂ .bit1))
  | pi (A₁ A₂ : Expr) (q : Quantity) (dom₁ cod₁ dom₂ cod₂ : Expr)
      (R_dom : Per) (F_cod : Expr → Per)
      (hc₁ : QConv A₁ (.pi q dom₁ cod₁)) (hc₂ : QConv A₂ (.pi q dom₂ cod₂))
      (hdom : EqTyStep prev u dom₁ dom₂ R_dom)
      (hcod : ∀ a₁ a₂, R_dom a₁ a₂ → EqTyStep prev u (subst0 cod₁ a₁) (subst0 cod₂ a₂) (F_cod a₁))
      (hext : ∀ a₁ a₂, R_dom a₁ a₂ → F_cod a₁ = F_cod a₂) :
      EqTyStep prev u A₁ A₂ (fun f₁ f₂ => ∀ a₁ a₂, R_dom a₁ a₂ → F_cod a₁ (.app f₁ a₁) (.app f₂ a₂))
  | sigma (A₁ A₂ : Expr) (a₁ b₁ a₂ b₂ : Expr)
      (R_fst : Per) (F_snd : Expr → Per)
      (hc₁ : QConv A₁ (.sigma a₁ b₁)) (hc₂ : QConv A₂ (.sigma a₂ b₂))
      (hfst : EqTyStep prev u a₁ a₂ R_fst)
      (hsnd : ∀ x₁ x₂, R_fst x₁ x₂ → EqTyStep prev u (subst0 b₁ x₁) (subst0 b₂ x₂) (F_snd x₁))
      (hext : ∀ x₁ x₂, R_fst x₁ x₂ → F_snd x₁ = F_snd x₂) :
      EqTyStep prev u A₁ A₂ (fun p₁ p₂ => R_fst (.fst p₁) (.fst p₂) ∧ F_snd (.fst p₁) (.snd p₁) (.snd p₂))
  | wtype (A₁ A₂ : Expr) (sh₁ pos₁ sh₂ pos₂ : Expr)
      (R_sh : Per) (F_pos : Expr → Per)
      (hpos : 1 ≤ u)
      (hc₁ : QConv A₁ (.wtype sh₁ pos₁)) (hc₂ : QConv A₂ (.wtype sh₂ pos₂))
      (hsh : EqTyStep prev u sh₁ sh₂ R_sh)
      (hpos_ty : ∀ x₁ x₂, R_sh x₁ x₂ → EqTyStep prev u (subst0 pos₁ x₁) (subst0 pos₂ x₂) (F_pos x₁))
      (hext : ∀ x₁ x₂, R_sh x₁ x₂ → F_pos x₁ = F_pos x₂) :
      EqTyStep prev u A₁ A₂ (WPer R_sh F_pos)
  | id (A₁ A₂ : Expr) (ty₁ l₁ r₁ ty₂ l₂ r₂ : Expr) (R_ty : Per)
      (hc₁ : QConv A₁ (.id ty₁ l₁ r₁)) (hc₂ : QConv A₂ (.id ty₂ l₂ r₂))
      (hty : EqTyStep prev u ty₁ ty₂ R_ty)
      (hl : R_ty l₁ l₂) (hr : R_ty r₁ r₂) :
      EqTyStep prev u A₁ A₂ (fun _ _ => R_ty l₁ r₁)
  | quot (A₁ A₂ : Expr) (c₁ rel₁ c₂ rel₂ : Expr)
      (R_c : Per) (F_rel : Expr → Expr → Per)
      (hc₁ : QConv A₁ (.quot c₁ rel₁)) (hc₂ : QConv A₂ (.quot c₂ rel₂))
      (hcar : EqTyStep prev u c₁ c₂ R_c)
      (hrel : ∀ x₁ x₂ y₁ y₂, R_c x₁ x₂ → R_c y₁ y₂ →
        EqTyStep prev u (.app (.app rel₁ x₁) y₁) (.app (.app rel₂ x₂) y₂) (F_rel x₁ y₁))
      (hext : ∀ x₁ x₂ y₁ y₂, R_c x₁ x₂ → R_c y₁ y₂ → F_rel x₁ y₁ = F_rel x₂ y₂) :
      EqTyStep prev u A₁ A₂ (QuotPer R_c F_rel)

/-- Stratified semantic equivalence of types across all `ω` universe levels `u : Nat`. -/
def EqTy : Nat → Expr → Expr → Per → Prop
  | 0 => EqTyStep (fun _ _ _ _ => False) 0
  | u + 1 => EqTyStep (fun k => if k ≤ u then EqTy k else fun _ _ _ => False) (u + 1)

private def eqPrevOf : Nat → (Nat → Expr → Expr → Per → Prop)
  | 0 => fun _ _ _ _ => False
  | u + 1 => fun k => if k ≤ u then EqTy k else fun _ _ _ => False

private theorem eqTy_eq_step (u : Nat) : EqTy u = EqTyStep (eqPrevOf u) u := by
  cases u <;> simp only [EqTy, eqPrevOf]

private theorem eqPrevOf_lt {u k : Nat} (hlt : k < u) : eqPrevOf u k = EqTy k := by
  cases u with
  | zero => omega
  | succ m =>
      have hle : k ≤ m := by omega
      simp only [eqPrevOf, hle, ↓reduceIte]

private theorem eqTyStep_qconv {prev : Nat → Expr → Expr → Per → Prop} {u : Nat}
    {A₁ A₁' A₂ A₂' : Expr} {R : Per}
    (hc1 : QConv A₁ A₁') (hc2 : QConv A₂ A₂') (h : EqTyStep prev u A₁ A₂ R) :
    EqTyStep prev u A₁' A₂' R := by
  cases h with
  | sort _ _ k₁ k₂ hlt hk h1 h2 =>
      exact .sort A₁' A₂' k₁ k₂ hlt hk (qConv_trans (qConv_symm hc1) h1) (qConv_trans (qConv_symm hc2) h2)
  | empty _ _ hpos h1 h2 =>
      exact .empty A₁' A₂' hpos (qConv_trans (qConv_symm hc1) h1) (qConv_trans (qConv_symm hc2) h2)
  | unit _ _ hpos h1 h2 =>
      exact .unit A₁' A₂' hpos (qConv_trans (qConv_symm hc1) h1) (qConv_trans (qConv_symm hc2) h2)
  | bit _ _ hpos h1 h2 =>
      exact .bit A₁' A₂' hpos (qConv_trans (qConv_symm hc1) h1) (qConv_trans (qConv_symm hc2) h2)
  | pi _ _ q d₁ c₁ d₂ c₂ Rd Fc h1 h2 hd hc he =>
      exact .pi A₁' A₂' q d₁ c₁ d₂ c₂ Rd Fc
        (qConv_trans (qConv_symm hc1) h1) (qConv_trans (qConv_symm hc2) h2) hd hc he
  | sigma _ _ a₁ b₁ a₂ b₂ Rf Fs h1 h2 hf hs he =>
      exact .sigma A₁' A₂' a₁ b₁ a₂ b₂ Rf Fs
        (qConv_trans (qConv_symm hc1) h1) (qConv_trans (qConv_symm hc2) h2) hf hs he
  | wtype _ _ s₁ p₁ s₂ p₂ Rs Fp hp h1 h2 hs hpt he =>
      exact .wtype A₁' A₂' s₁ p₁ s₂ p₂ Rs Fp hp
        (qConv_trans (qConv_symm hc1) h1) (qConv_trans (qConv_symm hc2) h2) hs hpt he
  | id _ _ t₁ l₁ r₁ t₂ l₂ r₂ Rt h1 h2 ht hl hr =>
      exact .id A₁' A₂' t₁ l₁ r₁ t₂ l₂ r₂ Rt
        (qConv_trans (qConv_symm hc1) h1) (qConv_trans (qConv_symm hc2) h2) ht hl hr
  | quot _ _ c₁ r₁ c₂ r₂ Rc Fr h1 h2 hc hr he =>
      exact .quot A₁' A₂' c₁ r₁ c₂ r₂ Rc Fr
        (qConv_trans (qConv_symm hc1) h1) (qConv_trans (qConv_symm hc2) h2) hc hr he

private theorem eqTy_qconv {u : Nat} {A₁ A₁' A₂ A₂' : Expr} {R : Per}
    (hc1 : QConv A₁ A₁') (hc2 : QConv A₂ A₂') (h : EqTy u A₁ A₂ R) : EqTy u A₁' A₂' R := by
  rw [eqTy_eq_step] at h ⊢
  exact eqTyStep_qconv hc1 hc2 h

private theorem eqTy_mono {u₁ u₂ : Nat} (hle : u₁ ≤ u₂) {A₁ A₂ : Expr} {R : Per}
    (h : EqTy u₁ A₁ A₂ R) : EqTy u₂ A₁ A₂ R := by
  rw [eqTy_eq_step] at h ⊢
  induction h with
  | sort A₁ A₂ k₁ k₂ hlt hk h1 h2 =>
      have hlt2 := Nat.lt_of_lt_of_le hlt hle
      have hp1 := eqPrevOf_lt hlt
      have hp2 := eqPrevOf_lt hlt2
      have hsort := EqTyStep.sort (prev := eqPrevOf u₂) (u := u₂) A₁ A₂ k₁ k₂ hlt2 hk h1 h2
      rw [hp1]; rw [hp2] at hsort; exact hsort
  | empty A₁ A₂ hp h1 h2 => exact .empty A₁ A₂ (Nat.le_trans hp hle) h1 h2
  | unit A₁ A₂ hp h1 h2 => exact .unit A₁ A₂ (Nat.le_trans hp hle) h1 h2
  | bit A₁ A₂ hp h1 h2 => exact .bit A₁ A₂ (Nat.le_trans hp hle) h1 h2
  | pi A₁ A₂ q d₁ c₁ d₂ c₂ Rd Fc h1 h2 _ _ he ihd ihc =>
      exact .pi A₁ A₂ q d₁ c₁ d₂ c₂ Rd Fc h1 h2 ihd ihc he
  | sigma A₁ A₂ a₁ b₁ a₂ b₂ Rf Fs h1 h2 _ _ he ihf ihs =>
      exact .sigma A₁ A₂ a₁ b₁ a₂ b₂ Rf Fs h1 h2 ihf ihs he
  | wtype A₁ A₂ s₁ p₁ s₂ p₂ Rs Fp hp h1 h2 _ _ he ihs ihp =>
      exact .wtype A₁ A₂ s₁ p₁ s₂ p₂ Rs Fp (Nat.le_trans hp hle) h1 h2 ihs ihp he
  | id A₁ A₂ t₁ l₁ r₁ t₂ l₂ r₂ Rt h1 h2 _ hl hr iht =>
      exact .id A₁ A₂ t₁ l₁ r₁ t₂ l₂ r₂ Rt h1 h2 iht hl hr
  | quot A₁ A₂ c₁ r₁ c₂ r₂ Rc Fr h1 h2 _ _ he ihc ihr =>
      exact .quot A₁ A₂ c₁ r₁ c₂ r₂ Rc Fr h1 h2 ihc ihr he

/-! ## Simultaneous PER, Symmetry, and Transitivity-Uniqueness by Strong Induction on `u` -/

private theorem eqTyStep_isPer {u : Nat}
    (ih_symm : ∀ k, k < u → ∀ A₁ A₂ R, EqTy k A₁ A₂ R → EqTy k A₂ A₁ R)
    (ih_trans : ∀ k, k < u → ∀ A₁ A₂ A₃ R₁ R₂, EqTy k A₁ A₂ R₁ → EqTy k A₂ A₃ R₂ → EqTy k A₁ A₃ R₁ ∧ R₁ = R₂)
    {A₁ A₂ : Expr} {R : Per} (h : EqTyStep (eqPrevOf u) u A₁ A₂ R) :
    IsPer R := by
  induction h with
  | sort _ _ k₁ _ hlt _ _ _ =>
      rw [eqPrevOf_lt hlt]
      refine ⟨?_, ?_, ?_⟩
      · rintro T₁ T₂ ⟨S, h1⟩; exact ⟨S, ih_symm _ hlt _ _ _ h1⟩
      · rintro T₁ T₂ T₃ ⟨S₁, h1⟩ ⟨S₂, h2⟩
        exact ⟨S₁, (ih_trans _ hlt _ _ _ _ _ h1 h2).1⟩
      · rintro T₁ T₁' T₂ T₂' hc1 hc2 ⟨S, h1⟩
        exact ⟨S, eqTy_qconv hc1 hc2 h1⟩
  | empty _ _ _ _ _ =>
      exact ⟨fun h => False.elim h, fun h _ => False.elim h, fun _ _ h => False.elim h⟩
  | unit _ _ _ _ _ =>
      refine ⟨fun ⟨h1, h2⟩ => ⟨h2, h1⟩, fun ⟨h1, _⟩ ⟨_, h4⟩ => ⟨h1, h4⟩, ?_⟩
      intro a a' b b' ha hb ⟨h1, h2⟩
      exact ⟨qConv_trans (qConv_symm ha) h1, qConv_trans (qConv_symm hb) h2⟩
  | bit _ _ _ _ _ =>
      refine ⟨?_, ?_, ?_⟩
      · rintro a b (⟨h1, h2⟩ | ⟨h1, h2⟩)
        · exact Or.inl ⟨h2, h1⟩
        · exact Or.inr ⟨h2, h1⟩
      · rintro a b c (⟨h1, h2⟩ | ⟨h1, h2⟩) (⟨h3, h4⟩ | ⟨h3, h4⟩)
        · exact Or.inl ⟨h1, h4⟩
        · exact False.elim (qConv_bit0_ne_bit1 (qConv_trans (qConv_symm h2) h3))
        · exact False.elim (qConv_bit0_ne_bit1 (qConv_trans (qConv_symm h3) h2))
        · exact Or.inr ⟨h1, h4⟩
      · rintro a a' b b' ha hb (⟨h1, h2⟩ | ⟨h1, h2⟩)
        · exact Or.inl ⟨qConv_trans (qConv_symm ha) h1, qConv_trans (qConv_symm hb) h2⟩
        · exact Or.inr ⟨qConv_trans (qConv_symm ha) h1, qConv_trans (qConv_symm hb) h2⟩
  | pi _ _ _ _ _ _ _ R_dom F_cod _ _ _ _ hext ihdom ihcod =>
      refine ⟨?_, ?_, ?_⟩
      · intro f₁ f₂ hf a₁ a₂ ha
        have hstep := hf a₂ a₁ (ihdom.symm ha)
        rw [← hext a₁ a₂ ha] at hstep
        exact (ihcod a₁ a₂ ha).symm hstep
      · intro f₁ f₂ f₃ h12 h23 a₁ a₂ ha
        have ha22 := isPer_refl_right ihdom ha
        have h1 := h12 a₁ a₂ ha
        have h2 := h23 a₂ a₂ ha22
        rw [← hext a₁ a₂ ha] at h2
        exact (ihcod a₁ a₂ ha).trans h1 h2
      · intro f₁ f₁' f₂ f₂' hf1 hf2 hf a₁ a₂ ha
        exact (ihcod a₁ a₂ ha).qconv (qConv_app hf1 (qConv_refl a₁)) (qConv_app hf2 (qConv_refl a₂)) (hf a₁ a₂ ha)
  | sigma _ _ _ _ _ _ R_fst F_snd _ _ _ _ hext ihfst ihsnd =>
      refine ⟨?_, ?_, ?_⟩
      · intro p₁ p₂ ⟨h1, h2⟩
        refine ⟨ihfst.symm h1, ?_⟩
        rw [← hext _ _ h1]
        exact (ihsnd _ _ h1).symm h2
      · intro p₁ p₂ p₃ ⟨h1, h2⟩ ⟨h3, h4⟩
        refine ⟨ihfst.trans h1 h3, ?_⟩
        rw [← hext _ _ h1] at h4
        exact (ihsnd _ _ h1).trans h2 h4
      · intro p₁ p₁' p₂ p₂' hp1 hp2 ⟨h1, h2⟩
        have hfst' := ihfst.qconv (qConv_fst hp1) (qConv_fst hp2) h1
        have h11' : R_fst (.fst p₁) (.fst p₁') :=
          ihfst.qconv (qConv_refl _) (qConv_fst hp1) (isPer_refl_left ihfst h1)
        refine ⟨hfst', ?_⟩
        rw [← hext _ _ h11']
        exact (ihsnd _ _ h1).qconv (qConv_snd hp1) (qConv_snd hp2) h2
  | wtype _ _ _ _ _ _ _ _ _ _ _ _ _ hext ihsh ihpos =>
      exact wPer_isPer ihsh (fun a ha => ihpos a a ha) hext
  | id _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ =>
      exact ⟨fun h => h, fun h _ => h, fun _ _ h => h⟩
  | quot _ _ _ _ _ _ _ _ _ _ _ _ _ ihcar _ =>
      exact quotPer_isPer ihcar

private theorem eqTyStep_symm {u : Nat}
    (ih_symm : ∀ k, k < u → ∀ A₁ A₂ R, EqTy k A₁ A₂ R → EqTy k A₂ A₁ R)
    (ih_trans : ∀ k, k < u → ∀ A₁ A₂ A₃ R₁ R₂, EqTy k A₁ A₂ R₁ → EqTy k A₂ A₃ R₂ → EqTy k A₁ A₃ R₁ ∧ R₁ = R₂)
    {A₁ A₂ : Expr} {R : Per} (h : EqTyStep (eqPrevOf u) u A₁ A₂ R) :
    EqTyStep (eqPrevOf u) u A₂ A₁ R := by
  induction h with
  | sort A₁ A₂ k₁ k₂ hlt hk h1 h2 =>
      have hlt2 : evalClosedLevel k₂ < u := by rw [← hk]; exact hlt
      have hsort := EqTyStep.sort (prev := eqPrevOf u) (u := u) A₂ A₁ k₂ k₁ hlt2 hk.symm h2 h1
      rw [← hk] at hsort
      exact hsort
  | empty A₁ A₂ hp h1 h2 => exact .empty A₂ A₁ hp h2 h1
  | unit A₁ A₂ hp h1 h2 => exact .unit A₂ A₁ hp h2 h1
  | bit A₁ A₂ hp h1 h2 => exact .bit A₂ A₁ hp h2 h1
  | pi A₁ A₂ q d₁ c₁ d₂ c₂ Rd Fc h1 h2 hd _ he ihd ihc =>
      have hRd_per := eqTyStep_isPer ih_symm ih_trans hd
      refine .pi A₂ A₁ q d₂ c₂ d₁ c₁ Rd Fc h2 h1 ihd ?_ he
      intro a₁ a₂ ha
      rw [he a₁ a₂ ha]
      exact ihc a₂ a₁ (hRd_per.symm ha)
  | sigma A₁ A₂ a₁ b₁ a₂ b₂ Rf Fs h1 h2 hf _ he ihf ihs =>
      have hRf_per := eqTyStep_isPer ih_symm ih_trans hf
      refine .sigma A₂ A₁ a₂ b₂ a₁ b₁ Rf Fs h2 h1 ihf ?_ he
      intro x₁ x₂ hx
      rw [he x₁ x₂ hx]
      exact ihs x₂ x₁ (hRf_per.symm hx)
  | wtype A₁ A₂ s₁ p₁ s₂ p₂ Rs Fp hp h1 h2 hs _ he ihs ihp =>
      have hRs_per := eqTyStep_isPer ih_symm ih_trans hs
      refine .wtype A₂ A₁ s₂ p₂ s₁ p₁ Rs Fp hp h2 h1 ihs ?_ he
      intro x₁ x₂ hx
      rw [he x₁ x₂ hx]
      exact ihp x₂ x₁ (hRs_per.symm hx)
  | id A₁ A₂ t₁ l₁ r₁ t₂ l₂ r₂ Rt h1 h2 ht hl hr iht =>
      have hRt_per := eqTyStep_isPer ih_symm ih_trans ht
      have hiff : (fun _ _ : Expr => Rt l₁ r₁) = (fun _ _ : Expr => Rt l₂ r₂) := by
        funext _ _
        apply propext
        exact ⟨fun h => hRt_per.trans (hRt_per.symm hl) (hRt_per.trans h hr),
               fun h => hRt_per.trans hl (hRt_per.trans h (hRt_per.symm hr))⟩
      rw [hiff]
      exact .id A₂ A₁ t₂ l₂ r₂ t₁ l₁ r₁ Rt h2 h1 iht (hRt_per.symm hl) (hRt_per.symm hr)
  | quot A₁ A₂ c₁ r₁ c₂ r₂ Rc Fr h1 h2 hc _ he ihc ihr =>
      have hRc_per := eqTyStep_isPer ih_symm ih_trans hc
      refine .quot A₂ A₁ c₂ r₂ c₁ r₁ Rc Fr h2 h1 ihc ?_ he
      intro x₁ x₂ y₁ y₂ hx hy
      rw [he x₁ x₂ y₁ y₂ hx hy]
      exact ihr x₂ x₁ y₂ y₁ (hRc_per.symm hx) (hRc_per.symm hy)

private theorem eqTyStep_trans {u : Nat}
    (ih_symm : ∀ k, k < u → ∀ A₁ A₂ R, EqTy k A₁ A₂ R → EqTy k A₂ A₁ R)
    (ih_trans : ∀ k, k < u → ∀ A₁ A₂ A₃ R₁ R₂, EqTy k A₁ A₂ R₁ → EqTy k A₂ A₃ R₂ → EqTy k A₁ A₃ R₁ ∧ R₁ = R₂)
    {A₁ A₂ A₃ : Expr} {R₁ R₂ : Per}
    (h₁ : EqTyStep (eqPrevOf u) u A₁ A₂ R₁) (h₂ : EqTyStep (eqPrevOf u) u A₂ A₃ R₂) :
    EqTyStep (eqPrevOf u) u A₁ A₃ R₁ ∧ R₁ = R₂ := by
  induction h₁ generalizing A₃ R₂ with
  | sort A₁ A₂ k₁ k₂ hlt₁ hk₁ hc₁ hc₂ =>
      cases h₂ with
      | sort _ A₃ k₂' k₃ _ hk₂ hc₂' hc₃ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_sort_inv m1 with ⟨v₁, hv₁, hev₁⟩
          rcases qMultiStep_sort_inv m2 with ⟨v₂, hv₂, hev₂⟩
          rw [hv₁] at hv₂; cases hv₂
          have hk2_eq : evalClosedLevel k₂ = evalClosedLevel k₂' := hev₁.trans hev₂.symm
          have hk12' : evalClosedLevel k₁ = evalClosedLevel k₂' := hk₁.trans hk2_eq
          refine ⟨.sort A₁ A₃ k₁ k₃ hlt₁ (hk12'.trans hk₂) hc₁ hc₃, ?_⟩
          rw [hk12']
      | empty _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_sort_inv m1 with ⟨_, h1, _⟩; rw [qMultiStep_empty_inv m2] at h1; cases h1
      | unit _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_sort_inv m1 with ⟨_, h1, _⟩; rw [qMultiStep_unit_inv m2] at h1; cases h1
      | bit _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_sort_inv m1 with ⟨_, h1, _⟩; rw [qMultiStep_bit_inv m2] at h1; cases h1
      | pi _ _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_sort_inv m1 with ⟨_, h1, _⟩; rcases qMultiStep_pi_inv m2 with ⟨_, _, h2, _, _⟩
          rw [h1] at h2; cases h2
      | sigma _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_sort_inv m1 with ⟨_, h1, _⟩; rcases qMultiStep_sigma_inv m2 with ⟨_, _, h2, _, _⟩
          rw [h1] at h2; cases h2
      | wtype _ _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_sort_inv m1 with ⟨_, h1, _⟩; rcases qMultiStep_wtype_inv m2 with ⟨_, _, h2, _, _⟩
          rw [h1] at h2; cases h2
      | id _ _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_sort_inv m1 with ⟨_, h1, _⟩; rcases qMultiStep_id_inv m2 with ⟨_, _, _, h2, _, _, _⟩
          rw [h1] at h2; cases h2
      | quot _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_sort_inv m1 with ⟨_, h1, _⟩; rcases qMultiStep_quot_inv m2 with ⟨_, _, h2, _, _⟩
          rw [h1] at h2; cases h2
  | empty A₁ A₂ hp hc₁ hc₂ =>
      cases h₂ with
      | empty _ A₃ _ _ hc₃ => exact ⟨.empty A₁ A₃ hp hc₁ hc₃, rfl⟩
      | sort _ _ _ _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_sort_inv m2 with ⟨_, h2, _⟩; rw [qMultiStep_empty_inv m1] at h2; cases h2
      | unit _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          have h1 := qMultiStep_empty_inv m1; have h2 := qMultiStep_unit_inv m2; rw [h1] at h2; cases h2
      | bit _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          have h1 := qMultiStep_empty_inv m1; have h2 := qMultiStep_bit_inv m2; rw [h1] at h2; cases h2
      | pi _ _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_pi_inv m2 with ⟨_, _, h2, _, _⟩; rw [qMultiStep_empty_inv m1] at h2; cases h2
      | sigma _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_sigma_inv m2 with ⟨_, _, h2, _, _⟩; rw [qMultiStep_empty_inv m1] at h2; cases h2
      | wtype _ _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_wtype_inv m2 with ⟨_, _, h2, _, _⟩; rw [qMultiStep_empty_inv m1] at h2; cases h2
      | id _ _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_id_inv m2 with ⟨_, _, _, h2, _, _, _⟩; rw [qMultiStep_empty_inv m1] at h2; cases h2
      | quot _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_quot_inv m2 with ⟨_, _, h2, _, _⟩; rw [qMultiStep_empty_inv m1] at h2; cases h2
  | unit A₁ A₂ hp hc₁ hc₂ =>
      cases h₂ with
      | unit _ A₃ _ _ hc₃ => exact ⟨.unit A₁ A₃ hp hc₁ hc₃, rfl⟩
      | sort _ _ _ _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_sort_inv m2 with ⟨_, h2, _⟩; rw [qMultiStep_unit_inv m1] at h2; cases h2
      | empty _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          have h1 := qMultiStep_unit_inv m1; have h2 := qMultiStep_empty_inv m2; rw [h1] at h2; cases h2
      | bit _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          have h1 := qMultiStep_unit_inv m1; have h2 := qMultiStep_bit_inv m2; rw [h1] at h2; cases h2
      | pi _ _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_pi_inv m2 with ⟨_, _, h2, _, _⟩; rw [qMultiStep_unit_inv m1] at h2; cases h2
      | sigma _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_sigma_inv m2 with ⟨_, _, h2, _, _⟩; rw [qMultiStep_unit_inv m1] at h2; cases h2
      | wtype _ _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_wtype_inv m2 with ⟨_, _, h2, _, _⟩; rw [qMultiStep_unit_inv m1] at h2; cases h2
      | id _ _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_id_inv m2 with ⟨_, _, _, h2, _, _, _⟩; rw [qMultiStep_unit_inv m1] at h2; cases h2
      | quot _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_quot_inv m2 with ⟨_, _, h2, _, _⟩; rw [qMultiStep_unit_inv m1] at h2; cases h2
  | bit A₁ A₂ hp hc₁ hc₂ =>
      cases h₂ with
      | bit _ A₃ _ _ hc₃ => exact ⟨.bit A₁ A₃ hp hc₁ hc₃, rfl⟩
      | sort _ _ _ _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_sort_inv m2 with ⟨_, h2, _⟩; rw [qMultiStep_bit_inv m1] at h2; cases h2
      | empty _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          have h1 := qMultiStep_bit_inv m1; have h2 := qMultiStep_empty_inv m2; rw [h1] at h2; cases h2
      | unit _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          have h1 := qMultiStep_bit_inv m1; have h2 := qMultiStep_unit_inv m2; rw [h1] at h2; cases h2
      | pi _ _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_pi_inv m2 with ⟨_, _, h2, _, _⟩; rw [qMultiStep_bit_inv m1] at h2; cases h2
      | sigma _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_sigma_inv m2 with ⟨_, _, h2, _, _⟩; rw [qMultiStep_bit_inv m1] at h2; cases h2
      | wtype _ _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_wtype_inv m2 with ⟨_, _, h2, _, _⟩; rw [qMultiStep_bit_inv m1] at h2; cases h2
      | id _ _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_id_inv m2 with ⟨_, _, _, h2, _, _, _⟩; rw [qMultiStep_bit_inv m1] at h2; cases h2
      | quot _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_quot_inv m2 with ⟨_, _, h2, _, _⟩; rw [qMultiStep_bit_inv m1] at h2; cases h2
  | pi A₁ A₂ q d₁ c₁ d₂ c₂ Rd₁ Fc₁ hc₁ hc₂ hd₁ _ he₁ ihd ihc =>
      cases h₂ with
      | pi _ A₃ q' d₂' c₂' d₃ c₃ Rd₂ Fc₂ hc₂' hc₃ hd₂ hc2 he₂ =>
          rcases qConv_pi_inj (qConv_trans (qConv_symm hc₂) hc₂') with ⟨hq, hd2_eq, hc2_eq⟩
          subst hq
          rcases ihd (eqTyStep_qconv (qConv_symm hd2_eq) (qConv_refl _) hd₂) with ⟨hd13, hRd_eq⟩
          subst hRd_eq
          have hRd_per := eqTyStep_isPer ih_symm ih_trans hd₁
          have hcod13 : ∀ a₁ a₂, Rd₁ a₁ a₂ →
              EqTyStep (eqPrevOf u) u (subst0 c₁ a₁) (subst0 c₃ a₂) (Fc₁ a₁) ∧ Fc₁ a₁ = Fc₂ a₁ := by
            intro a₁ a₂ ha
            have ha22 := isPer_refl_right hRd_per ha
            have hc2_step := eqTyStep_qconv (qConv_symm (qConv_subst0 hc2_eq (qConv_refl a₂))) (qConv_refl _) (hc2 a₂ a₂ ha22)
            rcases ihc a₁ a₂ ha hc2_step with ⟨htr, hfeq⟩
            rw [← he₂ a₁ a₂ ha] at hfeq
            exact ⟨htr, hfeq⟩
          refine ⟨.pi A₁ A₃ q d₁ c₁ d₃ c₃ Rd₁ Fc₁ hc₁ hc₃ hd13 (fun a₁ a₂ ha => (hcod13 a₁ a₂ ha).1) he₁, ?_⟩
          funext f₁ f₂
          apply propext
          constructor
          · intro hf a₁ a₂ ha; rw [← (hcod13 a₁ a₂ ha).2]; exact hf a₁ a₂ ha
          · intro hf a₁ a₂ ha; rw [(hcod13 a₁ a₂ ha).2]; exact hf a₁ a₂ ha
      | sort _ _ _ _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_pi_inv m1 with ⟨_, _, h1, _, _⟩; rcases qMultiStep_sort_inv m2 with ⟨_, h2, _⟩
          rw [h1] at h2; cases h2
      | empty _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_pi_inv m1 with ⟨_, _, h1, _, _⟩; rw [qMultiStep_empty_inv m2] at h1; cases h1
      | unit _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_pi_inv m1 with ⟨_, _, h1, _, _⟩; rw [qMultiStep_unit_inv m2] at h1; cases h1
      | bit _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_pi_inv m1 with ⟨_, _, h1, _, _⟩; rw [qMultiStep_bit_inv m2] at h1; cases h1
      | sigma _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_pi_inv m1 with ⟨_, _, h1, _, _⟩; rcases qMultiStep_sigma_inv m2 with ⟨_, _, h2, _, _⟩
          rw [h1] at h2; cases h2
      | wtype _ _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_pi_inv m1 with ⟨_, _, h1, _, _⟩; rcases qMultiStep_wtype_inv m2 with ⟨_, _, h2, _, _⟩
          rw [h1] at h2; cases h2
      | id _ _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_pi_inv m1 with ⟨_, _, h1, _, _⟩; rcases qMultiStep_id_inv m2 with ⟨_, _, _, h2, _, _, _⟩
          rw [h1] at h2; cases h2
      | quot _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_pi_inv m1 with ⟨_, _, h1, _, _⟩; rcases qMultiStep_quot_inv m2 with ⟨_, _, h2, _, _⟩
          rw [h1] at h2; cases h2
  | sigma A₁ A₂ a₁ b₁ a₂ b₂ Rf₁ Fs₁ hc₁ hc₂ hf₁ _ he₁ ihf ihs =>
      cases h₂ with
      | sigma _ A₃ a₂' b₂' a₃ b₃ Rf₂ Fs₂ hc₂' hc₃ hf₂ hs₂ he₂ =>
          rcases qConv_sigma_inj (qConv_trans (qConv_symm hc₂) hc₂') with ⟨ha2_eq, hb2_eq⟩
          rcases ihf (eqTyStep_qconv (qConv_symm ha2_eq) (qConv_refl _) hf₂) with ⟨hf13, hRf_eq⟩
          subst hRf_eq
          have hRf_per := eqTyStep_isPer ih_symm ih_trans hf₁
          have hsnd13 : ∀ x₁ x₂, Rf₁ x₁ x₂ →
              EqTyStep (eqPrevOf u) u (subst0 b₁ x₁) (subst0 b₃ x₂) (Fs₁ x₁) ∧ Fs₁ x₁ = Fs₂ x₁ := by
            intro x₁ x₂ hx
            have hx22 := isPer_refl_right hRf_per hx
            have hs2_step := eqTyStep_qconv (qConv_symm (qConv_subst0 hb2_eq (qConv_refl x₂))) (qConv_refl _) (hs₂ x₂ x₂ hx22)
            rcases ihs x₁ x₂ hx hs2_step with ⟨htr, hfeq⟩
            rw [← he₂ x₁ x₂ hx] at hfeq
            exact ⟨htr, hfeq⟩
          refine ⟨.sigma A₁ A₃ a₁ b₁ a₃ b₃ Rf₁ Fs₁ hc₁ hc₃ hf13 (fun x₁ x₂ hx => (hsnd13 x₁ x₂ hx).1) he₁, ?_⟩
          funext p₁ p₂
          apply propext
          constructor
          · rintro ⟨hf, hs⟩; rw [← (hsnd13 _ _ hf).2]; exact ⟨hf, hs⟩
          · rintro ⟨hf, hs⟩; rw [(hsnd13 _ _ hf).2]; exact ⟨hf, hs⟩
      | sort _ _ _ _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_sigma_inv m1 with ⟨_, _, h1, _, _⟩; rcases qMultiStep_sort_inv m2 with ⟨_, h2, _⟩
          rw [h1] at h2; cases h2
      | empty _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_sigma_inv m1 with ⟨_, _, h1, _, _⟩; rw [qMultiStep_empty_inv m2] at h1; cases h1
      | unit _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_sigma_inv m1 with ⟨_, _, h1, _, _⟩; rw [qMultiStep_unit_inv m2] at h1; cases h1
      | bit _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_sigma_inv m1 with ⟨_, _, h1, _, _⟩; rw [qMultiStep_bit_inv m2] at h1; cases h1
      | pi _ _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_sigma_inv m1 with ⟨_, _, h1, _, _⟩; rcases qMultiStep_pi_inv m2 with ⟨_, _, h2, _, _⟩
          rw [h1] at h2; cases h2
      | wtype _ _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_sigma_inv m1 with ⟨_, _, h1, _, _⟩; rcases qMultiStep_wtype_inv m2 with ⟨_, _, h2, _, _⟩
          rw [h1] at h2; cases h2
      | id _ _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_sigma_inv m1 with ⟨_, _, h1, _, _⟩; rcases qMultiStep_id_inv m2 with ⟨_, _, _, h2, _, _, _⟩
          rw [h1] at h2; cases h2
      | quot _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_sigma_inv m1 with ⟨_, _, h1, _, _⟩; rcases qMultiStep_quot_inv m2 with ⟨_, _, h2, _, _⟩
          rw [h1] at h2; cases h2
  | wtype A₁ A₂ s₁ p₁ s₂ p₂ Rs₁ Fp₁ hp hc₁ hc₂ hs₁ _ he₁ ihs ihp =>
      cases h₂ with
      | wtype _ A₃ s₂' p₂' s₃ p₃ Rs₂ Fp₂ _ hc₂' hc₃ hs₂ hp₂ he₂ =>
          rcases qConv_wtype_inj (qConv_trans (qConv_symm hc₂) hc₂') with ⟨hs2_eq, hp2_eq⟩
          rcases ihs (eqTyStep_qconv (qConv_symm hs2_eq) (qConv_refl _) hs₂) with ⟨hs13, hRs_eq⟩
          subst hRs_eq
          have hRs_per := eqTyStep_isPer ih_symm ih_trans hs₁
          have hpos13 : ∀ x₁ x₂, Rs₁ x₁ x₂ →
              EqTyStep (eqPrevOf u) u (subst0 p₁ x₁) (subst0 p₃ x₂) (Fp₁ x₁) ∧ Fp₁ x₁ = Fp₂ x₁ := by
            intro x₁ x₂ hx
            have hx22 := isPer_refl_right hRs_per hx
            have hp2_step := eqTyStep_qconv (qConv_symm (qConv_subst0 hp2_eq (qConv_refl x₂))) (qConv_refl _) (hp₂ x₂ x₂ hx22)
            rcases ihp x₁ x₂ hx hp2_step with ⟨htr, hfeq⟩
            rw [← he₂ x₁ x₂ hx] at hfeq
            exact ⟨htr, hfeq⟩
          refine ⟨.wtype A₁ A₃ s₁ p₁ s₃ p₃ Rs₁ Fp₁ hp hc₁ hc₃ hs13 (fun x₁ x₂ hx => (hpos13 x₁ x₂ hx).1) he₁, ?_⟩
          exact wPer_ext rfl (fun a ha => (hpos13 a a ha).2) hRs_per
      | sort _ _ _ _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_wtype_inv m1 with ⟨_, _, h1, _, _⟩; rcases qMultiStep_sort_inv m2 with ⟨_, h2, _⟩
          rw [h1] at h2; cases h2
      | empty _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_wtype_inv m1 with ⟨_, _, h1, _, _⟩; rw [qMultiStep_empty_inv m2] at h1; cases h1
      | unit _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_wtype_inv m1 with ⟨_, _, h1, _, _⟩; rw [qMultiStep_unit_inv m2] at h1; cases h1
      | bit _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_wtype_inv m1 with ⟨_, _, h1, _, _⟩; rw [qMultiStep_bit_inv m2] at h1; cases h1
      | pi _ _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_wtype_inv m1 with ⟨_, _, h1, _, _⟩; rcases qMultiStep_pi_inv m2 with ⟨_, _, h2, _, _⟩
          rw [h1] at h2; cases h2
      | sigma _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_wtype_inv m1 with ⟨_, _, h1, _, _⟩; rcases qMultiStep_sigma_inv m2 with ⟨_, _, h2, _, _⟩
          rw [h1] at h2; cases h2
      | id _ _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_wtype_inv m1 with ⟨_, _, h1, _, _⟩; rcases qMultiStep_id_inv m2 with ⟨_, _, _, h2, _, _, _⟩
          rw [h1] at h2; cases h2
      | quot _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_wtype_inv m1 with ⟨_, _, h1, _, _⟩; rcases qMultiStep_quot_inv m2 with ⟨_, _, h2, _, _⟩
          rw [h1] at h2; cases h2
  | id A₁ A₂ t₁ l₁ r₁ t₂ l₂ r₂ Rt₁ hc₁ hc₂ ht₁ hl₁ hr₁ iht =>
      cases h₂ with
      | id _ A₃ t₂' l₂' r₂' t₃ l₃ r₃ Rt₂ hc₂' hc₃ ht₂ hl₂ hr₂ =>
          rcases qConv_id_inj (qConv_trans (qConv_symm hc₂) hc₂') with ⟨ht2_eq, hl2_eq, hr2_eq⟩
          rcases iht (eqTyStep_qconv (qConv_symm ht2_eq) (qConv_refl _) ht₂) with ⟨ht13, hRt_eq⟩
          subst hRt_eq
          have hRt_per := eqTyStep_isPer ih_symm ih_trans ht₁
          have hl12' : Rt₁ l₁ l₂' := hRt_per.qconv (qConv_refl l₁) hl2_eq hl₁
          have hr12' : Rt₁ r₁ r₂' := hRt_per.qconv (qConv_refl r₁) hr2_eq hr₁
          have hl13 : Rt₁ l₁ l₃ := hRt_per.trans hl12' hl₂
          have hr13 : Rt₁ r₁ r₃ := hRt_per.trans hr12' hr₂
          refine ⟨.id A₁ A₃ t₁ l₁ r₁ t₃ l₃ r₃ Rt₁ hc₁ hc₃ ht13 hl13 hr13, ?_⟩
          funext _ _
          apply propext
          exact ⟨fun h => hRt_per.trans (hRt_per.symm hl12') (hRt_per.trans h hr12'),
                 fun h => hRt_per.trans hl12' (hRt_per.trans h (hRt_per.symm hr12'))⟩
      | sort _ _ _ _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_id_inv m1 with ⟨_, _, _, h1, _, _, _⟩; rcases qMultiStep_sort_inv m2 with ⟨_, h2, _⟩
          rw [h1] at h2; cases h2
      | empty _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_id_inv m1 with ⟨_, _, _, h1, _, _, _⟩; rw [qMultiStep_empty_inv m2] at h1; cases h1
      | unit _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_id_inv m1 with ⟨_, _, _, h1, _, _, _⟩; rw [qMultiStep_unit_inv m2] at h1; cases h1
      | bit _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_id_inv m1 with ⟨_, _, _, h1, _, _, _⟩; rw [qMultiStep_bit_inv m2] at h1; cases h1
      | pi _ _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_id_inv m1 with ⟨_, _, _, h1, _, _, _⟩; rcases qMultiStep_pi_inv m2 with ⟨_, _, h2, _, _⟩
          rw [h1] at h2; cases h2
      | sigma _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_id_inv m1 with ⟨_, _, _, h1, _, _, _⟩; rcases qMultiStep_sigma_inv m2 with ⟨_, _, h2, _, _⟩
          rw [h1] at h2; cases h2
      | wtype _ _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_id_inv m1 with ⟨_, _, _, h1, _, _, _⟩; rcases qMultiStep_wtype_inv m2 with ⟨_, _, h2, _, _⟩
          rw [h1] at h2; cases h2
      | quot _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_id_inv m1 with ⟨_, _, _, h1, _, _, _⟩; rcases qMultiStep_quot_inv m2 with ⟨_, _, h2, _, _⟩
          rw [h1] at h2; cases h2
  | quot A₁ A₂ c₁ r₁ c₂ r₂ Rc₁ Fr₁ hc₁ hc₂ hc_1 _ he₁ ihc ihr =>
      cases h₂ with
      | quot _ A₃ c₂' r₂' c₃ r₃ Rc₂ Fr₂ hc₂' hc₃ hc_2 hr_2 he₂ =>
          rcases qConv_quot_inj (qConv_trans (qConv_symm hc₂) hc₂') with ⟨hc2_eq, hr2_eq⟩
          rcases ihc (eqTyStep_qconv (qConv_symm hc2_eq) (qConv_refl _) hc_2) with ⟨hc13, hRc_eq⟩
          subst hRc_eq
          have hRc_per := eqTyStep_isPer ih_symm ih_trans hc_1
          have hr13 : ∀ x₁ x₂ y₁ y₂, Rc₁ x₁ x₂ → Rc₁ y₁ y₂ →
              EqTyStep (eqPrevOf u) u (.app (.app r₁ x₁) y₁) (.app (.app r₃ x₂) y₂) (Fr₁ x₁ y₁) ∧
                Fr₁ x₁ y₁ = Fr₂ x₁ y₁ := by
            intro x₁ x₂ y₁ y₂ hx hy
            have hx22 := isPer_refl_right hRc_per hx
            have hy22 := isPer_refl_right hRc_per hy
            have hr2_step := eqTyStep_qconv
              (qConv_symm (qConv_app (qConv_app hr2_eq (qConv_refl x₂)) (qConv_refl y₂)))
              (qConv_refl _) (hr_2 x₂ x₂ y₂ y₂ hx22 hy22)
            rcases ihr x₁ x₂ y₁ y₂ hx hy hr2_step with ⟨htr, hfeq⟩
            rw [← he₂ x₁ x₂ y₁ y₂ hx hy] at hfeq
            exact ⟨htr, hfeq⟩
          refine ⟨.quot A₁ A₃ c₁ r₁ c₃ r₃ Rc₁ Fr₁ hc₁ hc₃ hc13 (fun x₁ x₂ y₁ y₂ hx hy => (hr13 x₁ x₂ y₁ y₂ hx hy).1) he₁, ?_⟩
          exact quotPer_ext rfl (fun x y hx hy => (hr13 x x y y hx hy).2)
      | sort _ _ _ _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩; rcases qMultiStep_sort_inv m2 with ⟨_, h2, _⟩
          rw [h1] at h2; cases h2
      | empty _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩; rw [qMultiStep_empty_inv m2] at h1; cases h1
      | unit _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩; rw [qMultiStep_unit_inv m2] at h1; cases h1
      | bit _ _ _ hc₂' _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩; rw [qMultiStep_bit_inv m2] at h1; cases h1
      | pi _ _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩; rcases qMultiStep_pi_inv m2 with ⟨_, _, h2, _, _⟩
          rw [h1] at h2; cases h2
      | sigma _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩; rcases qMultiStep_sigma_inv m2 with ⟨_, _, h2, _, _⟩
          rw [h1] at h2; cases h2
      | wtype _ _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩; rcases qMultiStep_wtype_inv m2 with ⟨_, _, h2, _, _⟩
          rw [h1] at h2; cases h2
      | id _ _ _ _ _ _ _ _ _ hc₂' _ _ _ _ =>
          rcases qConv_trans (qConv_symm hc₂) hc₂' with ⟨c, m1, m2⟩
          rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩; rcases qMultiStep_id_inv m2 with ⟨_, _, _, h2, _, _, _⟩
          rw [h1] at h2; cases h2

private theorem eqTy_props (u : Nat) :
    (∀ A₁ A₂ R, EqTy u A₁ A₂ R → IsPer R) ∧
    (∀ A₁ A₂ R, EqTy u A₁ A₂ R → EqTy u A₂ A₁ R) ∧
    (∀ A₁ A₂ A₃ R₁ R₂, EqTy u A₁ A₂ R₁ → EqTy u A₂ A₃ R₂ → EqTy u A₁ A₃ R₁ ∧ R₁ = R₂) := by
  induction u using Nat.strongRecOn with
  | ind n ih =>
      have ih_symm : ∀ k, k < n → ∀ A₁ A₂ R, EqTy k A₁ A₂ R → EqTy k A₂ A₁ R :=
        fun k hlt => (ih k hlt).2.1
      have ih_trans : ∀ k, k < n → ∀ A₁ A₂ A₃ R₁ R₂, EqTy k A₁ A₂ R₁ → EqTy k A₂ A₃ R₂ → EqTy k A₁ A₃ R₁ ∧ R₁ = R₂ :=
        fun k hlt => (ih k hlt).2.2
      refine ⟨?_, ?_, ?_⟩
      · intro A₁ A₂ R h; rw [eqTy_eq_step] at h; exact eqTyStep_isPer ih_symm ih_trans h
      · intro A₁ A₂ R h; rw [eqTy_eq_step] at h ⊢; exact eqTyStep_symm ih_symm ih_trans h
      · intro A₁ A₂ A₃ R₁ R₂ h₁ h₂
        rw [eqTy_eq_step] at h₁ h₂ ⊢
        exact eqTyStep_trans ih_symm ih_trans h₁ h₂

theorem eqTy_isPer {u : Nat} {A₁ A₂ : Expr} {R : Per} (h : EqTy u A₁ A₂ R) : IsPer R :=
  (eqTy_props u).1 A₁ A₂ R h

theorem eqTy_symm {u : Nat} {A₁ A₂ : Expr} {R : Per} (h : EqTy u A₁ A₂ R) : EqTy u A₂ A₁ R :=
  (eqTy_props u).2.1 A₁ A₂ R h

theorem eqTy_trans {u : Nat} {A₁ A₂ A₃ : Expr} {R₁ R₂ : Per}
    (h₁ : EqTy u A₁ A₂ R₁) (h₂ : EqTy u A₂ A₃ R₂) : EqTy u A₁ A₃ R₁ ∧ R₁ = R₂ :=
  (eqTy_props u).2.2 A₁ A₂ A₃ R₁ R₂ h₁ h₂

theorem eqTy_unique_left {u₁ u₂ : Nat} {A A' A'' : Expr} {R₁ R₂ : Per}
    (h₁ : EqTy u₁ A A' R₁) (h₂ : EqTy u₂ A A'' R₂) : R₁ = R₂ := by
  have h1' := eqTy_symm (eqTy_mono (Nat.le_max_left u₁ u₂) h₁)
  have h2' := eqTy_mono (Nat.le_max_right u₁ u₂) h₂
  exact (eqTy_trans h1' h2').2

private theorem eqTy_refl_left {u : Nat} {A₁ A₂ : Expr} {R : Per} (h : EqTy u A₁ A₂ R) :
    EqTy u A₁ A₁ R :=
  (eqTy_trans h (eqTy_symm h)).1

private theorem eqTy_refl_right {u : Nat} {A₁ A₂ : Expr} {R : Per} (h : EqTy u A₁ A₂ R) :
    EqTy u A₂ A₂ R :=
  (eqTy_trans (eqTy_symm h) h).1

/-! ## Constructors and Extractors for `EqTy` -/

private theorem eqTy_sort_mk (k : Level) :
    EqTy (evalClosedLevel k + 1) (.sort k) (.sort k)
      (fun T₁ T₂ => ∃ R, EqTy (evalClosedLevel k) T₁ T₂ R) := by
  rw [eqTy_eq_step]
  have hlt : evalClosedLevel k < evalClosedLevel k + 1 := Nat.lt_succ_self _
  have h := EqTyStep.sort (prev := eqPrevOf (evalClosedLevel k + 1)) (u := evalClosedLevel k + 1)
    (.sort k) (.sort k) k k hlt rfl (qConv_refl _) (qConv_refl _)
  rw [eqPrevOf_lt hlt] at h
  exact h

private theorem extract_sort_eqTy {u : Nat} {k : Level} {R : Per} {T₁ T₂ : Expr}
    (hsort : EqTy u (.sort k) (.sort k) R) (hT : R T₁ T₂) :
    ∃ S, EqTy (evalClosedLevel k) T₁ T₂ S := by
  have heq := eqTy_unique_left hsort (eqTy_sort_mk k)
  rw [heq] at hT
  exact hT

private theorem eqTy_empty_mk : EqTy 1 .empty .empty (fun _ _ => False) := by
  rw [eqTy_eq_step]; exact .empty .empty .empty (Nat.le_refl 1) (qConv_refl _) (qConv_refl _)

private theorem eqTy_unit_mk : EqTy 1 .unit .unit (fun e₁ e₂ => QConv e₁ .star ∧ QConv e₂ .star) := by
  rw [eqTy_eq_step]; exact .unit .unit .unit (Nat.le_refl 1) (qConv_refl _) (qConv_refl _)

private theorem eqTy_bit_mk :
    EqTy 1 .bit .bit (fun e₁ e₂ => (QConv e₁ .bit0 ∧ QConv e₂ .bit0) ∨ (QConv e₁ .bit1 ∧ QConv e₂ .bit1)) := by
  rw [eqTy_eq_step]; exact .bit .bit .bit (Nat.le_refl 1) (qConv_refl _) (qConv_refl _)

private theorem eqTy_pi_mk {u : Nat} {q : Quantity} {d₁ c₁ d₂ c₂ : Expr} {Rd : Per} {Fc : Expr → Per}
    (hd : EqTy u d₁ d₂ Rd)
    (hc : ∀ a₁ a₂, Rd a₁ a₂ → EqTy u (subst0 c₁ a₁) (subst0 c₂ a₂) (Fc a₁))
    (he : ∀ a₁ a₂, Rd a₁ a₂ → Fc a₁ = Fc a₂) :
    EqTy u (.pi q d₁ c₁) (.pi q d₂ c₂)
      (fun f₁ f₂ => ∀ a₁ a₂, Rd a₁ a₂ → Fc a₁ (.app f₁ a₁) (.app f₂ a₂)) := by
  rw [eqTy_eq_step] at hd ⊢
  exact .pi (.pi q d₁ c₁) (.pi q d₂ c₂) q d₁ c₁ d₂ c₂ Rd Fc (qConv_refl _) (qConv_refl _) hd
    (fun a₁ a₂ ha => by have h := hc a₁ a₂ ha; rw [eqTy_eq_step] at h; exact h) he

private theorem eqTy_sigma_mk {u : Nat} {a₁ b₁ a₂ b₂ : Expr} {Rf : Per} {Fs : Expr → Per}
    (hf : EqTy u a₁ a₂ Rf)
    (hs : ∀ x₁ x₂, Rf x₁ x₂ → EqTy u (subst0 b₁ x₁) (subst0 b₂ x₂) (Fs x₁))
    (he : ∀ x₁ x₂, Rf x₁ x₂ → Fs x₁ = Fs x₂) :
    EqTy u (.sigma a₁ b₁) (.sigma a₂ b₂)
      (fun p₁ p₂ => Rf (.fst p₁) (.fst p₂) ∧ Fs (.fst p₁) (.snd p₁) (.snd p₂)) := by
  rw [eqTy_eq_step] at hf ⊢
  exact .sigma (.sigma a₁ b₁) (.sigma a₂ b₂) a₁ b₁ a₂ b₂ Rf Fs (qConv_refl _) (qConv_refl _) hf
    (fun x₁ x₂ hx => by have h := hs x₁ x₂ hx; rw [eqTy_eq_step] at h; exact h) he

private theorem eqTy_wtype_mk {u : Nat} (hp : 1 ≤ u) {s₁ p₁ s₂ p₂ : Expr} {Rs : Per} {Fp : Expr → Per}
    (hs : EqTy u s₁ s₂ Rs)
    (hpt : ∀ x₁ x₂, Rs x₁ x₂ → EqTy u (subst0 p₁ x₁) (subst0 p₂ x₂) (Fp x₁))
    (he : ∀ x₁ x₂, Rs x₁ x₂ → Fp x₁ = Fp x₂) :
    EqTy u (.wtype s₁ p₁) (.wtype s₂ p₂) (WPer Rs Fp) := by
  rw [eqTy_eq_step] at hs ⊢
  exact .wtype (.wtype s₁ p₁) (.wtype s₂ p₂) s₁ p₁ s₂ p₂ Rs Fp hp (qConv_refl _) (qConv_refl _) hs
    (fun x₁ x₂ hx => by have h := hpt x₁ x₂ hx; rw [eqTy_eq_step] at h; exact h) he

private theorem eqTy_id_mk {u : Nat} {t₁ l₁ r₁ t₂ l₂ r₂ : Expr} {Rt : Per}
    (ht : EqTy u t₁ t₂ Rt) (hl : Rt l₁ l₂) (hr : Rt r₁ r₂) :
    EqTy u (.id t₁ l₁ r₁) (.id t₂ l₂ r₂) (fun _ _ => Rt l₁ r₁) := by
  rw [eqTy_eq_step] at ht ⊢
  exact .id (.id t₁ l₁ r₁) (.id t₂ l₂ r₂) t₁ l₁ r₁ t₂ l₂ r₂ Rt (qConv_refl _) (qConv_refl _) ht hl hr

private theorem eqTy_quot_mk {u : Nat} {c₁ r₁ c₂ r₂ : Expr} {Rc : Per} {Fr : Expr → Expr → Per}
    (hc : EqTy u c₁ c₂ Rc)
    (hr : ∀ x₁ x₂ y₁ y₂, Rc x₁ x₂ → Rc y₁ y₂ →
      EqTy u (.app (.app r₁ x₁) y₁) (.app (.app r₂ x₂) y₂) (Fr x₁ y₁))
    (he : ∀ x₁ x₂ y₁ y₂, Rc x₁ x₂ → Rc y₁ y₂ → Fr x₁ y₁ = Fr x₂ y₂) :
    EqTy u (.quot c₁ r₁) (.quot c₂ r₂) (QuotPer Rc Fr) := by
  rw [eqTy_eq_step] at hc ⊢
  exact .quot (.quot c₁ r₁) (.quot c₂ r₂) c₁ r₁ c₂ r₂ Rc Fr (qConv_refl _) (qConv_refl _) hc
    (fun x₁ x₂ y₁ y₂ hx hy => by have h := hr x₁ x₂ y₁ y₂ hx hy; rw [eqTy_eq_step] at h; exact h) he

private theorem eqTy_pi_const_mk {u : Nat} {q : Quantity} {d₁ c₁ d₂ c₂ : Expr} {Rd Rc : Per}
    (hd : EqTy u d₁ d₂ Rd) (hc : EqTy u c₁ c₂ Rc) :
    EqTy u (.pi q d₁ (shift1 c₁)) (.pi q d₂ (shift1 c₂))
      (fun f₁ f₂ => ∀ a₁ a₂, Rd a₁ a₂ → Rc (.app f₁ a₁) (.app f₂ a₂)) := by
  apply eqTy_pi_mk hd (Fc := fun _ => Rc)
  · intro a₁ a₂ _
    rw [subst0_shift1, subst0_shift1]
    exact hc
  · intro _ _ _; rfl

/-! ## Semantic Environment Validity and Fundamental Soundness Theorem -/

/-- Semantic validity of a pair of parallel substitutions for typing context `Γ`. -/
def ValidEnv : Ctx → (Nat → Expr) → (Nat → Expr) → Prop
  | [], _, _ => True
  | A :: Γ, σ₁, σ₂ =>
      ValidEnv Γ (fun n => σ₁ (n + 1)) (fun n => σ₂ (n + 1)) ∧
      ∃ u R, EqTy u (subst (fun n => σ₁ (n + 1)) A) (subst (fun n => σ₂ (n + 1)) A) R ∧
             R (σ₁ 0) (σ₂ 0)

private theorem validEnv_cons {Γ : Ctx} {A : Expr} {σ₁ σ₂ : Nat → Expr} {a₁ a₂ : Expr} {u : Nat} {R : Per}
    (henv : ValidEnv Γ σ₁ σ₂)
    (hA : EqTy u (subst σ₁ A) (subst σ₂ A) R) (ha : R a₁ a₂) :
    ValidEnv (A :: Γ) (consSubst a₁ σ₁) (consSubst a₂ σ₂) :=
  ⟨henv, u, R, hA, ha⟩

private theorem validEnv_symm {Γ : Ctx} {σ₁ σ₂ : Nat → Expr} (h : ValidEnv Γ σ₁ σ₂) :
    ValidEnv Γ σ₂ σ₁ := by
  induction Γ generalizing σ₁ σ₂ with
  | nil => trivial
  | cons A Γ ih =>
      rcases h with ⟨hrest, u, R, hA, ha⟩
      exact ⟨ih hrest, u, R, eqTy_symm hA, (eqTy_isPer hA).symm ha⟩

private theorem validEnv_refl_left {Γ : Ctx} {σ₁ σ₂ : Nat → Expr} (h : ValidEnv Γ σ₁ σ₂) :
    ValidEnv Γ σ₁ σ₁ := by
  induction Γ generalizing σ₁ σ₂ with
  | nil => trivial
  | cons A Γ ih =>
      rcases h with ⟨hrest, u, R, hA, ha⟩
      exact ⟨ih hrest, u, R, eqTy_refl_left hA, isPer_refl_left (eqTy_isPer hA) ha⟩

private theorem validEnv_var {Γ : Ctx} {σ₁ σ₂ : Nat → Expr} {idx : Nat} {A : Expr}
    (henv : ValidEnv Γ σ₁ σ₂) (hget : Γ[idx]? = some A) :
    ∃ u R, EqTy u (subst σ₁ (shift (idx + 1) A)) (subst σ₂ (shift (idx + 1) A)) R ∧
           R (σ₁ idx) (σ₂ idx) := by
  induction Γ generalizing σ₁ σ₂ idx A with
  | nil => cases hget
  | cons T Γ ih =>
      rcases henv with ⟨hrest, u, R, hT, ha⟩
      cases idx with
      | zero =>
          simp only [List.getElem?_cons_zero] at hget
          cases hget
          refine ⟨u, R, ?_, ha⟩
          unfold shift; rw [subst_rename_comm, subst_rename_comm]; exact hT
      | succ k =>
          simp only [List.getElem?_cons_succ] at hget
          rcases ih hrest hget with ⟨u', R', hA', hv⟩
          refine ⟨u', R', ?_, hv⟩
          unfold shift at hA' ⊢
          rw [subst_rename_comm, subst_rename_comm] at hA' ⊢
          have heq1 : (fun m => σ₁ (m + (k + 1 + 1))) = (fun m => σ₁ (m + (k + 1) + 1)) := by
            funext m; congr 1
          have heq2 : (fun m => σ₂ (m + (k + 1 + 1))) = (fun m => σ₂ (m + (k + 1) + 1)) := by
            funext m; congr 1
          rw [heq1, heq2]
          exact hA'

private theorem subst_upSubst_cons (σ : Nat → Expr) (body a : Expr) :
    subst0 (subst (upSubst σ) body) a = subst (consSubst a σ) body := by
  unfold subst0
  rw [subst_comp]
  apply subst_ext
  intro n
  cases n with
  | zero => rfl
  | succ k => simp only [upSubst, consSubst, subst_consSubst_shift1, subst_var]

/-- Extract a functional semantic family `F` from a sort-valued judgment in `A :: Γ`. -/
private theorem family_from_sort {Γ : Ctx} {A B : Expr} {u_A : Nat} {v : Level}
    {σ₁ σ₂ : Nat → Expr} {R_A : Per}
    (henv : ValidEnv Γ σ₁ σ₂)
    (hA : EqTy u_A (subst σ₁ A) (subst σ₂ A) R_A)
    (ihB : ∀ {τ₁ τ₂}, ValidEnv (A :: Γ) τ₁ τ₂ →
      ∃ u R, EqTy u (subst τ₁ (.sort v)) (subst τ₂ (.sort v)) R ∧ R (subst τ₁ B) (subst τ₂ B)) :
    ∃ F : Expr → Per,
      (∀ a₁ a₂, R_A a₁ a₂ → EqTy (evalClosedLevel v) (subst0 (subst (upSubst σ₁) B) a₁) (subst0 (subst (upSubst σ₂) B) a₂) (F a₁)) ∧
      (∀ a₁ a₂, R_A a₁ a₂ → F a₁ = F a₂) := by
  let F : Expr → Per := fun a e₁ e₂ =>
    ∃ S, EqTy (evalClosedLevel v) (subst0 (subst (upSubst σ₁) B) a) (subst0 (subst (upSubst σ₁) B) a) S ∧ S e₁ e₂
  have h_both : ∀ a₁ a₂, R_A a₁ a₂ →
      ∃ S, EqTy (evalClosedLevel v) (subst0 (subst (upSubst σ₁) B) a₁) (subst0 (subst (upSubst σ₂) B) a₂) S := by
    intro a₁ a₂ ha
    rcases ihB (validEnv_cons henv hA ha) with ⟨u', R', hS, hB_rel⟩
    simp only [subst] at hS
    rcases extract_sort_eqTy hS hB_rel with ⟨S, h12⟩
    rw [← subst_upSubst_cons, ← subst_upSubst_cons] at h12
    exact ⟨S, h12⟩
  have h_same1 : ∀ a₁ a₂, R_A a₁ a₂ →
      ∃ S, EqTy (evalClosedLevel v) (subst0 (subst (upSubst σ₁) B) a₁) (subst0 (subst (upSubst σ₁) B) a₂) S := by
    intro a₁ a₂ ha
    rcases ihB (validEnv_cons (validEnv_refl_left henv) (eqTy_refl_left hA) ha) with ⟨u', R', hS, hB_rel⟩
    simp only [subst] at hS
    rcases extract_sort_eqTy hS hB_rel with ⟨S, h12⟩
    rw [← subst_upSubst_cons, ← subst_upSubst_cons] at h12
    exact ⟨S, h12⟩
  have hF_eq : ∀ a S, EqTy (evalClosedLevel v) (subst0 (subst (upSubst σ₁) B) a) (subst0 (subst (upSubst σ₁) B) a) S → F a = S := by
    intro a S hS
    funext e₁ e₂
    apply propext
    constructor
    · rintro ⟨S', hS', he⟩
      rw [eqTy_unique_left hS' hS] at he
      exact he
    · intro he
      exact ⟨S, hS, he⟩
  refine ⟨F, ?_, ?_⟩
  · intro a₁ a₂ ha
    rcases h_both a₁ a₂ ha with ⟨S, h12⟩
    rw [hF_eq a₁ S (eqTy_refl_left h12)]
    exact h12
  · intro a₁ a₂ ha
    rcases h_same1 a₁ a₂ ha with ⟨S, h12⟩
    rw [hF_eq a₁ S (eqTy_refl_left h12), hF_eq a₂ S (eqTy_refl_right h12)]

/--
**Fundamental Soundness Theorem**: every well-typed term in a semantically valid
environment evaluates to semantically related values in the interpreted type PER.
-/
theorem typing_sound {Γ : Ctx} {t A : Expr} (ht : HasType Γ t A)
    {σ₁ σ₂ : Nat → Expr} (henv : ValidEnv Γ σ₁ σ₂) :
    ∃ u R, EqTy u (subst σ₁ A) (subst σ₂ A) R ∧ R (subst σ₁ t) (subst σ₂ t) := by
  induction ht generalizing σ₁ σ₂ with
  | var hget =>
      exact validEnv_var henv hget
  | sort u =>
      refine ⟨evalClosedLevel u + 2, _, eqTy_sort_mk (.succ u), ?_⟩
      exact ⟨_, eqTy_sort_mk u⟩
  | @pi Γ_p q A_p B_p u_p v_p hA hB ihA ihB =>
      rcases ihA henv with ⟨_, _, hSA, hA_rel⟩
      simp only [subst] at hSA
      rcases extract_sort_eqTy hSA hA_rel with ⟨R_A, hA_eq⟩
      rcases family_from_sort henv hA_eq ihB with ⟨F_B, hB_eq, hBext⟩
      let m := max (evalClosedLevel u_p) (evalClosedLevel v_p)
      have hAm : EqTy m (subst σ₁ A_p) (subst σ₂ A_p) R_A :=
        eqTy_mono (Nat.le_max_left (evalClosedLevel u_p) (evalClosedLevel v_p)) hA_eq
      have hpi := eqTy_pi_mk (q := q) hAm
        (fun a₁ a₂ ha => eqTy_mono (Nat.le_max_right (evalClosedLevel u_p) (evalClosedLevel v_p)) (hB_eq a₁ a₂ ha)) hBext
      refine ⟨m + 1, _, eqTy_sort_mk (.max u_p v_p), ?_⟩
      exact ⟨_, hpi⟩
  | @lam Γ_l q A_l b_l B_l u_l v_l hA hB hb ihA ihB ihb =>
      rcases ihA henv with ⟨_, _, hSA, hA_rel⟩
      simp only [subst] at hSA
      rcases extract_sort_eqTy hSA hA_rel with ⟨R_A, hA_eq⟩
      rcases family_from_sort henv hA_eq ihB with ⟨F_B, hB_eq, hBext⟩
      let m := max (evalClosedLevel u_l) (evalClosedLevel v_l)
      have hAm : EqTy m (subst σ₁ A_l) (subst σ₂ A_l) R_A :=
        eqTy_mono (Nat.le_max_left (evalClosedLevel u_l) (evalClosedLevel v_l)) hA_eq
      have hpi := eqTy_pi_mk (q := q) hAm
        (fun a₁ a₂ ha => eqTy_mono (Nat.le_max_right (evalClosedLevel u_l) (evalClosedLevel v_l)) (hB_eq a₁ a₂ ha)) hBext
      refine ⟨m, _, hpi, ?_⟩
      intro a₁ a₂ ha
      rcases ihb (validEnv_cons henv hA_eq ha) with ⟨_, R', hB', hb_rel⟩
      rw [← subst_upSubst_cons, ← subst_upSubst_cons] at hB'
      have hFB := hB_eq a₁ a₂ ha
      rw [eqTy_unique_left hB' hFB] at hb_rel
      have hFb_per := eqTy_isPer hFB
      have hbeta1 : QConv (.app (.lam q (subst σ₁ A_l) (subst (upSubst σ₁) b_l)) a₁) (subst (consSubst a₁ σ₁) b_l) := by
        rw [← subst_upSubst_cons]; exact qConv_of_step (.beta q _ _ _)
      have hbeta2 : QConv (.app (.lam q (subst σ₂ A_l) (subst (upSubst σ₂) b_l)) a₂) (subst (consSubst a₂ σ₂) b_l) := by
        rw [← subst_upSubst_cons]; exact qConv_of_step (.beta q _ _ _)
      exact hFb_per.qconv (qConv_symm hbeta1) (qConv_symm hbeta2) hb_rel
  | @app Γ_a q f_a a_a A_a B_a hf ha ihf iha =>
      rcases ihf henv with ⟨u_f, R_pi, hpi, hf_rel⟩
      rcases iha henv with ⟨_, R_a, ha_eq, ha_rel⟩
      simp only [subst] at hpi
      rw [eqTy_eq_step] at hpi
      cases hpi with
      | pi _ _ q' d₁ c₁ d₂ c₂ Rd Fc hc1 hc2 hdom hcod _ =>
          rcases qConv_pi_inj hc1 with ⟨_, hd1_c, hc1_c⟩
          rcases qConv_pi_inj hc2 with ⟨_, hd2_c, hc2_c⟩
          have hdom_eq : EqTy u_f d₁ d₂ Rd := by rw [eqTy_eq_step]; exact hdom
          have hR_eq : R_a = Rd := eqTy_unique_left ha_eq (eqTy_qconv (qConv_symm hd1_c) (qConv_symm hd2_c) hdom_eq)
          subst hR_eq
          have hcod_step : EqTy u_f (subst0 c₁ (subst σ₁ a_a)) (subst0 c₂ (subst σ₂ a_a)) (Fc (subst σ₁ a_a)) := by
            rw [eqTy_eq_step]; exact hcod _ _ ha_rel
          refine ⟨u_f, Fc (subst σ₁ a_a), ?_, hf_rel _ _ ha_rel⟩
          rw [subst_subst0, subst_subst0]
          exact eqTy_qconv
            (qConv_symm (qConv_subst0 hc1_c (qConv_refl _)))
            (qConv_symm (qConv_subst0 hc2_c (qConv_refl _)))
            hcod_step
      | sort _ _ _ _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_pi_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_sort_inv m2 with ⟨_, h2, _⟩; rw [h1] at h2; cases h2
      | empty _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_pi_inv m1 with ⟨_, _, h1, _, _⟩
          rw [qMultiStep_empty_inv m2] at h1; cases h1
      | unit _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_pi_inv m1 with ⟨_, _, h1, _, _⟩
          rw [qMultiStep_unit_inv m2] at h1; cases h1
      | bit _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_pi_inv m1 with ⟨_, _, h1, _, _⟩
          rw [qMultiStep_bit_inv m2] at h1; cases h1
      | sigma _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_pi_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_sigma_inv m2 with ⟨_, _, h2, _, _⟩; rw [h1] at h2; cases h2
      | wtype _ _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_pi_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_wtype_inv m2 with ⟨_, _, h2, _, _⟩; rw [h1] at h2; cases h2
      | id _ _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_pi_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_id_inv m2 with ⟨_, _, _, h2, _, _, _⟩; rw [h1] at h2; cases h2
      | quot _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_pi_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_quot_inv m2 with ⟨_, _, h2, _, _⟩; rw [h1] at h2; cases h2
  | @sigma Γ_s A_s B_s u_s v_s hA hB ihA ihB =>
      rcases ihA henv with ⟨_, _, hSA, hA_rel⟩
      simp only [subst] at hSA
      rcases extract_sort_eqTy hSA hA_rel with ⟨R_A, hA_eq⟩
      rcases family_from_sort henv hA_eq ihB with ⟨F_B, hB_eq, hBext⟩
      let m := max (evalClosedLevel u_s) (evalClosedLevel v_s)
      have hAm : EqTy m (subst σ₁ A_s) (subst σ₂ A_s) R_A :=
        eqTy_mono (Nat.le_max_left (evalClosedLevel u_s) (evalClosedLevel v_s)) hA_eq
      have hsig := eqTy_sigma_mk hAm
        (fun x₁ x₂ hx => eqTy_mono (Nat.le_max_right (evalClosedLevel u_s) (evalClosedLevel v_s)) (hB_eq x₁ x₂ hx)) hBext
      refine ⟨m + 1, _, eqTy_sort_mk (.max u_s v_s), ?_⟩
      exact ⟨_, hsig⟩
  | @pair Γ_p a_p b_p asTy A_p B_p _ u_p v_p hty hc hA hB ha hb _ ihA ihB iha ihb =>
      rcases ihA henv with ⟨_, _, hSA, hA_rel⟩
      simp only [subst] at hSA
      rcases extract_sort_eqTy hSA hA_rel with ⟨R_A, hA_eq⟩
      rcases family_from_sort henv hA_eq ihB with ⟨F_B, hB_eq, hBext⟩
      let m := max (evalClosedLevel u_p) (evalClosedLevel v_p)
      have hAm : EqTy m (subst σ₁ A_p) (subst σ₂ A_p) R_A :=
        eqTy_mono (Nat.le_max_left (evalClosedLevel u_p) (evalClosedLevel v_p)) hA_eq
      have hsig := eqTy_sigma_mk hAm
        (fun x₁ x₂ hx => eqTy_mono (Nat.le_max_right (evalClosedLevel u_p) (evalClosedLevel v_p)) (hB_eq x₁ x₂ hx)) hBext
      have hsig_as := eqTy_qconv
        (qConv_symm (conv_to_qConv (conv_subst σ₁ hc)))
        (qConv_symm (conv_to_qConv (conv_subst σ₂ hc))) hsig
      rcases iha henv with ⟨_, Ra', ha'_eq, ha_rel⟩
      rw [eqTy_unique_left ha'_eq hA_eq] at ha_rel
      rcases ihb henv with ⟨_, Rb', hb'_eq, hb_rel⟩
      rw [subst_subst0, subst_subst0] at hb'_eq
      have hFB := hB_eq (subst σ₁ a_p) (subst σ₂ a_p) ha_rel
      rw [eqTy_unique_left hb'_eq hFB] at hb_rel
      refine ⟨m, _, hsig_as, ?_, ?_⟩
      · exact (eqTy_isPer hA_eq).qconv
          (qConv_symm (qConv_of_step (.fstPair _ _ _)))
          (qConv_symm (qConv_of_step (.fstPair _ _ _))) ha_rel
      · have hfst1 : QConv (.fst (.pair (subst σ₁ a_p) (subst σ₁ b_p) (subst σ₁ asTy))) (subst σ₁ a_p) :=
          qConv_of_step (.fstPair _ _ _)
        have hfst_rel : R_A (.fst (.pair (subst σ₁ a_p) (subst σ₁ b_p) (subst σ₁ asTy))) (subst σ₁ a_p) :=
          (eqTy_isPer hA_eq).qconv (qConv_symm hfst1) (qConv_refl _) (isPer_refl_left (eqTy_isPer hA_eq) ha_rel)
        simp only [subst]
        rw [hBext _ _ hfst_rel]
        exact (eqTy_isPer hFB).qconv
          (qConv_symm (qConv_of_step (.sndPair _ _ _)))
          (qConv_symm (qConv_of_step (.sndPair _ _ _))) hb_rel
  | @fst Γ_f t_f A_f B_f ht iht =>
      rcases iht henv with ⟨u_t, R_sig, hsig, ht_rel⟩
      simp only [subst] at hsig
      rw [eqTy_eq_step] at hsig
      cases hsig with
      | sigma _ _ a₁ b₁ a₂ b₂ Rf Fs hc1 hc2 hfst _ _ =>
          rcases qConv_sigma_inj hc1 with ⟨ha1_c, _⟩
          rcases qConv_sigma_inj hc2 with ⟨ha2_c, _⟩
          have hf_eq : EqTy u_t a₁ a₂ Rf := by rw [eqTy_eq_step]; exact hfst
          exact ⟨u_t, Rf, eqTy_qconv (qConv_symm ha1_c) (qConv_symm ha2_c) hf_eq, ht_rel.1⟩
      | sort _ _ _ _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_sigma_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_sort_inv m2 with ⟨_, h2, _⟩; rw [h1] at h2; cases h2
      | empty _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_sigma_inv m1 with ⟨_, _, h1, _, _⟩
          rw [qMultiStep_empty_inv m2] at h1; cases h1
      | unit _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_sigma_inv m1 with ⟨_, _, h1, _, _⟩
          rw [qMultiStep_unit_inv m2] at h1; cases h1
      | bit _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_sigma_inv m1 with ⟨_, _, h1, _, _⟩
          rw [qMultiStep_bit_inv m2] at h1; cases h1
      | pi _ _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_sigma_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_pi_inv m2 with ⟨_, _, h2, _, _⟩; rw [h1] at h2; cases h2
      | wtype _ _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_sigma_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_wtype_inv m2 with ⟨_, _, h2, _, _⟩; rw [h1] at h2; cases h2
      | id _ _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_sigma_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_id_inv m2 with ⟨_, _, _, h2, _, _, _⟩; rw [h1] at h2; cases h2
      | quot _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_sigma_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_quot_inv m2 with ⟨_, _, h2, _, _⟩; rw [h1] at h2; cases h2
  | @snd Γ_s t_s A_s B_s ht iht =>
      rcases iht henv with ⟨u_t, R_sig, hsig, ht_rel⟩
      simp only [subst] at hsig
      rw [eqTy_eq_step] at hsig
      cases hsig with
      | sigma _ _ a₁ b₁ a₂ b₂ Rf Fs hc1 hc2 _ hsnd _ =>
          rcases qConv_sigma_inj hc1 with ⟨_, hb1_c⟩
          rcases qConv_sigma_inj hc2 with ⟨_, hb2_c⟩
          have hs_eq : EqTy u_t (subst0 b₁ (.fst (subst σ₁ t_s))) (subst0 b₂ (.fst (subst σ₂ t_s))) (Fs (.fst (subst σ₁ t_s))) := by
            rw [eqTy_eq_step]; exact hsnd _ _ ht_rel.1
          refine ⟨u_t, Fs (.fst (subst σ₁ t_s)), ?_, ht_rel.2⟩
          rw [subst_subst0, subst_subst0]
          exact eqTy_qconv
            (qConv_symm (qConv_subst0 hb1_c (qConv_refl _)))
            (qConv_symm (qConv_subst0 hb2_c (qConv_refl _))) hs_eq
      | sort _ _ _ _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_sigma_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_sort_inv m2 with ⟨_, h2, _⟩; rw [h1] at h2; cases h2
      | empty _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_sigma_inv m1 with ⟨_, _, h1, _, _⟩
          rw [qMultiStep_empty_inv m2] at h1; cases h1
      | unit _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_sigma_inv m1 with ⟨_, _, h1, _, _⟩
          rw [qMultiStep_unit_inv m2] at h1; cases h1
      | bit _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_sigma_inv m1 with ⟨_, _, h1, _, _⟩
          rw [qMultiStep_bit_inv m2] at h1; cases h1
      | pi _ _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_sigma_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_pi_inv m2 with ⟨_, _, h2, _, _⟩; rw [h1] at h2; cases h2
      | wtype _ _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_sigma_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_wtype_inv m2 with ⟨_, _, h2, _, _⟩; rw [h1] at h2; cases h2
      | id _ _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_sigma_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_id_inv m2 with ⟨_, _, _, h2, _, _, _⟩; rw [h1] at h2; cases h2
      | quot _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_sigma_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_quot_inv m2 with ⟨_, _, h2, _, _⟩; rw [h1] at h2; cases h2
  | empty =>
      exact ⟨2, _, eqTy_sort_mk (.succ .zero), ⟨_, eqTy_empty_mk⟩⟩
  | emptyElim _ _ _ ihp =>
      rcases ihp henv with ⟨_, R_e, he, hp_rel⟩
      simp only [subst] at he
      rw [eqTy_unique_left he eqTy_empty_mk] at hp_rel
      exact False.elim hp_rel
  | unit =>
      exact ⟨2, _, eqTy_sort_mk (.succ .zero), ⟨_, eqTy_unit_mk⟩⟩
  | star =>
      exact ⟨1, _, eqTy_unit_mk, ⟨qConv_refl .star, qConv_refl .star⟩⟩
  | @unitElim Γ_u m_u b_u t_u u_u ht hm hb iht ihm ihb =>
      rcases iht henv with ⟨_, R_t, ht_eq, ht_rel⟩
      simp only [subst] at ht_eq
      rw [eqTy_unique_left ht_eq eqTy_unit_mk] at ht_rel
      rcases ht_rel with ⟨ht1, ht2⟩
      rcases ihm henv with ⟨_, R_m, hm_eq, hm_rel⟩
      simp only [subst] at hm_eq
      have hpi_u := eqTy_pi_const_mk (q := .many) (eqTy_mono (Nat.le_max_left 1 (evalClosedLevel u_u + 1)) eqTy_unit_mk)
        (eqTy_mono (Nat.le_max_right 1 (evalClosedLevel u_u + 1)) (eqTy_sort_mk u_u))
      rw [eqTy_unique_left hm_eq hpi_u] at hm_rel
      rcases hm_rel (subst σ₁ t_u) (subst σ₂ t_u) ⟨ht1, ht2⟩ with ⟨R_mt, hmt_eq⟩
      rcases hm_rel .star .star ⟨qConv_refl .star, qConv_refl .star⟩ with ⟨R_ms, hms_eq⟩
      rcases ihb henv with ⟨_, R_b, hb_eq, hb_rel⟩
      have hmt_s := eqTy_qconv (qConv_app (qConv_refl _) ht1) (qConv_app (qConv_refl _) ht2) hmt_eq
      have hReq_ms : R_b = R_ms := eqTy_unique_left hb_eq hms_eq
      have hReq_mt : R_ms = R_mt := eqTy_unique_left hms_eq hmt_s
      rw [hReq_ms, hReq_mt] at hb_rel
      have hq1 : QConv (.unitElim (subst σ₁ m_u) (subst σ₁ b_u) (subst σ₁ t_u)) (subst σ₁ b_u) :=
        qConv_trans (qConv_unitElim (qConv_refl _) (qConv_refl _) ht1) (qConv_of_step (.unitBeta _ _))
      have hq2 : QConv (.unitElim (subst σ₂ m_u) (subst σ₂ b_u) (subst σ₂ t_u)) (subst σ₂ b_u) :=
        qConv_trans (qConv_unitElim (qConv_refl _) (qConv_refl _) ht2) (qConv_of_step (.unitBeta _ _))
      exact ⟨evalClosedLevel u_u, R_mt, hmt_eq, (eqTy_isPer hmt_eq).qconv (qConv_symm hq1) (qConv_symm hq2) hb_rel⟩
  | bit =>
      exact ⟨2, _, eqTy_sort_mk (.succ .zero), ⟨_, eqTy_bit_mk⟩⟩
  | bit0 =>
      exact ⟨1, _, eqTy_bit_mk, Or.inl ⟨qConv_refl .bit0, qConv_refl .bit0⟩⟩
  | bit1 =>
      exact ⟨1, _, eqTy_bit_mk, Or.inr ⟨qConv_refl .bit1, qConv_refl .bit1⟩⟩
  | @bitElim Γ_b m_b z_b o_b t_b u_b ht hm hz ho iht ihm ihz iho =>
      rcases iht henv with ⟨_, R_t, ht_eq, ht_rel⟩
      simp only [subst] at ht_eq
      rw [eqTy_unique_left ht_eq eqTy_bit_mk] at ht_rel
      rcases ihm henv with ⟨_, R_m, hm_eq, hm_rel⟩
      simp only [subst] at hm_eq
      have hpi_b := eqTy_pi_const_mk (q := .many) (eqTy_mono (Nat.le_max_left 1 (evalClosedLevel u_b + 1)) eqTy_bit_mk)
        (eqTy_mono (Nat.le_max_right 1 (evalClosedLevel u_b + 1)) (eqTy_sort_mk u_b))
      rw [eqTy_unique_left hm_eq hpi_b] at hm_rel
      rcases hm_rel (subst σ₁ t_b) (subst σ₂ t_b) ht_rel with ⟨R_mt, hmt_eq⟩
      rcases ht_rel with ⟨ht1, ht2⟩ | ⟨ht1, ht2⟩
      · rcases hm_rel .bit0 .bit0 (Or.inl ⟨qConv_refl .bit0, qConv_refl .bit0⟩) with ⟨R_m0, hm0_eq⟩
        rcases ihz henv with ⟨_, R_z, hz_eq, hz_rel⟩
        have hmt0 := eqTy_qconv (qConv_app (qConv_refl _) ht1) (qConv_app (qConv_refl _) ht2) hmt_eq
        rw [eqTy_unique_left hz_eq hm0_eq, eqTy_unique_left hm0_eq hmt0] at hz_rel
        have hq1 : QConv (.bitElim (subst σ₁ m_b) (subst σ₁ z_b) (subst σ₁ o_b) (subst σ₁ t_b)) (subst σ₁ z_b) :=
          qConv_trans (qConv_bitElim (qConv_refl _) (qConv_refl _) (qConv_refl _) ht1) (qConv_of_step (.bit0Beta _ _ _))
        have hq2 : QConv (.bitElim (subst σ₂ m_b) (subst σ₂ z_b) (subst σ₂ o_b) (subst σ₂ t_b)) (subst σ₂ z_b) :=
          qConv_trans (qConv_bitElim (qConv_refl _) (qConv_refl _) (qConv_refl _) ht2) (qConv_of_step (.bit0Beta _ _ _))
        exact ⟨evalClosedLevel u_b, R_mt, hmt_eq, (eqTy_isPer hmt_eq).qconv (qConv_symm hq1) (qConv_symm hq2) hz_rel⟩
      · rcases hm_rel .bit1 .bit1 (Or.inr ⟨qConv_refl .bit1, qConv_refl .bit1⟩) with ⟨R_m1, hm1_eq⟩
        rcases iho henv with ⟨_, R_o, ho_eq, ho_rel⟩
        have hmt1 := eqTy_qconv (qConv_app (qConv_refl _) ht1) (qConv_app (qConv_refl _) ht2) hmt_eq
        rw [eqTy_unique_left ho_eq hm1_eq, eqTy_unique_left hm1_eq hmt1] at ho_rel
        have hq1 : QConv (.bitElim (subst σ₁ m_b) (subst σ₁ z_b) (subst σ₁ o_b) (subst σ₁ t_b)) (subst σ₁ o_b) :=
          qConv_trans (qConv_bitElim (qConv_refl _) (qConv_refl _) (qConv_refl _) ht1) (qConv_of_step (.bit1Beta _ _ _))
        have hq2 : QConv (.bitElim (subst σ₂ m_b) (subst σ₂ z_b) (subst σ₂ o_b) (subst σ₂ t_b)) (subst σ₂ o_b) :=
          qConv_trans (qConv_bitElim (qConv_refl _) (qConv_refl _) (qConv_refl _) ht2) (qConv_of_step (.bit1Beta _ _ _))
        exact ⟨evalClosedLevel u_b, R_mt, hmt_eq, (eqTy_isPer hmt_eq).qconv (qConv_symm hq1) (qConv_symm hq2) ho_rel⟩
  | @wtype Γ_w A_w B_w u_w v_w hA hB ihA ihB =>
      rcases ihA henv with ⟨_, _, hSA, hA_rel⟩
      simp only [subst] at hSA
      rcases extract_sort_eqTy hSA hA_rel with ⟨R_A, hA_eq⟩
      rcases family_from_sort henv hA_eq ihB with ⟨F_B, hB_eq, hBext⟩
      let m := max 1 (max (evalClosedLevel u_w) (evalClosedLevel v_w))
      have h1m : 1 ≤ m := Nat.le_max_left 1 _
      have hum : evalClosedLevel u_w ≤ m := Nat.le_trans (Nat.le_max_left _ _) (Nat.le_max_right 1 _)
      have hvm : evalClosedLevel v_w ≤ m := Nat.le_trans (Nat.le_max_right _ _) (Nat.le_max_right 1 _)
      have hW := eqTy_wtype_mk h1m (eqTy_mono hum hA_eq) (fun x₁ x₂ hx => eqTy_mono hvm (hB_eq x₁ x₂ hx)) hBext
      refine ⟨m + 1, _, eqTy_sort_mk (.max (.succ .zero) (.max u_w v_w)), ?_⟩
      exact ⟨_, hW⟩
  | @sup Γ_s a_s f_s asTy A_s B_s _ u_s v_s hty hc hA hB ha hf _ ihA ihB iha ihf =>
      rcases ihA henv with ⟨_, _, hSA, hA_rel⟩
      simp only [subst] at hSA
      rcases extract_sort_eqTy hSA hA_rel with ⟨R_A, hA_eq⟩
      rcases family_from_sort henv hA_eq ihB with ⟨F_B, hB_eq, hBext⟩
      let m := max 1 (max (evalClosedLevel u_s) (evalClosedLevel v_s))
      have h1m : 1 ≤ m := Nat.le_max_left 1 _
      have hum : evalClosedLevel u_s ≤ m := Nat.le_trans (Nat.le_max_left _ _) (Nat.le_max_right 1 _)
      have hvm : evalClosedLevel v_s ≤ m := Nat.le_trans (Nat.le_max_right _ _) (Nat.le_max_right 1 _)
      have hW := eqTy_wtype_mk h1m (eqTy_mono hum hA_eq) (fun x₁ x₂ hx => eqTy_mono hvm (hB_eq x₁ x₂ hx)) hBext
      have hc1 := conv_to_qConv (conv_subst σ₁ hc)
      have hc2 := conv_to_qConv (conv_subst σ₂ hc)
      have hW_as := eqTy_qconv (qConv_symm hc1) (qConv_symm hc2) hW
      rcases iha henv with ⟨_, Ra', ha'_eq, ha_rel⟩
      rw [eqTy_unique_left ha'_eq hA_eq] at ha_rel
      rcases ihf henv with ⟨_, Rf', hf'_eq, hf_rel⟩
      simp only [subst, subst_subst0, subst_upSubst_shift1] at hf'_eq
      have hFB_a := hB_eq (subst σ₁ a_s) (subst σ₂ a_s) ha_rel
      have hpi_f := eqTy_pi_const_mk (q := .many) (eqTy_mono hvm hFB_a) hW_as
      rw [eqTy_unique_left hf'_eq hpi_f] at hf_rel
      refine ⟨m, WPer R_A F_B, hW_as, ?_⟩
      exact .sup _ _ (subst σ₁ a_s) (subst σ₂ a_s) (subst σ₁ f_s) (subst σ₂ f_s)
        (subst σ₁ A_s) (subst (upSubst σ₁) B_s) (subst σ₂ A_s) (subst (upSubst σ₂) B_s)
        (qConv_sup (qConv_refl _) (qConv_refl _) hc1)
        (qConv_sup (qConv_refl _) (qConv_refl _) hc2)
        ha_rel hf_rel
  | @wrec Γ_w m_w step_w target_w A_w B_w u_w ht hm hstep iht ihm ihs =>
      rcases iht henv with ⟨u_t, R_w, hW, ht_rel⟩
      simp only [subst] at hW
      rw [eqTy_eq_step] at hW
      cases hW with
      | wtype _ _ s₁ p₁ s₂ p₂ Rs Fp hpos_w hwc1 hwc2 hsh hpos_ty hpos_ext =>
          rcases qConv_wtype_inj hwc1 with ⟨hs1_c, hp1_c⟩
          rcases qConv_wtype_inj hwc2 with ⟨hs2_c, hp2_c⟩
          have hsh_eq : EqTy u_t (subst σ₁ A_w) (subst σ₂ A_w) Rs :=
            eqTy_qconv (qConv_symm hs1_c) (qConv_symm hs2_c) (by rw [eqTy_eq_step]; exact hsh)
          have hpos_eq : ∀ x₁ x₂, Rs x₁ x₂ → EqTy u_t (subst0 (subst (upSubst σ₁) B_w) x₁) (subst0 (subst (upSubst σ₂) B_w) x₂) (Fp x₁) := by
            intro x₁ x₂ hx
            exact eqTy_qconv
              (qConv_symm (qConv_subst0 hp1_c (qConv_refl x₁)))
              (qConv_symm (qConv_subst0 hp2_c (qConv_refl x₂)))
              (by rw [eqTy_eq_step]; exact hpos_ty x₁ x₂ hx)
          have hW_orig : EqTy u_t (.wtype (subst σ₁ A_w) (subst (upSubst σ₁) B_w)) (.wtype (subst σ₂ A_w) (subst (upSubst σ₂) B_w)) (WPer Rs Fp) :=
            eqTy_qconv (qConv_symm hwc1) (qConv_symm hwc2) (by
              rw [eqTy_eq_step]
              exact .wtype _ _ s₁ p₁ s₂ p₂ Rs Fp hpos_w (qConv_refl _) (qConv_refl _) hsh hpos_ty hpos_ext)
          -- Extract motive semantics
          rcases ihm henv with ⟨_, R_m, hm_eq, hm_rel⟩
          simp only [subst] at hm_eq
          have hpi_m := eqTy_pi_const_mk (q := .many)
            (eqTy_mono (Nat.le_max_left _ _) hW_orig)
            (eqTy_mono (Nat.le_max_right _ _) (eqTy_sort_mk u_w))
          rw [eqTy_unique_left hm_eq hpi_m] at hm_rel
          -- Functional family F_m for motive applied to W-trees
          let Fm : Expr → Per := fun w e₁ e₂ =>
            ∃ S, EqTy (evalClosedLevel u_w) (.app (subst σ₁ m_w) w) (.app (subst σ₁ m_w) w) S ∧ S e₁ e₂
          have hW_per := eqTy_isPer hW_orig
          have hFm_both : ∀ w₁ w₂, WPer Rs Fp w₁ w₂ →
              EqTy (evalClosedLevel u_w) (.app (subst σ₁ m_w) w₁) (.app (subst σ₂ m_w) w₂) (Fm w₁) := by
            intro w₁ w₂ hw
            rcases hm_rel w₁ w₂ hw with ⟨S, hS⟩
            have hS_eq : Fm w₁ = S := by
              funext e₁ e₂; apply propext; constructor
              · rintro ⟨S', hS', he⟩; rw [eqTy_unique_left hS' (eqTy_refl_left hS)] at he; exact he
              · intro he; exact ⟨S, eqTy_refl_left hS, he⟩
            rw [hS_eq]; exact hS
          have hFm_ext : ∀ w₁ w₂, WPer Rs Fp w₁ w₂ → Fm w₁ = Fm w₂ := by
            intro w₁ w₂ hw
            rcases ihm (validEnv_refl_left henv) with ⟨_, R_m1, hm1_eq, hm1_rel⟩
            simp only [subst] at hm1_eq
            have hpi_m1 := eqTy_pi_const_mk (q := .many)
              (eqTy_mono (Nat.le_max_left _ _) (eqTy_refl_left hW_orig))
              (eqTy_mono (Nat.le_max_right _ _) (eqTy_sort_mk u_w))
            rw [eqTy_unique_left hm1_eq hpi_m1] at hm1_rel
            rcases hm1_rel w₁ w₂ hw with ⟨S, hS⟩
            have h1 : Fm w₁ = S := by
              funext e₁ e₂; apply propext; constructor
              · rintro ⟨S', hS', he⟩; rw [eqTy_unique_left hS' (eqTy_refl_left hS)] at he; exact he
              · intro he; exact ⟨S, eqTy_refl_left hS, he⟩
            have h2 : Fm w₂ = S := by
              funext e₁ e₂; apply propext; constructor
              · rintro ⟨S', hS', he⟩; rw [eqTy_unique_left hS' (eqTy_refl_right hS)] at he; exact he
              · intro he; exact ⟨S, eqTy_refl_right hS, he⟩
            rw [h1, h2]
          -- Extract step semantics by interpreting `subst σ₁ (wrecStepType A_w B_w m_w)`
          rcases ihs henv with ⟨_, R_step, hstep_eq, hstep_rel⟩
          rw [subst_wrecStepType, subst_wrecStepType] at hstep_eq
          let uS := max u_t (evalClosedLevel u_w)
          have hRs_per := eqTy_isPer hsh_eq
          have hstep_sem : EqTy uS
              (wrecStepType (subst σ₁ A_w) (subst (upSubst σ₁) B_w) (subst σ₁ m_w))
              (wrecStepType (subst σ₂ A_w) (subst (upSubst σ₂) B_w) (subst σ₂ m_w))
              (fun st₁ st₂ =>
                ∀ a₁ a₂, Rs a₁ a₂ →
                ∀ f₁ f₂, (∀ b₁ b₂, Fp a₁ b₁ b₂ → WPer Rs Fp (.app f₁ b₁) (.app f₂ b₂)) →
                ∀ h₁ h₂, (∀ b₁ b₂, Fp a₁ b₁ b₂ → Fm (.app f₁ b₁) (.app h₁ b₁) (.app h₂ b₂)) →
                  Fm (.sup a₁ f₁ (.wtype (subst σ₁ A_w) (subst (upSubst σ₁) B_w)))
                    (.app (.app (.app st₁ a₁) f₁) h₁) (.app (.app (.app st₂ a₂) f₂) h₂)) := by
            unfold wrecStepType
            dsimp only
            apply eqTy_pi_mk (eqTy_mono (Nat.le_max_left u_t (evalClosedLevel u_w)) hsh_eq)
              (Fc := fun a => fun g₁ g₂ =>
                ∀ f₁ f₂, (∀ b₁ b₂, Fp a b₁ b₂ → WPer Rs Fp (.app f₁ b₁) (.app f₂ b₂)) →
                ∀ h₁ h₂, (∀ b₁ b₂, Fp a b₁ b₂ → Fm (.app f₁ b₁) (.app h₁ b₁) (.app h₂ b₂)) →
                  Fm (.sup a f₁ (.wtype (subst σ₁ A_w) (subst (upSubst σ₁) B_w)))
                    (.app (.app g₁ f₁) h₁) (.app (.app g₂ f₂) h₂))
            · intro a₁ a₂ ha
              rw [subst0_wrecStep_1, subst0_wrecStep_1]
              have hFp_a := eqTy_mono (Nat.le_max_left u_t (evalClosedLevel u_w)) (hpos_eq a₁ a₂ ha)
              have hch_eq := eqTy_pi_const_mk (q := .many) hFp_a (eqTy_mono (Nat.le_max_left u_t (evalClosedLevel u_w)) hW_orig)
              apply eqTy_pi_mk hch_eq
                (Fc := fun f => fun k₁ k₂ =>
                  ∀ h₁ h₂, (∀ b₁ b₂, Fp a₁ b₁ b₂ → Fm (.app f b₁) (.app h₁ b₁) (.app h₂ b₂)) →
                    Fm (.sup a₁ f (.wtype (subst σ₁ A_w) (subst (upSubst σ₁) B_w)))
                      (.app k₁ h₁) (.app k₂ h₂))
              · intro f₁ f₂ hf
                rw [subst0_wrecStep_2, subst0_wrecStep_2]
                have hhyp_eq : EqTy uS
                    (.pi .many (subst0 (subst (upSubst σ₁) B_w) a₁) (.app (shift1 (subst σ₁ m_w)) (.app (shift1 f₁) (.var 0))))
                    (.pi .many (subst0 (subst (upSubst σ₂) B_w) a₂) (.app (shift1 (subst σ₂ m_w)) (.app (shift1 f₂) (.var 0))))
                    (fun h₁ h₂ => ∀ b₁ b₂, Fp a₁ b₁ b₂ → Fm (.app f₁ b₁) (.app h₁ b₁) (.app h₂ b₂)) := by
                  apply eqTy_pi_mk hFp_a (Fc := fun b => Fm (.app f₁ b))
                  · intro b₁ b₂ hb
                    unfold subst0; simp only [subst, consSubst, subst_consSubst_shift1, subst_var]
                    exact eqTy_mono (Nat.le_max_right u_t (evalClosedLevel u_w)) (hFm_both (.app f₁ b₁) (.app f₂ b₂) (hf b₁ b₂ hb))
                  · intro b₁ b₂ hb
                    have hfa_per := eqTy_isPer hFp_a
                    have hf11 := hW_per.trans (hf b₁ b₂ hb) (hW_per.symm (hf b₂ b₂ (isPer_refl_right hfa_per hb)))
                    exact hFm_ext (.app f₁ b₁) (.app f₁ b₂) hf11
                apply eqTy_pi_mk hhyp_eq (Fc := fun _ => Fm (.sup a₁ f₁ (.wtype (subst σ₁ A_w) (subst (upSubst σ₁) B_w))))
                · intro h₁ h₂ _
                  rw [subst0_wrecStep_3, subst0_wrecStep_3]
                  have hsup_w : WPer Rs Fp (.sup a₁ f₁ (.wtype (subst σ₁ A_w) (subst (upSubst σ₁) B_w)))
                      (.sup a₂ f₂ (.wtype (subst σ₂ A_w) (subst (upSubst σ₂) B_w))) :=
                    .sup _ _ a₁ a₂ f₁ f₂ _ _ _ _ (qConv_refl _) (qConv_refl _) ha hf
                  exact eqTy_mono (Nat.le_max_right u_t (evalClosedLevel u_w)) (hFm_both _ _ hsup_w)
                · intro _ _ _; rfl
              · intro f₁ f₂ hf
                funext k₁ k₂; apply propext
                have hsup_f : WPer Rs Fp
                    (.sup a₁ f₁ (.wtype (subst σ₁ A_w) (subst (upSubst σ₁) B_w)))
                    (.sup a₁ f₂ (.wtype (subst σ₁ A_w) (subst (upSubst σ₁) B_w))) :=
                  .sup _ _ a₁ a₁ f₁ f₂ _ _ _ _ (qConv_refl _) (qConv_refl _) (isPer_refl_left hRs_per ha) hf
                have hsup_eq := hFm_ext _ _ hsup_f
                constructor
                · intro hk h₁ h₂ hh
                  rw [← hsup_eq]
                  apply hk h₁ h₂
                  intro b₁ b₂ hb
                  have hfb : WPer Rs Fp (.app f₁ b₁) (.app f₂ b₁) := hf b₁ b₁ (isPer_refl_left (eqTy_isPer hFp_a) hb)
                  rw [hFm_ext _ _ hfb]
                  exact hh b₁ b₂ hb
                · intro hk h₁ h₂ hh
                  rw [hsup_eq]
                  apply hk h₁ h₂
                  intro b₁ b₂ hb
                  have hfb : WPer Rs Fp (.app f₁ b₁) (.app f₂ b₁) := hf b₁ b₁ (isPer_refl_left (eqTy_isPer hFp_a) hb)
                  rw [← hFm_ext _ _ hfb]
                  exact hh b₁ b₂ hb
            · intro a₁ a₂ ha
              funext f₁ f₂; apply propext
              have hfp_eq := hpos_ext a₁ a₂ ha
              rw [hfp_eq]
              constructor
              · intro hf g₁ g₂ hg h₁ h₂ hh
                have hsup_eq : WPer Rs Fp
                    (.sup a₁ g₁ (.wtype (subst σ₁ A_w) (subst (upSubst σ₁) B_w)))
                    (.sup a₂ g₁ (.wtype (subst σ₁ A_w) (subst (upSubst σ₁) B_w))) := by
                  refine .sup _ _ a₁ a₂ g₁ g₁ _ _ _ _ (qConv_refl _) (qConv_refl _) ha ?_
                  intro b₁ b₂ hb
                  rw [hfp_eq] at hb
                  have hg12 := hg b₁ b₂ hb
                  have hg22 := hg b₂ b₂ (isPer_refl_right (eqTy_isPer (hpos_eq a₂ a₂ (isPer_refl_right hRs_per ha))) hb)
                  exact hW_per.trans hg12 (hW_per.symm hg22)
                rw [← hFm_ext _ _ hsup_eq]
                exact hf g₁ g₂ hg h₁ h₂ hh
              · intro hf g₁ g₂ hg h₁ h₂ hh
                have hsup_eq : WPer Rs Fp
                    (.sup a₁ g₁ (.wtype (subst σ₁ A_w) (subst (upSubst σ₁) B_w)))
                    (.sup a₂ g₁ (.wtype (subst σ₁ A_w) (subst (upSubst σ₁) B_w))) := by
                  refine .sup _ _ a₁ a₂ g₁ g₁ _ _ _ _ (qConv_refl _) (qConv_refl _) ha ?_
                  intro b₁ b₂ hb
                  rw [hfp_eq] at hb
                  have hg12 := hg b₁ b₂ hb
                  have hg22 := hg b₂ b₂ (isPer_refl_right (eqTy_isPer (hpos_eq a₂ a₂ (isPer_refl_right hRs_per ha))) hb)
                  exact hW_per.trans hg12 (hW_per.symm hg22)
                rw [hFm_ext _ _ hsup_eq]
                exact hf g₁ g₂ hg h₁ h₂ hh
          rw [eqTy_unique_left hstep_eq hstep_sem] at hstep_rel
          -- Structural induction on `ht_rel : WPer Rs Fp (subst σ₁ target_w) (subst σ₂ target_w)`
          have hwrec_ind : ∀ w₁ w₂, WPer Rs Fp w₁ w₂ →
              Fm w₁ (.wrec (subst σ₁ m_w) (subst σ₁ step_w) w₁) (.wrec (subst σ₂ m_w) (subst σ₂ step_w) w₂) := by
            intro w₁ w₂ hw
            induction hw with
            | sup e₁ e₂ a₁ a₂ f₁ f₂ sh₁ pos₁ sh₂ pos₂ hc1 hc2 ha hf ih =>
                let lam1 := Expr.lam .many (subst0 pos₁ a₁)
                  (.wrec (shift1 (subst σ₁ m_w)) (shift1 (subst σ₁ step_w)) (.app (shift1 f₁) (.var 0)))
                let lam2 := Expr.lam .many (subst0 pos₂ a₂)
                  (.wrec (shift1 (subst σ₂ m_w)) (shift1 (subst σ₂ step_w)) (.app (shift1 f₂) (.var 0)))
                have hlam_rel : ∀ b₁ b₂, Fp a₁ b₁ b₂ →
                    Fm (.app f₁ b₁) (.app lam1 b₁) (.app lam2 b₂) := by
                  intro b₁ b₂ hb
                  have hrec := ih b₁ b₂ hb
                  have hper := eqTy_isPer (hFm_both (.app f₁ b₁) (.app f₂ b₂) (hf b₁ b₂ hb))
                  have hbeta1 : QConv (.app lam1 b₁) (.wrec (subst σ₁ m_w) (subst σ₁ step_w) (.app f₁ b₁)) := by
                    have h := qConv_of_step (.beta .many (subst0 pos₁ a₁)
                      (.wrec (shift1 (subst σ₁ m_w)) (shift1 (subst σ₁ step_w)) (.app (shift1 f₁) (.var 0))) b₁)
                    unfold subst0 at h; simp only [subst, consSubst, subst_consSubst_shift1, subst_var] at h
                    exact h
                  have hbeta2 : QConv (.app lam2 b₂) (.wrec (subst σ₂ m_w) (subst σ₂ step_w) (.app f₂ b₂)) := by
                    have h := qConv_of_step (.beta .many (subst0 pos₂ a₂)
                      (.wrec (shift1 (subst σ₂ m_w)) (shift1 (subst σ₂ step_w)) (.app (shift1 f₂) (.var 0))) b₂)
                    unfold subst0 at h; simp only [subst, consSubst, subst_consSubst_shift1, subst_var] at h
                    exact h
                  exact hper.qconv (qConv_symm hbeta1) (qConv_symm hbeta2) hrec
                have hres := hstep_rel a₁ a₂ ha f₁ f₂ hf lam1 lam2 hlam_rel
                have hsup_rel : WPer Rs Fp e₁ (.sup a₁ f₁ (.wtype (subst σ₁ A_w) (subst (upSubst σ₁) B_w))) := by
                  refine .sup e₁ _ a₁ a₁ f₁ f₁ sh₁ pos₁ (subst σ₁ A_w) (subst (upSubst σ₁) B_w)
                    hc1 (qConv_refl _) (isPer_refl_left hRs_per ha) ?_
                  intro b₁ b₂ hb
                  have hfb_per := eqTy_isPer (hpos_eq a₁ a₁ (isPer_refl_left hRs_per ha))
                  exact hW_per.trans (hf b₁ b₂ hb) (hW_per.symm (hf b₂ b₂ (isPer_refl_right hfb_per hb)))
                rw [← hFm_ext _ _ hsup_rel] at hres
                have hper_e := eqTy_isPer (hFm_both e₁ e₂ (.sup e₁ e₂ a₁ a₂ f₁ f₂ sh₁ pos₁ sh₂ pos₂ hc1 hc2 ha hf))
                have hw1 : QConv (.wrec (subst σ₁ m_w) (subst σ₁ step_w) e₁) (.app (.app (.app (subst σ₁ step_w) a₁) f₁) lam1) :=
                  qConv_trans (qConv_wrec (qConv_refl _) (qConv_refl _) hc1) (qConv_of_step (.wrecBeta _ _ _ _ _ _))
                have hw2 : QConv (.wrec (subst σ₂ m_w) (subst σ₂ step_w) e₂) (.app (.app (.app (subst σ₂ step_w) a₂) f₂) lam2) :=
                  qConv_trans (qConv_wrec (qConv_refl _) (qConv_refl _) hc2) (qConv_of_step (.wrecBeta _ _ _ _ _ _))
                exact hper_e.qconv (qConv_symm hw1) (qConv_symm hw2) hres
          exact ⟨evalClosedLevel u_w, Fm (subst σ₁ target_w), hFm_both _ _ ht_rel, hwrec_ind _ _ ht_rel⟩
      | sort _ _ _ _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_wtype_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_sort_inv m2 with ⟨_, h2, _⟩; rw [h1] at h2; cases h2
      | empty _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_wtype_inv m1 with ⟨_, _, h1, _, _⟩
          rw [qMultiStep_empty_inv m2] at h1; cases h1
      | unit _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_wtype_inv m1 with ⟨_, _, h1, _, _⟩
          rw [qMultiStep_unit_inv m2] at h1; cases h1
      | bit _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_wtype_inv m1 with ⟨_, _, h1, _, _⟩
          rw [qMultiStep_bit_inv m2] at h1; cases h1
      | pi _ _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_wtype_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_pi_inv m2 with ⟨_, _, h2, _, _⟩; rw [h1] at h2; cases h2
      | sigma _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_wtype_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_sigma_inv m2 with ⟨_, _, h2, _, _⟩; rw [h1] at h2; cases h2
      | id _ _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_wtype_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_id_inv m2 with ⟨_, _, _, h2, _, _, _⟩; rw [h1] at h2; cases h2
      | quot _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_wtype_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_quot_inv m2 with ⟨_, _, h2, _, _⟩; rw [h1] at h2; cases h2
  | @id Γ_i A_i l_i r_i u_i hA hl hr ihA ihl ihr =>
      rcases ihA henv with ⟨_, _, hSA, hA_rel⟩
      simp only [subst] at hSA
      rcases extract_sort_eqTy hSA hA_rel with ⟨R_A, hA_eq⟩
      rcases ihl henv with ⟨_, Rl, hl_eq, hl_rel⟩
      rw [eqTy_unique_left hl_eq hA_eq] at hl_rel
      rcases ihr henv with ⟨_, Rr, hr_eq, hr_rel⟩
      rw [eqTy_unique_left hr_eq hA_eq] at hr_rel
      refine ⟨evalClosedLevel u_i + 1, _, eqTy_sort_mk u_i, ?_⟩
      exact ⟨_, eqTy_id_mk hA_eq hl_rel hr_rel⟩
  | @refl Γ_r A_r v_r u_r hA hv ihA ihv =>
      rcases ihA henv with ⟨_, _, hSA, hA_rel⟩
      simp only [subst] at hSA
      rcases extract_sort_eqTy hSA hA_rel with ⟨R_A, hA_eq⟩
      rcases ihv henv with ⟨_, Rv, hv_eq, hv_rel⟩
      rw [eqTy_unique_left hv_eq hA_eq] at hv_rel
      exact ⟨evalClosedLevel u_r, _, eqTy_id_mk hA_eq hv_rel hv_rel, isPer_refl_left (eqTy_isPer hA_eq) hv_rel⟩
  | @jElim Γ_j m_j base_j proof_j A_j l_j r_j v_j hp hm hb ihp ihm ihb =>
      rcases ihp henv with ⟨u_p, R_id, hid, hp_rel⟩
      simp only [subst] at hid
      rw [eqTy_eq_step] at hid
      cases hid with
      | id _ _ t₁ x₁ y₁ t₂ x₂ y₂ Rt hc1 hc2 hty hx hy =>
          rcases qConv_id_inj hc1 with ⟨ht1_c, hx1_c, hy1_c⟩
          rcases qConv_id_inj hc2 with ⟨ht2_c, hx2_c, hy2_c⟩
          have hA_eq : EqTy u_p (subst σ₁ A_j) (subst σ₂ A_j) Rt :=
            eqTy_qconv (qConv_symm ht1_c) (qConv_symm ht2_c) (by rw [eqTy_eq_step]; exact hty)
          have hRt_per := eqTy_isPer hA_eq
          have hl12 : Rt (subst σ₁ l_j) (subst σ₂ l_j) := hRt_per.qconv (qConv_symm hx1_c) (qConv_symm hx2_c) hx
          have hr12 : Rt (subst σ₁ r_j) (subst σ₂ r_j) := hRt_per.qconv (qConv_symm hy1_c) (qConv_symm hy2_c) hy
          have hlr1 : Rt (subst σ₁ l_j) (subst σ₁ r_j) := hRt_per.qconv (qConv_symm hx1_c) (qConv_symm hy1_c) hp_rel
          have hlr2 : Rt (subst σ₁ l_j) (subst σ₂ r_j) := hRt_per.trans hlr1 hr12
          -- Interpret jMotiveType
          rcases ihm henv with ⟨_, R_m, hm_eq, hm_rel⟩
          rw [subst_jMotiveType, subst_jMotiveType] at hm_eq
          let um := max u_p (evalClosedLevel v_j + 1)
          have hjm : EqTy um (jMotiveType (subst σ₁ A_j) (subst σ₁ l_j) v_j)
              (jMotiveType (subst σ₂ A_j) (subst σ₂ l_j) v_j)
              (fun m₁ m₂ => ∀ z₁ z₂, Rt z₁ z₂ → ∀ p₁ p₂, Rt (subst σ₁ l_j) z₁ →
                ∃ S, EqTy (evalClosedLevel v_j) (.app (.app m₁ z₁) p₁) (.app (.app m₂ z₂) p₂) S) := by
            unfold jMotiveType
            apply eqTy_pi_mk (eqTy_mono (Nat.le_max_left u_p (evalClosedLevel v_j + 1)) hA_eq)
              (Fc := fun z => fun g₁ g₂ => ∀ p₁ p₂, Rt (subst σ₁ l_j) z →
                ∃ S, EqTy (evalClosedLevel v_j) (.app g₁ p₁) (.app g₂ p₂) S)
            · intro z₁ z₂ hz
              unfold subst0; simp only [subst, consSubst, subst_consSubst_shift1, subst_var]
              have hid_z := eqTy_id_mk (eqTy_mono (Nat.le_max_left u_p (evalClosedLevel v_j + 1)) hA_eq) hl12 hz
              exact eqTy_pi_const_mk (q := .many) hid_z (eqTy_mono (Nat.le_max_right u_p (evalClosedLevel v_j + 1)) (eqTy_sort_mk v_j))
            · intro z₁ z₂ hz
              funext g₁ g₂; apply propext
              have hiff : Rt (subst σ₁ l_j) z₁ ↔ Rt (subst σ₁ l_j) z₂ :=
                ⟨fun h => hRt_per.trans h hz, fun h => hRt_per.trans h (hRt_per.symm hz)⟩
              constructor
              · intro hg p₁ p₂ h2; exact hg p₁ p₂ (hiff.mpr h2)
              · intro hg p₁ p₂ h1; exact hg p₁ p₂ (hiff.mp h1)
          rw [eqTy_unique_left hm_eq hjm] at hm_rel
          -- Compare `m r proof` at `(σ₁, σ₂)` and `m l (refl A l)` at `(σ₁, σ₁)` vs `m r proof` at `(σ₁, σ₂)`
          rcases hm_rel (subst σ₁ r_j) (subst σ₂ r_j) hr12 (subst σ₁ proof_j) (subst σ₂ proof_j) hlr1 with ⟨R_res, hres_eq⟩
          rcases hm_rel (subst σ₁ l_j) (subst σ₂ r_j) hlr2 (.refl (subst σ₁ A_j) (subst σ₁ l_j)) (subst σ₂ proof_j) (isPer_refl_left hRt_per hl12) with ⟨R_bridge, hbridge_eq⟩
          rcases ihb henv with ⟨_, R_b, hb_eq, hb_rel⟩
          simp only [subst] at hb_eq
          have hR_b_bridge : R_b = R_bridge := eqTy_unique_left hb_eq hbridge_eq
          have hR_bridge_res : R_bridge = R_res := eqTy_unique_left (eqTy_symm hbridge_eq) (eqTy_symm hres_eq)
          rw [hR_b_bridge, hR_bridge_res] at hb_rel
          have hj1 : QConv (.jElim (subst σ₁ m_j) (subst σ₁ base_j) (subst σ₁ proof_j)) (subst σ₁ base_j) :=
            qConv_of_step (.jErased _ _ _)
          have hj2 : QConv (.jElim (subst σ₂ m_j) (subst σ₂ base_j) (subst σ₂ proof_j)) (subst σ₂ base_j) :=
            qConv_of_step (.jErased _ _ _)
          exact ⟨evalClosedLevel v_j, R_res, hres_eq, (eqTy_isPer hres_eq).qconv (qConv_symm hj1) (qConv_symm hj2) hb_rel⟩
      | sort _ _ _ _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_id_inv m1 with ⟨_, _, _, h1, _, _, _⟩
          rcases qMultiStep_sort_inv m2 with ⟨_, h2, _⟩; rw [h1] at h2; cases h2
      | empty _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_id_inv m1 with ⟨_, _, _, h1, _, _, _⟩
          rw [qMultiStep_empty_inv m2] at h1; cases h1
      | unit _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_id_inv m1 with ⟨_, _, _, h1, _, _, _⟩
          rw [qMultiStep_unit_inv m2] at h1; cases h1
      | bit _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_id_inv m1 with ⟨_, _, _, h1, _, _, _⟩
          rw [qMultiStep_bit_inv m2] at h1; cases h1
      | pi _ _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_id_inv m1 with ⟨_, _, _, h1, _, _, _⟩
          rcases qMultiStep_pi_inv m2 with ⟨_, _, h2, _, _⟩; rw [h1] at h2; cases h2
      | sigma _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_id_inv m1 with ⟨_, _, _, h1, _, _, _⟩
          rcases qMultiStep_sigma_inv m2 with ⟨_, _, h2, _, _⟩; rw [h1] at h2; cases h2
      | wtype _ _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_id_inv m1 with ⟨_, _, _, h1, _, _, _⟩
          rcases qMultiStep_wtype_inv m2 with ⟨_, _, h2, _, _⟩; rw [h1] at h2; cases h2
      | quot _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_id_inv m1 with ⟨_, _, _, h1, _, _, _⟩
          rcases qMultiStep_quot_inv m2 with ⟨_, _, h2, _, _⟩; rw [h1] at h2; cases h2
  | @quot Γ_q c_q rel_q u_q v_q hc hr ihc ihr =>
      rcases ihc henv with ⟨_, _, hSc, hc_rel⟩
      simp only [subst] at hSc
      rcases extract_sort_eqTy hSc hc_rel with ⟨R_c, hc_eq⟩
      rcases ihr henv with ⟨_, R_rel, hrel_eq, hrel_rel⟩
      simp only [subst, subst_upSubst_shift1] at hrel_eq
      have hpi_rel := eqTy_pi_const_mk (q := .many)
        (eqTy_mono (Nat.le_max_left (evalClosedLevel u_q) (evalClosedLevel v_q + 1)) hc_eq)
        (eqTy_pi_const_mk (q := .many)
          (eqTy_mono (Nat.le_max_left (evalClosedLevel u_q) (evalClosedLevel v_q + 1)) hc_eq)
          (eqTy_mono (Nat.le_max_right (evalClosedLevel u_q) (evalClosedLevel v_q + 1)) (eqTy_sort_mk v_q)))
      rw [eqTy_unique_left hrel_eq hpi_rel] at hrel_rel
      let Fr : Expr → Expr → Per := fun x y e₁ e₂ =>
        ∃ S, EqTy (evalClosedLevel v_q) (.app (.app (subst σ₁ rel_q) x) y) (.app (.app (subst σ₁ rel_q) x) y) S ∧ S e₁ e₂
      have hFr_both : ∀ x₁ x₂ y₁ y₂, R_c x₁ x₂ → R_c y₁ y₂ →
          EqTy (evalClosedLevel v_q) (.app (.app (subst σ₁ rel_q) x₁) y₁) (.app (.app (subst σ₂ rel_q) x₂) y₂) (Fr x₁ y₁) := by
        intro x₁ x₂ y₁ y₂ hx hy
        rcases hrel_rel x₁ x₂ hx y₁ y₂ hy with ⟨S, hS⟩
        have heq : Fr x₁ y₁ = S := by
          funext e₁ e₂; apply propext; constructor
          · rintro ⟨S', hS', he⟩; rw [eqTy_unique_left hS' (eqTy_refl_left hS)] at he; exact he
          · intro he; exact ⟨S, eqTy_refl_left hS, he⟩
        rw [heq]; exact hS
      have hFr_ext : ∀ x₁ x₂ y₁ y₂, R_c x₁ x₂ → R_c y₁ y₂ → Fr x₁ y₁ = Fr x₂ y₂ := by
        intro x₁ x₂ y₁ y₂ hx hy
        rcases ihr (validEnv_refl_left henv) with ⟨_, R_rel1, hrel1_eq, hrel1_rel⟩
        simp only [subst, subst_upSubst_shift1] at hrel1_eq
        have hpi_rel1 := eqTy_pi_const_mk (q := .many)
          (eqTy_mono (Nat.le_max_left (evalClosedLevel u_q) (evalClosedLevel v_q + 1)) (eqTy_refl_left hc_eq))
          (eqTy_pi_const_mk (q := .many)
            (eqTy_mono (Nat.le_max_left (evalClosedLevel u_q) (evalClosedLevel v_q + 1)) (eqTy_refl_left hc_eq))
            (eqTy_mono (Nat.le_max_right (evalClosedLevel u_q) (evalClosedLevel v_q + 1)) (eqTy_sort_mk v_q)))
        rw [eqTy_unique_left hrel1_eq hpi_rel1] at hrel1_rel
        rcases hrel1_rel x₁ x₂ hx y₁ y₂ hy with ⟨S, hS⟩
        have h1 : Fr x₁ y₁ = S := by
          funext e₁ e₂; apply propext; constructor
          · rintro ⟨S', hS', he⟩; rw [eqTy_unique_left hS' (eqTy_refl_left hS)] at he; exact he
          · intro he; exact ⟨S, eqTy_refl_left hS, he⟩
        have h2 : Fr x₂ y₂ = S := by
          funext e₁ e₂; apply propext; constructor
          · rintro ⟨S', hS', he⟩; rw [eqTy_unique_left hS' (eqTy_refl_right hS)] at he; exact he
          · intro he; exact ⟨S, eqTy_refl_right hS, he⟩
        rw [h1, h2]
      let m := max (evalClosedLevel u_q) (evalClosedLevel v_q)
      have hQ := eqTy_quot_mk (eqTy_mono (Nat.le_max_left (evalClosedLevel u_q) (evalClosedLevel v_q)) hc_eq)
        (fun x₁ x₂ y₁ y₂ hx hy => eqTy_mono (Nat.le_max_right (evalClosedLevel u_q) (evalClosedLevel v_q)) (hFr_both x₁ x₂ y₁ y₂ hx hy)) hFr_ext
      refine ⟨m + 1, _, eqTy_sort_mk (.max u_q v_q), ?_⟩
      exact ⟨_, hQ⟩
  | @qmk Γ_m qTy val c_m rel_m w_m _ hq hc hcar hv ihq _ ihv =>
      rcases ihq henv with ⟨_, _, hSq, hq_rel⟩
      simp only [subst] at hSq
      rcases extract_sort_eqTy hSq hq_rel with ⟨R_q, hq_eq⟩
      have hq_quot := eqTy_qconv (conv_to_qConv (conv_subst σ₁ hc)) (conv_to_qConv (conv_subst σ₂ hc)) hq_eq
      rw [eqTy_eq_step] at hq_quot
      cases hq_quot with
      | quot _ _ c₁ r₁ c₂ r₂ Rc Fr hc1 hc2 hcar_eq _ _ =>
          rcases qConv_quot_inj hc1 with ⟨hc1_c, _⟩
          rcases qConv_quot_inj hc2 with ⟨hc2_c, _⟩
          have hc_eq : EqTy (evalClosedLevel w_m) (subst σ₁ c_m) (subst σ₂ c_m) Rc :=
            eqTy_qconv (qConv_symm hc1_c) (qConv_symm hc2_c) (by rw [eqTy_eq_step]; exact hcar_eq)
          rcases ihv henv with ⟨_, Rv, hv_eq, hv_rel⟩
          rw [eqTy_unique_left hv_eq hc_eq] at hv_rel
          refine ⟨evalClosedLevel w_m, QuotPer Rc Fr, hq_eq, ?_⟩
          exact ⟨subst σ₁ qTy, subst σ₂ qTy, subst σ₁ val, subst σ₂ val,
            qConv_refl _, qConv_refl _, .base hv_rel⟩
      | sort _ _ _ _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_sort_inv m2 with ⟨_, h2, _⟩; rw [h1] at h2; cases h2
      | empty _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩
          rw [qMultiStep_empty_inv m2] at h1; cases h1
      | unit _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩
          rw [qMultiStep_unit_inv m2] at h1; cases h1
      | bit _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩
          rw [qMultiStep_bit_inv m2] at h1; cases h1
      | pi _ _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_pi_inv m2 with ⟨_, _, h2, _, _⟩; rw [h1] at h2; cases h2
      | sigma _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_sigma_inv m2 with ⟨_, _, h2, _, _⟩; rw [h1] at h2; cases h2
      | wtype _ _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_wtype_inv m2 with ⟨_, _, h2, _, _⟩; rw [h1] at h2; cases h2
      | id _ _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_id_inv m2 with ⟨_, _, _, h2, _, _, _⟩; rw [h1] at h2; cases h2
  | @qlift Γ_l f_l resp_l target_l c_l rel_l resTy u_l ht hres hf hresp iht ihres ihf ihresp =>
      rcases iht henv with ⟨u_t, R_q, hq_eq, ht_rel⟩
      simp only [subst] at hq_eq
      rw [eqTy_eq_step] at hq_eq
      cases hq_eq with
      | quot _ _ c₁ r₁ c₂ r₂ Rc Fr hc1 hc2 hcar_eq hrel_eq hrel_ext =>
          rcases qConv_quot_inj hc1 with ⟨hc1_c, hr1_c⟩
          rcases qConv_quot_inj hc2 with ⟨hc2_c, hr2_c⟩
          have hc_eq : EqTy u_t (subst σ₁ c_l) (subst σ₂ c_l) Rc :=
            eqTy_qconv (qConv_symm hc1_c) (qConv_symm hc2_c) (by rw [eqTy_eq_step]; exact hcar_eq)
          have hRc_per := eqTy_isPer hc_eq
          rcases ihres henv with ⟨_, _, hSres, hres_rel⟩
          simp only [subst] at hSres
          rcases extract_sort_eqTy hSres hres_rel with ⟨R_res, hres_eq⟩
          have hRres_per := eqTy_isPer hres_eq
          rcases ihf henv with ⟨_, R_f, hf_eq, hf_rel⟩
          simp only [subst, subst_upSubst_shift1] at hf_eq
          let uf := max u_t (evalClosedLevel u_l)
          have hpi_f := eqTy_pi_const_mk (q := .many)
            (eqTy_mono (Nat.le_max_left u_t (evalClosedLevel u_l)) hc_eq)
            (eqTy_mono (Nat.le_max_right u_t (evalClosedLevel u_l)) hres_eq)
          rw [eqTy_unique_left hf_eq hpi_f] at hf_rel
          -- Also extract f₁ self-respect from hf_rel
          have hf1_rel : ∀ x₁ x₂, Rc x₁ x₂ → R_res (.app (subst σ₁ f_l) x₁) (.app (subst σ₁ f_l) x₂) := by
            intro x₁ x₂ hx
            exact hRres_per.trans (hf_rel x₁ x₂ hx) (hRres_per.symm (hf_rel x₂ x₂ (isPer_refl_right hRc_per hx)))
          -- Extract respect semantics
          rcases ihresp henv with ⟨_, R_resp, hresp_eq, hresp_rel⟩
          rw [subst_quotRespectType, subst_quotRespectType] at hresp_eq
          have hresp_sem : EqTy uf
              (quotRespectType (subst σ₁ c_l) (subst σ₁ rel_l) (subst σ₁ f_l) (subst σ₁ resTy))
              (quotRespectType (subst σ₂ c_l) (subst σ₂ rel_l) (subst σ₂ f_l) (subst σ₂ resTy))
              (fun _ _ =>
                ∀ x₁ x₂, Rc x₁ x₂ →
                ∀ y₁ y₂, Rc y₁ y₂ →
                ∀ p₁ p₂, Fr x₁ y₁ p₁ p₂ →
                  R_res (.app (subst σ₁ f_l) x₁) (.app (subst σ₁ f_l) y₁)) := by
            unfold quotRespectType
            dsimp only
            apply eqTy_pi_mk (eqTy_mono (Nat.le_max_left u_t (evalClosedLevel u_l)) hc_eq)
              (Fc := fun x => fun _ _ =>
                ∀ y₁ y₂, Rc y₁ y₂ →
                ∀ p₁ p₂, Fr x y₁ p₁ p₂ →
                  R_res (.app (subst σ₁ f_l) x) (.app (subst σ₁ f_l) y₁))
            · intro x₁ x₂ hx
              unfold subst0; simp only [subst, upSubst, consSubst, subst_consSubst_shift1, subst_var]
              have hsh2_r1 : subst (upSubst (consSubst x₁ Expr.var)) (shift 2 (subst σ₁ rel_l)) = shift1 (subst σ₁ rel_l) := by
                have h : shift 2 (subst σ₁ rel_l) = shift1 (shift1 (subst σ₁ rel_l)) := (shift1_shift 1 _).symm
                rw [h, subst_upSubst_shift1, subst_consSubst_shift1, subst_var]
              have hsh2_r2 : subst (upSubst (consSubst x₂ Expr.var)) (shift 2 (subst σ₂ rel_l)) = shift1 (subst σ₂ rel_l) := by
                have h : shift 2 (subst σ₂ rel_l) = shift1 (shift1 (subst σ₂ rel_l)) := (shift1_shift 1 _).symm
                rw [h, subst_upSubst_shift1, subst_consSubst_shift1, subst_var]
              have hsh3_up2 : ∀ e a, subst (upSubst (upSubst (consSubst a Expr.var))) (shift 3 e) = shift 2 e := by
                intro e a
                have h1 : shift 3 e = shift1 (shift 2 e) := (shift1_shift 2 e).symm
                have h2 : shift 2 e = shift1 (shift1 e) := (shift1_shift 1 e).symm
                rw [h1, h2, subst_upSubst_shift1, subst_upSubst_shift1, subst_consSubst_shift1, subst_var]
              rw [hsh2_r1, hsh2_r2, hsh3_up2, hsh3_up2, hsh3_up2, hsh3_up2]
              apply eqTy_pi_mk (eqTy_mono (Nat.le_max_left u_t (evalClosedLevel u_l)) hc_eq)
                (Fc := fun y => fun _ _ =>
                  ∀ p₁ p₂, Fr x₁ y p₁ p₂ →
                    R_res (.app (subst σ₁ f_l) x₁) (.app (subst σ₁ f_l) y))
              · intro y₁ y₂ hy
                unfold subst0; simp only [subst, consSubst, subst_consSubst_shift1, subst_var]
                have hsh2_up1 : ∀ e a, subst (upSubst (consSubst a Expr.var)) (shift 2 e) = shift1 e := by
                  intro e a
                  have h : shift 2 e = shift1 (shift1 e) := (shift1_shift 1 e).symm
                  rw [h, subst_upSubst_shift1, subst_consSubst_shift1, subst_var]
                rw [hsh2_up1, hsh2_up1, hsh2_up1, hsh2_up1]
                have hrel_xy : EqTy uf (.app (.app (subst σ₁ rel_l) x₁) y₁) (.app (.app (subst σ₂ rel_l) x₂) y₂) (Fr x₁ y₁) :=
                  eqTy_mono (Nat.le_max_left u_t (evalClosedLevel u_l))
                    (eqTy_qconv
                      (qConv_symm (qConv_app (qConv_app hr1_c (qConv_refl x₁)) (qConv_refl y₁)))
                      (qConv_symm (qConv_app (qConv_app hr2_c (qConv_refl x₂)) (qConv_refl y₂)))
                      (by rw [eqTy_eq_step]; exact hrel_eq x₁ x₂ y₁ y₂ hx hy))
                have hid_xy : EqTy uf
                    (.id (subst σ₁ resTy) (.app (subst σ₁ f_l) x₁) (.app (subst σ₁ f_l) y₁))
                    (.id (subst σ₂ resTy) (.app (subst σ₂ f_l) x₂) (.app (subst σ₂ f_l) y₂))
                    (fun _ _ => R_res (.app (subst σ₁ f_l) x₁) (.app (subst σ₁ f_l) y₁)) :=
                  eqTy_id_mk (eqTy_mono (Nat.le_max_right u_t (evalClosedLevel u_l)) hres_eq) (hf_rel x₁ x₂ hx) (hf_rel y₁ y₂ hy)
                apply eqTy_pi_mk hrel_xy (Fc := fun _ => fun _ _ => R_res (.app (subst σ₁ f_l) x₁) (.app (subst σ₁ f_l) y₁))
                · intro _ _ _
                  unfold subst0; simp only [subst, subst_upSubst_shift1, subst_consSubst_shift1, consSubst, subst_var]
                  exact hid_xy
                · intro _ _ _; rfl
              · intro y₁ y₂ hy
                funext _ _; apply propext
                have hfr_eq := hrel_ext x₁ x₁ y₁ y₂ (isPer_refl_left hRc_per hx) hy
                have hfy_eq := hf1_rel y₁ y₂ hy
                have hiff : R_res (.app (subst σ₁ f_l) x₁) (.app (subst σ₁ f_l) y₁) ↔
                    R_res (.app (subst σ₁ f_l) x₁) (.app (subst σ₁ f_l) y₂) :=
                  ⟨fun h => hRres_per.trans h hfy_eq, fun h => hRres_per.trans h (hRres_per.symm hfy_eq)⟩
                rw [hfr_eq]
                constructor
                · intro hg p₁ p₂ hp; exact hiff.mp (hg p₁ p₂ hp)
                · intro hg p₁ p₂ hp; exact hiff.mpr (hg p₁ p₂ hp)
            · intro x₁ x₂ hx
              funext _ _; apply propext
              have hfx_eq := hf1_rel x₁ x₂ hx
              constructor
              · intro hg y₁ y₂ hy p₁ p₂ hp
                rw [← hrel_ext x₁ x₂ y₁ y₁ hx (isPer_refl_left hRc_per hy)] at hp
                exact hRres_per.trans (hRres_per.symm hfx_eq) (hg y₁ y₂ hy p₁ p₂ hp)
              · intro hg y₁ y₂ hy p₁ p₂ hp
                rw [hrel_ext x₁ x₂ y₁ y₁ hx (isPer_refl_left hRc_per hy)] at hp
                exact hRres_per.trans hfx_eq (hg y₁ y₂ hy p₁ p₂ hp)
          rw [eqTy_unique_left hresp_eq hresp_sem] at hresp_rel
          rcases ht_rel with ⟨Q₁, Q₂, a₁, a₂, hq1, hq2, hequiv⟩
          have ha2_r : Rc a₂ a₂ := (quotEquiv_dom hRc_per hequiv).2
          have hf1_equiv_all : ∀ x₁ x₂, QuotEquiv Rc Fr x₁ x₂ → R_res (.app (subst σ₁ f_l) x₁) (.app (subst σ₁ f_l) x₂) := by
            intro x₁ x₂ hq
            induction hq with
            | base hr => exact hf1_rel _ _ hr
            | rel h1 h2 hp => exact hresp_rel _ _ h1 _ _ h2 _ _ hp
            | symm _ ih => exact hRres_per.symm ih
            | trans _ _ ih1 ih2 => exact hRres_per.trans ih1 ih2
          have hf12 : R_res (.app (subst σ₁ f_l) a₁) (.app (subst σ₂ f_l) a₂) :=
            hRres_per.trans (hf1_equiv_all a₁ a₂ hequiv) (hf_rel a₂ a₂ ha2_r)
          have hl1 : QConv (.qlift (subst σ₁ f_l) (subst σ₁ resp_l) (subst σ₁ target_l)) (.app (subst σ₁ f_l) a₁) :=
            qConv_trans (qConv_qlift (qConv_refl _) (qConv_refl _) hq1) (qConv_of_step (.qliftBeta _ _ _ _))
          have hl2 : QConv (.qlift (subst σ₂ f_l) (subst σ₂ resp_l) (subst σ₂ target_l)) (.app (subst σ₂ f_l) a₂) :=
            qConv_trans (qConv_qlift (qConv_refl _) (qConv_refl _) hq2) (qConv_of_step (.qliftBeta _ _ _ _))
          exact ⟨evalClosedLevel u_l, R_res, hres_eq, hRres_per.qconv (qConv_symm hl1) (qConv_symm hl2) hf12⟩
      | sort _ _ _ _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_sort_inv m2 with ⟨_, h2, _⟩; rw [h1] at h2; cases h2
      | empty _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩
          rw [qMultiStep_empty_inv m2] at h1; cases h1
      | unit _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩
          rw [qMultiStep_unit_inv m2] at h1; cases h1
      | bit _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩
          rw [qMultiStep_bit_inv m2] at h1; cases h1
      | pi _ _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_pi_inv m2 with ⟨_, _, h2, _, _⟩; rw [h1] at h2; cases h2
      | sigma _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_sigma_inv m2 with ⟨_, _, h2, _, _⟩; rw [h1] at h2; cases h2
      | wtype _ _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_wtype_inv m2 with ⟨_, _, h2, _, _⟩; rw [h1] at h2; cases h2
      | id _ _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_id_inv m2 with ⟨_, _, _, h2, _, _, _⟩; rw [h1] at h2; cases h2
  | @qsound Γ_s qTy l_s r_s rel_p c_s rel_s w_s u_s v_s hq hc hcar hrelty hl hr hrel ihq ihc _ ihl ihr ihrel =>
      rcases ihq henv with ⟨_, _, hSq, hq_rel⟩
      simp only [subst] at hSq
      rcases extract_sort_eqTy hSq hq_rel with ⟨R_q, hq_eq⟩
      have hq_quot := eqTy_qconv (conv_to_qConv (conv_subst σ₁ hc)) (conv_to_qConv (conv_subst σ₂ hc)) hq_eq
      rw [eqTy_eq_step] at hq_quot
      cases hq_quot with
      | quot _ _ c₁ r₁ c₂ r₂ Rc Fr hc1 hc2 hcar_eq hrel_eq _ =>
          rcases qConv_quot_inj hc1 with ⟨hc1_c, hr1_c⟩
          rcases qConv_quot_inj hc2 with ⟨hc2_c, hr2_c⟩
          have hc_eq : EqTy (evalClosedLevel w_s) (subst σ₁ c_s) (subst σ₂ c_s) Rc :=
            eqTy_qconv (qConv_symm hc1_c) (qConv_symm hc2_c) (by rw [eqTy_eq_step]; exact hcar_eq)
          have hRc_per := eqTy_isPer hc_eq
          rcases ihl henv with ⟨_, Rl, hl_eq, hl_rel⟩
          rw [eqTy_unique_left hl_eq hc_eq] at hl_rel
          rcases ihr henv with ⟨_, Rr, hr_eq, hr_rel⟩
          rw [eqTy_unique_left hr_eq hc_eq] at hr_rel
          rcases ihrel henv with ⟨_, Rp, hp_eq, hp_rel⟩
          simp only [subst] at hp_eq
          have hrel_lr : EqTy (evalClosedLevel w_s)
              (.app (.app (subst σ₁ rel_s) (subst σ₁ l_s)) (subst σ₁ r_s))
              (.app (.app (subst σ₂ rel_s) (subst σ₂ l_s)) (subst σ₂ r_s))
              (Fr (subst σ₁ l_s) (subst σ₁ r_s)) :=
            eqTy_qconv
              (qConv_symm (qConv_app (qConv_app hr1_c (qConv_refl _)) (qConv_refl _)))
              (qConv_symm (qConv_app (qConv_app hr2_c (qConv_refl _)) (qConv_refl _)))
              (by rw [eqTy_eq_step]; exact hrel_eq _ _ _ _ hl_rel hr_rel)
          rw [eqTy_unique_left hp_eq hrel_lr] at hp_rel
          have hp11 : Fr (subst σ₁ l_s) (subst σ₁ r_s) (subst σ₁ rel_p) (subst σ₁ rel_p) :=
            isPer_refl_left (eqTy_isPer hrel_lr) hp_rel
          have hqmk_l : QuotPer Rc Fr (.qmk (subst σ₁ qTy) (subst σ₁ l_s)) (.qmk (subst σ₂ qTy) (subst σ₂ l_s)) :=
            ⟨subst σ₁ qTy, subst σ₂ qTy, subst σ₁ l_s, subst σ₂ l_s, qConv_refl _, qConv_refl _, .base hl_rel⟩
          have hqmk_r : QuotPer Rc Fr (.qmk (subst σ₁ qTy) (subst σ₁ r_s)) (.qmk (subst σ₂ qTy) (subst σ₂ r_s)) :=
            ⟨subst σ₁ qTy, subst σ₂ qTy, subst σ₁ r_s, subst σ₂ r_s, qConv_refl _, qConv_refl _, .base hr_rel⟩
          have hqmk_lr : QuotPer Rc Fr (.qmk (subst σ₁ qTy) (subst σ₁ l_s)) (.qmk (subst σ₁ qTy) (subst σ₁ r_s)) :=
            ⟨subst σ₁ qTy, subst σ₁ qTy, subst σ₁ l_s, subst σ₁ r_s, qConv_refl _, qConv_refl _,
              .rel (isPer_refl_left hRc_per hl_rel) (isPer_refl_left hRc_per hr_rel) hp11⟩
          exact ⟨evalClosedLevel w_s, _, eqTy_id_mk hq_eq hqmk_l hqmk_r, hqmk_lr⟩
      | sort _ _ _ _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_sort_inv m2 with ⟨_, h2, _⟩; rw [h1] at h2; cases h2
      | empty _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩
          rw [qMultiStep_empty_inv m2] at h1; cases h1
      | unit _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩
          rw [qMultiStep_unit_inv m2] at h1; cases h1
      | bit _ _ _ hc1 _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩
          rw [qMultiStep_bit_inv m2] at h1; cases h1
      | pi _ _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_pi_inv m2 with ⟨_, _, h2, _, _⟩; rw [h1] at h2; cases h2
      | sigma _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_sigma_inv m2 with ⟨_, _, h2, _, _⟩; rw [h1] at h2; cases h2
      | wtype _ _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_wtype_inv m2 with ⟨_, _, h2, _, _⟩; rw [h1] at h2; cases h2
      | id _ _ _ _ _ _ _ _ _ hc1 _ _ _ _ =>
          rcases hc1 with ⟨w, m1, m2⟩; rcases qMultiStep_quot_inv m1 with ⟨_, _, h1, _, _⟩
          rcases qMultiStep_id_inv m2 with ⟨_, _, _, h2, _, _, _⟩; rw [h1] at h2; cases h2
  | @conv Γ_c t_c A_c B_c u_c ht hB hc iht ihB =>
      rcases iht henv with ⟨u₁, R₁, hA_eq, ht_rel⟩
      rcases ihB henv with ⟨_, _, hSB, hB_rel⟩
      simp only [subst] at hSB
      rcases extract_sort_eqTy hSB hB_rel with ⟨R₂, hB_eq⟩
      have hA_to_B := eqTy_qconv
        (conv_to_qConv (conv_subst σ₁ hc))
        (conv_to_qConv (conv_subst σ₂ hc)) hA_eq
      rw [eqTy_unique_left hA_to_B hB_eq] at ht_rel
      exact ⟨evalClosedLevel u_c, R₂, hB_eq, ht_rel⟩

/-! ## Logical Consistency and Bit Discrimination -/

/--
**Logical Consistency of the Micro-Kernel**:
No closed expression inhabits the empty type `.empty` in the empty context `[]`.
-/
theorem logical_consistency : ∀ t : Expr, ¬ HasType [] t .empty := by
  intro t ht
  rcases typing_sound ht (σ₁ := Expr.var) (σ₂ := Expr.var) trivial with ⟨u, R, hR, htR⟩
  simp only [subst_var] at hR htR
  rw [eqTy_unique_left hR eqTy_empty_mk] at htR
  exact htR

/-- Equivalent non-emptiness formulation of logical consistency (`¬ Nonempty (∃ t, ∅ ⊢ t : ⊥)`). -/
theorem logical_consistency_not_nonempty : ¬ Nonempty (∃ t : Expr, HasType [] t .empty) := by
  rintro ⟨⟨t, ht⟩⟩
  exact logical_consistency t ht

/-- **Bit Discrimination Soundness**: no closed proof equates `bit0` and `bit1`. -/
theorem no_closed_bit0_eq_bit1 : ∀ p : Expr, ¬ HasType [] p (.id .bit .bit0 .bit1) := by
  intro p hp
  rcases typing_sound hp (σ₁ := Expr.var) (σ₂ := Expr.var) trivial with ⟨u, R, hR, hpR⟩
  simp only [subst_var] at hR hpR
  have hid_eq : EqTy 1 (.id .bit .bit0 .bit1) (.id .bit .bit0 .bit1)
      (fun _ _ => (QConv .bit0 .bit1 ∧ QConv .bit0 .bit1) ∨ (QConv .bit0 .bit1 ∧ QConv .bit1 .bit1)) := by
    have h0 : (QConv .bit0 .bit0 ∧ QConv .bit0 .bit0) ∨ (QConv .bit0 .bit1 ∧ QConv .bit0 .bit1) :=
      Or.inl ⟨qConv_refl .bit0, qConv_refl .bit0⟩
    have h1 : (QConv .bit1 .bit0 ∧ QConv .bit1 .bit0) ∨ (QConv .bit1 .bit1 ∧ QConv .bit1 .bit1) :=
      Or.inr ⟨qConv_refl .bit1, qConv_refl .bit1⟩
    have h := eqTy_id_mk eqTy_bit_mk h0 h1
    have hiff : (fun _ _ : Expr => (QConv .bit0 .bit0 ∧ QConv .bit1 .bit0) ∨ (QConv .bit0 .bit1 ∧ QConv .bit1 .bit1)) =
        (fun _ _ : Expr => (QConv .bit0 .bit1 ∧ QConv .bit0 .bit1) ∨ (QConv .bit0 .bit1 ∧ QConv .bit1 .bit1)) := by
      funext _ _; apply propext; constructor
      · rintro (⟨_, h2⟩ | ⟨h1, _⟩)
        · exact False.elim (qConv_bit0_ne_bit1 (qConv_symm h2))
        · exact False.elim (qConv_bit0_ne_bit1 h1)
      · rintro (⟨h1, _⟩ | ⟨h1, _⟩)
        · exact False.elim (qConv_bit0_ne_bit1 h1)
        · exact False.elim (qConv_bit0_ne_bit1 h1)
    rw [hiff] at h
    exact h
  rw [eqTy_unique_left hR hid_eq] at hpR
  rcases hpR with ⟨h, _⟩ | ⟨h, _⟩
  · exact qConv_bit0_ne_bit1 h
  · exact qConv_bit0_ne_bit1 h

end MicroKernel
