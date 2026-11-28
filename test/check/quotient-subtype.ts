// Phase 1B: Kernel Quotients (`Quot`, `quotMk`, `quotLift`, `quotInd`) + `@term/base/proof/{quotient,subtype}`.
// Run: npx tsx test/check/quotient-subtype.ts

import { readFileSync } from 'node:fs'
import type { Mult, Term } from '@term/make/code/check/judge'
import {
  areConvertible,
  bind,
  check,
  contextWithSignature,
  evaluate,
  infer,
  litLevel,
  registerPropConst,
  resetDefinitions,
  resetMetas,
} from '@term/make/code/check/judge'
import { baseSignature } from '@term/make/code/check/elaborating-data'
import { compile } from '@term/make/code/compile/compile'

let pass = 0
let fail = 0

function ok(name: string, good: boolean, detail = ''): void {
  if (good) {
    pass++
    console.log(`ok    ${name}`)
  } else {
    fail++
    console.log(`FAIL  ${name}  ${detail}`)
  }
}

function rejects(name: string, run: () => void): void {
  try {
    run()
    fail++
    console.log(`FAIL  ${name}  (expected rejection, but it checked)`)
  } catch {
    pass++
    console.log(`ok    ${name}`)
  }
}

const kc = (name: string): Term => ({ tag: 'const', name })
const kv = (index: number): Term => ({ tag: 'var', index })
const app = (fun: Term, arg: Term): Term => ({ tag: 'app', fun, arg })
const lam = (body: Term): Term => ({ tag: 'lam', body })
const ty0: Term = { tag: 'type', level: litLevel(0) }
const prop: Term = { tag: 'prop' }
const pi = (mult: Mult, domain: Term, codomain: Term): Term => ({
  tag: 'pi',
  mult,
  domain,
  codomain,
})
const idTerm = (type: Term, left: Term, right: Term): Term => ({
  tag: 'id',
  type,
  left,
  right,
})
const reflTerm = (type: Term, value: Term): Term => ({
  tag: 'refl',
  type,
  value,
})

// ---- Part 1: Kernel Quot / quotMk / quotLift / quotInd ----

resetMetas()
resetDefinitions()
registerPropConst('quotInd', 5)

const baseSig = baseSignature() as Array<{ name: string; type: Term }>
const hasQuot = ['Quot', 'quotMk', 'quotLift', 'quotInd'].every(name =>
  baseSig.some(entry => entry.name === name),
)
ok('baseSignature registers Quot, quotMk, quotLift, quotInd', hasQuot)

// Set up a simple domain `A : Type 0`, relation `R : A -> A -> Prop`, target `B : Type 0`,
// constant function `constB = \x:A. b0 : A -> B`, and `idA = \x:A. x : A -> A`, plus elements `a0, a1 : A`, `b0 : B`,
// and Prop predicate `P : Quot A R -> Prop` with `step : (a : A) -> P (quotMk A R a)`.
const quotAR = app(app(kc('Quot'), kc('A')), kc('R'))
const mkA = (x: Term): Term =>
  app(app(app(kc('quotMk'), kc('A')), kc('R')), x)

const ctx = contextWithSignature([
  ...baseSig,
  { name: 'A', type: ty0 },
  { name: 'B', type: ty0 },
  { name: 'R', type: pi('many', kc('A'), pi('many', kc('A'), prop)) },
  { name: 'a0', type: kc('A') },
  { name: 'a1', type: kc('A') },
  { name: 'b0', type: kc('B') },
  { name: 'P', type: pi('many', quotAR, prop) },
  {
    name: 'step',
    type: pi('many', kc('A'), app(kc('P'), mkA(kv(0)))),
  },
  { name: 'q0', type: quotAR },
])

// 1a. Quot A R : Type 0
const quotTy = infer(ctx, quotAR).type
ok('Quot A R : Type 0', quotTy.v === 'type', quotTy.v)

// 1b. quotMk A R a0 : Quot A R
const mkTy = infer(ctx, mkA(kc('a0'))).type
ok(
  'quotMk A R a0 : Quot A R',
  areConvertible(ctx.level, mkTy, evaluate([], quotAR)),
)

// 1c. quotLift reduces definitionally on quotMk:
//     quotLift A R B (\x. b0) (\x y h. refl B b0) (quotMk A R a0)  ===  b0
const constF = lam(kc('b0'))
const constCompat = lam(lam(lam(reflTerm(kc('B'), kc('b0')))))
const liftedOnMk = app(
  app(
    app(
      app(app(app(kc('quotLift'), kc('A')), kc('R')), kc('B')),
      constF,
    ),
    constCompat,
  ),
  mkA(kc('a0')),
)

let liftChecked = true
try {
  check(ctx, liftedOnMk, evaluate([], kc('B')))
} catch (error) {
  liftChecked = false
  console.log('  quotLift check error:', error)
}
ok('quotLift A R B constF compat (quotMk A R a0) checks at B', liftChecked)

ok(
  'quotLift A R B constF compat (quotMk A R a0) reduces definitionally to b0',
  areConvertible(ctx.level, evaluate([], liftedOnMk), evaluate([], kc('b0'))),
)

let liftReflOk = true
try {
  check(
    ctx,
    reflTerm(kc('B'), kc('b0')),
    evaluate([], idTerm(kc('B'), liftedOnMk, kc('b0'))),
  )
} catch (error) {
  liftReflOk = false
  console.log('  quotLift refl error:', error)
}
ok('refl proves Id B (quotLift ... (quotMk A R a0)) b0 definitionally', liftReflOk)

// 1d. Negative control: quotLift with an INVALID compatibility proof is REFUSED
//     f = \x:A. x : A -> A; claiming refl A a0 proves Id A x y fails!
const badCompat = lam(lam(lam(reflTerm(kc('A'), kc('a0')))))
const badLift = app(
  app(
    app(
      app(app(app(kc('quotLift'), kc('A')), kc('R')), kc('A')),
      lam(kv(0)),
    ),
    badCompat,
  ),
  mkA(kc('a0')),
)
rejects('quotLift refuses invalid compatibility proof (f(x) != f(y))', () => {
  check(ctx, badLift, evaluate([], kc('A')))
})

// 1e. Negative control: quotLift omitting compatibility proof is REFUSED
const missingCompatLift = app(
  app(app(app(kc('quotLift'), kc('A')), kc('R')), kc('B')),
  constF,
)
rejects('quotLift applied directly to quotMk without compat proof is refused', () => {
  check(ctx, app(missingCompatLift, mkA(kc('a0'))), evaluate([], kc('B')))
})

// 1f. quotInd checks at `P q0` and its proofs convert definitionally with any other proof `h : P q0`
const indTerm = app(
  app(app(app(app(kc('quotInd'), kc('A')), kc('R')), kc('P')), kc('step')),
  kc('q0'),
)
let indChecked = true
try {
  check(ctx, indTerm, evaluate([], app(kc('P'), kc('q0'))))
} catch (error) {
  indChecked = false
  console.log('  quotInd check error:', error)
}
ok('quotInd A R P step q0 checks at P q0', indChecked)

const ctxWithProof = bind(ctx, 'many', evaluate([], app(kc('P'), kc('q0'))), 'pq')
ok(
  'quotInd proof converts definitionally with arbitrary proof variable pq : P q0 (proof irrelevance)',
  areConvertible(ctxWithProof.level, evaluate(ctxWithProof.env, indTerm), ctxWithProof.env[0]),
)

// ---- Part 2: Surface stdlib `@term/base/proof/subtype.tree` & `@term/base/proof/quotient.tree` ----

function formatDiag(out: ReturnType<typeof compile>): string {
  return (out.diagnostics ?? [])
    .map(d => `${d.name}: ${d.message}`)
    .join(' | ')
}

const subtypePath = new URL('../../deck/base/code/proof/subtype.tree', import.meta.url).pathname
const subtypeSource = readFileSync(subtypePath, 'utf8')
const subtypeOut = compile({ file: 'proof/subtype.tree', text: subtypeSource })
ok(
  '@term/base/proof/subtype.tree compiles and proves subtype-ext cleanly',
  subtypeOut.ok,
  formatDiag(subtypeOut),
)

const quotientPath = new URL('../../deck/base/code/proof/quotient.tree', import.meta.url).pathname
const quotientSource = readFileSync(quotientPath, 'utf8')
const quotientOut = compile({ file: 'proof/quotient.tree', text: quotientSource })
ok(
  '@term/base/proof/quotient.tree (form setoid with dependent relation(x, x)) compiles cleanly',
  quotientOut.ok,
  formatDiag(quotientOut),
)

// Negative control: constructing a subtype with a proof of `p(w)` instead of `p(v)` is REFUSED
const badSubtypeOut = compile({
  file: 'bad-subtype.tree',
  text: `${subtypeSource}

task bad-subtype
  head a
  take p
    like task
      take x, like a
      like hold
  take v, like a
  take w, like a
  take hw, like p(w)
  like subtype(a, p)
  send back
    make subtype
      bind value, read v
      bind holds, read hw
`,
})
ok(
  'subtype with mismatched witness proof `p(w)` for value `v` is REFUSED by kernel',
  !badSubtypeOut.ok,
  badSubtypeOut.ok ? '(expected error, compiled clean)' : formatDiag(badSubtypeOut),
)

console.log(`\nquotient-subtype (Phase 1B): ${pass} pass, ${fail} fail`)
if (fail > 0) {
  process.exitCode = 1
}
