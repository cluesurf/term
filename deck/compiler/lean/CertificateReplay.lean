/-
  Isolated Tiny-TCB Exact Integer Certificate Verifier — Lean 4 Soundness Mirror.
  Mirrors `deck/compiler/code/check/cert-tcb.term` 1-to-1 over exact arbitrary-precision
  integers (`Int`), proving soundness of Farkas refutations, Chvatal-Gomory cutting planes
  with domain guards, Omega integer case splits, and self-contained replay artifacts
  using core Lean 4 only (zero Mathlib, zero `sorry`, zero custom axioms).

  Rational assignments `x_i = env(v_i) / scale` are represented uniformly by an integer
  numerator map `env : String -> Int` and a positive common denominator `scale : Int`
  (`scale > 0`), with integer assignments corresponding to `scale = 1`.
-/

namespace TermCertTCB

inductive RowDomain where
  | integer
  | rational
  deriving Repr, DecidableEq, BEq

structure SparseRow where
  terms : List (String × Int)
  constant : Int
  strict : Bool := false
  domain : RowDomain := RowDomain.integer
  deriving Repr, DecidableEq, BEq

structure FarkasMultiplier where
  rowIndex : Nat
  weight : Int
  deriving Repr, DecidableEq, BEq

inductive CuttingPlaneStep where
  | loadInput (rowIndex : Nat)
  | combineRows (first second : CuttingPlaneStep) (firstWeight secondWeight : Int)
  | gomoryCut (inner : CuttingPlaneStep) (divisor : Int)
  | integerSplit (terms : List (String × Int)) (bound : Int)
      (lowBranch highBranch : CuttingPlaneStep)
  deriving Repr, DecidableEq, BEq

inductive LinearCert where
  | farkas (multipliers : List FarkasMultiplier)
  | cuttingPlane (step : CuttingPlaneStep)
  deriving Repr, DecidableEq, BEq

inductive ReplayStep where
  | farkasCombine (multipliers : List FarkasMultiplier)
  | gomoryCut (sourceIndex : Nat) (divisor : Int)
  | integerSplitRefutation (terms : List (String × Int)) (bound : Int)
      (lowSteps highSteps : List ReplayStep)
  deriving Repr

structure ReplayArtifact where
  interfaceDigest : String
  hypotheses : List SparseRow
  goal : SparseRow
  certificateSteps : List ReplayStep
  deriving Repr

-- ---- Exact evaluation semantics ----

def evalTerms (env : String → Int) : List (String × Int) → Int
  | [] => 0
  | (symbol, coefficient) :: rest => coefficient * env symbol + evalTerms env rest

def evalRow (env : String → Int) (scale : Int) (row : SparseRow) : Int :=
  evalTerms env row.terms + row.constant * scale

def rowHolds (env : String → Int) (scale : Int) (row : SparseRow) : Prop :=
  if row.strict then evalRow env scale row < 0 else evalRow env scale row ≤ 0

def allRowsHold (env : String → Int) (scale : Int) (rows : List SparseRow) : Prop :=
  ∀ row, row ∈ rows → rowHolds env scale row

def validScale (scale : Int) (rows : List SparseRow) : Prop :=
  scale > 0 ∧ ∀ row, row ∈ rows → row.domain = RowDomain.integer → scale = 1

-- ---- Domain helpers ----

def isIntegerDomain : RowDomain → Bool
  | RowDomain.integer => true
  | RowDomain.rational => false

def combineDomains (first second : RowDomain) : RowDomain :=
  match first, second with
  | RowDomain.integer, RowDomain.integer => RowDomain.integer
  | _, _ => RowDomain.rational

def allIntegerDomain : List SparseRow → Bool
  | [] => true
  | row :: rest => isIntegerDomain row.domain && allIntegerDomain rest

-- ---- Sparse exact arithmetic with eager zero-clearing ----

def addScaledTerm (terms : List (String × Int)) (symbol : String) (delta : Int) :
    List (String × Int) :=
  if delta == 0 then
    terms
  else
    match terms with
    | [] => [(symbol, delta)]
    | (existingSymbol, existingCoefficient) :: rest =>
      if existingSymbol == symbol then
        let combined := existingCoefficient + delta
        if combined == 0 then
          rest
        else
          (existingSymbol, combined) :: rest
      else
        (existingSymbol, existingCoefficient) :: addScaledTerm rest symbol delta

def addScaledRowTerms (accumulator : List (String × Int)) (source : List (String × Int))
    (weight : Int) : List (String × Int) :=
  if weight == 0 then
    accumulator
  else
    match source with
    | [] => accumulator
    | (symbol, coefficient) :: rest =>
      addScaledRowTerms (addScaledTerm accumulator symbol (weight * coefficient)) rest weight

def cleanSparseTerms : List (String × Int) → List (String × Int)
  | [] => []
  | (symbol, coefficient) :: rest =>
    addScaledTerm (cleanSparseTerms rest) symbol coefficient

def negateTerms : List (String × Int) → List (String × Int)
  | [] => []
  | (symbol, coefficient) :: rest =>
    if coefficient == 0 then negateTerms rest
    else (symbol, -coefficient) :: negateTerms rest

def allTermsZero : List (String × Int) → Bool
  | [] => true
  | (_, coefficient) :: rest => (coefficient == 0) && allTermsZero rest

def isContradictionRow (row : SparseRow) : Bool :=
  allTermsZero row.terms &&
    if row.strict then decide (row.constant ≥ 0) else decide (row.constant > 0)

-- ---- Exact Euclidean floor division for divisor > 0 ----

def floorDivideInt (numerator divisor : Int) : Int :=
  Int.ediv numerator divisor

-- ---- Farkas verifier ----

def combineFarkasAux (inputs : List SparseRow)
    (terms : List (String × Int)) (constant : Int) (strict : Bool)
    (domain : RowDomain) (hasPositive : Bool) :
    List FarkasMultiplier → Option SparseRow
  | [] =>
    let finalDomain := if hasPositive then domain else RowDomain.rational
    some { terms := terms, constant := constant, strict := strict, domain := finalDomain }
  | multiplier :: rest =>
    if multiplier.weight < 0 then
      none
    else
      match inputs[multiplier.rowIndex]? with
      | none => none
      | some row =>
        if multiplier.weight == 0 then
          combineFarkasAux inputs terms constant strict domain hasPositive rest
        else
          let nextTerms := addScaledRowTerms terms row.terms multiplier.weight
          let nextConstant := constant + multiplier.weight * row.constant
          let nextStrict := strict || row.strict
          let nextDomain := combineDomains domain row.domain
          combineFarkasAux inputs nextTerms nextConstant nextStrict nextDomain true rest

def combineFarkasRows (inputs : List SparseRow) (multipliers : List FarkasMultiplier) :
    Option SparseRow :=
  combineFarkasAux inputs [] 0 false RowDomain.integer false multipliers

def checkFarkas (inputs : List SparseRow) (multipliers : List FarkasMultiplier) : Bool :=
  match combineFarkasRows inputs multipliers with
  | some derived => isContradictionRow derived
  | none => false

-- ---- Cutting-plane verifier ----

def divideTermsExact (terms : List (String × Int)) (divisor : Int) :
    Option (List (String × Int)) :=
  match terms with
  | [] => some []
  | (symbol, coefficient) :: rest =>
    if coefficient % divisor != 0 then
      none
    else
      match divideTermsExact rest divisor with
      | none => none
      | some dividedRest =>
        let quotient := coefficient / divisor
        if quotient == 0 then some dividedRest
        else some ((symbol, quotient) :: dividedRest)

def applyGomoryCut (innerRow : SparseRow) (divisor : Int) : Option SparseRow :=
  if !isIntegerDomain innerRow.domain || innerRow.strict || divisor ≤ 0 then
    none
  else
    match divideTermsExact innerRow.terms divisor with
    | none => none
    | some nextTerms =>
      let floored := floorDivideInt (-innerRow.constant) divisor
      some {
        terms := nextTerms
        constant := -floored
        strict := false
        domain := RowDomain.integer
      }

def replayCuttingPlane (inputs : List SparseRow) : CuttingPlaneStep → Option SparseRow
  | CuttingPlaneStep.loadInput rowIndex =>
    match inputs[rowIndex]? with
    | none => none
    | some loaded =>
      some {
        terms := cleanSparseTerms loaded.terms
        constant := loaded.constant
        strict := loaded.strict
        domain := loaded.domain
      }
  | CuttingPlaneStep.combineRows first second firstWeight secondWeight =>
    if firstWeight ≤ 0 || secondWeight ≤ 0 then
      none
    else
      match replayCuttingPlane inputs first, replayCuttingPlane inputs second with
      | some leftRow, some rightRow =>
        let combinedTerms :=
          addScaledRowTerms (addScaledRowTerms [] leftRow.terms firstWeight)
            rightRow.terms secondWeight
        let combinedConstant := firstWeight * leftRow.constant + secondWeight * rightRow.constant
        some {
          terms := combinedTerms
          constant := combinedConstant
          strict := leftRow.strict || rightRow.strict
          domain := combineDomains leftRow.domain rightRow.domain
        }
      | _, _ => none
  | CuttingPlaneStep.gomoryCut inner divisor =>
    match replayCuttingPlane inputs inner with
    | none => none
    | some innerRow => applyGomoryCut innerRow divisor
  | CuttingPlaneStep.integerSplit terms bound lowBranch highBranch =>
    if !allIntegerDomain inputs then
      none
    else
      let cleaned := cleanSparseTerms terms
      let lowRow : SparseRow := {
        terms := cleaned
        constant := -bound
        strict := false
        domain := RowDomain.integer
      }
      let highRow : SparseRow := {
        terms := negateTerms cleaned
        constant := bound + 1
        strict := false
        domain := RowDomain.integer
      }
      match replayCuttingPlane (inputs ++ [lowRow]) lowBranch,
            replayCuttingPlane (inputs ++ [highRow]) highBranch with
      | some derivedLow, some derivedHigh =>
        if isContradictionRow derivedLow && isContradictionRow derivedHigh then
          some { terms := [], constant := 1, strict := false, domain := RowDomain.integer }
        else
          none
      | _, _ => none

def checkCuttingPlane (inputs : List SparseRow) (step : CuttingPlaneStep) : Bool :=
  match replayCuttingPlane inputs step with
  | some derived => isContradictionRow derived
  | none => false

def checkLinearCert (inputs : List SparseRow) : LinearCert → Bool
  | LinearCert.farkas multipliers => checkFarkas inputs multipliers
  | LinearCert.cuttingPlane step => checkCuttingPlane inputs step

-- ---- Replay artifact verifier (structurally recursive on split depth and step list) ----

def systemDomain (hypotheses : List SparseRow) (goal : SparseRow) : RowDomain :=
  if isIntegerDomain goal.domain && allIntegerDomain hypotheses then
    RowDomain.integer
  else
    RowDomain.rational

def negateGoalRow (goal : SparseRow) (domain : RowDomain) : SparseRow :=
  let negatedTerms := negateTerms (cleanSparseTerms goal.terms)
  match domain with
  | RowDomain.integer =>
    { terms := negatedTerms, constant := -goal.constant + 1, strict := false, domain := RowDomain.integer }
  | RowDomain.rational =>
    { terms := negatedTerms, constant := -goal.constant, strict := true, domain := RowDomain.rational }

def replayStepList (splitRecurse : List SparseRow → List ReplayStep → Bool)
    (rows : List SparseRow) (last : Option SparseRow) : List ReplayStep → Bool
  | [] =>
    match last with
    | some finalRow => isContradictionRow finalRow
    | none => false
  | step :: rest =>
    match step with
    | ReplayStep.farkasCombine multipliers =>
      match combineFarkasRows rows multipliers with
      | none => false
      | some derived => replayStepList splitRecurse (rows ++ [derived]) (some derived) rest
    | ReplayStep.gomoryCut sourceIndex divisor =>
      match rows[sourceIndex]? with
      | none => false
      | some targetRow =>
        match applyGomoryCut targetRow divisor with
        | none => false
        | some derived => replayStepList splitRecurse (rows ++ [derived]) (some derived) rest
    | ReplayStep.integerSplitRefutation terms bound lowSteps highSteps =>
      if !allIntegerDomain rows then
        false
      else
        let cleaned := cleanSparseTerms terms
        let lowRow : SparseRow := {
          terms := cleaned
          constant := -bound
          strict := false
          domain := RowDomain.integer
        }
        let highRow : SparseRow := {
          terms := negateTerms cleaned
          constant := bound + 1
          strict := false
          domain := RowDomain.integer
        }
        if splitRecurse (rows ++ [lowRow]) lowSteps &&
           splitRecurse (rows ++ [highRow]) highSteps then
          let contradiction : SparseRow := {
            terms := [], constant := 1, strict := false, domain := RowDomain.integer
          }
          replayStepList splitRecurse (rows ++ [contradiction]) (some contradiction) rest
        else
          false

def replayStepSequenceAux : Nat → List SparseRow → List ReplayStep → Bool
  | 0, _, _ => false
  | depth + 1, rows, steps =>
    replayStepList (replayStepSequenceAux depth) rows none steps

def checkReplayArtifact (artifact : ReplayArtifact) (expectedDigest : String) : Bool :=
  if expectedDigest == "" || artifact.interfaceDigest != expectedDigest || artifact.goal.strict then
    false
  else
    let domain := systemDomain artifact.hypotheses artifact.goal
    let cleanedHypotheses := artifact.hypotheses.map (fun h =>
      { terms := cleanSparseTerms h.terms, constant := h.constant, strict := h.strict, domain := h.domain })
    let refutationRows := cleanedHypotheses ++ [negateGoalRow artifact.goal domain]
    replayStepSequenceAux 101 refutationRows artifact.certificateSteps

-- =============================================================================
-- Soundness Lemmas and Theorems (Core Axioms Only, Zero `sorry`)
-- =============================================================================

theorem evalTerms_addScaledTerm (env : String → Int) (terms : List (String × Int))
    (symbol : String) (delta : Int) :
    evalTerms env (addScaledTerm terms symbol delta) =
      evalTerms env terms + delta * env symbol := by
  by_cases hdelta : delta = 0
  · subst hdelta
    unfold addScaledTerm
    simp
  · induction terms with
    | nil =>
      unfold addScaledTerm
      simp [hdelta, evalTerms]
    | cons head tail ih =>
      rcases head with ⟨existingSymbol, existingCoefficient⟩
      have hbeqDelta : (delta == 0) = false := by simp [hdelta]
      simp only [addScaledTerm, hbeqDelta, Bool.false_eq_true, ↓reduceIte]
      by_cases hvar : existingSymbol = symbol
      · subst hvar
        simp only [beq_self_eq_true, ↓reduceIte]
        by_cases hsum : existingCoefficient + delta = 0
        · have hbeqSum : (existingCoefficient + delta == 0) = true := by simp [hsum]
          simp only [hbeqSum, ↓reduceIte, evalTerms]
          have hmul : (existingCoefficient + delta) * env existingSymbol = 0 := by
            rw [hsum]; simp
          rw [Int.add_mul] at hmul
          omega
        · have hbeqSum : (existingCoefficient + delta == 0) = false := by simp [hsum]
          simp only [hbeqSum, Bool.false_eq_true, ↓reduceIte, evalTerms]
          rw [Int.add_mul]
          omega
      · have hbeqVar : (existingSymbol == symbol) = false := by simp [hvar]
        simp only [hbeqVar, Bool.false_eq_true, ↓reduceIte, evalTerms]
        have htail : evalTerms env (addScaledTerm tail symbol delta) =
            evalTerms env tail + delta * env symbol := by
          simpa [addScaledTerm, hbeqDelta] using ih
        omega

theorem evalTerms_addScaledRowTerms (env : String → Int)
    (accumulator source : List (String × Int)) (weight : Int) :
    evalTerms env (addScaledRowTerms accumulator source weight) =
      evalTerms env accumulator + weight * evalTerms env source := by
  by_cases hw : weight = 0
  · subst hw
    unfold addScaledRowTerms
    simp
  · have hbeqw : (weight == 0) = false := by simp [hw]
    induction source generalizing accumulator with
    | nil =>
      simp [addScaledRowTerms, hbeqw, evalTerms]
    | cons head tail ih =>
      rcases head with ⟨symbol, coefficient⟩
      simp only [addScaledRowTerms, hbeqw, Bool.false_eq_true, ↓reduceIte, evalTerms]
      rw [ih (addScaledTerm accumulator symbol (weight * coefficient))]
      rw [evalTerms_addScaledTerm]
      rw [Int.mul_add, Int.mul_assoc]
      omega

theorem evalTerms_cleanSparseTerms (env : String → Int) (terms : List (String × Int)) :
    evalTerms env (cleanSparseTerms terms) = evalTerms env terms := by
  induction terms with
  | nil => rfl
  | cons head tail ih =>
    rcases head with ⟨symbol, coefficient⟩
    simp only [cleanSparseTerms, evalTerms_addScaledTerm, ih, evalTerms]
    omega

theorem evalTerms_negateTerms (env : String → Int) (terms : List (String × Int)) :
    evalTerms env (negateTerms terms) = -(evalTerms env terms) := by
  induction terms with
  | nil => simp [negateTerms, evalTerms]
  | cons head tail ih =>
    rcases head with ⟨symbol, coefficient⟩
    by_cases hc : coefficient = 0
    · simp [negateTerms, hc, evalTerms, ih]
    · have hbeq : (coefficient == 0) = false := by simp [hc]
      simp only [negateTerms, hbeq, Bool.false_eq_true, ↓reduceIte, evalTerms, ih, Int.neg_mul]
      omega

theorem evalTerms_of_allTermsZero (env : String → Int) (terms : List (String × Int))
    (hzero : allTermsZero terms = true) : evalTerms env terms = 0 := by
  induction terms with
  | nil => rfl
  | cons head tail ih =>
    rcases head with ⟨symbol, coefficient⟩
    simp only [allTermsZero, Bool.and_eq_true, beq_iff_eq] at hzero
    rcases hzero with ⟨hc, htail⟩
    simp [evalTerms, hc, ih htail]

theorem contradiction_row_unsat (env : String → Int) (scale : Int) (row : SparseRow)
    (hscale : scale > 0)
    (hcontra : isContradictionRow row = true)
    (hholds : rowHolds env scale row) : False := by
  simp only [isContradictionRow, Bool.and_eq_true] at hcontra
  rcases hcontra with ⟨hzero, hconst⟩
  have hterms : evalTerms env row.terms = 0 := evalTerms_of_allTermsZero env row.terms hzero
  unfold rowHolds evalRow at hholds
  rw [hterms] at hholds
  cases hstrict : row.strict with
  | false =>
    simp only [hstrict, Bool.false_eq_true, ↓reduceIte, decide_eq_true_eq] at hconst
    simp only [hstrict, Bool.false_eq_true, ↓reduceIte, Int.zero_add] at hholds
    have hpos : row.constant * scale > 0 := Int.mul_pos hconst hscale
    omega
  | true =>
    simp only [hstrict, ↓reduceIte, decide_eq_true_eq] at hconst
    simp only [hstrict, ↓reduceIte, Int.zero_add] at hholds
    have hnonneg : 0 ≤ row.constant * scale := Int.mul_nonneg hconst (by omega)
    omega

theorem allIntegerDomain_iff (rows : List SparseRow) :
    allIntegerDomain rows = true ↔ ∀ row, row ∈ rows → row.domain = RowDomain.integer := by
  induction rows with
  | nil => simp [allIntegerDomain]
  | cons head tail ih =>
    simp only [allIntegerDomain, Bool.and_eq_true, List.mem_cons, forall_eq_or_imp, ih]
    constructor
    · intro ⟨hhead, htail⟩
      refine ⟨?_, htail⟩
      cases hd : head.domain with
      | integer => rfl
      | rational => simp [isIntegerDomain, hd] at hhead
    · intro ⟨hhead, htail⟩
      exact ⟨by simp [isIntegerDomain, hhead], htail⟩

theorem combineDomains_eq_integer {d1 d2 : RowDomain}
    (h : combineDomains d1 d2 = RowDomain.integer) :
    d1 = RowDomain.integer ∧ d2 = RowDomain.integer := by
  cases d1 <;> cases d2 <;> simp [combineDomains] at h ⊢

theorem combine_two_rows_holds
    (env : String → Int) (scale : Int)
    (r1 r2 : SparseRow) (w1 w2 : Int)
    (hw1 : w1 > 0) (hw2 : w2 > 0)
    (hr1 : rowHolds env scale r1) (hr2 : rowHolds env scale r2) :
    rowHolds env scale {
      terms := addScaledRowTerms (addScaledRowTerms [] r1.terms w1) r2.terms w2
      constant := w1 * r1.constant + w2 * r2.constant
      strict := r1.strict || r2.strict
      domain := combineDomains r1.domain r2.domain
    } := by
  unfold rowHolds evalRow at hr1 hr2 ⊢
  rw [evalTerms_addScaledRowTerms, evalTerms_addScaledRowTerms]
  simp only [evalTerms, Int.zero_add]
  have heq :
      w1 * evalTerms env r1.terms + w2 * evalTerms env r2.terms +
        (w1 * r1.constant + w2 * r2.constant) * scale =
      w1 * (evalTerms env r1.terms + r1.constant * scale) +
        w2 * (evalTerms env r2.terms + r2.constant * scale) := by
    rw [Int.add_mul, Int.mul_add, Int.mul_add, Int.mul_assoc, Int.mul_assoc]
    omega
  rw [heq]
  have hw1nn : 0 ≤ w1 := by omega
  have hw2nn : 0 ≤ w2 := by omega
  cases hs1 : r1.strict <;> cases hs2 : r2.strict
  · simp only [hs1, hs2, Bool.or_false, Bool.false_eq_true, ↓reduceIte] at hr1 hr2 ⊢
    have h1 : w1 * (evalTerms env r1.terms + r1.constant * scale) ≤ 0 := by
      simpa using Int.mul_le_mul_of_nonneg_left hr1 hw1nn
    have h2 : w2 * (evalTerms env r2.terms + r2.constant * scale) ≤ 0 := by
      simpa using Int.mul_le_mul_of_nonneg_left hr2 hw2nn
    omega
  · simp only [hs1, hs2, Bool.or_true, Bool.false_eq_true, ↓reduceIte] at hr1 hr2 ⊢
    have h1 : w1 * (evalTerms env r1.terms + r1.constant * scale) ≤ 0 := by
      simpa using Int.mul_le_mul_of_nonneg_left hr1 hw1nn
    have h2 : w2 * (evalTerms env r2.terms + r2.constant * scale) < 0 := by
      simpa using Int.mul_lt_mul_of_pos_left hr2 hw2
    omega
  · simp only [hs1, hs2, Bool.true_or, Bool.false_eq_true, ↓reduceIte] at hr1 hr2 ⊢
    have h1 : w1 * (evalTerms env r1.terms + r1.constant * scale) < 0 := by
      simpa using Int.mul_lt_mul_of_pos_left hr1 hw1
    have h2 : w2 * (evalTerms env r2.terms + r2.constant * scale) ≤ 0 := by
      simpa using Int.mul_le_mul_of_nonneg_left hr2 hw2nn
    omega
  · simp only [hs1, hs2, Bool.or_true, ↓reduceIte] at hr1 hr2 ⊢
    have h1 : w1 * (evalTerms env r1.terms + r1.constant * scale) < 0 := by
      simpa using Int.mul_lt_mul_of_pos_left hr1 hw1
    have h2 : w2 * (evalTerms env r2.terms + r2.constant * scale) < 0 := by
      simpa using Int.mul_lt_mul_of_pos_left hr2 hw2
    omega

theorem combineFarkasAux_sound
    (inputs : List SparseRow)
    (env : String → Int)
    (scale : Int)
    (hholds : allRowsHold env scale inputs)
    (multipliers : List FarkasMultiplier)
    (terms : List (String × Int))
    (constant : Int)
    (strict : Bool)
    (domain : RowDomain)
    (hasPositive : Bool)
    (out : SparseRow)
    (hacc : rowHolds env scale { terms := terms, constant := constant, strict := strict, domain := domain })
    (haux : combineFarkasAux inputs terms constant strict domain hasPositive multipliers = some out) :
    rowHolds env scale out := by
  induction multipliers generalizing terms constant strict domain hasPositive with
  | nil =>
    simp only [combineFarkasAux, Option.some.injEq] at haux
    subst haux
    unfold rowHolds evalRow at hacc ⊢
    exact hacc
  | cons multiplier rest ih =>
    simp only [combineFarkasAux] at haux
    split at haux
    · contradiction
    · rename_i hge
      have hwNonneg : multiplier.weight ≥ 0 := by omega
      cases hget : inputs[multiplier.rowIndex]? with
      | none => simp [hget] at haux
      | some row =>
        simp only [hget] at haux
        have hrowHolds : rowHolds env scale row := hholds row (List.mem_of_getElem? hget)
        by_cases hwZero : multiplier.weight = 0
        · have hbeqw : (multiplier.weight == 0) = true := by simp [hwZero]
          simp only [hbeqw, ↓reduceIte] at haux
          exact ih terms constant strict domain hasPositive hacc haux
        · have hbeqw : (multiplier.weight == 0) = false := by simp [hwZero]
          simp only [hbeqw, Bool.false_eq_true, ↓reduceIte] at haux
          have hwPos : multiplier.weight > 0 := by omega
          have hnextHolds :
              rowHolds env scale {
                terms := addScaledRowTerms terms row.terms multiplier.weight
                constant := constant + multiplier.weight * row.constant
                strict := strict || row.strict
                domain := combineDomains domain row.domain
              } := by
            unfold rowHolds evalRow at hacc hrowHolds ⊢
            rw [evalTerms_addScaledRowTerms]
            have heq :
                evalTerms env terms + multiplier.weight * evalTerms env row.terms +
                  (constant + multiplier.weight * row.constant) * scale =
                (evalTerms env terms + constant * scale) +
                  multiplier.weight * (evalTerms env row.terms + row.constant * scale) := by
              rw [Int.add_mul, Int.mul_add, Int.mul_assoc]
              omega
            rw [heq]
            cases hs1 : strict <;> cases hs2 : row.strict
            · simp only [hs1, hs2, Bool.or_false, Bool.false_eq_true, ↓reduceIte] at hacc hrowHolds ⊢
              have hprod : multiplier.weight * (evalTerms env row.terms + row.constant * scale) ≤ 0 := by
                simpa using Int.mul_le_mul_of_nonneg_left hrowHolds hwNonneg
              omega
            · simp only [hs1, hs2, Bool.or_true, Bool.false_eq_true, ↓reduceIte] at hacc hrowHolds ⊢
              have hprod : multiplier.weight * (evalTerms env row.terms + row.constant * scale) < 0 := by
                simpa using Int.mul_lt_mul_of_pos_left hrowHolds hwPos
              omega
            · simp only [hs1, hs2, Bool.true_or, Bool.false_eq_true, ↓reduceIte] at hacc hrowHolds ⊢
              have hprod : multiplier.weight * (evalTerms env row.terms + row.constant * scale) ≤ 0 := by
                simpa using Int.mul_le_mul_of_nonneg_left hrowHolds hwNonneg
              omega
            · simp only [hs1, hs2, Bool.or_true, ↓reduceIte] at hacc hrowHolds ⊢
              have hprod : multiplier.weight * (evalTerms env row.terms + row.constant * scale) < 0 := by
                simpa using Int.mul_lt_mul_of_pos_left hrowHolds hwPos
              omega
          exact ih _ _ _ _ true hnextHolds haux

theorem combineFarkasAux_domain_valid
    (inputs : List SparseRow)
    (scale : Int)
    (hvalid : validScale scale inputs)
    (multipliers : List FarkasMultiplier)
    (terms : List (String × Int))
    (constant : Int)
    (strict : Bool)
    (domain : RowDomain)
    (hasPositive : Bool)
    (out : SparseRow)
    (hdomAcc : hasPositive = true → domain = RowDomain.integer → scale = 1)
    (haux : combineFarkasAux inputs terms constant strict domain hasPositive multipliers = some out) :
    out.domain = RowDomain.integer → scale = 1 := by
  induction multipliers generalizing terms constant strict domain hasPositive with
  | nil =>
    simp only [combineFarkasAux, Option.some.injEq] at haux
    subst haux
    intro hout
    cases hp : hasPositive with
    | false => simp [hp] at hout
    | true =>
      simp only [hp, ↓reduceIte] at hout
      exact hdomAcc hp hout
  | cons multiplier rest ih =>
    simp only [combineFarkasAux] at haux
    split at haux
    · contradiction
    · cases hget : inputs[multiplier.rowIndex]? with
      | none => simp [hget] at haux
      | some row =>
        simp only [hget] at haux
        by_cases hwZero : multiplier.weight = 0
        · have hbeqw : (multiplier.weight == 0) = true := by simp [hwZero]
          simp only [hbeqw, ↓reduceIte] at haux
          exact ih terms constant strict domain hasPositive hdomAcc haux
        · have hbeqw : (multiplier.weight == 0) = false := by simp [hwZero]
          simp only [hbeqw, Bool.false_eq_true, ↓reduceIte] at haux
          have hnextDom : true = true → combineDomains domain row.domain = RowDomain.integer → scale = 1 := by
            intro _ hcomb
            exact hvalid.2 row (List.mem_of_getElem? hget) (combineDomains_eq_integer hcomb).2
          exact ih _ _ _ _ true hnextDom haux

theorem combineFarkasRows_sound
    (inputs : List SparseRow)
    (multipliers : List FarkasMultiplier)
    (out : SparseRow)
    (env : String → Int)
    (scale : Int)
    (hholds : allRowsHold env scale inputs)
    (hcomb : combineFarkasRows inputs multipliers = some out) :
    rowHolds env scale out := by
  have hzeroHolds : rowHolds env scale { terms := [], constant := 0, strict := false, domain := RowDomain.integer } := by
    simp [rowHolds, evalRow, evalTerms]
  exact combineFarkasAux_sound inputs env scale hholds multipliers [] 0 false RowDomain.integer false out
    hzeroHolds hcomb

theorem combineFarkasRows_domain_valid
    (inputs : List SparseRow)
    (multipliers : List FarkasMultiplier)
    (out : SparseRow)
    (scale : Int)
    (hvalid : validScale scale inputs)
    (hcomb : combineFarkasRows inputs multipliers = some out) :
    out.domain = RowDomain.integer → scale = 1 :=
  combineFarkasAux_domain_valid inputs scale hvalid multipliers [] 0 false RowDomain.integer false out
    (fun h => by contradiction) hcomb

/-- Theorem 1: Soundness of exact sparse Farkas certificates over both integers and rationals. -/
theorem sound_farkas_cert
    (inputs : List SparseRow)
    (multipliers : List FarkasMultiplier)
    (env : String → Int)
    (scale : Int)
    (hscale : scale > 0)
    (hcheck : checkFarkas inputs multipliers = true)
    (hholds : allRowsHold env scale inputs) : False := by
  unfold checkFarkas at hcheck
  cases hcomb : combineFarkasRows inputs multipliers with
  | none => simp [hcomb] at hcheck
  | some derived =>
    simp only [hcomb] at hcheck
    have hderived : rowHolds env scale derived :=
      combineFarkasRows_sound inputs multipliers derived env scale hholds hcomb
    exact contradiction_row_unsat env scale derived hscale hcheck hderived

-- ---- Exact division & Gomory cut soundness ----

theorem evalTerms_divideTermsExact (env : String → Int) (terms divided : List (String × Int))
    (divisor : Int)
    (hdiv : divideTermsExact terms divisor = some divided) :
    evalTerms env terms = divisor * evalTerms env divided := by
  induction terms generalizing divided with
  | nil =>
    simp only [divideTermsExact, Option.some.injEq] at hdiv
    subst hdiv
    simp [evalTerms]
  | cons head tail ih =>
    rcases head with ⟨symbol, coefficient⟩
    simp only [divideTermsExact] at hdiv
    split at hdiv
    · contradiction
    · rename_i hmodBool
      have hmodZero : coefficient % divisor = 0 := by
        simp only [bne_iff_ne, ne_eq, Decidable.not_not] at hmodBool
        exact hmodBool
      cases hrest : divideTermsExact tail divisor with
      | none => simp [hrest] at hdiv
      | some dividedRest =>
        simp only [hrest] at hdiv
        have ihtail := ih dividedRest hrest
        have hdecomp : divisor * (coefficient / divisor) = coefficient := by
          have h := Int.mul_ediv_add_emod coefficient divisor
          omega
        by_cases hq : coefficient / divisor = 0
        · have hbeqq : (coefficient / divisor == 0) = true := by simp [hq]
          simp only [hbeqq, ↓reduceIte, Option.some.injEq] at hdiv
          subst hdiv
          have hcZero : coefficient = 0 := by
            rw [hq] at hdecomp
            omega
          simp [evalTerms, hcZero, ihtail]
        · have hbeqq : (coefficient / divisor == 0) = false := by simp [hq]
          simp only [hbeqq, Bool.false_eq_true, ↓reduceIte, Option.some.injEq] at hdiv
          subst hdiv
          simp only [evalTerms]
          rw [Int.mul_add, ← ihtail, ← Int.mul_assoc, hdecomp]

theorem int_le_ediv_of_mul_le (divisor s m : Int) (hd : divisor > 0) (hle : divisor * s ≤ m) :
    s ≤ m / divisor := by
  have hdecomp := Int.mul_ediv_add_emod m divisor
  have hmodLt := Int.emod_lt_of_pos m hd
  apply Decidable.byContradiction
  intro hnotle
  have hge : m / divisor + 1 ≤ s := by omega
  have hmul : divisor * (m / divisor + 1) ≤ divisor * s :=
    Int.mul_le_mul_of_nonneg_left hge (by omega)
  rw [Int.mul_add, Int.mul_one] at hmul
  omega

theorem applyGomoryCut_sound
    (innerRow out : SparseRow) (divisor : Int)
    (env : String → Int) (scale : Int)
    (hdomScale : innerRow.domain = RowDomain.integer → scale = 1)
    (hholds : rowHolds env scale innerRow)
    (hcut : applyGomoryCut innerRow divisor = some out) :
    rowHolds env scale out ∧ (out.domain = RowDomain.integer → scale = 1) := by
  unfold applyGomoryCut at hcut
  split at hcut
  · contradiction
  · rename_i hguard
    simp only [Bool.or_eq_true, Bool.not_eq_true', decide_eq_true_eq, not_or] at hguard
    rcases hguard with ⟨⟨hdomNotFalse, hstrictFalse⟩, hdNotLe⟩
    have hdomInt : innerRow.domain = RowDomain.integer := by
      cases hd : innerRow.domain with
      | integer => rfl
      | rational => simp [isIntegerDomain, hd] at hdomNotFalse
    have hstrict : innerRow.strict = false := by
      cases hs : innerRow.strict with
      | false => rfl
      | true => simp [hs] at hstrictFalse
    have hdPos : divisor > 0 := by omega
    have hscaleOne : scale = 1 := hdomScale hdomInt
    cases hdiv : divideTermsExact innerRow.terms divisor with
    | none => simp [hdiv] at hcut
    | some nextTerms =>
      simp only [hdiv, Option.some.injEq] at hcut
      subst hcut
      refine ⟨?_, fun _ => hscaleOne⟩
      unfold rowHolds evalRow at hholds ⊢
      simp only [hstrict, Bool.false_eq_true, ↓reduceIte, hscaleOne, Int.mul_one] at hholds ⊢
      have hscaledTerms := evalTerms_divideTermsExact env innerRow.terms nextTerms divisor hdiv
      rw [hscaledTerms] at hholds
      have hle : divisor * evalTerms env nextTerms ≤ -innerRow.constant := by omega
      have hfloored : evalTerms env nextTerms ≤ (-innerRow.constant) / divisor :=
        int_le_ediv_of_mul_le divisor (evalTerms env nextTerms) (-innerRow.constant) hdPos hle
      unfold floorDivideInt
      change evalTerms env nextTerms + -((-innerRow.constant) / divisor) ≤ 0
      omega

theorem replayCuttingPlane_sound
    (inputs : List SparseRow)
    (step : CuttingPlaneStep)
    (out : SparseRow)
    (env : String → Int)
    (scale : Int)
    (hvalid : validScale scale inputs)
    (hholds : allRowsHold env scale inputs)
    (hreplay : replayCuttingPlane inputs step = some out) :
    rowHolds env scale out ∧ (out.domain = RowDomain.integer → scale = 1) := by
  induction step generalizing inputs out scale with
  | loadInput rowIndex =>
    simp only [replayCuttingPlane] at hreplay
    cases hget : inputs[rowIndex]? with
    | none => simp [hget] at hreplay
    | some loaded =>
      simp only [hget, Option.some.injEq] at hreplay
      subst hreplay
      have hmem : loaded ∈ inputs := List.mem_of_getElem? hget
      have hrow := hholds loaded hmem
      refine ⟨?_, fun hd => hvalid.2 loaded hmem hd⟩
      unfold rowHolds evalRow at hrow ⊢
      rw [evalTerms_cleanSparseTerms]
      exact hrow
  | combineRows first second firstWeight secondWeight ihFirst ihSecond =>
    simp only [replayCuttingPlane] at hreplay
    split at hreplay
    · contradiction
    · rename_i hweights
      simp only [Bool.or_eq_true, decide_eq_true_eq, not_or] at hweights
      have hw1 : firstWeight > 0 := by omega
      have hw2 : secondWeight > 0 := by omega
      cases hleft : replayCuttingPlane inputs first with
      | none => simp [hleft] at hreplay
      | some leftRow =>
        cases hright : replayCuttingPlane inputs second with
        | none => simp [hleft, hright] at hreplay
        | some rightRow =>
          simp only [hleft, hright, Option.some.injEq] at hreplay
          subst hreplay
          rcases ihFirst inputs leftRow scale hvalid hholds hleft with ⟨hlHolds, hlDom⟩
          rcases ihSecond inputs rightRow scale hvalid hholds hright with ⟨hrHolds, hrDom⟩
          refine ⟨combine_two_rows_holds env scale leftRow rightRow firstWeight secondWeight hw1 hw2 hlHolds hrHolds, ?_⟩
          intro hcombDom
          exact hlDom (combineDomains_eq_integer hcombDom).1
  | gomoryCut inner divisor ih =>
    simp only [replayCuttingPlane] at hreplay
    cases hinner : replayCuttingPlane inputs inner with
    | none => simp [hinner] at hreplay
    | some innerRow =>
      simp only [hinner] at hreplay
      rcases ih inputs innerRow scale hvalid hholds hinner with ⟨hInnerHolds, hInnerDom⟩
      exact applyGomoryCut_sound innerRow out divisor env scale hInnerDom hInnerHolds hreplay
  | integerSplit terms bound lowBranch highBranch ihLow ihHigh =>
    simp only [replayCuttingPlane] at hreplay
    split at hreplay
    · contradiction
    · rename_i hallIntNotFalse
      have hallInt : allIntegerDomain inputs = true := by
        cases h : allIntegerDomain inputs <;> simp [h] at hallIntNotFalse ⊢
      let cleaned := cleanSparseTerms terms
      let lowRow : SparseRow := { terms := cleaned, constant := -bound, strict := false, domain := RowDomain.integer }
      let highRow : SparseRow := { terms := negateTerms cleaned, constant := bound + 1, strict := false, domain := RowDomain.integer }
      cases hlow : replayCuttingPlane (inputs ++ [lowRow]) lowBranch with
      | none => simp [lowRow, cleaned, hlow] at hreplay
      | some derivedLow =>
        cases hhigh : replayCuttingPlane (inputs ++ [highRow]) highBranch with
        | none => simp [lowRow, highRow, cleaned, hlow, hhigh] at hreplay
        | some derivedHigh =>
          simp only [lowRow, highRow, cleaned, hlow, hhigh] at hreplay
          split at hreplay
          · rename_i hbothContra
            simp only [Bool.and_eq_true] at hbothContra
            rcases hbothContra with ⟨hlowContra, hhighContra⟩
            simp only [Option.some.injEq] at hreplay
            subst hreplay
            exfalso
            by_cases hempty : inputs = []
            · have hvalid1Low : validScale 1 ([] ++ [lowRow]) := ⟨by omega, fun _ _ _ => rfl⟩
              have hvalid1High : validScale 1 ([] ++ [highRow]) := ⟨by omega, fun _ _ _ => rfl⟩
              by_cases hle : evalTerms env cleaned ≤ bound
              · have hholdsLow : allRowsHold env 1 ([] ++ [lowRow]) := by
                  intro r hr
                  simp only [List.nil_append, List.mem_singleton] at hr
                  subst hr
                  unfold rowHolds evalRow
                  simp only [lowRow, Bool.false_eq_true, ↓reduceIte, Int.mul_one]
                  omega
                rw [hempty] at hlow
                have hdl := (ihLow ([] ++ [lowRow]) derivedLow 1 hvalid1Low hholdsLow hlow).1
                exact contradiction_row_unsat env 1 derivedLow (by omega) hlowContra hdl
              · have hholdsHigh : allRowsHold env 1 ([] ++ [highRow]) := by
                  intro r hr
                  simp only [List.nil_append, List.mem_singleton] at hr
                  subst hr
                  unfold rowHolds evalRow
                  simp only [highRow, Bool.false_eq_true, ↓reduceIte, Int.mul_one, evalTerms_negateTerms]
                  omega
                rw [hempty] at hhigh
                have hdh := (ihHigh ([] ++ [highRow]) derivedHigh 1 hvalid1High hholdsHigh hhigh).1
                exact contradiction_row_unsat env 1 derivedHigh (by omega) hhighContra hdh
            · cases inputs with
              | nil => contradiction
              | cons head tail =>
                have hheadInt : head.domain = RowDomain.integer :=
                  (allIntegerDomain_iff (head :: tail)).mp hallInt head (List.mem_cons_self ..)
                have hscaleOne : scale = 1 := hvalid.2 head (List.mem_cons_self ..) hheadInt
                subst hscaleOne
                have hvalidLow : validScale 1 ((head :: tail) ++ [lowRow]) :=
                  ⟨by omega, fun _ _ _ => rfl⟩
                have hvalidHigh : validScale 1 ((head :: tail) ++ [highRow]) :=
                  ⟨by omega, fun _ _ _ => rfl⟩
                by_cases hle : evalTerms env cleaned ≤ bound
                · have hholdsLow : allRowsHold env 1 ((head :: tail) ++ [lowRow]) := by
                    intro r hr
                    simp only [List.mem_append, List.mem_singleton] at hr
                    rcases hr with hr | rfl
                    · exact hholds r hr
                    · unfold rowHolds evalRow
                      simp only [lowRow, Bool.false_eq_true, ↓reduceIte, Int.mul_one]
                      omega
                  have hdl := (ihLow _ derivedLow 1 hvalidLow hholdsLow hlow).1
                  exact contradiction_row_unsat env 1 derivedLow (by omega) hlowContra hdl
                · have hholdsHigh : allRowsHold env 1 ((head :: tail) ++ [highRow]) := by
                    intro r hr
                    simp only [List.mem_append, List.mem_singleton] at hr
                    rcases hr with hr | rfl
                    · exact hholds r hr
                    · unfold rowHolds evalRow
                      simp only [highRow, Bool.false_eq_true, ↓reduceIte, Int.mul_one, evalTerms_negateTerms]
                      omega
                  have hdh := (ihHigh _ derivedHigh 1 hvalidHigh hholdsHigh hhigh).1
                  exact contradiction_row_unsat env 1 derivedHigh (by omega) hhighContra hdh
          · contradiction

/-- Theorem 2: Soundness of exact cutting-plane and integer-split certificates. -/
theorem sound_cutting_plane_cert
    (inputs : List SparseRow)
    (step : CuttingPlaneStep)
    (env : String → Int)
    (scale : Int)
    (hscale : validScale scale inputs)
    (hcheck : checkCuttingPlane inputs step = true)
    (hholds : allRowsHold env scale inputs) : False := by
  unfold checkCuttingPlane at hcheck
  cases hreplay : replayCuttingPlane inputs step with
  | none => simp [hreplay] at hcheck
  | some derived =>
    simp only [hreplay] at hcheck
    have hderived := (replayCuttingPlane_sound inputs step derived env scale hscale hholds hreplay).1
    exact contradiction_row_unsat env scale derived hscale.1 hcheck hderived

theorem sound_linear_cert
    (inputs : List SparseRow)
    (cert : LinearCert)
    (env : String → Int)
    (scale : Int)
    (hscale : validScale scale inputs)
    (hcheck : checkLinearCert inputs cert = true)
    (hholds : allRowsHold env scale inputs) : False := by
  cases cert with
  | farkas multipliers =>
    exact sound_farkas_cert inputs multipliers env scale hscale.1 hcheck hholds
  | cuttingPlane step =>
    exact sound_cutting_plane_cert inputs step env scale hscale hcheck hholds

-- ---- Replay artifact soundness ----

theorem replayStepList_sound
    (splitRecurse : List SparseRow → List ReplayStep → Bool)
    (hsplitSound : ∀ rows steps env scale,
      validScale scale rows → allRowsHold env scale rows →
      splitRecurse rows steps = true → False)
    (steps : List ReplayStep)
    (rows : List SparseRow)
    (last : Option SparseRow)
    (env : String → Int)
    (scale : Int)
    (hvalid : validScale scale rows)
    (hholds : allRowsHold env scale rows)
    (hlast : ∀ r, last = some r → rowHolds env scale r)
    (hcheck : replayStepList splitRecurse rows last steps = true) : False := by
  induction steps generalizing rows last scale with
  | nil =>
    simp only [replayStepList] at hcheck
    cases last with
    | none => contradiction
    | some finalRow =>
      exact contradiction_row_unsat env scale finalRow hvalid.1 hcheck (hlast finalRow rfl)
  | cons step rest ih =>
    cases step with
    | farkasCombine multipliers =>
      simp only [replayStepList] at hcheck
      cases hcomb : combineFarkasRows rows multipliers with
      | none => simp [hcomb] at hcheck
      | some derived =>
        simp only [hcomb] at hcheck
        have hderHolds : rowHolds env scale derived :=
          combineFarkasRows_sound rows multipliers derived env scale hholds hcomb
        have hderDom : derived.domain = RowDomain.integer → scale = 1 :=
          combineFarkasRows_domain_valid rows multipliers derived scale hvalid hcomb
        have hvalidNext : validScale scale (rows ++ [derived]) := by
          refine ⟨hvalid.1, fun r hr hdom => ?_⟩
          simp only [List.mem_append, List.mem_singleton] at hr
          rcases hr with hr | rfl
          · exact hvalid.2 r hr hdom
          · exact hderDom hdom
        have hholdsNext : allRowsHold env scale (rows ++ [derived]) := by
          intro r hr
          simp only [List.mem_append, List.mem_singleton] at hr
          rcases hr with hr | rfl
          · exact hholds r hr
          · exact hderHolds
        exact ih (rows ++ [derived]) (some derived) scale
          hvalidNext hholdsNext (fun r hr => by cases hr; exact hderHolds) hcheck
    | gomoryCut sourceIndex divisor =>
      simp only [replayStepList] at hcheck
      cases hget : rows[sourceIndex]? with
      | none => simp [hget] at hcheck
      | some targetRow =>
        simp only [hget] at hcheck
        cases hcut : applyGomoryCut targetRow divisor with
        | none => simp [hcut] at hcheck
        | some derived =>
          simp only [hcut] at hcheck
          have hmem : targetRow ∈ rows := List.mem_of_getElem? hget
          rcases applyGomoryCut_sound targetRow derived divisor env scale
              (hvalid.2 targetRow hmem) (hholds targetRow hmem) hcut with ⟨hderHolds, hderDom⟩
          have hvalidNext : validScale scale (rows ++ [derived]) := by
            refine ⟨hvalid.1, fun r hr hdom => ?_⟩
            simp only [List.mem_append, List.mem_singleton] at hr
            rcases hr with hr | rfl
            · exact hvalid.2 r hr hdom
            · exact hderDom hdom
          have hholdsNext : allRowsHold env scale (rows ++ [derived]) := by
            intro r hr
            simp only [List.mem_append, List.mem_singleton] at hr
            rcases hr with hr | rfl
            · exact hholds r hr
            · exact hderHolds
          exact ih (rows ++ [derived]) (some derived) scale
            hvalidNext hholdsNext (fun r hr => by cases hr; exact hderHolds) hcheck
    | integerSplitRefutation terms bound lowSteps highSteps =>
      simp only [replayStepList] at hcheck
      split at hcheck
      · contradiction
      · rename_i hallIntNotFalse
        have hallInt : allIntegerDomain rows = true := by
          revert hallIntNotFalse
          cases allIntegerDomain rows <;> simp
        let cleaned := cleanSparseTerms terms
        let lowRow : SparseRow := { terms := cleaned, constant := -bound, strict := false, domain := RowDomain.integer }
        let highRow : SparseRow := { terms := negateTerms cleaned, constant := bound + 1, strict := false, domain := RowDomain.integer }
        split at hcheck
        · rename_i hbranches
          simp only [Bool.and_eq_true] at hbranches
          rcases hbranches with ⟨hlowOk, hhighOk⟩
          by_cases hempty : rows = []
          · have hvalid1Low : validScale 1 ([] ++ [lowRow]) := ⟨by omega, fun _ _ _ => rfl⟩
            have hvalid1High : validScale 1 ([] ++ [highRow]) := ⟨by omega, fun _ _ _ => rfl⟩
            by_cases hle : evalTerms env cleaned ≤ bound
            · have hholdsLow : allRowsHold env 1 ([] ++ [lowRow]) := by
                intro r hr
                simp only [List.nil_append, List.mem_singleton] at hr
                subst hr
                unfold rowHolds evalRow
                simp only [lowRow, Bool.false_eq_true, ↓reduceIte, Int.mul_one]
                omega
              rw [hempty] at hlowOk
              exact hsplitSound ([] ++ [lowRow]) lowSteps env 1 hvalid1Low hholdsLow hlowOk
            · have hholdsHigh : allRowsHold env 1 ([] ++ [highRow]) := by
                intro r hr
                simp only [List.nil_append, List.mem_singleton] at hr
                subst hr
                unfold rowHolds evalRow
                simp only [highRow, Bool.false_eq_true, ↓reduceIte, Int.mul_one, evalTerms_negateTerms]
                omega
              rw [hempty] at hhighOk
              exact hsplitSound ([] ++ [highRow]) highSteps env 1 hvalid1High hholdsHigh hhighOk
          · cases rows with
            | nil => contradiction
            | cons head tail =>
              have hheadInt : head.domain = RowDomain.integer :=
                (allIntegerDomain_iff (head :: tail)).mp hallInt head (List.mem_cons_self ..)
              have hscaleOne : scale = 1 := hvalid.2 head (List.mem_cons_self ..) hheadInt
              subst hscaleOne
              have hvalidLow : validScale 1 ((head :: tail) ++ [lowRow]) :=
                ⟨by omega, fun _ _ _ => rfl⟩
              have hvalidHigh : validScale 1 ((head :: tail) ++ [highRow]) :=
                ⟨by omega, fun _ _ _ => rfl⟩
              by_cases hle : evalTerms env cleaned ≤ bound
              · have hholdsLow : allRowsHold env 1 ((head :: tail) ++ [lowRow]) := by
                  intro r hr
                  simp only [List.mem_append, List.mem_singleton] at hr
                  rcases hr with hr | rfl
                  · exact hholds r hr
                  · unfold rowHolds evalRow
                    simp only [lowRow, Bool.false_eq_true, ↓reduceIte, Int.mul_one]
                    omega
                exact hsplitSound ((head :: tail) ++ [lowRow]) lowSteps env 1 hvalidLow hholdsLow hlowOk
              · have hholdsHigh : allRowsHold env 1 ((head :: tail) ++ [highRow]) := by
                  intro r hr
                  simp only [List.mem_append, List.mem_singleton] at hr
                  rcases hr with hr | rfl
                  · exact hholds r hr
                  · unfold rowHolds evalRow
                    simp only [highRow, Bool.false_eq_true, ↓reduceIte, Int.mul_one, evalTerms_negateTerms]
                    omega
                exact hsplitSound ((head :: tail) ++ [highRow]) highSteps env 1 hvalidHigh hholdsHigh hhighOk
        · contradiction

theorem replayStepSequenceAux_sound
    (depth : Nat)
    (rows : List SparseRow)
    (steps : List ReplayStep)
    (env : String → Int)
    (scale : Int)
    (hvalid : validScale scale rows)
    (hholds : allRowsHold env scale rows)
    (hcheck : replayStepSequenceAux depth rows steps = true) : False := by
  induction depth generalizing rows steps env scale with
  | zero => simp [replayStepSequenceAux] at hcheck
  | succ d ih =>
    simp only [replayStepSequenceAux] at hcheck
    exact replayStepList_sound (replayStepSequenceAux d)
      (fun r s e sc hv hh hc => ih r s e sc hv hh hc)
      steps rows none env scale hvalid hholds (fun _ h => by contradiction) hcheck

/-- Theorem 3: End-to-end soundness of self-contained proof replay artifacts. -/
theorem sound_proof_replay_artifact
    (artifact : ReplayArtifact)
    (expectedDigest : String)
    (env : String → Int)
    (scale : Int)
    (hscale : validScale scale (artifact.goal :: artifact.hypotheses))
    (hcheck : checkReplayArtifact artifact expectedDigest = true)
    (hhyps : allRowsHold env scale artifact.hypotheses) :
    artifact.interfaceDigest = expectedDigest ∧ rowHolds env scale artifact.goal := by
  unfold checkReplayArtifact at hcheck
  split at hcheck
  · contradiction
  · rename_i hguard
    simp only [Bool.or_eq_true, beq_iff_eq, bne_iff_ne, not_or, Decidable.not_not] at hguard
    rcases hguard with ⟨⟨_, hdigestEq⟩, hgoalNotStrict⟩
    have hgoalStrictFalse : artifact.goal.strict = false := by
      cases hs : artifact.goal.strict with
      | false => rfl
      | true => simp [hs] at hgoalNotStrict
    refine ⟨hdigestEq, ?_⟩
    unfold rowHolds evalRow
    simp only [hgoalStrictFalse, Bool.false_eq_true, ↓reduceIte]
    apply Decidable.byContradiction
    intro hnotGoal
    have hgoalPos : evalTerms env artifact.goal.terms + artifact.goal.constant * scale > 0 := by omega
    let dom := systemDomain artifact.hypotheses artifact.goal
    let cleanedHyps : List SparseRow := artifact.hypotheses.map (fun h =>
      { terms := cleanSparseTerms h.terms, constant := h.constant, strict := h.strict, domain := h.domain })
    let negGoal := negateGoalRow artifact.goal dom
    have hnegHolds : rowHolds env scale negGoal := by
      unfold negGoal negateGoalRow
      cases hdom : dom with
      | integer =>
        unfold dom systemDomain at hdom
        split at hdom
        · rename_i hsysInt
          simp only [Bool.and_eq_true] at hsysInt
          have hgoalDomInt : artifact.goal.domain = RowDomain.integer := by
            cases hd : artifact.goal.domain with
            | integer => rfl
            | rational => simp [isIntegerDomain, hd] at hsysInt
          have hscaleOne : scale = 1 :=
            hscale.2 artifact.goal (List.mem_cons_self ..) hgoalDomInt
          unfold rowHolds evalRow
          simp only [Bool.false_eq_true, ↓reduceIte, evalTerms_negateTerms, evalTerms_cleanSparseTerms, hscaleOne, Int.mul_one] at hgoalPos ⊢
          omega
        · contradiction
      | rational =>
        unfold rowHolds evalRow
        simp only [↓reduceIte, evalTerms_negateTerms, evalTerms_cleanSparseTerms, Int.neg_mul]
        omega
    have hnegDomValid : negGoal.domain = RowDomain.integer → scale = 1 := by
      intro hnegDom
      unfold negGoal negateGoalRow at hnegDom
      cases hdom : dom with
      | rational => simp [hdom] at hnegDom
      | integer =>
        unfold dom systemDomain at hdom
        split at hdom
        · rename_i hsysInt
          simp only [Bool.and_eq_true] at hsysInt
          have hgoalDomInt : artifact.goal.domain = RowDomain.integer := by
            cases hd : artifact.goal.domain with
            | integer => rfl
            | rational => simp [isIntegerDomain, hd] at hsysInt
          exact hscale.2 artifact.goal (List.mem_cons_self ..) hgoalDomInt
        · contradiction
    have hvalidRefut : validScale scale (cleanedHyps ++ [negGoal]) := by
      refine ⟨hscale.1, fun r hr hdom => ?_⟩
      simp only [List.mem_append, List.mem_singleton] at hr
      rcases hr with hr | rfl
      · simp only [cleanedHyps, List.mem_map] at hr
        rcases hr with ⟨orig, horigMem, rfl⟩
        exact hscale.2 orig (List.mem_cons_of_mem _ horigMem) hdom
      · exact hnegDomValid hdom
    have hholdsRefut : allRowsHold env scale (cleanedHyps ++ [negGoal]) := by
      intro r hr
      simp only [List.mem_append, List.mem_singleton] at hr
      rcases hr with hr | rfl
      · simp only [cleanedHyps, List.mem_map] at hr
        rcases hr with ⟨orig, horigMem, rfl⟩
        have horigHolds := hhyps orig horigMem
        unfold rowHolds evalRow at horigHolds ⊢
        rw [evalTerms_cleanSparseTerms]
        exact horigHolds
      · exact hnegHolds
    exact replayStepSequenceAux_sound 101 (cleanedHyps ++ [negGoal]) artifact.certificateSteps
      env scale hvalidRefut hholdsRefut hcheck

-- =============================================================================
-- Shared Conformance Test Vectors (Identical to `test/proof/certificate-tcb-replay.term`)
-- =============================================================================

namespace ConformanceVectors

-- V1: Valid integer Farkas refutation (`-x <= 0, x - y <= 0, y + 1 <= 0`)
def v1Inputs : List SparseRow := [
  { terms := [("x", -1)], constant := 0, strict := false, domain := .integer },
  { terms := [("x", 1), ("y", -1)], constant := 0, strict := false, domain := .integer },
  { terms := [("y", 1)], constant := 1, strict := false, domain := .integer }
]
def v1Multipliers : List FarkasMultiplier := [
  { rowIndex := 0, weight := 1 },
  { rowIndex := 1, weight := 1 },
  { rowIndex := 2, weight := 1 }
]
theorem vector_v1_valid_farkas : checkFarkas v1Inputs v1Multipliers = true := by decide

-- V2a: Exact BigInt beyond 2^53 (`2^60 + 1 = 1152921504606846977`) exact cancellation
def bigPrimeCoeff : Int := 1152921504606846977
def v2aInputs : List SparseRow := [
  { terms := [("x", bigPrimeCoeff), ("y", -bigPrimeCoeff)], constant := 1, strict := false, domain := .integer },
  { terms := [("x", -bigPrimeCoeff), ("y", bigPrimeCoeff)], constant := 0, strict := false, domain := .integer }
]
def v2aMultipliers : List FarkasMultiplier := [
  { rowIndex := 0, weight := 1 },
  { rowIndex := 1, weight := 1 }
]
theorem vector_v2a_bigint_cancel_valid : checkFarkas v2aInputs v2aMultipliers = true := by decide

-- V2b: Near-miss beyond 2^53 (`2^53 + 1` vs `-2^53`) that float64 silently rounds to 0
def v2bInputs : List SparseRow := [
  { terms := [("x", 9007199254740993)], constant := 1, strict := false, domain := .integer },
  { terms := [("x", -9007199254740992)], constant := 0, strict := false, domain := .integer }
]
theorem vector_v2b_bigint_nearmiss_rejected : checkFarkas v2bInputs v2aMultipliers = false := by decide

-- V3: Forged negative multiplier rejected
def v3Inputs : List SparseRow := [
  { terms := [("x", 1)], constant := 0, strict := false, domain := .integer },
  { terms := [("x", 1)], constant := -1, strict := false, domain := .integer }
]
def v3ForgedMultipliers : List FarkasMultiplier := [
  { rowIndex := 0, weight := 1 },
  { rowIndex := 1, weight := -1 }
]
theorem vector_v3_negative_multiplier_rejected :
    checkFarkas v3Inputs v3ForgedMultipliers = false := by decide

-- V4: Out-of-bounds row index rejected
theorem vector_v4_oob_index_rejected :
    checkFarkas v3Inputs [{ rowIndex := 5, weight := 1 }] = false := by decide

-- V5: Satisfiable non-contradiction (tautology `-5 <= 0`) rejected
def v5Inputs : List SparseRow := [
  { terms := [("x", 1)], constant := 0, strict := false, domain := .integer },
  { terms := [("x", -1)], constant := -5, strict := false, domain := .integer }
]
theorem vector_v5_satisfiable_rejected : checkFarkas v5Inputs v2aMultipliers = false := by decide

-- V6: Valid Chvatal-Gomory cutting plane (`2x == 3` over integers)
def v6IntegerInputs : List SparseRow := [
  { terms := [("x", 2)], constant := -3, strict := false, domain := .integer },
  { terms := [("x", -2)], constant := 3, strict := false, domain := .integer }
]
def v6CutStep : CuttingPlaneStep :=
  .combineRows (.gomoryCut (.loadInput 0) 2) (.gomoryCut (.loadInput 1) 2) 1 1
theorem vector_v6_valid_gomory_cut : checkCuttingPlane v6IntegerInputs v6CutStep = true := by decide

-- V7: Mixed/rational domain refusal (`2x == 3` over rationals has solution `x = 3/2`!)
def v7RationalInputs : List SparseRow := [
  { terms := [("x", 2)], constant := -3, strict := false, domain := .rational },
  { terms := [("x", -2)], constant := 3, strict := false, domain := .rational }
]
theorem vector_v7_rational_cut_rejected :
    checkCuttingPlane v7RationalInputs v6CutStep = false := by decide

-- V8: Non-dividing divisor rejected (`3` does not divide `2`)
theorem vector_v8_nondividing_cut_rejected :
    checkCuttingPlane v6IntegerInputs (.gomoryCut (.loadInput 0) 3) = false := by decide

-- V9: Valid Omega integer case split (`2x + 2y == 3` over integers)
def v9IntegerInputs : List SparseRow := [
  { terms := [("x", 2), ("y", 2)], constant := -3, strict := false, domain := .integer },
  { terms := [("x", -2), ("y", -2)], constant := 3, strict := false, domain := .integer }
]
def v9SplitStep : CuttingPlaneStep :=
  .integerSplit [("x", 1), ("y", 1)] 1
    (.combineRows (.loadInput 1) (.loadInput 2) 1 2)
    (.combineRows (.loadInput 0) (.loadInput 2) 1 2)
theorem vector_v9_valid_integer_split : checkCuttingPlane v9IntegerInputs v9SplitStep = true := by decide

-- V10: Integer case split refused on rational domain
def v10RationalInputs : List SparseRow := [
  { terms := [("x", 2), ("y", 2)], constant := -3, strict := false, domain := .rational },
  { terms := [("x", -2), ("y", -2)], constant := 3, strict := false, domain := .rational }
]
theorem vector_v10_rational_split_rejected :
    checkCuttingPlane v10RationalInputs v9SplitStep = false := by decide

-- V11a: Valid end-to-end integer replay artifact (`x >= 0, y >= x |- y >= 0`)
def v11aArtifact : ReplayArtifact := {
  interfaceDigest := "sha256:iface-ok"
  hypotheses := [
    { terms := [("x", -1)], constant := 0, strict := false, domain := .integer },
    { terms := [("x", 1), ("y", -1)], constant := 0, strict := false, domain := .integer }
  ]
  goal := { terms := [("y", -1)], constant := 0, strict := false, domain := .integer }
  certificateSteps := [
    .farkasCombine [{ rowIndex := 0, weight := 1 }, { rowIndex := 1, weight := 1 }, { rowIndex := 2, weight := 1 }]
  ]
}
theorem vector_v11a_valid_integer_artifact :
    checkReplayArtifact v11aArtifact "sha256:iface-ok" = true := by decide

-- V11b: Valid end-to-end rational replay artifact (`x >= 0, y >= x |- y >= 0` over Q)
def v11bArtifact : ReplayArtifact := {
  interfaceDigest := "sha256:iface-rat-ok"
  hypotheses := [
    { terms := [("x", -1)], constant := 0, strict := false, domain := .rational },
    { terms := [("x", 1), ("y", -1)], constant := 0, strict := false, domain := .rational }
  ]
  goal := { terms := [("y", -1)], constant := 0, strict := false, domain := .rational }
  certificateSteps := [
    .farkasCombine [{ rowIndex := 0, weight := 1 }, { rowIndex := 1, weight := 1 }, { rowIndex := 2, weight := 1 }]
  ]
}
theorem vector_v11b_valid_rational_artifact :
    checkReplayArtifact v11bArtifact "sha256:iface-rat-ok" = true := by decide

-- V12a: Stale interface digest rejected
theorem vector_v12a_stale_digest_rejected :
    checkReplayArtifact v11aArtifact "sha256:iface-stale" = false := by decide

-- V12b: Mixed-domain forgery refused (`2x == 3` rational hypotheses, integer goal `x <= 1`)
def v12bMixedForgeryArtifact : ReplayArtifact := {
  interfaceDigest := "sha256:iface-mixed"
  hypotheses := v7RationalInputs
  goal := { terms := [("x", 1)], constant := -1, strict := false, domain := .integer }
  certificateSteps := [
    .gomoryCut 0 2,
    .farkasCombine [{ rowIndex := 2, weight := 1 }, { rowIndex := 3, weight := 1 }]
  ]
}
theorem vector_v12b_mixed_domain_forgery_rejected :
    checkReplayArtifact v12bMixedForgeryArtifact "sha256:iface-mixed" = false := by decide

end ConformanceVectors

-- Verify core-axioms-only (zero `sorryAx`, zero custom axioms)
#print axioms sound_farkas_cert
#print axioms sound_cutting_plane_cert
#print axioms sound_proof_replay_artifact

end TermCertTCB
