// Phase 3: Kernel & Elaborator Fixes Regression Suite
// Verifies every compiler fix landed during the Mathlib4 Tier-1 port:
//   1. `base true` axioms are pure (`purity.tree`) and grounded (`claim.tree`)
//   2. Parameterized/indexed inductive `sift` peels `case app` spine (`elaborating-commands.tree`)
//   3. `Prop`-polymorphic `head p, like hold` generics + nested trim prop/type apps + `skip-prefix` (`elaborating-data.tree`)
//   4. Dependent Prop elimination on plain enums (`matchDepProp__` in `elaborating-data.tree` / `elaborating-terms.tree`)
//   5. Convoy-free dependent `sift` preserves `case pi` function-typed hypotheses (`elaborating-rewrite.tree`)
//   6. Full-context `contextual-meta-of` solves implicit metas mentioning local parameters & pattern binders (`elaborating-terms.tree`)
//   7. `value-scope` type-family applications (`like r(x, y)`) and generic callables in dependent type indices (`elaborating-data.tree`)
//   8. End-to-end Diaconescu's theorem (`excluded-middle` derived purely from `{prop-ext, choice}`, 0 non-standard axioms)
// Run: pnpm exec tsx test/check/phase3-kernel-fixes.ts

import { compile } from '@term/make/code/compile/compile'
import { axiomLedgerOf, axiomsOf, nonStandardAxioms } from '@term/make/code/check/axiom-ledger'

let pass = 0
let fail = 0

function ok(name: string, cond: boolean, detail = ''): void {
  if (cond) {
    pass++
    console.log(`ok    ${name}`)
  } else {
    fail++
    console.log(`FAIL  ${name}  ${detail}`)
  }
}

function sameList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i])
}

// ---- Test 1: Full Diaconescu's theorem + Prop-polymorphic metas + matchDepProp__ + pi convoy + base true purity ----

const diaconescuSource = `
form flag
  case yes
  case no

form truth
  mark hold
  case trivial

form falsity
  mark hold

form conj
  head p, like hold
  head q, like hold
  mark hold
  case both
    link left, like p
    link right, like q

form disj
  head p, like hold
  head q, like hold
  mark hold
  case left
    link value, like p
  case right
    link value, like q

form neg
  head p, like hold
  mark hold
  case absurd-of
    link absurd
      like task
        take h, like p
        like falsity

form iff-hold
  head p, like hold
  head q, like hold
  mark hold
  case intro
    link mp
      like task
        take h, like p
        like q
    link mpr
      like task
        take h, like q
        like p

form equal-hold
  head a
  head x, like a
  head y, like a
  mark hold
  case refl
    link c, like a
    head
      read c
    head
      read c

form nonempty
  head a
  mark hold
  case intro
    link witness, like a

rule prop-ext
  head p, like hold
  head q, like hold
  take h, like iff-hold(p, q)
  like equal-hold
    like hold
    head
      read p
    head
      read q
  base true

rule choice
  head a
  take h, like nonempty(a)
  like a
  base true

task truth-intro
  like truth
  back make trivial

task falsity-elim-hold
  head p, like hold
  take h, like falsity
  like p
  sift h

task conj-left
  head p, like hold
  head q, like hold
  take h, like conj(p, q)
  like p
  sift h
    case both
      link left
      back left

task disj-left
  head p, like hold
  head q, like hold
  take hp, like p
  like disj(p, q)
  back
    make left
      bind value, hp

task disj-right
  head p, like hold
  head q, like hold
  take hq, like q
  like disj(p, q)
  back
    make right
      bind value, hq

task nonempty-of
  head a
  take x, like a
  like nonempty(a)
  back
    make intro
      bind witness, x

task flag-yes
  like flag
  back make yes

task flag-no
  like flag
  back make no

# Dependent Prop elimination on plain enum (matchDepProp__flag)
task flag-eq-prop
  take a, like flag
  take b, like flag
  like hold
  sift a
    case yes
      sift b
        case yes
          back truth
        case no
          back falsity
    case no
      sift b
        case yes
          back falsity
        case no
          back truth

rule flag-eq-prop-refl
  take c, like flag
  like flag-eq-prop(c, c)
  back sift c
    case yes
      back truth-intro()
    case no
      back truth-intro()

rule flag-eq-to-prop
  take a, like flag
  take b, like flag
  take h, like equal-hold(flag, a, b)
  like flag-eq-prop(a, b)
  back sift h
    case refl
      link c
      back flag-eq-prop-refl(c)

rule yes-ne-no
  take h, like equal-hold(flag, flag-yes(), flag-no())
  like falsity
  back flag-eq-to-prop(flag-yes(), flag-no(), h)

# Nested trim prop application + Prop-polymorphic implicit metas
rule conj-assoc-left
  head p, like hold
  head q, like hold
  head r, like hold
  take h, like conj(conj(p, q), r)
  like p
  back conj-left(conj-left(h))

# Full-context contextual-meta-of: solves implicit metas mentioning local s, t, x
rule set-inter-left
  head a
  take s
    like task
      take x, like a
      like hold
  take t
    like task
      take x, like a
      like hold
  take x, like a
  take h, like conj(s(x), t(x))
  like s(x)
  back conj-left(h)

# Diaconescu theorem ({prop-ext, choice} -> excluded-middle)
form flag-pred
  head py, like hold
  head pn, like hold
  head b, like flag
  mark hold
  case on-yes
    link hy, like py
    head
      make yes
  case on-no
    link hn, like pn
    head
      make no

form flag-sub
  head py, like hold
  head pn, like hold
  link val, like flag
  link holds, like flag-pred(py, pn, val)

task diac-u-nonempty
  head p, like hold
  like nonempty(flag-sub(truth, p))
  save w
    make flag-sub
      bind val, flag-yes()
      bind holds
        make flag-pred/on-yes
          bind hy, truth-intro()
  back nonempty-of(w)

task diac-v-nonempty
  head p, like hold
  like nonempty(flag-sub(p, truth))
  save w
    make flag-sub
      bind val, flag-no()
      bind holds
        make flag-pred/on-no
          bind hn, truth-intro()
  back nonempty-of(w)

rule truth-eq-of-holds
  head p, like hold
  take hp, like p
  like equal-hold
    like hold
    head
      read truth
    head
      read p
  back
    call prop-ext
      make iff-hold/intro
        bind mp
          task
            take ht, like truth
            like p
            back hp
        bind mpr
          task
            take hp2, like p
            like truth
            back truth-intro()

task u-target
  take p, like hold
  take b, like flag
  like hold
  sift b
    case yes
      back truth
    case no
      back p

rule extract-u
  head p, like hold
  take b, like flag
  take h, like flag-pred(truth, p, b)
  like u-target(p, b)
  back sift h
    case on-yes
      link hy
      back hy
    case on-no
      link hn
      back hn

task v-target
  take p, like hold
  take b, like flag
  like hold
  sift b
    case yes
      back p
    case no
      back truth

rule extract-v
  head p, like hold
  take b, like flag
  take h, like flag-pred(p, truth, b)
  like v-target(p, b)
  back sift h
    case on-yes
      link hy
      back hy
    case on-no
      link hn
      back hn

# Tests free-var-indices / substitute-vars over case pi (h-yes-v : p -> equal-hold(flag, flag-yes(), bv))
rule diac-branch-v
  head p, like hold
  take bv, like flag
  take hv, like flag-pred(p, truth, bv)
  take h-yes-v
    like task
      take hp, like p
      like equal-hold(flag, flag-yes(), bv)
  like disj(p, neg(p))
  back sift bv
    case yes
      back disj-left(extract-v(flag-yes(), hv))
    case no
      back
        call disj-right
          make neg/absurd-of
            bind absurd
              task
                take hp, like p
                like falsity
                back yes-ne-no(h-yes-v(hp))

rule diac-branch
  head p, like hold
  take bu, like flag
  take hu, like flag-pred(truth, p, bu)
  take bv, like flag
  take hv, like flag-pred(p, truth, bv)
  take h-same
    like task
      take hp, like p
      like equal-hold(flag, bu, bv)
  like disj(p, neg(p))
  back sift bu
    case no
      back disj-left(extract-u(flag-no(), hu))
    case yes
      back diac-branch-v(bv, hv, h-same)

task flag-sub-val
  head py, like hold
  head pn, like hold
  take s, like flag-sub(py, pn)
  like flag
  back s/val

task diac-pick
  head py, like hold
  head pn, like hold
  take h, like nonempty(flag-sub(py, pn))
  like flag
  back flag-sub-val(choice(h))

# Tests generic callable in type index + full-context meta solving against pattern binder w
rule diac-pick-same
  head a, like hold
  head b, like hold
  take eq
    like equal-hold
      like hold
      head
        read a
      head
        read b
  take ha, like nonempty(flag-sub(a, b))
  take hb, like nonempty(flag-sub(b, a))
  like equal-hold
    like flag
    head
      call diac-pick
        read a
        read b
        read ha
    head
      call diac-pick
        read b
        read a
        read hb
  back sift eq
    case refl
      link w
      back
        make equal-hold/refl
          bind c, diac-pick(ha)

rule diac-branch-on-sub
  head p, like hold
  take su, like flag-sub(truth, p)
  take sv, like flag-sub(p, truth)
  take h-same
    like task
      take hp, like p
      like equal-hold(flag, su/val, sv/val)
  like disj(p, neg(p))
  back diac-branch(su/val, su/holds, sv/val, sv/holds, h-same)

task diac-run
  head p, like hold
  like disj(p, neg(p))
  save hu, diac-u-nonempty()
  save hv, diac-v-nonempty()
  save h-same
    task
      take hp, like p
      like equal-hold
        like flag
        head
          call diac-pick
            read truth
            read p
            read hu
        head
          call diac-pick
            read p
            read truth
            read hv
      back diac-pick-same(truth-eq-of-holds(hp), hu, hv)
  back diac-branch-on-sub(choice(hu), choice(hv), h-same)

rule excluded-middle
  head p, like hold
  like disj(p, neg(p))
  back diac-run()
`

const res1 = compile({ file: 'phase3-diaconescu.tree', text: diaconescuSource, lean: true })
ok(
  'Phase 3 Diaconescu + matchDepProp__ + pi convoy + full-context metas + nested prop apps compile cleanly',
  res1.ok,
  (res1.diagnostics ?? []).map(d => `${d.name}: ${d.message}`).join(' | '),
)

if (res1.ok && res1.program) {
  const ledger = axiomLedgerOf(res1.program)
  ok(
    'excluded-middle transitively depends ONLY on [choice, prop-ext]',
    sameList(axiomsOf(ledger, 'excluded-middle'), ['choice', 'prop-ext']),
    axiomsOf(ledger, 'excluded-middle').join(','),
  )
  ok(
    'constructive lemmas (conj-assoc-left, set-inter-left, flag-eq-prop-refl) depend on 0 axioms',
    sameList(axiomsOf(ledger, 'conj-assoc-left'), []) &&
      sameList(axiomsOf(ledger, 'set-inter-left'), []) &&
      sameList(axiomsOf(ledger, 'flag-eq-prop-refl'), []),
  )
  ok(
    'nonStandardAxioms is empty []',
    sameList(nonStandardAxioms(ledger), []),
    nonStandardAxioms(ledger).join(','),
  )
}

// ---- Test 2: Longhand `value-scope` type-family application (`like r(x, y)` in `quotient-sound`) ----

const quotientLonghandSource = `
form equal-hold
  head a
  head x, like a
  head y, like a
  mark hold
  case refl
    link c, like a
    head
      read c
    head
      read c

rule quotient-sound
  head a
  head q
  take r
    like task
      take x, like a
      take y, like a
      like hold
  take mk
    like task
      take x, like a
      like q
  take x, like a
  take y, like a
  take h, like r(x, y)
  like equal-hold(q, mk(x), mk(y))
  base true

task use-quotient-sound
  head a
  head q
  take rel
    like task
      take x, like a
      take y, like a
      like hold
  take mk
    like task
      take x, like a
      like q
  take x, like a
  take y, like a
  take h, like rel(x, y)
  like equal-hold(q, mk(x), mk(y))
  send back
    call quotient-sound
      read rel
      read mk
      read x
      read y
      read h
`

const res2 = compile({ file: 'phase3-quotient.tree', text: quotientLonghandSource })
ok(
  'Longhand `value-scope` type-family `like r(x, y)` in `quotient-sound` compiles and typechecks cleanly',
  res2.ok,
  (res2.diagnostics ?? []).map(d => `${d.name}: ${d.message}`).join(' | '),
)

if (res2.ok && res2.program) {
  const ledger2 = axiomLedgerOf(res2.program)
  ok(
    'use-quotient-sound transitively attributes [quotient-sound]',
    sameList(axiomsOf(ledger2, 'use-quotient-sound'), ['quotient-sound']),
    axiomsOf(ledger2, 'use-quotient-sound').join(','),
  )
}

console.log(`\nphase3-kernel-fixes: ${pass} pass, ${fail} fail`)
if (fail > 0) {
  process.exitCode = 1
}
