// Phase 2B: Unified kernel proof terms on `rule` (`back`), multi-step tactic blocks,
// local `have h, <claim> / <steps>`, `cite lemma(args...)` / `turn cite` / `in <hyp>` modulo conversion,
// equational & order `link` (`base`/`line`) calc chains, wired `case <ctor>` branches under `fold`/`sift`,
// `find <witness>` discharging `exists`, `mark simp`/`ext`/`mono` indexing, and Lean 4 export of kernel
// `id`/`refl`/`j`/`sigma`/`pair`/`fst`/`snd`.
// Run: npx tsx test/check/proofs-phase2b.ts

import { compile } from '@term/make/code/compile/compile'
import * as leanExporting from '@term/make/code/check/lean-exporting'
import { exportLean } from '@term/make/code/check/lean-export'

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

function checkCompiles(source: string): { ok: boolean; diagnostics: string[] } {
  const res = compile({ file: 'p2b.tree', text: source })
  const diagnostics = (res.diagnostics ?? []).map(
    (d: { name?: string; message?: string }) => `${d.name ?? ''}: ${d.message ?? ''}`,
  )
  return { ok: res.ok, diagnostics }
}

// ---- 1. Unified direct `back <term>` on claim-style `rule` and `show`-style `rule` ----
const directRuleBack = checkCompiles(`form equal
  mark hold
  head a
  head x, like a
  head y, like a
  case refl
    link c, like a
    head
      read c
    head
      read c

form nat
  case zero
  case succ
    link prev, like nat

rule refl-inline
  head a
  take x, like a
  like equal a
    head
      read x
    head
      read x
  back
    make equal/refl
      bind c, read x

form is-zero
  mark hold
  head n, like nat
  case iz-zero
    head
      make nat/zero

rule zero-is-zero
  show hold
    call is-zero
      make nat/zero
  back make is-zero/iz-zero
`)
ok('direct `back` term proof checks on claim-style and show-style rules', directRuleBack.ok, directRuleBack.diagnostics.join(' | '))

const badRuleBack = checkCompiles(`form nat
  case zero
  case succ
    link prev, like nat

form is-zero
  mark hold
  head n, like nat
  case iz-zero
    head
      make nat/zero

rule bad-zero
  show hold
    call is-zero
      make nat/succ
        bind prev, make nat/zero
  back make is-zero/iz-zero
`)
ok('direct `back` term proof refuses ill-typed proof term', !badRuleBack.ok)

// ---- 2. Multi-step tactic blocks: `cite`, `turn cite`, `cite lemma(args...)` modulo conversion ----
const multiStep = checkCompiles(`form nat
  case zero
  case succ
    link prev, like nat

task add
  take a, like nat
  take b, like nat
  like nat
  sift a
    case zero
      back b
    case succ
      link prev
      back make succ(add(prev, b))

rule add-zero-r
  seat n, like nat
  show hold
    call is-equal
      call add
        read n
        make zero
      read n
  fold n

rule add-zero-twice
  seat x, like nat
  show hold
    call is-equal
      call add
        call add
          read x
          make zero
        make zero
      read x
  cite add-zero-r(x)
  cite add-zero-r(x)
  calm hold

rule add-zero-turn
  seat x, like nat
  show hold
    call is-equal
      read x
      call add
        read x
        make zero
  turn cite add-zero-r(x)
  calm hold
`)
ok('multi-step `cite(args)` and `turn cite(args)` close equality modulo conversion', multiStep.ok, multiStep.diagnostics.join(' | '))

const badMultiStep = checkCompiles(`form nat
  case zero
  case succ
    link prev, like nat

rule bad-cite
  seat x, like nat
  show hold
    call is-equal
      read x
      make zero
  cite nonexistent-lemma
`)
ok('citing a non-existent lemma is refused', !badMultiStep.ok)

// ---- 3. Local intermediate `have h, <claim> / <steps>` and `cite ... in <hyp>` ----
const localHaveAndIn = checkCompiles(`form nat
  case zero
  case succ
    link prev, like nat

task add
  take a, like nat
  take b, like nat
  like nat
  sift a
    case zero
      back b
    case succ
      link prev
      back make succ(add(prev, b))

rule add-zero-r
  seat n, like nat
  show hold
    call is-equal
      call add
        read n
        make zero
      read n
  fold n

rule use-local-have
  seat x, like nat
  seat y, like nat
  have hx
    call is-equal
      call add
        read x
        make zero
      read y
  show hold
    call is-equal
      read x
      read y
  have hstep
    call is-equal
      call add
        read x
        make zero
      read x
    cite add-zero-r(x)
  cite add-zero-r in hx
  cite hx
`)
ok('local `have h` and `cite ... in <hyp>` verify and compose cleanly', localHaveAndIn.ok, localHaveAndIn.diagnostics.join(' | '))

const badLocalHave = checkCompiles(`form nat
  case zero
  case succ
    link prev, like nat

rule bad-have
  seat x, like nat
  show hold
    call is-equal
      read x
      read x
  have fake
    call is-equal
      read x
      make zero
    calm hold
  calm hold
`)
ok('false local `have` intermediate lemma is refused', !badLocalHave.ok)

// ---- 4. Full equational AND order `link` (`base`/`line`) calc chains ----
const calcChains = checkCompiles(`form nat
  case zero
  case succ
    link prev, like nat

task add
  take a, like nat
  take b, like nat
  like nat
  sift a
    case zero
      back b
    case succ
      link prev
      back make succ(add(prev, b))

rule add-zero-r
  seat n, like nat
  show hold
    call is-equal
      call add
        read n
        make zero
      read n
  fold n

rule eq-calc-chain
  seat x, like nat
  show hold
    call is-equal
      call add
        call add
          read x
          make zero
        make zero
      read x
  link
    base add(add(x, make zero), make zero)
    line add(x, make zero)
      cite add-zero-r
    line x
      cite add-zero-r

rule order-calc-chain
  seat a, like number
  seat b, like number
  seat c, like number
  have h1
    call is-maximum
      read a
      read b
  have h2
    call is-maximum
      read b
      read c
  show hold
    call is-maximum
      read a
      read c
  link
    base a
    line b
    line c
`)
ok('equational and order `link` (`base`/`line`) calc chains verify', calcChains.ok, calcChains.diagnostics.join(' | '))

const badCalcChain = checkCompiles(`rule bad-calc
  seat a, like number
  seat b, like number
  seat c, like number
  have h1
    call is-maximum
      read a
      read b
  show hold
    call is-maximum
      read a
      read c
  link
    base a
    line b
    line c
`)
ok('broken order `link` calc chain is refused', !badCalcChain.ok)

// ---- 5. Wired `case <ctor>` branches under `fold` (with `ih`) and `sift` ----
const wiredCases = checkCompiles(`form bit
  case off
  case on

task flip
  take b, like bit
  like bit
  sift b
    case off
      back make on
    case on
      back make off

rule flip-twice-sift
  seat b, like bit
  show hold
    call is-equal
      call flip
        call flip
          read b
      read b
  sift b
    case off
      calm hold
    case on
      calm hold

form nat
  case zero
  case succ
    link prev, like nat

task add
  take a, like nat
  take b, like nat
  like nat
  sift a
    case zero
      back b
    case succ
      link prev
      back make succ(add(prev, b))

rule add-zero-wired-fold
  seat n, like nat
  show hold
    call is-equal
      call add
        read n
        make zero
      read n
  fold n
    case zero
      calm hold
    case succ
      cite ih
      calm hold
`)
ok('wired `case <ctor>` branches under `sift` and `fold` (with `ih`) verify', wiredCases.ok, wiredCases.diagnostics.join(' | '))

const nonExhaustiveSift = checkCompiles(`form bit
  case off
  case on

rule missing-case
  seat b, like bit
  show hold
    call is-equal
      read b
      read b
  sift b
    case off
      calm hold
`)
ok('non-exhaustive `sift` missing a constructor branch is refused', !nonExhaustiveSift.ok)

// ---- 6. `find <witness>` discharging `exists` ----
const findExists = checkCompiles(`form nat
  case zero
  case succ
    link prev, like nat

form is-zero
  mark hold
  head n, like nat
  case iz-zero
    head
      make nat/zero

form exists-zero
  mark hold
  case witness
    link val, like nat
    link pf
      like is-zero
        head
          read val

rule has-zero
  show hold
    call exists-zero
  find make nat/zero
    back make is-zero/iz-zero
`)
ok('`find <witness>` discharges existential proof goal', findExists.ok, findExists.diagnostics.join(' | '))

const badFindExists = checkCompiles(`form nat
  case zero
  case succ
    link prev, like nat

form is-zero
  mark hold
  head n, like nat
  case iz-zero
    head
      make nat/zero

form exists-zero
  mark hold
  case witness
    link val, like nat
    link pf
      like is-zero
        head
          read val

rule bad-has-zero
  show hold
    call exists-zero
  find
    make nat/succ
      bind prev, make nat/zero
    back make is-zero/iz-zero
`)
ok('`find <witness>` refuses ill-typed witness proof', !badFindExists.ok)

// ---- 7. `mark simp`, `mark ext`, `mark mono` indexing ----
const marksWork = checkCompiles(`form nat
  case zero
  case succ
    link prev, like nat

task nat-add
  take a, like nat
  take b, like nat
  like nat
  sift a
    case zero
      back b
    case succ
      link prev
      back make succ(nat-add(prev, b))

rule add-zero-simp
  mark simp
  seat n, like nat
  show hold
    call is-equal
      call nat-add
        read n
        make zero
      read n
  fold n

rule use-simp-in-melt
  seat x, like nat
  show hold
    call is-equal
      call nat-add
        call nat-add
          read x
          make zero
        make zero
      read x
  melt

form pair
  link left, like nat
  link right, like nat

rule pair-ext
  mark ext
  seat p, like pair
  seat q, like pair
  have hl
    call is-equal
      read p/left
      read q/left
  have hr
    call is-equal
      read p/right
      read q/right
  show hold
    call is-equal
      read p
      read q
  calm hold

rule use-ext-in-melt
  seat a, like nat
  seat b, like nat
  show hold
    call is-equal
      make pair
        bind left
          call nat-add
            read a
            make zero
        bind right, read b
      make pair
        bind left, read a
        bind right, read b
  melt

task inc
  take x, like number
  like number
  back add(x, 1)

rule inc-mono
  mark mono
  seat x, like number
  seat y, like number
  have h
    call is-maximum
      read x
      read y
  show hold
    call is-maximum
      call inc
        read x
      call inc
        read y
  calm hold

rule use-mono
  seat a, like number
  seat b, like number
  have hab
    call is-maximum
      read a
      read b
  show hold
    call is-maximum
      call inc
        read a
      call inc
        read b
  cite inc-mono
`)
ok('`mark simp`, `mark ext`, and `mark mono` index and drive `melt`, `seek`, and order proofs', marksWork.ok, marksWork.diagnostics.join(' | '))

// ---- 8. Lean 4 export of kernel `id`, `refl`, `j`, `sigma`, `pair`, `fst`, `snd` ----
const counter = leanExporting.newNames()
const spelling = { cases: new Map(), constructors: new Map() }
const idTerm = {
  tag: 'id',
  type: { tag: 'const', name: 'Nat' },
  left: { tag: 'var', index: 0 },
  right: { tag: 'var', index: 0 },
}
const reflTerm = {
  tag: 'refl',
  type: { tag: 'const', name: 'Nat' },
  value: { tag: 'var', index: 0 },
}
const jTerm = {
  tag: 'j',
  proof: reflTerm,
  motive: { tag: 'lam', body: { tag: 'lam', body: { tag: 'prop' } } },
  base: reflTerm,
  level: { constant: 0, vars: new Map(), imaxes: [] },
}
const sigmaTerm = {
  tag: 'sigma',
  mult: 'many',
  domain: { tag: 'const', name: 'Nat' },
  codomain: { tag: 'const', name: 'Nat' },
}
const pairTerm = {
  tag: 'pair',
  first: { tag: 'var', index: 0 },
  second: { tag: 'var', index: 0 },
}
const fstTerm = { tag: 'fst', pair: pairTerm }
const sndTerm = { tag: 'snd', pair: pairTerm }

const printedId = leanExporting.printNamed(leanExporting.named(idTerm as never, ['n'], counter), spelling as never)
const printedRefl = leanExporting.printNamed(leanExporting.named(reflTerm as never, ['n'], counter), spelling as never)
const printedJ = leanExporting.printNamed(leanExporting.named(jTerm as never, ['n'], counter), spelling as never)
const printedSigma = leanExporting.printNamed(leanExporting.named(sigmaTerm as never, ['n'], counter), spelling as never)
const printedPair = leanExporting.printNamed(leanExporting.named(pairTerm as never, ['n'], counter), spelling as never)
const printedFst = leanExporting.printNamed(leanExporting.named(fstTerm as never, ['n'], counter), spelling as never)
const printedSnd = leanExporting.printNamed(leanExporting.named(sndTerm as never, ['n'], counter), spelling as never)

ok('Lean 4 export maps kernel id -> @Eq', printedId.includes('@Eq'), printedId)
ok('Lean 4 export maps kernel refl -> @Eq.refl', printedRefl.includes('@Eq.refl'), printedRefl)
ok('Lean 4 export maps kernel j -> @Eq.rec', printedJ.includes('@Eq.rec'), printedJ)
ok('Lean 4 export maps kernel sigma -> @PSigma', printedSigma.includes('@PSigma'), printedSigma)
ok('Lean 4 export maps kernel pair/fst/snd -> PSigma.mk/fst/snd', printedPair.includes('PSigma.mk') && printedFst.includes('PSigma.fst') && printedSnd.includes('PSigma.snd'), `${printedPair} | ${printedFst} | ${printedSnd}`)

// End-to-end exportLean on inline `rule ... back ...`
const exported = exportLean({
  file: 'inline-claim.tree',
  text: `form equal
  mark hold
  head a
  head x, like a
  head y, like a
  case refl
    link c, like a
    head
      read c
    head
      read c

rule id-refl
  head a
  take x, like a
  like equal a
    head
      read x
    head
      read x
  back
    make equal/refl
      bind c, read x
`,
})
ok('end-to-end exportLean exports inline `rule ... back` without refusals', exported.refused.length === 0 && exported.kernel.proven.includes('id-refl'), JSON.stringify({ refused: exported.refused, proven: exported.kernel.proven }))

console.log(`\n${pass} passed, ${fail} failed`)
if (fail > 0) process.exit(1)
