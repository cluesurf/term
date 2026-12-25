import MicroKernel.Syntax

/-!
# Reduction, Parallel Reduction, Church-Rosser Confluence, and Type-Former Injectivity

Scope:
- Defines one-step contextual reduction `Step` covering all computation rules
  of the 8-primitive micro-kernel (`beta`, `fst`/`snd` projections, `unitElim`,
  `bitElim`, `wrec`, `J` on `refl`, `qlift` on `qmk`, and closed universe
  normalization on `sort`), reflexive-transitive closure `MultiStep`, and
  joinability conversion `Conv`.
- Defines parallel reduction `ParRed` and Takahashi's complete development
  `dev`, proving `parRed_triangle`, the diamond property, and `church_rosser`.
- Derives conversion transitivity (`conv_trans`), substitution stability, and
  injectivity of every type former (`sort_inj`, `pi_inj`, `sigma_inj`,
  `wtype_inj`, `id_inj`, `quot_inj`).

Does not prove:
- Strong normalization of typed terms (not required for Church-Rosser or type
  preservation).
- Delta-unfolding of named global constants (`Expr.const`), which is handled
  separately by declaration expansion in `MicroKernel.Checker`.
-/

namespace MicroKernel

/-- One-step contextual βι-reduction plus closed universe normalization on `sort`. -/
inductive Step : Expr → Expr → Prop where
  | sortNorm (u : Level) :
      Step (.sort u) (.sort (Level.ofNat (evalClosedLevel u)))
  | beta (q : Quantity) (dom body arg : Expr) :
      Step (.app (.lam q dom body) arg) (subst0 body arg)
  | fstPair (a b ty : Expr) :
      Step (.fst (.pair a b ty)) a
  | sndPair (a b ty : Expr) :
      Step (.snd (.pair a b ty)) b
  | unitBeta (motive branch : Expr) :
      Step (.unitElim motive branch .star) branch
  | bit0Beta (motive zBranch oBranch : Expr) :
      Step (.bitElim motive zBranch oBranch .bit0) zBranch
  | bit1Beta (motive zBranch oBranch : Expr) :
      Step (.bitElim motive zBranch oBranch .bit1) oBranch
  | wrecBeta (motive step a f shape pos : Expr) :
      Step (.wrec motive step (.sup a f (.wtype shape pos)))
        (.app (.app (.app step a) f)
          (.lam .many (subst0 pos a)
            (.wrec (shift1 motive) (shift1 step) (.app (shift1 f) (.var 0)))))
  | jBeta (motive base ty val : Expr) :
      Step (.jElim motive base (.refl ty val)) base
  | qliftBeta (fn respect quotTy val : Expr) :
      Step (.qlift fn respect (.qmk quotTy val)) (.app fn val)
  -- Congruence rules
  | piDom {q dom dom' cod} : Step dom dom' → Step (.pi q dom cod) (.pi q dom' cod)
  | piCod {q dom cod cod'} : Step cod cod' → Step (.pi q dom cod) (.pi q dom cod')
  | lamDom {q dom dom' body} : Step dom dom' → Step (.lam q dom body) (.lam q dom' body)
  | lamBody {q dom body body'} : Step body body' → Step (.lam q dom body) (.lam q dom body')
  | appFn {fn fn' arg} : Step fn fn' → Step (.app fn arg) (.app fn' arg)
  | appArg {fn arg arg'} : Step arg arg' → Step (.app fn arg) (.app fn arg')
  | sigmaFst {a a' b} : Step a a' → Step (.sigma a b) (.sigma a' b)
  | sigmaSnd {a b b'} : Step b b' → Step (.sigma a b) (.sigma a b')
  | pairFst {a a' b ty} : Step a a' → Step (.pair a b ty) (.pair a' b ty)
  | pairSnd {a b b' ty} : Step b b' → Step (.pair a b ty) (.pair a b' ty)
  | pairTy {a b ty ty'} : Step ty ty' → Step (.pair a b ty) (.pair a b ty')
  | fstCong {t t'} : Step t t' → Step (.fst t) (.fst t')
  | sndCong {t t'} : Step t t' → Step (.snd t) (.snd t')
  | emptyElimMotive {m m' p} : Step m m' → Step (.emptyElim m p) (.emptyElim m' p)
  | emptyElimProof {m p p'} : Step p p' → Step (.emptyElim m p) (.emptyElim m p')
  | unitElimMotive {m m' b t} : Step m m' → Step (.unitElim m b t) (.unitElim m' b t)
  | unitElimBranch {m b b' t} : Step b b' → Step (.unitElim m b t) (.unitElim m b' t)
  | unitElimTarget {m b t t'} : Step t t' → Step (.unitElim m b t) (.unitElim m b t')
  | bitElimMotive {m m' z o t} : Step m m' → Step (.bitElim m z o t) (.bitElim m' z o t)
  | bitElimZero {m z z' o t} : Step z z' → Step (.bitElim m z o t) (.bitElim m z' o t)
  | bitElimOne {m z o o' t} : Step o o' → Step (.bitElim m z o t) (.bitElim m z o' t)
  | bitElimTarget {m z o t t'} : Step t t' → Step (.bitElim m z o t) (.bitElim m z o t')
  | wtypeShape {a a' b} : Step a a' → Step (.wtype a b) (.wtype a' b)
  | wtypePos {a b b'} : Step b b' → Step (.wtype a b) (.wtype a b')
  | supShape {a a' f ty} : Step a a' → Step (.sup a f ty) (.sup a' f ty)
  | supChildren {a f f' ty} : Step f f' → Step (.sup a f ty) (.sup a f' ty)
  | supTy {a f ty ty'} : Step ty ty' → Step (.sup a f ty) (.sup a f ty')
  | wrecMotive {m m' s t} : Step m m' → Step (.wrec m s t) (.wrec m' s t)
  | wrecStep {m s s' t} : Step s s' → Step (.wrec m s t) (.wrec m s' t)
  | wrecTarget {m s t t'} : Step t t' → Step (.wrec m s t) (.wrec m s t')
  | idTy {ty ty' l r} : Step ty ty' → Step (.id ty l r) (.id ty' l r)
  | idLhs {ty l l' r} : Step l l' → Step (.id ty l r) (.id ty l' r)
  | idRhs {ty l r r'} : Step r r' → Step (.id ty l r) (.id ty l r')
  | reflTy {ty ty' v} : Step ty ty' → Step (.refl ty v) (.refl ty' v)
  | reflVal {ty v v'} : Step v v' → Step (.refl ty v) (.refl ty v')
  | jElimMotive {m m' b p} : Step m m' → Step (.jElim m b p) (.jElim m' b p)
  | jElimBase {m b b' p} : Step b b' → Step (.jElim m b p) (.jElim m b' p)
  | jElimProof {m b p p'} : Step p p' → Step (.jElim m b p) (.jElim m b p')
  | quotCarrier {c c' r} : Step c c' → Step (.quot c r) (.quot c' r)
  | quotRel {c r r'} : Step r r' → Step (.quot c r) (.quot c r')
  | qmkTy {q q' v} : Step q q' → Step (.qmk q v) (.qmk q' v)
  | qmkVal {q v v'} : Step v v' → Step (.qmk q v) (.qmk q v')
  | qliftFn {f f' r t} : Step f f' → Step (.qlift f r t) (.qlift f' r t)
  | qliftRespect {f r r' t} : Step r r' → Step (.qlift f r t) (.qlift f r' t)
  | qliftTarget {f r t t'} : Step t t' → Step (.qlift f r t) (.qlift f r t')
  | qsoundTy {q q' l r p} : Step q q' → Step (.qsound q l r p) (.qsound q' l r p)
  | qsoundLhs {q l l' r p} : Step l l' → Step (.qsound q l r p) (.qsound q l' r p)
  | qsoundRhs {q l r r' p} : Step r r' → Step (.qsound q l r p) (.qsound q l r' p)
  | qsoundRel {q l r p p'} : Step p p' → Step (.qsound q l r p) (.qsound q l r p')

/-- Reflexive-transitive closure of one-step reduction. -/
inductive MultiStep : Expr → Expr → Prop where
  | refl (e : Expr) : MultiStep e e
  | step {a b c : Expr} : Step a b → MultiStep b c → MultiStep a c

theorem multiStep_single {a b : Expr} (h : Step a b) : MultiStep a b :=
  .step h (.refl b)

theorem multiStep_trans {a b c : Expr} (h₁ : MultiStep a b) (h₂ : MultiStep b c) :
    MultiStep a c := by
  induction h₁ with
  | refl _ => exact h₂
  | step hs _ ih => exact .step hs (ih h₂)

private theorem multiStep_lift {f : Expr → Expr}
    (hf : ∀ {x y}, Step x y → Step (f x) (f y))
    {a b : Expr} (h : MultiStep a b) : MultiStep (f a) (f b) := by
  induction h with
  | refl _ => exact .refl _
  | step hs _ ih => exact .step (hf hs) ih

theorem multiStep_pi {q a a' b b'} (ha : MultiStep a a') (hb : MultiStep b b') :
    MultiStep (.pi q a b) (.pi q a' b') :=
  multiStep_trans
    (multiStep_lift (f := fun x => .pi q x b) Step.piDom ha)
    (multiStep_lift (f := fun x => .pi q a' x) Step.piCod hb)

theorem multiStep_lam {q a a' b b'} (ha : MultiStep a a') (hb : MultiStep b b') :
    MultiStep (.lam q a b) (.lam q a' b') :=
  multiStep_trans
    (multiStep_lift (f := fun x => .lam q x b) Step.lamDom ha)
    (multiStep_lift (f := fun x => .lam q a' x) Step.lamBody hb)

theorem multiStep_app {f f' a a'} (hf : MultiStep f f') (ha : MultiStep a a') :
    MultiStep (.app f a) (.app f' a') :=
  multiStep_trans
    (multiStep_lift (f := fun x => .app x a) Step.appFn hf)
    (multiStep_lift (f := fun x => .app f' x) Step.appArg ha)

theorem multiStep_sigma {a a' b b'} (ha : MultiStep a a') (hb : MultiStep b b') :
    MultiStep (.sigma a b) (.sigma a' b') :=
  multiStep_trans
    (multiStep_lift (f := fun x => .sigma x b) Step.sigmaFst ha)
    (multiStep_lift (f := fun x => .sigma a' x) Step.sigmaSnd hb)

theorem multiStep_pair {a a' b b' ty ty'}
    (ha : MultiStep a a') (hb : MultiStep b b') (ht : MultiStep ty ty') :
    MultiStep (.pair a b ty) (.pair a' b' ty') :=
  multiStep_trans
    (multiStep_lift (f := fun x => .pair x b ty) Step.pairFst ha)
    (multiStep_trans
      (multiStep_lift (f := fun x => .pair a' x ty) Step.pairSnd hb)
      (multiStep_lift (f := fun x => .pair a' b' x) Step.pairTy ht))

theorem multiStep_fst {t t'} (h : MultiStep t t') : MultiStep (.fst t) (.fst t') :=
  multiStep_lift Step.fstCong h

theorem multiStep_snd {t t'} (h : MultiStep t t') : MultiStep (.snd t) (.snd t') :=
  multiStep_lift Step.sndCong h

theorem multiStep_emptyElim {m m' p p'} (hm : MultiStep m m') (hp : MultiStep p p') :
    MultiStep (.emptyElim m p) (.emptyElim m' p') :=
  multiStep_trans
    (multiStep_lift (f := fun x => .emptyElim x p) Step.emptyElimMotive hm)
    (multiStep_lift (f := fun x => .emptyElim m' x) Step.emptyElimProof hp)

theorem multiStep_unitElim {m m' b b' t t'}
    (hm : MultiStep m m') (hb : MultiStep b b') (ht : MultiStep t t') :
    MultiStep (.unitElim m b t) (.unitElim m' b' t') :=
  multiStep_trans
    (multiStep_lift (f := fun x => .unitElim x b t) Step.unitElimMotive hm)
    (multiStep_trans
      (multiStep_lift (f := fun x => .unitElim m' x t) Step.unitElimBranch hb)
      (multiStep_lift (f := fun x => .unitElim m' b' x) Step.unitElimTarget ht))

theorem multiStep_bitElim {m m' z z' o o' t t'}
    (hm : MultiStep m m') (hz : MultiStep z z') (ho : MultiStep o o') (ht : MultiStep t t') :
    MultiStep (.bitElim m z o t) (.bitElim m' z' o' t') :=
  multiStep_trans
    (multiStep_lift (f := fun x => .bitElim x z o t) Step.bitElimMotive hm)
    (multiStep_trans
      (multiStep_lift (f := fun x => .bitElim m' x o t) Step.bitElimZero hz)
      (multiStep_trans
        (multiStep_lift (f := fun x => .bitElim m' z' x t) Step.bitElimOne ho)
        (multiStep_lift (f := fun x => .bitElim m' z' o' x) Step.bitElimTarget ht)))

theorem multiStep_wtype {a a' b b'} (ha : MultiStep a a') (hb : MultiStep b b') :
    MultiStep (.wtype a b) (.wtype a' b') :=
  multiStep_trans
    (multiStep_lift (f := fun x => .wtype x b) Step.wtypeShape ha)
    (multiStep_lift (f := fun x => .wtype a' x) Step.wtypePos hb)

theorem multiStep_sup {a a' f f' ty ty'}
    (ha : MultiStep a a') (hf : MultiStep f f') (ht : MultiStep ty ty') :
    MultiStep (.sup a f ty) (.sup a' f' ty') :=
  multiStep_trans
    (multiStep_lift (f := fun x => .sup x f ty) Step.supShape ha)
    (multiStep_trans
      (multiStep_lift (f := fun x => .sup a' x ty) Step.supChildren hf)
      (multiStep_lift (f := fun x => .sup a' f' x) Step.supTy ht))

theorem multiStep_wrec {m m' s s' t t'}
    (hm : MultiStep m m') (hs : MultiStep s s') (ht : MultiStep t t') :
    MultiStep (.wrec m s t) (.wrec m' s' t') :=
  multiStep_trans
    (multiStep_lift (f := fun x => .wrec x s t) Step.wrecMotive hm)
    (multiStep_trans
      (multiStep_lift (f := fun x => .wrec m' x t) Step.wrecStep hs)
      (multiStep_lift (f := fun x => .wrec m' s' x) Step.wrecTarget ht))

theorem multiStep_id {ty ty' l l' r r'}
    (ht : MultiStep ty ty') (hl : MultiStep l l') (hr : MultiStep r r') :
    MultiStep (.id ty l r) (.id ty' l' r') :=
  multiStep_trans
    (multiStep_lift (f := fun x => .id x l r) Step.idTy ht)
    (multiStep_trans
      (multiStep_lift (f := fun x => .id ty' x r) Step.idLhs hl)
      (multiStep_lift (f := fun x => .id ty' l' x) Step.idRhs hr))

theorem multiStep_reflExpr {ty ty' v v'} (ht : MultiStep ty ty') (hv : MultiStep v v') :
    MultiStep (.refl ty v) (.refl ty' v') :=
  multiStep_trans
    (multiStep_lift (f := fun x => .refl x v) Step.reflTy ht)
    (multiStep_lift (f := fun x => .refl ty' x) Step.reflVal hv)

theorem multiStep_jElim {m m' b b' p p'}
    (hm : MultiStep m m') (hb : MultiStep b b') (hp : MultiStep p p') :
    MultiStep (.jElim m b p) (.jElim m' b' p') :=
  multiStep_trans
    (multiStep_lift (f := fun x => .jElim x b p) Step.jElimMotive hm)
    (multiStep_trans
      (multiStep_lift (f := fun x => .jElim m' x p) Step.jElimBase hb)
      (multiStep_lift (f := fun x => .jElim m' b' x) Step.jElimProof hp))

theorem multiStep_quot {c c' r r'} (hc : MultiStep c c') (hr : MultiStep r r') :
    MultiStep (.quot c r) (.quot c' r') :=
  multiStep_trans
    (multiStep_lift (f := fun x => .quot x r) Step.quotCarrier hc)
    (multiStep_lift (f := fun x => .quot c' x) Step.quotRel hr)

theorem multiStep_qmk {q q' v v'} (hq : MultiStep q q') (hv : MultiStep v v') :
    MultiStep (.qmk q v) (.qmk q' v') :=
  multiStep_trans
    (multiStep_lift (f := fun x => .qmk x v) Step.qmkTy hq)
    (multiStep_lift (f := fun x => .qmk q' x) Step.qmkVal hv)

theorem multiStep_qlift {f f' r r' t t'}
    (hf : MultiStep f f') (hr : MultiStep r r') (ht : MultiStep t t') :
    MultiStep (.qlift f r t) (.qlift f' r' t') :=
  multiStep_trans
    (multiStep_lift (f := fun x => .qlift x r t) Step.qliftFn hf)
    (multiStep_trans
      (multiStep_lift (f := fun x => .qlift f' x t) Step.qliftRespect hr)
      (multiStep_lift (f := fun x => .qlift f' r' x) Step.qliftTarget ht))

theorem multiStep_qsound {q q' l l' r r' p p'}
    (hq : MultiStep q q') (hl : MultiStep l l') (hr : MultiStep r r') (hp : MultiStep p p') :
    MultiStep (.qsound q l r p) (.qsound q' l' r' p') :=
  multiStep_trans
    (multiStep_lift (f := fun x => .qsound x l r p) Step.qsoundTy hq)
    (multiStep_trans
      (multiStep_lift (f := fun x => .qsound q' x r p) Step.qsoundLhs hl)
      (multiStep_trans
        (multiStep_lift (f := fun x => .qsound q' l' x p) Step.qsoundRhs hr)
        (multiStep_lift (f := fun x => .qsound q' l' r' x) Step.qsoundRel hp)))

/-! ## Parallel Reduction and Takahashi Complete Development -/

/-- Parallel reduction contracting any subset of redexes simultaneously. -/
inductive ParRed : Expr → Expr → Prop where
  | var (i : Nat) : ParRed (.var i) (.var i)
  | const (name : String) : ParRed (.const name) (.const name)
  | sortRefl (u : Level) : ParRed (.sort u) (.sort u)
  | sortNorm (u : Level) : ParRed (.sort u) (.sort (Level.ofNat (evalClosedLevel u)))
  | empty : ParRed .empty .empty
  | unit : ParRed .unit .unit
  | star : ParRed .star .star
  | bit : ParRed .bit .bit
  | bit0 : ParRed .bit0 .bit0
  | bit1 : ParRed .bit1 .bit1
  | pi {q dom dom' cod cod'} :
      ParRed dom dom' → ParRed cod cod' → ParRed (.pi q dom cod) (.pi q dom' cod')
  | lam {q dom dom' body body'} :
      ParRed dom dom' → ParRed body body' → ParRed (.lam q dom body) (.lam q dom' body')
  | app {fn fn' arg arg'} :
      ParRed fn fn' → ParRed arg arg' → ParRed (.app fn arg) (.app fn' arg')
  | sigma {a a' b b'} :
      ParRed a a' → ParRed b b' → ParRed (.sigma a b) (.sigma a' b')
  | pair {a a' b b' ty ty'} :
      ParRed a a' → ParRed b b' → ParRed ty ty' → ParRed (.pair a b ty) (.pair a' b' ty')
  | fst {t t'} : ParRed t t' → ParRed (.fst t) (.fst t')
  | snd {t t'} : ParRed t t' → ParRed (.snd t) (.snd t')
  | emptyElim {m m' p p'} :
      ParRed m m' → ParRed p p' → ParRed (.emptyElim m p) (.emptyElim m' p')
  | unitElim {m m' b b' t t'} :
      ParRed m m' → ParRed b b' → ParRed t t' → ParRed (.unitElim m b t) (.unitElim m' b' t')
  | bitElim {m m' z z' o o' t t'} :
      ParRed m m' → ParRed z z' → ParRed o o' → ParRed t t' →
      ParRed (.bitElim m z o t) (.bitElim m' z' o' t')
  | wtype {a a' b b'} :
      ParRed a a' → ParRed b b' → ParRed (.wtype a b) (.wtype a' b')
  | sup {a a' f f' ty ty'} :
      ParRed a a' → ParRed f f' → ParRed ty ty' → ParRed (.sup a f ty) (.sup a' f' ty')
  | wrec {m m' s s' t t'} :
      ParRed m m' → ParRed s s' → ParRed t t' → ParRed (.wrec m s t) (.wrec m' s' t')
  | id {ty ty' l l' r r'} :
      ParRed ty ty' → ParRed l l' → ParRed r r' → ParRed (.id ty l r) (.id ty' l' r')
  | refl {ty ty' v v'} :
      ParRed ty ty' → ParRed v v' → ParRed (.refl ty v) (.refl ty' v')
  | jElim {m m' b b' p p'} :
      ParRed m m' → ParRed b b' → ParRed p p' → ParRed (.jElim m b p) (.jElim m' b' p')
  | quot {c c' r r'} :
      ParRed c c' → ParRed r r' → ParRed (.quot c r) (.quot c' r')
  | qmk {q q' v v'} :
      ParRed q q' → ParRed v v' → ParRed (.qmk q v) (.qmk q' v')
  | qlift {f f' r r' t t'} :
      ParRed f f' → ParRed r r' → ParRed t t' → ParRed (.qlift f r t) (.qlift f' r' t')
  | qsound {q q' l l' r r' p p'} :
      ParRed q q' → ParRed l l' → ParRed r r' → ParRed p p' →
      ParRed (.qsound q l r p) (.qsound q' l' r' p')
  -- Redex contractions
  | beta {q dom body body' arg arg'} :
      ParRed body body' → ParRed arg arg' →
      ParRed (.app (.lam q dom body) arg) (subst0 body' arg')
  | fstPair {a a' b ty} :
      ParRed a a' → ParRed (.fst (.pair a b ty)) a'
  | sndPair {a b b' ty} :
      ParRed b b' → ParRed (.snd (.pair a b ty)) b'
  | unitBeta {m b b'} :
      ParRed b b' → ParRed (.unitElim m b .star) b'
  | bit0Beta {m z z' o} :
      ParRed z z' → ParRed (.bitElim m z o .bit0) z'
  | bit1Beta {m z o o'} :
      ParRed o o' → ParRed (.bitElim m z o .bit1) o'
  | wrecBeta {m m' s s' a a' f f' shape pos pos'} :
      ParRed m m' → ParRed s s' → ParRed a a' → ParRed f f' → ParRed pos pos' →
      ParRed (.wrec m s (.sup a f (.wtype shape pos)))
        (.app (.app (.app s' a') f')
          (.lam .many (subst0 pos' a')
            (.wrec (shift1 m') (shift1 s') (.app (shift1 f') (.var 0)))))
  | jBeta {m b b' ty val} :
      ParRed b b' → ParRed (.jElim m b (.refl ty val)) b'
  | qliftBeta {f f' r qTy v v'} :
      ParRed f f' → ParRed v v' → ParRed (.qlift f r (.qmk qTy v)) (.app f' v')

theorem parRed_refl (e : Expr) : ParRed e e := by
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

theorem step_to_parRed {a b : Expr} (h : Step a b) : ParRed a b := by
  induction h with
  | sortNorm u => exact .sortNorm u
  | beta _ _ _ _ => exact .beta (parRed_refl _) (parRed_refl _)
  | fstPair _ _ _ => exact .fstPair (parRed_refl _)
  | sndPair _ _ _ => exact .sndPair (parRed_refl _)
  | unitBeta _ _ => exact .unitBeta (parRed_refl _)
  | bit0Beta _ _ _ => exact .bit0Beta (parRed_refl _)
  | bit1Beta _ _ _ => exact .bit1Beta (parRed_refl _)
  | wrecBeta _ _ _ _ _ _ =>
      exact .wrecBeta (parRed_refl _) (parRed_refl _) (parRed_refl _) (parRed_refl _) (parRed_refl _)
  | jBeta _ _ _ _ => exact .jBeta (parRed_refl _)
  | qliftBeta _ _ _ _ => exact .qliftBeta (parRed_refl _) (parRed_refl _)
  | piDom _ ih => exact .pi ih (parRed_refl _)
  | piCod _ ih => exact .pi (parRed_refl _) ih
  | lamDom _ ih => exact .lam ih (parRed_refl _)
  | lamBody _ ih => exact .lam (parRed_refl _) ih
  | appFn _ ih => exact .app ih (parRed_refl _)
  | appArg _ ih => exact .app (parRed_refl _) ih
  | sigmaFst _ ih => exact .sigma ih (parRed_refl _)
  | sigmaSnd _ ih => exact .sigma (parRed_refl _) ih
  | pairFst _ ih => exact .pair ih (parRed_refl _) (parRed_refl _)
  | pairSnd _ ih => exact .pair (parRed_refl _) ih (parRed_refl _)
  | pairTy _ ih => exact .pair (parRed_refl _) (parRed_refl _) ih
  | fstCong _ ih => exact .fst ih
  | sndCong _ ih => exact .snd ih
  | emptyElimMotive _ ih => exact .emptyElim ih (parRed_refl _)
  | emptyElimProof _ ih => exact .emptyElim (parRed_refl _) ih
  | unitElimMotive _ ih => exact .unitElim ih (parRed_refl _) (parRed_refl _)
  | unitElimBranch _ ih => exact .unitElim (parRed_refl _) ih (parRed_refl _)
  | unitElimTarget _ ih => exact .unitElim (parRed_refl _) (parRed_refl _) ih
  | bitElimMotive _ ih => exact .bitElim ih (parRed_refl _) (parRed_refl _) (parRed_refl _)
  | bitElimZero _ ih => exact .bitElim (parRed_refl _) ih (parRed_refl _) (parRed_refl _)
  | bitElimOne _ ih => exact .bitElim (parRed_refl _) (parRed_refl _) ih (parRed_refl _)
  | bitElimTarget _ ih => exact .bitElim (parRed_refl _) (parRed_refl _) (parRed_refl _) ih
  | wtypeShape _ ih => exact .wtype ih (parRed_refl _)
  | wtypePos _ ih => exact .wtype (parRed_refl _) ih
  | supShape _ ih => exact .sup ih (parRed_refl _) (parRed_refl _)
  | supChildren _ ih => exact .sup (parRed_refl _) ih (parRed_refl _)
  | supTy _ ih => exact .sup (parRed_refl _) (parRed_refl _) ih
  | wrecMotive _ ih => exact .wrec ih (parRed_refl _) (parRed_refl _)
  | wrecStep _ ih => exact .wrec (parRed_refl _) ih (parRed_refl _)
  | wrecTarget _ ih => exact .wrec (parRed_refl _) (parRed_refl _) ih
  | idTy _ ih => exact .id ih (parRed_refl _) (parRed_refl _)
  | idLhs _ ih => exact .id (parRed_refl _) ih (parRed_refl _)
  | idRhs _ ih => exact .id (parRed_refl _) (parRed_refl _) ih
  | reflTy _ ih => exact .refl ih (parRed_refl _)
  | reflVal _ ih => exact .refl (parRed_refl _) ih
  | jElimMotive _ ih => exact .jElim ih (parRed_refl _) (parRed_refl _)
  | jElimBase _ ih => exact .jElim (parRed_refl _) ih (parRed_refl _)
  | jElimProof _ ih => exact .jElim (parRed_refl _) (parRed_refl _) ih
  | quotCarrier _ ih => exact .quot ih (parRed_refl _)
  | quotRel _ ih => exact .quot (parRed_refl _) ih
  | qmkTy _ ih => exact .qmk ih (parRed_refl _)
  | qmkVal _ ih => exact .qmk (parRed_refl _) ih
  | qliftFn _ ih => exact .qlift ih (parRed_refl _) (parRed_refl _)
  | qliftRespect _ ih => exact .qlift (parRed_refl _) ih (parRed_refl _)
  | qliftTarget _ ih => exact .qlift (parRed_refl _) (parRed_refl _) ih
  | qsoundTy _ ih => exact .qsound ih (parRed_refl _) (parRed_refl _) (parRed_refl _)
  | qsoundLhs _ ih => exact .qsound (parRed_refl _) ih (parRed_refl _) (parRed_refl _)
  | qsoundRhs _ ih => exact .qsound (parRed_refl _) (parRed_refl _) ih (parRed_refl _)
  | qsoundRel _ ih => exact .qsound (parRed_refl _) (parRed_refl _) (parRed_refl _) ih

theorem parRed_to_multiStep {a b : Expr} (h : ParRed a b) : MultiStep a b := by
  induction h with
  | var _ | const _ | sortRefl _ | empty | unit | star | bit | bit0 | bit1 => exact .refl _
  | sortNorm u => exact multiStep_single (.sortNorm u)
  | pi _ _ ih1 ih2 => exact multiStep_pi ih1 ih2
  | lam _ _ ih1 ih2 => exact multiStep_lam ih1 ih2
  | app _ _ ih1 ih2 => exact multiStep_app ih1 ih2
  | sigma _ _ ih1 ih2 => exact multiStep_sigma ih1 ih2
  | pair _ _ _ ih1 ih2 ih3 => exact multiStep_pair ih1 ih2 ih3
  | fst _ ih => exact multiStep_fst ih
  | snd _ ih => exact multiStep_snd ih
  | emptyElim _ _ ih1 ih2 => exact multiStep_emptyElim ih1 ih2
  | unitElim _ _ _ ih1 ih2 ih3 => exact multiStep_unitElim ih1 ih2 ih3
  | bitElim _ _ _ _ ih1 ih2 ih3 ih4 => exact multiStep_bitElim ih1 ih2 ih3 ih4
  | wtype _ _ ih1 ih2 => exact multiStep_wtype ih1 ih2
  | sup _ _ _ ih1 ih2 ih3 => exact multiStep_sup ih1 ih2 ih3
  | wrec _ _ _ ih1 ih2 ih3 => exact multiStep_wrec ih1 ih2 ih3
  | id _ _ _ ih1 ih2 ih3 => exact multiStep_id ih1 ih2 ih3
  | refl _ _ ih1 ih2 => exact multiStep_reflExpr ih1 ih2
  | jElim _ _ _ ih1 ih2 ih3 => exact multiStep_jElim ih1 ih2 ih3
  | quot _ _ ih1 ih2 => exact multiStep_quot ih1 ih2
  | qmk _ _ ih1 ih2 => exact multiStep_qmk ih1 ih2
  | qlift _ _ _ ih1 ih2 ih3 => exact multiStep_qlift ih1 ih2 ih3
  | qsound _ _ _ _ ih1 ih2 ih3 ih4 => exact multiStep_qsound ih1 ih2 ih3 ih4
  | beta _ _ ihb iha =>
      exact multiStep_trans
        (multiStep_app (multiStep_lam (.refl _) ihb) iha)
        (multiStep_single (.beta _ _ _ _))
  | fstPair _ ih =>
      exact multiStep_trans
        (multiStep_fst (multiStep_pair ih (.refl _) (.refl _)))
        (multiStep_single (.fstPair _ _ _))
  | sndPair _ ih =>
      exact multiStep_trans
        (multiStep_snd (multiStep_pair (.refl _) ih (.refl _)))
        (multiStep_single (.sndPair _ _ _))
  | unitBeta _ ih =>
      exact multiStep_trans
        (multiStep_unitElim (.refl _) ih (.refl _))
        (multiStep_single (.unitBeta _ _))
  | bit0Beta _ ih =>
      exact multiStep_trans
        (multiStep_bitElim (.refl _) ih (.refl _) (.refl _))
        (multiStep_single (.bit0Beta _ _ _))
  | bit1Beta _ ih =>
      exact multiStep_trans
        (multiStep_bitElim (.refl _) (.refl _) ih (.refl _))
        (multiStep_single (.bit1Beta _ _ _))
  | wrecBeta _ _ _ _ _ ihm ihs iha ihf ihp =>
      exact multiStep_trans
        (multiStep_wrec ihm ihs (multiStep_sup iha ihf (multiStep_wtype (.refl _) ihp)))
        (multiStep_single (.wrecBeta _ _ _ _ _ _))
  | jBeta _ ih =>
      exact multiStep_trans
        (multiStep_jElim (.refl _) ih (.refl _))
        (multiStep_single (.jBeta _ _ _ _))
  | qliftBeta _ _ ihf ihv =>
      exact multiStep_trans
        (multiStep_qlift ihf (.refl _) (multiStep_qmk (.refl _) ihv))
        (multiStep_single (.qliftBeta _ _ _ _))

theorem parRed_rename (ξ : Nat → Nat) {a b : Expr} (h : ParRed a b) :
    ParRed (rename ξ a) (rename ξ b) := by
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
  | beta _ _ ihb iha =>
      simp only [rename, rename_subst0]
      exact .beta (ihb (upRen ξ)) (iha ξ)
  | fstPair _ ih => exact .fstPair (ih ξ)
  | sndPair _ ih => exact .sndPair (ih ξ)
  | unitBeta _ ih => exact .unitBeta (ih ξ)
  | bit0Beta _ ih => exact .bit0Beta (ih ξ)
  | bit1Beta _ ih => exact .bit1Beta (ih ξ)
  | wrecBeta _ _ _ _ _ ihm ihs iha ihf ihp =>
      simp only [rename, rename_subst0, rename_shift1_upRen, upRen]
      exact .wrecBeta (ihm ξ) (ihs ξ) (iha ξ) (ihf ξ) (ihp (upRen ξ))
  | jBeta _ ih => exact .jBeta (ih ξ)
  | qliftBeta _ _ ihf ihv => exact .qliftBeta (ihf ξ) (ihv ξ)

private theorem parRed_upSubst {σ₁ σ₂ : Nat → Expr}
    (h : ∀ n, ParRed (σ₁ n) (σ₂ n)) : ∀ n, ParRed (upSubst σ₁ n) (upSubst σ₂ n)
  | 0 => .var 0
  | n + 1 => parRed_rename (· + 1) (h n)

theorem parRed_subst {σ₁ σ₂ : Nat → Expr} (hσ : ∀ n, ParRed (σ₁ n) (σ₂ n))
    {a b : Expr} (h : ParRed a b) : ParRed (subst σ₁ a) (subst σ₂ b) := by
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
  | pi _ _ ih1 ih2 => exact .pi (ih1 hσ) (ih2 (parRed_upSubst hσ))
  | lam _ _ ih1 ih2 => exact .lam (ih1 hσ) (ih2 (parRed_upSubst hσ))
  | app _ _ ih1 ih2 => exact .app (ih1 hσ) (ih2 hσ)
  | sigma _ _ ih1 ih2 => exact .sigma (ih1 hσ) (ih2 (parRed_upSubst hσ))
  | pair _ _ _ ih1 ih2 ih3 => exact .pair (ih1 hσ) (ih2 hσ) (ih3 hσ)
  | fst _ ih => exact .fst (ih hσ)
  | snd _ ih => exact .snd (ih hσ)
  | emptyElim _ _ ih1 ih2 => exact .emptyElim (ih1 hσ) (ih2 hσ)
  | unitElim _ _ _ ih1 ih2 ih3 => exact .unitElim (ih1 hσ) (ih2 hσ) (ih3 hσ)
  | bitElim _ _ _ _ ih1 ih2 ih3 ih4 => exact .bitElim (ih1 hσ) (ih2 hσ) (ih3 hσ) (ih4 hσ)
  | wtype _ _ ih1 ih2 => exact .wtype (ih1 hσ) (ih2 (parRed_upSubst hσ))
  | sup _ _ _ ih1 ih2 ih3 => exact .sup (ih1 hσ) (ih2 hσ) (ih3 hσ)
  | wrec _ _ _ ih1 ih2 ih3 => exact .wrec (ih1 hσ) (ih2 hσ) (ih3 hσ)
  | id _ _ _ ih1 ih2 ih3 => exact .id (ih1 hσ) (ih2 hσ) (ih3 hσ)
  | refl _ _ ih1 ih2 => exact .refl (ih1 hσ) (ih2 hσ)
  | jElim _ _ _ ih1 ih2 ih3 => exact .jElim (ih1 hσ) (ih2 hσ) (ih3 hσ)
  | quot _ _ ih1 ih2 => exact .quot (ih1 hσ) (ih2 hσ)
  | qmk _ _ ih1 ih2 => exact .qmk (ih1 hσ) (ih2 hσ)
  | qlift _ _ _ ih1 ih2 ih3 => exact .qlift (ih1 hσ) (ih2 hσ) (ih3 hσ)
  | qsound _ _ _ _ ih1 ih2 ih3 ih4 => exact .qsound (ih1 hσ) (ih2 hσ) (ih3 hσ) (ih4 hσ)
  | beta _ _ ihb iha =>
      simp only [subst, subst_subst0]
      exact .beta (ihb (parRed_upSubst hσ)) (iha hσ)
  | fstPair _ ih => exact .fstPair (ih hσ)
  | sndPair _ ih => exact .sndPair (ih hσ)
  | unitBeta _ ih => exact .unitBeta (ih hσ)
  | bit0Beta _ ih => exact .bit0Beta (ih hσ)
  | bit1Beta _ ih => exact .bit1Beta (ih hσ)
  | wrecBeta _ _ _ _ _ ihm ihs iha ihf ihp =>
      simp only [subst, subst_subst0, subst_upSubst_shift1, upSubst]
      exact .wrecBeta (ihm hσ) (ihs hσ) (iha hσ) (ihf hσ) (ihp (parRed_upSubst hσ))
  | jBeta _ ih => exact .jBeta (ih hσ)
  | qliftBeta _ _ ihf ihv => exact .qliftBeta (ihf hσ) (ihv hσ)

theorem parRed_subst0 {b b' a a' : Expr} (hb : ParRed b b') (ha : ParRed a a') :
    ParRed (subst0 b a) (subst0 b' a') := by
  apply parRed_subst _ hb
  intro n
  cases n with
  | zero => exact ha
  | succ k => exact .var k

/-- Takahashi's complete development contracting every redex present in `e`. -/
def dev : Expr → Expr
  | .sort u => .sort (Level.ofNat (evalClosedLevel u))
  | .var i => .var i
  | .const name => .const name
  | .empty => .empty
  | .unit => .unit
  | .star => .star
  | .bit => .bit
  | .bit0 => .bit0
  | .bit1 => .bit1
  | .pi q dom cod => .pi q (dev dom) (dev cod)
  | .lam q dom body => .lam q (dev dom) (dev body)
  | .app (.lam _ _ body) arg => subst0 (dev body) (dev arg)
  | .app fn arg => .app (dev fn) (dev arg)
  | .sigma a b => .sigma (dev a) (dev b)
  | .pair a b ty => .pair (dev a) (dev b) (dev ty)
  | .fst (.pair a _ _) => dev a
  | .fst t => .fst (dev t)
  | .snd (.pair _ b _) => dev b
  | .snd t => .snd (dev t)
  | .emptyElim m p => .emptyElim (dev m) (dev p)
  | .unitElim _ b .star => dev b
  | .unitElim m b t => .unitElim (dev m) (dev b) (dev t)
  | .bitElim _ z _ .bit0 => dev z
  | .bitElim _ _ o .bit1 => dev o
  | .bitElim m z o t => .bitElim (dev m) (dev z) (dev o) (dev t)
  | .wtype a b => .wtype (dev a) (dev b)
  | .sup a f ty => .sup (dev a) (dev f) (dev ty)
  | .wrec m s (.sup a f (.wtype _ pos)) =>
      .app (.app (.app (dev s) (dev a)) (dev f))
        (.lam .many (subst0 (dev pos) (dev a))
          (.wrec (shift1 (dev m)) (shift1 (dev s)) (.app (shift1 (dev f)) (.var 0))))
  | .wrec m s t => .wrec (dev m) (dev s) (dev t)
  | .id ty l r => .id (dev ty) (dev l) (dev r)
  | .refl ty v => .refl (dev ty) (dev v)
  | .jElim _ b (.refl _ _) => dev b
  | .jElim m b p => .jElim (dev m) (dev b) (dev p)
  | .quot c r => .quot (dev c) (dev r)
  | .qmk q v => .qmk (dev q) (dev v)
  | .qlift f _ (.qmk _ v) => .app (dev f) (dev v)
  | .qlift f r t => .qlift (dev f) (dev r) (dev t)
  | .qsound q l r p => .qsound (dev q) (dev l) (dev r) (dev p)

/-- Takahashi's triangle property: every parallel reduct reduces in one parallel step to `dev a`. -/
theorem parRed_triangle {a b : Expr} (h : ParRed a b) : ParRed b (dev a) := by
  induction h with
  | var i => exact .var i
  | const name => exact .const name
  | sortRefl u => exact .sortNorm u
  | sortNorm u =>
      simp only [dev]
      exact .sortRefl _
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
  | app hfn harg ihfn iharg =>
      cases hfn with
      | lam hdom hbody =>
          cases ihfn with
          | lam _ ihbody =>
              simp only [dev]
              exact .beta ihbody iharg
      | _ =>
          exact .app ihfn iharg
  | fst ht iht =>
      cases ht with
      | pair ha hb hty =>
          cases iht with
          | pair iha _ _ =>
              simp only [dev]
              exact .fstPair iha
      | _ =>
          exact .fst iht
  | snd ht iht =>
      cases ht with
      | pair ha hb hty =>
          cases iht with
          | pair _ ihb _ =>
              simp only [dev]
              exact .sndPair ihb
      | _ =>
          exact .snd iht
  | unitElim hm hb ht ihm ihb iht =>
      cases ht with
      | star =>
          simp only [dev]
          exact .unitBeta ihb
      | _ =>
          exact .unitElim ihm ihb iht
  | bitElim hm hz ho ht ihm ihz iho iht =>
      cases ht with
      | bit0 =>
          simp only [dev]
          exact .bit0Beta ihz
      | bit1 =>
          simp only [dev]
          exact .bit1Beta iho
      | _ =>
          exact .bitElim ihm ihz iho iht
  | wrec hm hs ht ihm ihs iht =>
      cases ht with
      | sup ha hf hty =>
          cases hty with
          | wtype hsh hpos =>
              cases iht with
              | sup iha ihf ihty =>
                  cases ihty with
                  | wtype _ ihpos =>
                      simp only [dev]
                      exact .wrecBeta ihm ihs iha ihf ihpos
          | _ =>
              exact .wrec ihm ihs iht
      | _ =>
          exact .wrec ihm ihs iht
  | jElim hm hb hp ihm ihb ihp =>
      cases hp with
      | refl hty hv =>
          simp only [dev]
          exact .jBeta ihb
      | _ =>
          exact .jElim ihm ihb ihp
  | qlift hf hr ht ihf ihr iht =>
      cases ht with
      | qmk hq hv =>
          cases iht with
          | qmk _ ihv =>
              simp only [dev]
              exact .qliftBeta ihf ihv
      | _ =>
          exact .qlift ihf ihr iht
  | beta _ _ ihb iha =>
      simp only [dev]
      exact parRed_subst0 ihb iha
  | fstPair _ iha =>
      simp only [dev]
      exact iha
  | sndPair _ ihb =>
      simp only [dev]
      exact ihb
  | unitBeta _ ihb =>
      simp only [dev]
      exact ihb
  | bit0Beta _ ihz =>
      simp only [dev]
      exact ihz
  | bit1Beta _ iho =>
      simp only [dev]
      exact iho
  | wrecBeta _ _ _ _ _ ihm ihs iha ihf ihp =>
      simp only [dev]
      exact .app (.app (.app ihs iha) ihf)
        (.lam (parRed_subst0 ihp iha)
          (.wrec (parRed_rename (· + 1) ihm) (parRed_rename (· + 1) ihs)
            (.app (parRed_rename (· + 1) ihf) (.var 0))))
  | jBeta _ ihb =>
      simp only [dev]
      exact ihb
  | qliftBeta _ _ ihf ihv =>
      simp only [dev]
      exact .app ihf ihv

theorem parRed_diamond {a b c : Expr} (hab : ParRed a b) (hac : ParRed a c) :
    ∃ d, ParRed b d ∧ ParRed c d :=
  ⟨dev a, parRed_triangle hab, parRed_triangle hac⟩

private inductive MultiPar : Expr → Expr → Prop where
  | refl (e : Expr) : MultiPar e e
  | step {a b c : Expr} : ParRed a b → MultiPar b c → MultiPar a c

private theorem multiPar_strip {a b c : Expr} (hab : ParRed a b) (hac : MultiPar a c) :
    ∃ d, MultiPar b d ∧ ParRed c d := by
  induction hac generalizing b with
  | refl _ => exact ⟨b, .refl b, hab⟩
  | step h1 _ ih =>
      rcases parRed_diamond hab h1 with ⟨m, hbm, h1m⟩
      rcases ih h1m with ⟨d, hmd, hcd⟩
      exact ⟨d, .step hbm hmd, hcd⟩

private theorem multiPar_diamond {a b c : Expr} (hab : MultiPar a b) (hac : MultiPar a c) :
    ∃ d, MultiPar b d ∧ MultiPar c d := by
  induction hab generalizing c with
  | refl _ => exact ⟨c, hac, .refl c⟩
  | step h1 _ ih =>
      rcases multiPar_strip h1 hac with ⟨m, hbm, hcm⟩
      rcases ih hbm with ⟨d, hbd, hmd⟩
      exact ⟨d, hbd, .step hcm hmd⟩

private theorem multiStep_to_multiPar {a b : Expr} (h : MultiStep a b) : MultiPar a b := by
  induction h with
  | refl e => exact .refl e
  | step hs _ ih => exact .step (step_to_parRed hs) ih

private theorem multiPar_to_multiStep {a b : Expr} (h : MultiPar a b) : MultiStep a b := by
  induction h with
  | refl e => exact .refl e
  | step hp _ ih => exact multiStep_trans (parRed_to_multiStep hp) ih

/-- **Church-Rosser Confluence** of multi-step micro-kernel reduction. -/
theorem church_rosser {a b c : Expr} (hab : MultiStep a b) (hac : MultiStep a c) :
    ∃ d, MultiStep b d ∧ MultiStep c d := by
  rcases multiPar_diamond (multiStep_to_multiPar hab) (multiStep_to_multiPar hac) with ⟨d, h1, h2⟩
  exact ⟨d, multiPar_to_multiStep h1, multiPar_to_multiStep h2⟩

theorem step_rename (ξ : Nat → Nat) {a b : Expr} (h : Step a b) :
    MultiStep (rename ξ a) (rename ξ b) :=
  parRed_to_multiStep (parRed_rename ξ (step_to_parRed h))

theorem multiStep_rename (ξ : Nat → Nat) {a b : Expr} (h : MultiStep a b) :
    MultiStep (rename ξ a) (rename ξ b) := by
  induction h with
  | refl _ => exact .refl _
  | step hs _ ih => exact multiStep_trans (step_rename ξ hs) ih

theorem multiStep_subst {σ₁ σ₂ : Nat → Expr}
    (hσ : ∀ n, MultiStep (σ₁ n) (σ₂ n)) {a b : Expr} (hab : MultiStep a b) :
    MultiStep (subst σ₁ a) (subst σ₂ b) := by
  have h1 : MultiStep (subst σ₁ a) (subst σ₁ b) := by
    induction hab with
    | refl _ => exact .refl _
    | step hs _ ih =>
        exact multiStep_trans
          (parRed_to_multiStep (parRed_subst (fun n => parRed_refl (σ₁ n)) (step_to_parRed hs)))
          ih
  have h2 : MultiStep (subst σ₁ b) (subst σ₂ b) := by
    clear hab h1 a
    induction b generalizing σ₁ σ₂ with
    | var i => exact hσ i
    | sort _ | const _ | empty | unit | star | bit | bit0 | bit1 => exact .refl _
    | pi _ _ _ ih1 ih2 =>
        apply multiStep_pi (ih1 hσ)
        apply ih2
        intro n
        cases n with
        | zero => exact .refl _
        | succ k => exact multiStep_rename (· + 1) (hσ k)
    | lam _ _ _ ih1 ih2 =>
        apply multiStep_lam (ih1 hσ)
        apply ih2
        intro n
        cases n with
        | zero => exact .refl _
        | succ k => exact multiStep_rename (· + 1) (hσ k)
    | sigma _ _ ih1 ih2 =>
        apply multiStep_sigma (ih1 hσ)
        apply ih2
        intro n
        cases n with
        | zero => exact .refl _
        | succ k => exact multiStep_rename (· + 1) (hσ k)
    | wtype _ _ ih1 ih2 =>
        apply multiStep_wtype (ih1 hσ)
        apply ih2
        intro n
        cases n with
        | zero => exact .refl _
        | succ k => exact multiStep_rename (· + 1) (hσ k)
    | app _ _ ih1 ih2 => exact multiStep_app (ih1 hσ) (ih2 hσ)
    | pair _ _ _ ih1 ih2 ih3 => exact multiStep_pair (ih1 hσ) (ih2 hσ) (ih3 hσ)
    | fst _ ih => exact multiStep_fst (ih hσ)
    | snd _ ih => exact multiStep_snd (ih hσ)
    | emptyElim _ _ ih1 ih2 => exact multiStep_emptyElim (ih1 hσ) (ih2 hσ)
    | unitElim _ _ _ ih1 ih2 ih3 => exact multiStep_unitElim (ih1 hσ) (ih2 hσ) (ih3 hσ)
    | bitElim _ _ _ _ ih1 ih2 ih3 ih4 => exact multiStep_bitElim (ih1 hσ) (ih2 hσ) (ih3 hσ) (ih4 hσ)
    | sup _ _ _ ih1 ih2 ih3 => exact multiStep_sup (ih1 hσ) (ih2 hσ) (ih3 hσ)
    | wrec _ _ _ ih1 ih2 ih3 => exact multiStep_wrec (ih1 hσ) (ih2 hσ) (ih3 hσ)
    | id _ _ _ ih1 ih2 ih3 => exact multiStep_id (ih1 hσ) (ih2 hσ) (ih3 hσ)
    | refl _ _ ih1 ih2 => exact multiStep_reflExpr (ih1 hσ) (ih2 hσ)
    | jElim _ _ _ ih1 ih2 ih3 => exact multiStep_jElim (ih1 hσ) (ih2 hσ) (ih3 hσ)
    | quot _ _ ih1 ih2 => exact multiStep_quot (ih1 hσ) (ih2 hσ)
    | qmk _ _ ih1 ih2 => exact multiStep_qmk (ih1 hσ) (ih2 hσ)
    | qlift _ _ _ ih1 ih2 ih3 => exact multiStep_qlift (ih1 hσ) (ih2 hσ) (ih3 hσ)
    | qsound _ _ _ _ ih1 ih2 ih3 ih4 => exact multiStep_qsound (ih1 hσ) (ih2 hσ) (ih3 hσ) (ih4 hσ)
  exact multiStep_trans h1 h2

theorem multiStep_subst0 {b b' a a' : Expr} (hb : MultiStep b b') (ha : MultiStep a a') :
    MultiStep (subst0 b a) (subst0 b' a') := by
  apply multiStep_subst _ hb
  intro n
  cases n with
  | zero => exact ha
  | succ k => exact .refl _

/-! ## Conversion (Joinability) and Type-Former Injectivity -/

/-- Definitional conversion defined as common-reduct joinability. -/
def Conv (a b : Expr) : Prop :=
  ∃ c, MultiStep a c ∧ MultiStep b c

theorem conv_refl (a : Expr) : Conv a a :=
  ⟨a, .refl a, .refl a⟩

theorem conv_symm {a b : Expr} (h : Conv a b) : Conv b a :=
  let ⟨c, h1, h2⟩ := h
  ⟨c, h2, h1⟩

theorem conv_trans {a b c : Expr} (h₁ : Conv a b) (h₂ : Conv b c) : Conv a c := by
  rcases h₁ with ⟨m₁, ham₁, hbm₁⟩
  rcases h₂ with ⟨m₂, hbm₂, hcm₂⟩
  rcases church_rosser hbm₁ hbm₂ with ⟨d, hm₁d, hm₂d⟩
  exact ⟨d, multiStep_trans ham₁ hm₁d, multiStep_trans hcm₂ hm₂d⟩

theorem conv_of_step {a b : Expr} (h : Step a b) : Conv a b :=
  ⟨b, multiStep_single h, .refl b⟩

theorem conv_of_multiStep {a b : Expr} (h : MultiStep a b) : Conv a b :=
  ⟨b, h, .refl b⟩

theorem conv_rename (ξ : Nat → Nat) {a b : Expr} (h : Conv a b) :
    Conv (rename ξ a) (rename ξ b) :=
  let ⟨c, h1, h2⟩ := h
  ⟨rename ξ c, multiStep_rename ξ h1, multiStep_rename ξ h2⟩

theorem conv_subst (σ : Nat → Expr) {a b : Expr} (h : Conv a b) :
    Conv (subst σ a) (subst σ b) :=
  let ⟨c, h1, h2⟩ := h
  ⟨subst σ c, multiStep_subst (fun _ => .refl _) h1, multiStep_subst (fun _ => .refl _) h2⟩

theorem conv_subst0 {b b' a a' : Expr} (hb : Conv b b') (ha : Conv a a') :
    Conv (subst0 b a) (subst0 b' a') := by
  rcases hb with ⟨bc, h1, h2⟩
  rcases ha with ⟨ac, h3, h4⟩
  exact ⟨subst0 bc ac, multiStep_subst0 h1 h3, multiStep_subst0 h2 h4⟩

theorem conv_pi {q a a' b b'} (ha : Conv a a') (hb : Conv b b') :
    Conv (.pi q a b) (.pi q a' b') := by
  rcases ha with ⟨ac, h1, h2⟩
  rcases hb with ⟨bc, h3, h4⟩
  exact ⟨.pi q ac bc, multiStep_pi h1 h3, multiStep_pi h2 h4⟩

theorem conv_lam {q a a' b b'} (ha : Conv a a') (hb : Conv b b') :
    Conv (.lam q a b) (.lam q a' b') := by
  rcases ha with ⟨ac, h1, h2⟩
  rcases hb with ⟨bc, h3, h4⟩
  exact ⟨.lam q ac bc, multiStep_lam h1 h3, multiStep_lam h2 h4⟩

theorem conv_app {f f' a a'} (hf : Conv f f') (ha : Conv a a') :
    Conv (.app f a) (.app f' a') := by
  rcases hf with ⟨fc, h1, h2⟩
  rcases ha with ⟨ac, h3, h4⟩
  exact ⟨.app fc ac, multiStep_app h1 h3, multiStep_app h2 h4⟩

theorem conv_sigma {a a' b b'} (ha : Conv a a') (hb : Conv b b') :
    Conv (.sigma a b) (.sigma a' b') := by
  rcases ha with ⟨ac, h1, h2⟩
  rcases hb with ⟨bc, h3, h4⟩
  exact ⟨.sigma ac bc, multiStep_sigma h1 h3, multiStep_sigma h2 h4⟩

theorem conv_pair {a a' b b' ty ty'}
    (ha : Conv a a') (hb : Conv b b') (ht : Conv ty ty') :
    Conv (.pair a b ty) (.pair a' b' ty') := by
  rcases ha with ⟨ac, h1, h2⟩
  rcases hb with ⟨bc, h3, h4⟩
  rcases ht with ⟨tc, h5, h6⟩
  exact ⟨.pair ac bc tc, multiStep_pair h1 h3 h5, multiStep_pair h2 h4 h6⟩

theorem conv_fst {t t'} (ht : Conv t t') : Conv (.fst t) (.fst t') :=
  let ⟨tc, h1, h2⟩ := ht
  ⟨.fst tc, multiStep_fst h1, multiStep_fst h2⟩

theorem conv_snd {t t'} (ht : Conv t t') : Conv (.snd t) (.snd t') :=
  let ⟨tc, h1, h2⟩ := ht
  ⟨.snd tc, multiStep_snd h1, multiStep_snd h2⟩

theorem conv_emptyElim {m m' p p'} (hm : Conv m m') (hp : Conv p p') :
    Conv (.emptyElim m p) (.emptyElim m' p') := by
  rcases hm with ⟨mc, h1, h2⟩
  rcases hp with ⟨pc, h3, h4⟩
  exact ⟨.emptyElim mc pc, multiStep_emptyElim h1 h3, multiStep_emptyElim h2 h4⟩

theorem conv_unitElim {m m' b b' t t'}
    (hm : Conv m m') (hb : Conv b b') (ht : Conv t t') :
    Conv (.unitElim m b t) (.unitElim m' b' t') := by
  rcases hm with ⟨mc, h1, h2⟩
  rcases hb with ⟨bc, h3, h4⟩
  rcases ht with ⟨tc, h5, h6⟩
  exact ⟨.unitElim mc bc tc, multiStep_unitElim h1 h3 h5, multiStep_unitElim h2 h4 h6⟩

theorem conv_bitElim {m m' z z' o o' t t'}
    (hm : Conv m m') (hz : Conv z z') (ho : Conv o o') (ht : Conv t t') :
    Conv (.bitElim m z o t) (.bitElim m' z' o' t') := by
  rcases hm with ⟨mc, h1, h2⟩
  rcases hz with ⟨zc, h3, h4⟩
  rcases ho with ⟨oc, h5, h6⟩
  rcases ht with ⟨tc, h7, h8⟩
  exact ⟨.bitElim mc zc oc tc, multiStep_bitElim h1 h3 h5 h7, multiStep_bitElim h2 h4 h6 h8⟩

theorem conv_wtype {a a' b b'} (ha : Conv a a') (hb : Conv b b') :
    Conv (.wtype a b) (.wtype a' b') := by
  rcases ha with ⟨ac, h1, h2⟩
  rcases hb with ⟨bc, h3, h4⟩
  exact ⟨.wtype ac bc, multiStep_wtype h1 h3, multiStep_wtype h2 h4⟩

theorem conv_sup {a a' f f' ty ty'}
    (ha : Conv a a') (hf : Conv f f') (ht : Conv ty ty') :
    Conv (.sup a f ty) (.sup a' f' ty') := by
  rcases ha with ⟨ac, h1, h2⟩
  rcases hf with ⟨fc, h3, h4⟩
  rcases ht with ⟨tc, h5, h6⟩
  exact ⟨.sup ac fc tc, multiStep_sup h1 h3 h5, multiStep_sup h2 h4 h6⟩

theorem conv_wrec {m m' s s' t t'}
    (hm : Conv m m') (hs : Conv s s') (ht : Conv t t') :
    Conv (.wrec m s t) (.wrec m' s' t') := by
  rcases hm with ⟨mc, h1, h2⟩
  rcases hs with ⟨sc, h3, h4⟩
  rcases ht with ⟨tc, h5, h6⟩
  exact ⟨.wrec mc sc tc, multiStep_wrec h1 h3 h5, multiStep_wrec h2 h4 h6⟩

theorem conv_id {ty ty' l l' r r'}
    (ht : Conv ty ty') (hl : Conv l l') (hr : Conv r r') :
    Conv (.id ty l r) (.id ty' l' r') := by
  rcases ht with ⟨tc, h1, h2⟩
  rcases hl with ⟨lc, h3, h4⟩
  rcases hr with ⟨rc, h5, h6⟩
  exact ⟨.id tc lc rc, multiStep_id h1 h3 h5, multiStep_id h2 h4 h6⟩

theorem conv_reflExpr {ty ty' v v'} (ht : Conv ty ty') (hv : Conv v v') :
    Conv (.refl ty v) (.refl ty' v') := by
  rcases ht with ⟨tc, h1, h2⟩
  rcases hv with ⟨vc, h3, h4⟩
  exact ⟨.refl tc vc, multiStep_reflExpr h1 h3, multiStep_reflExpr h2 h4⟩

theorem conv_jElim {m m' b b' p p'}
    (hm : Conv m m') (hb : Conv b b') (hp : Conv p p') :
    Conv (.jElim m b p) (.jElim m' b' p') := by
  rcases hm with ⟨mc, h1, h2⟩
  rcases hb with ⟨bc, h3, h4⟩
  rcases hp with ⟨pc, h5, h6⟩
  exact ⟨.jElim mc bc pc, multiStep_jElim h1 h3 h5, multiStep_jElim h2 h4 h6⟩

theorem conv_quot {c c' r r'} (hc : Conv c c') (hr : Conv r r') :
    Conv (.quot c r) (.quot c' r') := by
  rcases hc with ⟨cc, h1, h2⟩
  rcases hr with ⟨rc, h3, h4⟩
  exact ⟨.quot cc rc, multiStep_quot h1 h3, multiStep_quot h2 h4⟩

theorem conv_qmk {q q' v v'} (hq : Conv q q') (hv : Conv v v') :
    Conv (.qmk q v) (.qmk q' v') := by
  rcases hq with ⟨qc, h1, h2⟩
  rcases hv with ⟨vc, h3, h4⟩
  exact ⟨.qmk qc vc, multiStep_qmk h1 h3, multiStep_qmk h2 h4⟩

theorem conv_qlift {f f' r r' t t'}
    (hf : Conv f f') (hr : Conv r r') (ht : Conv t t') :
    Conv (.qlift f r t) (.qlift f' r' t') := by
  rcases hf with ⟨fc, h1, h2⟩
  rcases hr with ⟨rc, h3, h4⟩
  rcases ht with ⟨tc, h5, h6⟩
  exact ⟨.qlift fc rc tc, multiStep_qlift h1 h3 h5, multiStep_qlift h2 h4 h6⟩

theorem conv_qsound {q q' l l' r r' p p'}
    (hq : Conv q q') (hl : Conv l l') (hr : Conv r r') (hp : Conv p p') :
    Conv (.qsound q l r p) (.qsound q' l' r' p') := by
  rcases hq with ⟨qc, h1, h2⟩
  rcases hl with ⟨lc, h3, h4⟩
  rcases hr with ⟨rc, h5, h6⟩
  rcases hp with ⟨pc, h7, h8⟩
  exact ⟨.qsound qc lc rc pc, multiStep_qsound h1 h3 h5 h7, multiStep_qsound h2 h4 h6 h8⟩

theorem conv_sort_of_levelEq {u v : Level} (h : evalClosedLevel u = evalClosedLevel v) :
    Conv (.sort u) (.sort v) := by
  refine ⟨.sort (Level.ofNat (evalClosedLevel u)), multiStep_single (.sortNorm u), ?_⟩
  rw [h]
  exact multiStep_single (.sortNorm v)

/-! ## Head-Form Preservation and Type-Former Injectivity -/

theorem multiStep_sort_inv {u : Level} {t : Expr} (h : MultiStep (.sort u) t) :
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

theorem multiStep_pi_inv {q : Quantity} {a b t : Expr} (h : MultiStep (.pi q a b) t) :
    ∃ a' b', t = .pi q a' b' ∧ MultiStep a a' ∧ MultiStep b b' := by
  generalize heq : Expr.pi q a b = s at h
  induction h generalizing a b with
  | refl _ => exact ⟨a, b, heq.symm, .refl a, .refl b⟩
  | step hs _ ih =>
      subst heq
      cases hs with
      | piDom hda =>
          rcases ih rfl with ⟨a', b', ht, ha', hb'⟩
          exact ⟨a', b', ht, .step hda ha', hb'⟩
      | piCod hdb =>
          rcases ih rfl with ⟨a', b', ht, ha', hb'⟩
          exact ⟨a', b', ht, ha', .step hdb hb'⟩

theorem multiStep_sigma_inv {a b t : Expr} (h : MultiStep (.sigma a b) t) :
    ∃ a' b', t = .sigma a' b' ∧ MultiStep a a' ∧ MultiStep b b' := by
  generalize heq : Expr.sigma a b = s at h
  induction h generalizing a b with
  | refl _ => exact ⟨a, b, heq.symm, .refl a, .refl b⟩
  | step hs _ ih =>
      subst heq
      cases hs with
      | sigmaFst hda =>
          rcases ih rfl with ⟨a', b', ht, ha', hb'⟩
          exact ⟨a', b', ht, .step hda ha', hb'⟩
      | sigmaSnd hdb =>
          rcases ih rfl with ⟨a', b', ht, ha', hb'⟩
          exact ⟨a', b', ht, ha', .step hdb hb'⟩

theorem multiStep_wtype_inv {a b t : Expr} (h : MultiStep (.wtype a b) t) :
    ∃ a' b', t = .wtype a' b' ∧ MultiStep a a' ∧ MultiStep b b' := by
  generalize heq : Expr.wtype a b = s at h
  induction h generalizing a b with
  | refl _ => exact ⟨a, b, heq.symm, .refl a, .refl b⟩
  | step hs _ ih =>
      subst heq
      cases hs with
      | wtypeShape hda =>
          rcases ih rfl with ⟨a', b', ht, ha', hb'⟩
          exact ⟨a', b', ht, .step hda ha', hb'⟩
      | wtypePos hdb =>
          rcases ih rfl with ⟨a', b', ht, ha', hb'⟩
          exact ⟨a', b', ht, ha', .step hdb hb'⟩

theorem multiStep_id_inv {ty l r t : Expr} (h : MultiStep (.id ty l r) t) :
    ∃ ty' l' r', t = .id ty' l' r' ∧ MultiStep ty ty' ∧ MultiStep l l' ∧ MultiStep r r' := by
  generalize heq : Expr.id ty l r = s at h
  induction h generalizing ty l r with
  | refl _ => exact ⟨ty, l, r, heq.symm, .refl ty, .refl l, .refl r⟩
  | step hs _ ih =>
      subst heq
      cases hs with
      | idTy hd =>
          rcases ih rfl with ⟨ty', l', r', ht, h1, h2, h3⟩
          exact ⟨ty', l', r', ht, .step hd h1, h2, h3⟩
      | idLhs hd =>
          rcases ih rfl with ⟨ty', l', r', ht, h1, h2, h3⟩
          exact ⟨ty', l', r', ht, h1, .step hd h2, h3⟩
      | idRhs hd =>
          rcases ih rfl with ⟨ty', l', r', ht, h1, h2, h3⟩
          exact ⟨ty', l', r', ht, h1, h2, .step hd h3⟩

theorem multiStep_quot_inv {c r t : Expr} (h : MultiStep (.quot c r) t) :
    ∃ c' r', t = .quot c' r' ∧ MultiStep c c' ∧ MultiStep r r' := by
  generalize heq : Expr.quot c r = s at h
  induction h generalizing c r with
  | refl _ => exact ⟨c, r, heq.symm, .refl c, .refl r⟩
  | step hs _ ih =>
      subst heq
      cases hs with
      | quotCarrier hd =>
          rcases ih rfl with ⟨c', r', ht, h1, h2⟩
          exact ⟨c', r', ht, .step hd h1, h2⟩
      | quotRel hd =>
          rcases ih rfl with ⟨c', r', ht, h1, h2⟩
          exact ⟨c', r', ht, h1, .step hd h2⟩

theorem multiStep_empty_inv {t : Expr} (h : MultiStep .empty t) : t = .empty := by
  cases h with
  | refl => rfl
  | step hs _ => cases hs

theorem multiStep_unit_inv {t : Expr} (h : MultiStep .unit t) : t = .unit := by
  cases h with
  | refl => rfl
  | step hs _ => cases hs

theorem multiStep_bit_inv {t : Expr} (h : MultiStep .bit t) : t = .bit := by
  cases h with
  | refl => rfl
  | step hs _ => cases hs

theorem multiStep_bit0_inv {t : Expr} (h : MultiStep .bit0 t) : t = .bit0 := by
  cases h with
  | refl => rfl
  | step hs _ => cases hs

theorem multiStep_bit1_inv {t : Expr} (h : MultiStep .bit1 t) : t = .bit1 := by
  cases h with
  | refl => rfl
  | step hs _ => cases hs

theorem sort_inj {u v : Level} (h : Conv (.sort u) (.sort v)) :
    evalClosedLevel u = evalClosedLevel v := by
  rcases h with ⟨c, h1, h2⟩
  rcases multiStep_sort_inv h1 with ⟨u', hu', heu⟩
  rcases multiStep_sort_inv h2 with ⟨v', hv', hev⟩
  rw [hu'] at hv'
  cases hv'
  exact heu.trans hev.symm

theorem pi_inj {q₁ q₂ : Quantity} {a₁ b₁ a₂ b₂ : Expr}
    (h : Conv (.pi q₁ a₁ b₁) (.pi q₂ a₂ b₂)) :
    q₁ = q₂ ∧ Conv a₁ a₂ ∧ Conv b₁ b₂ := by
  rcases h with ⟨c, h1, h2⟩
  rcases multiStep_pi_inv h1 with ⟨a₁', b₁', hc1, ha1, hb1⟩
  rcases multiStep_pi_inv h2 with ⟨a₂', b₂', hc2, ha2, hb2⟩
  rw [hc1] at hc2
  cases hc2
  exact ⟨rfl, ⟨a₁', ha1, ha2⟩, ⟨b₁', hb1, hb2⟩⟩

theorem sigma_inj {a₁ b₁ a₂ b₂ : Expr}
    (h : Conv (.sigma a₁ b₁) (.sigma a₂ b₂)) :
    Conv a₁ a₂ ∧ Conv b₁ b₂ := by
  rcases h with ⟨c, h1, h2⟩
  rcases multiStep_sigma_inv h1 with ⟨a₁', b₁', hc1, ha1, hb1⟩
  rcases multiStep_sigma_inv h2 with ⟨a₂', b₂', hc2, ha2, hb2⟩
  rw [hc1] at hc2
  cases hc2
  exact ⟨⟨a₁', ha1, ha2⟩, ⟨b₁', hb1, hb2⟩⟩

theorem wtype_inj {a₁ b₁ a₂ b₂ : Expr}
    (h : Conv (.wtype a₁ b₁) (.wtype a₂ b₂)) :
    Conv a₁ a₂ ∧ Conv b₁ b₂ := by
  rcases h with ⟨c, h1, h2⟩
  rcases multiStep_wtype_inv h1 with ⟨a₁', b₁', hc1, ha1, hb1⟩
  rcases multiStep_wtype_inv h2 with ⟨a₂', b₂', hc2, ha2, hb2⟩
  rw [hc1] at hc2
  cases hc2
  exact ⟨⟨a₁', ha1, ha2⟩, ⟨b₁', hb1, hb2⟩⟩

theorem id_inj {ty₁ l₁ r₁ ty₂ l₂ r₂ : Expr}
    (h : Conv (.id ty₁ l₁ r₁) (.id ty₂ l₂ r₂)) :
    Conv ty₁ ty₂ ∧ Conv l₁ l₂ ∧ Conv r₁ r₂ := by
  rcases h with ⟨c, h1, h2⟩
  rcases multiStep_id_inv h1 with ⟨t₁', l₁', r₁', hc1, ht1, hl1, hr1⟩
  rcases multiStep_id_inv h2 with ⟨t₂', l₂', r₂', hc2, ht2, hl2, hr2⟩
  rw [hc1] at hc2
  cases hc2
  exact ⟨⟨t₁', ht1, ht2⟩, ⟨l₁', hl1, hl2⟩, ⟨r₁', hr1, hr2⟩⟩

theorem quot_inj {c₁ r₁ c₂ r₂ : Expr}
    (h : Conv (.quot c₁ r₁) (.quot c₂ r₂)) :
    Conv c₁ c₂ ∧ Conv r₁ r₂ := by
  rcases h with ⟨w, h1, h2⟩
  rcases multiStep_quot_inv h1 with ⟨c₁', r₁', hw1, hc1, hr1⟩
  rcases multiStep_quot_inv h2 with ⟨c₂', r₂', hw2, hc2, hr2⟩
  rw [hw1] at hw2
  cases hw2
  exact ⟨⟨c₁', hc1, hc2⟩, ⟨r₁', hr1, hr2⟩⟩

theorem bit0_ne_bit1_conv : ¬ Conv .bit0 .bit1 := by
  rintro ⟨c, h1, h2⟩
  have h1' := multiStep_bit0_inv h1
  have h2' := multiStep_bit1_inv h2
  rw [h1'] at h2'
  cases h2'

theorem empty_ne_unit_conv : ¬ Conv .empty .unit := by
  rintro ⟨c, h1, h2⟩
  have h1' := multiStep_empty_inv h1
  have h2' := multiStep_unit_inv h2
  rw [h1'] at h2'
  cases h2'

end MicroKernel
