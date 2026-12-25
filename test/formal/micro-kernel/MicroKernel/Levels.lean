/-!
# Universe Level Algebra and Bellman-Ford Acyclicity Soundness

Scope:
- Formalizes the micro-kernel universe level syntax (`zero`, `succ`, `max`, `imax`,
  `param`), valuation semantics `evalLevel`, closed evaluation `evalClosedLevel`,
  and algebraic identities.
- Formalizes the difference-constraint Bellman-Ford acyclicity checker pinned at
  `__zero__ = 0` (mirroring `check-universe-acyclicity` in the Fate kernel) and
  proves `bellman_ford_sound`: acceptance implies the existence of a concrete
  `Nat` valuation pinned at `__zero__ = 0` satisfying every constraint.
- Proves soundness of positive-cycle and below-zero rejection (`positive_cycle_unsat`,
  `below_zero_unsat`) and upper-bound preservation (`bellman_ford_upper_bound`).

Does not prove:
- Completeness of Bellman-Ford for arbitrary non-offset `max`/`imax` inequalities
  (which the Fate kernel rejects fail-closed before invoking Bellman-Ford).
- Existence of Grothendieck universes in ZFC beyond Lean's ambient metatheory.
-/

namespace MicroKernel

/-- Universe level expressions for the micro-kernel. -/
inductive Level where
  | zero
  | succ (inner : Level)
  | max (left right : Level)
  | imax (left right : Level)
  | param (name : String)
  deriving DecidableEq, Repr, BEq

/-- Construct a concrete numeral universe level `n`. -/
def Level.ofNat : Nat → Level
  | 0 => .zero
  | n + 1 => .succ (Level.ofNat n)

/-- Evaluate a universe level under a variable valuation `val : String → Nat`. -/
def evalLevel (val : String → Nat) : Level → Nat
  | .zero => 0
  | .succ inner => evalLevel val inner + 1
  | .max left right => Nat.max (evalLevel val left) (evalLevel val right)
  | .imax left right =>
      let rv := evalLevel val right
      if rv == 0 then 0 else Nat.max (evalLevel val left) rv
  | .param name => val name

/-- Evaluate a closed universe level (all parameters mapped to `0`). -/
def evalClosedLevel (l : Level) : Nat :=
  evalLevel (fun _ => 0) l

/-- Semantic equivalence of universe levels under all `Nat` valuations. -/
def LevelEq (l₁ l₂ : Level) : Prop :=
  ∀ val, evalLevel val l₁ = evalLevel val l₂

/-- Closed semantic equivalence of universe levels. -/
def ClosedLevelEq (l₁ l₂ : Level) : Prop :=
  evalClosedLevel l₁ = evalClosedLevel l₂

theorem evalLevel_ofNat (val : String → Nat) (n : Nat) :
    evalLevel val (Level.ofNat n) = n := by
  induction n with
  | zero => rfl
  | succ k ih =>
      simp only [Level.ofNat, evalLevel, ih]

theorem evalClosedLevel_ofNat (n : Nat) :
    evalClosedLevel (Level.ofNat n) = n :=
  evalLevel_ofNat (fun _ => 0) n

theorem evalLevel_imax_zero (val : String → Nat) (l r : Level)
    (hr : evalLevel val r = 0) :
    evalLevel val (.imax l r) = 0 := by
  simp only [evalLevel, hr, beq_self_eq_true, ↓reduceIte]

theorem evalLevel_imax_pos (val : String → Nat) (l r : Level)
    (hr : 0 < evalLevel val r) :
    evalLevel val (.imax l r) = Nat.max (evalLevel val l) (evalLevel val r) := by
  have hne : (evalLevel val r == 0) = false := by
    cases h : evalLevel val r with
    | zero => omega
    | succ _ => rfl
  simp only [evalLevel, hne, Bool.false_eq_true, ↓reduceIte]

theorem evalLevel_max_comm (val : String → Nat) (l r : Level) :
    evalLevel val (.max l r) = evalLevel val (.max r l) := by
  simp only [evalLevel]
  exact Nat.max_comm _ _

theorem evalLevel_max_assoc (val : String → Nat) (a b c : Level) :
    evalLevel val (.max (.max a b) c) = evalLevel val (.max a (.max b c)) := by
  simp only [evalLevel]
  exact Nat.max_assoc _ _ _

theorem evalLevel_max_idem (val : String → Nat) (a : Level) :
    evalLevel val (.max a a) = evalLevel val a := by
  simp only [evalLevel]
  exact Nat.max_self _

theorem levelEq_refl (l : Level) : LevelEq l l :=
  fun _ => rfl

theorem levelEq_symm {l₁ l₂ : Level} (h : LevelEq l₁ l₂) : LevelEq l₂ l₁ :=
  fun val => (h val).symm

theorem levelEq_trans {l₁ l₂ l₃ : Level} (h₁ : LevelEq l₁ l₂) (h₂ : LevelEq l₂ l₃) :
    LevelEq l₁ l₃ :=
  fun val => (h₁ val).trans (h₂ val)

theorem levelEq_implies_closed {l₁ l₂ : Level} (h : LevelEq l₁ l₂) :
    ClosedLevelEq l₁ l₂ :=
  h (fun _ => 0)

/-! ## Bellman-Ford Universe Constraint Acyclicity -/

/-- The pinned zero sentinel node in the universe constraint graph. -/
def zeroNode : String := "__zero__"

/-- A difference constraint `fromLevel + weight <= toLevel`. -/
structure LevelConstraint where
  fromLevel : String
  toLevel : String
  weight : Int
  deriving DecidableEq, Repr, BEq

/-- Semantics of a difference constraint under a `Nat` universe valuation. -/
def LevelConstraint.satisfiedBy (val : String → Nat) (c : LevelConstraint) : Prop :=
  (val c.fromLevel : Int) + c.weight ≤ (val c.toLevel : Int)

private def updateDist (d : String → Int) (key : String) (value : Int) : String → Int :=
  fun x => if x == key then value else d x

private def relaxEdge (d : String → Int) (e : LevelConstraint) : String → Int :=
  let candidate := d e.fromLevel + e.weight
  if candidate > d e.toLevel then updateDist d e.toLevel candidate else d

private def relaxPass (edges : List LevelConstraint) (d : String → Int) : String → Int :=
  edges.foldl relaxEdge d

private def relaxPasses : Nat → List LevelConstraint → (String → Int) → (String → Int)
  | 0, _, d => d
  | n + 1, edges, d => relaxPasses n edges (relaxPass edges d)

private def addUnique (acc : List String) (s : String) : List String :=
  if acc.contains s then acc else acc ++ [s]

/-- Collect all distinct vertex names, always seeded with `__zero__`. -/
def collectNodes (edges : List LevelConstraint) : List String :=
  edges.foldl (fun acc e => addUnique (addUnique acc e.fromLevel) e.toLevel) [zeroNode]

/-- Non-negativity edges `0 <= u` from `__zero__` to every other vertex. -/
def nonNegEdges (nodes : List String) : List LevelConstraint :=
  nodes.filterMap fun node =>
    if node == zeroNode then none
    else some { fromLevel := zeroNode, toLevel := node, weight := 0 }

/-- Final distance assignment produced by Bellman-Ford after `|V|` relaxation passes. -/
def bellmanFordDist (edges : List LevelConstraint) : String → Int :=
  let nodes := collectNodes edges
  let allEdges := edges ++ nonNegEdges nodes
  relaxPasses nodes.length allEdges (fun _ => 0)

/-- Check that every edge in `edges` is satisfied by distance assignment `d`. -/
def edgesSatisfied (edges : List LevelConstraint) (d : String → Int) : Bool :=
  edges.all fun e => decide (d e.fromLevel + e.weight ≤ d e.toLevel)

/--
Executable Bellman-Ford acyclicity check mirroring `check-universe-acyclicity`:
runs `|V|` passes from `d = 0` over `edges` augmented with `0 <= u` edges, then
verifies `d "__zero__" <= 0` and that no constraint can relax further.
-/
def bellmanFordAcyclic (edges : List LevelConstraint) : Bool :=
  let d := bellmanFordDist edges
  decide (d zeroNode ≤ 0) && edgesSatisfied edges d

private theorem relaxEdge_ge (d : String → Int) (e : LevelConstraint) (x : String) :
    d x ≤ relaxEdge d e x := by
  unfold relaxEdge updateDist
  split
  · rename_i hgt
    by_cases hx : (x == e.toLevel) = true
    · simp only [hx, ↓reduceIte]
      have hxeq : x = e.toLevel := beq_iff_eq.mp hx
      subst hxeq
      omega
    · simp only [hx, Bool.false_eq_true, ↓reduceIte]
      exact Int.le_refl _
  · exact Int.le_refl _

private theorem relaxPass_ge (edges : List LevelConstraint) (d : String → Int) (x : String) :
    d x ≤ relaxPass edges d x := by
  unfold relaxPass
  induction edges generalizing d with
  | nil => exact Int.le_refl _
  | cons e es ih =>
      exact Int.le_trans (relaxEdge_ge d e x) (ih (relaxEdge d e))

private theorem relaxPasses_ge (n : Nat) (edges : List LevelConstraint)
    (d : String → Int) (x : String) :
    d x ≤ relaxPasses n edges d x := by
  induction n generalizing d with
  | zero => exact Int.le_refl _
  | succ k ih =>
      exact Int.le_trans (relaxPass_ge edges d x) (ih (relaxPass edges d))

private theorem bellmanFordDist_nonneg (edges : List LevelConstraint) (x : String) :
    0 ≤ bellmanFordDist edges x := by
  unfold bellmanFordDist
  exact relaxPasses_ge _ _ (fun _ => 0) x

private theorem edgesSatisfied_iff (edges : List LevelConstraint) (d : String → Int) :
    edgesSatisfied edges d = true ↔
      ∀ e ∈ edges, d e.fromLevel + e.weight ≤ d e.toLevel := by
  unfold edgesSatisfied
  rw [List.all_eq_true]
  constructor
  · intro h e he
    exact of_decide_eq_true (h e he)
  · intro h e he
    exact decide_eq_true (h e he)

/--
**Bellman-Ford Acyclicity Soundness**:
If the executable Bellman-Ford checker accepts a universe constraint graph pinned
at `__zero__ = 0`, then there exists a concrete `Nat` universe valuation `val`
with `val "__zero__" = 0` satisfying every constraint `from + weight <= to`.
-/
theorem bellman_ford_sound (edges : List LevelConstraint)
    (h : bellmanFordAcyclic edges = true) :
    ∃ val : String → Nat, val zeroNode = 0 ∧ ∀ e ∈ edges, e.satisfiedBy val := by
  unfold bellmanFordAcyclic at h
  rw [Bool.and_eq_true] at h
  rcases h with ⟨hzero_dec, hsat_dec⟩
  have hzero_le : bellmanFordDist edges zeroNode ≤ 0 := of_decide_eq_true hzero_dec
  have hzero_ge : 0 ≤ bellmanFordDist edges zeroNode := bellmanFordDist_nonneg edges zeroNode
  have hsat := (edgesSatisfied_iff edges (bellmanFordDist edges)).mp hsat_dec
  refine ⟨fun x => (bellmanFordDist edges x).toNat, ?_, ?_⟩
  · have hzero_eq : bellmanFordDist edges zeroNode = 0 := by omega
    dsimp only
    rw [hzero_eq]
    rfl
  · intro e he
    unfold LevelConstraint.satisfiedBy
    have hfrom := bellmanFordDist_nonneg edges e.fromLevel
    have hto := bellmanFordDist_nonneg edges e.toLevel
    have hedge := hsat e he
    have hfrom_cast : ((bellmanFordDist edges e.fromLevel).toNat : Int) =
        bellmanFordDist edges e.fromLevel := Int.toNat_of_nonneg hfrom
    have hto_cast : ((bellmanFordDist edges e.toLevel).toNat : Int) =
        bellmanFordDist edges e.toLevel := Int.toNat_of_nonneg hto
    rw [hfrom_cast, hto_cast]
    exact hedge

private theorem relaxEdge_upper_bound (val : String → Nat) (d : String → Int)
    (e : LevelConstraint) (hbound : ∀ x, d x ≤ (val x : Int))
    (hsat : e.satisfiedBy val) :
    ∀ x, relaxEdge d e x ≤ (val x : Int) := by
  intro x
  unfold relaxEdge updateDist
  split
  · by_cases hx : (x == e.toLevel) = true
    · simp only [hx, ↓reduceIte]
      have hxeq : x = e.toLevel := beq_iff_eq.mp hx
      subst hxeq
      have hf := hbound e.fromLevel
      unfold LevelConstraint.satisfiedBy at hsat
      omega
    · simp only [hx, Bool.false_eq_true, ↓reduceIte]
      exact hbound x
  · exact hbound x

private theorem relaxPass_upper_bound (val : String → Nat)
    (edges : List LevelConstraint) (d : String → Int)
    (hbound : ∀ x, d x ≤ (val x : Int))
    (hsat : ∀ e ∈ edges, e.satisfiedBy val) :
    ∀ x, relaxPass edges d x ≤ (val x : Int) := by
  unfold relaxPass
  induction edges generalizing d with
  | nil => exact hbound
  | cons e es ih =>
      apply ih (relaxEdge d e)
      · exact relaxEdge_upper_bound val d e hbound (hsat e (List.Mem.head es))
      · intro e' he'
        exact hsat e' (List.Mem.tail e he')

private theorem relaxPasses_upper_bound (val : String → Nat) (n : Nat)
    (edges : List LevelConstraint) (d : String → Int)
    (hbound : ∀ x, d x ≤ (val x : Int))
    (hsat : ∀ e ∈ edges, e.satisfiedBy val) :
    ∀ x, relaxPasses n edges d x ≤ (val x : Int) := by
  induction n generalizing d with
  | zero => exact hbound
  | succ k ih =>
      exact ih (relaxPass edges d) (relaxPass_upper_bound val edges d hbound hsat)

private theorem nonNegEdges_satisfied (val : String → Nat) (hzero : val zeroNode = 0)
    (nodes : List String) :
    ∀ e ∈ nonNegEdges nodes, e.satisfiedBy val := by
  intro e he
  unfold nonNegEdges at he
  rw [List.mem_filterMap] at he
  rcases he with ⟨node, _, hmap⟩
  by_cases hzn : (node == zeroNode) = true
  · simp only [hzn, ↓reduceIte] at hmap
    cases hmap
  · simp only [hzn, Bool.false_eq_true, ↓reduceIte] at hmap
    cases hmap
    unfold LevelConstraint.satisfiedBy
    dsimp only
    rw [hzero]
    omega

/--
If a valid `Nat` valuation exists pinned at `__zero__ = 0`, Bellman-Ford's
distance vector stays bounded above by that valuation at every vertex, so
`bellmanFordDist edges "__zero__" = 0`.
-/
theorem bellman_ford_upper_bound (edges : List LevelConstraint) (val : String → Nat)
    (hzero : val zeroNode = 0) (hsat : ∀ e ∈ edges, e.satisfiedBy val) :
    (∀ x, bellmanFordDist edges x ≤ (val x : Int)) ∧
      bellmanFordDist edges zeroNode = 0 := by
  have hall : ∀ e ∈ edges ++ nonNegEdges (collectNodes edges), e.satisfiedBy val := by
    intro e he
    rw [List.mem_append] at he
    cases he with
    | inl h1 => exact hsat e h1
    | inr h2 => exact nonNegEdges_satisfied val hzero (collectNodes edges) e h2
  have hbound : ∀ x, bellmanFordDist edges x ≤ (val x : Int) := by
    unfold bellmanFordDist
    apply relaxPasses_upper_bound val _ _ (fun _ => 0)
    · intro x; omega
    · exact hall
  refine ⟨hbound, ?_⟩
  have hge := bellmanFordDist_nonneg edges zeroNode
  have hle := hbound zeroNode
  rw [hzero] at hle
  omega

/-- Directed weighted paths in a universe constraint graph. -/
inductive ConstraintPath (edges : List LevelConstraint) : String → String → Int → Prop where
  | nil (u : String) : ConstraintPath edges u u 0
  | cons {u v w : String} {c : LevelConstraint} {w₁ : Int}
      (hmem : c ∈ edges) (hfrom : c.fromLevel = u) (hto : c.toLevel = v)
      (hrest : ConstraintPath edges v w w₁) :
      ConstraintPath edges u w (c.weight + w₁)

private theorem constraintPath_le {edges : List LevelConstraint} {val : String → Nat}
    {u v : String} {w : Int}
    (hpath : ConstraintPath edges u v w)
    (hsat : ∀ e ∈ edges, e.satisfiedBy val) :
    (val u : Int) + w ≤ (val v : Int) := by
  induction hpath with
  | nil _ => omega
  | cons hmem hfrom hto _ ih =>
      have hc := hsat _ hmem
      unfold LevelConstraint.satisfiedBy at hc
      rw [hfrom, hto] at hc
      omega

/-- A positive-weight cycle precludes any `Nat` valuation satisfying the graph. -/
theorem positive_cycle_unsat {edges : List LevelConstraint} {u : String} {w : Int}
    (hcycle : ConstraintPath edges u u w) (hpos : w > 0) :
    ¬ ∃ val : String → Nat, ∀ e ∈ edges, e.satisfiedBy val := by
  rintro ⟨val, hsat⟩
  have hle := constraintPath_le hcycle hsat
  omega

/-- A positive-weight path into `__zero__` precludes any pinned `Nat` valuation. -/
theorem below_zero_unsat {edges : List LevelConstraint} {u : String} {w : Int}
    (hpath : ConstraintPath edges u zeroNode w) (hpos : w > 0) :
    ¬ ∃ val : String → Nat, val zeroNode = 0 ∧ ∀ e ∈ edges, e.satisfiedBy val := by
  rintro ⟨val, hzero, hsat⟩
  have hle := constraintPath_le hpath hsat
  rw [hzero] at hle
  omega

end MicroKernel
