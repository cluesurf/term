// Phase 1A: First-class `hold` (Prop / Sort 0), predicative `like, rank u` (Type u), `Sort u`, `imax` (`lock`),
// definitional proof irrelevance, subsingleton elimination, universe-polymorphic structs (`form category`), and
// dependent type application (`like p(value)` and `like p, bind x, read value`).
// Run: npx tsx test/check/universes-prop.ts

import type { Mult, Term } from '@term/make/code/check/judge'
import {
  areConvertible,
  bind,
  check,
  checks,
  contextWithSignature,
  eqLevel,
  evaluate,
  imaxLevel,
  infer,
  instantiateLevel,
  litLevel,
  maxLevel,
  resetDefinitions,
  resetMetas,
  succLevel,
  varLevel,
} from '@term/make/code/check/judge'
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
const ty = (level = litLevel(0)): Term => ({ tag: 'type', level })
const prop: Term = { tag: 'prop' }
const sort = (level: ReturnType<typeof litLevel>): Term => ({
  tag: 'sort',
  level,
})
const pi = (mult: Mult, domain: Term, codomain: Term): Term => ({
  tag: 'pi',
  mult,
  domain,
  codomain,
})
const sigma = (mult: Mult, domain: Term, codomain: Term): Term => ({
  tag: 'sigma',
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

// ---- Part 1: Level arithmetic & imax (`lock`) ----

const u = varLevel('u')
const v = varLevel('v')

ok('imax(u, 0) = 0', eqLevel(imaxLevel(u, litLevel(0)), litLevel(0)))
ok(
  'imax(u, succ(v)) = max(u, succ(v))',
  eqLevel(imaxLevel(u, succLevel(v)), maxLevel(u, succLevel(v))),
)
ok('imax(u, u) = u', eqLevel(imaxLevel(u, u), u))
ok('imax(0, v) = v', eqLevel(imaxLevel(litLevel(0), v), v))
ok(
  'imax(u, v) != max(u, v) when v may be 0',
  !eqLevel(imaxLevel(u, v), maxLevel(u, v)),
)

const imaxSortTerm = sort(imaxLevel(succLevel(u), v))
const instZero = evaluate([], instantiateLevel(imaxSortTerm, 'v', litLevel(0)))
ok('Sort (imax (u+1) 0) normalizes to Prop', instZero.v === 'prop', instZero.v)
const instOne = evaluate([], instantiateLevel(imaxSortTerm, 'v', litLevel(1)))
ok(
  'Sort (imax (u+1) 1) normalizes to Type u',
  instOne.v === 'type' && eqLevel(instOne.level, u),
  instOne.v,
)

// ---- Part 2: Prop, Sort u, impredicativity, non-cumulativity of Prop ----

resetMetas()
resetDefinitions()
const ctx0 = contextWithSignature([
  { name: 'P', type: prop },
  { name: 'Q', type: prop },
  { name: 'A', type: ty(litLevel(0)) },
  { name: 'B', type: ty(litLevel(1)) },
  { name: 'C', type: ty(litLevel(2)) },
  { name: 'S', type: sort(u) },
])

const propTy = infer(ctx0, prop).type
ok(
  'Prop : Type 0',
  propTy.v === 'type' && eqLevel(propTy.level, litLevel(0)),
  propTy.v,
)

const sortUTy = infer(ctx0, sort(u)).type
ok(
  'Sort u : Type u',
  sortUTy.v === 'type' && eqLevel(sortUTy.level, u),
  sortUTy.v,
)

const impredPi = infer(ctx0, pi('many', kc('C'), kc('P'))).type
ok('Pi (C : Type 2) -> (P : Prop) inhabits Prop (impredicative)', impredPi.v === 'prop', impredPi.v)

const propToType = infer(ctx0, pi('many', kc('P'), kc('B'))).type
ok(
  'Pi (P : Prop) -> (B : Type 1) inhabits Type 1',
  propToType.v === 'type' && eqLevel(propToType.level, litLevel(1)),
  propToType.v,
)

const sigPropProp = infer(ctx0, sigma('many', kc('P'), kc('Q'))).type
ok('Sigma Prop Prop inhabits Prop', sigPropProp.v === 'prop', sigPropProp.v)

const sigTypeProp = infer(ctx0, sigma('many', kc('B'), kc('P'))).type
ok(
  'Sigma (Type 1) Prop inhabits Type 1 (subtype universe rule)',
  sigTypeProp.v === 'type' && eqLevel(sigTypeProp.level, litLevel(1)),
  sigTypeProp.v,
)

// Strict Prop is NOT cumulative into Type 0 (soundness for definitional proof irrelevance)
rejects('Prop is NOT cumulative into Type 0 (P : Prop refused at Type 0)', () => {
  check(ctx0, kc('P'), evaluate([], ty(litLevel(0))))
})

// ---- Part 3: Definitional proof irrelevance ----

const pVal = evaluate([], kc('P'))
const qVal = evaluate([], kc('Q'))
const ctx1 = bind(ctx0, 'many', pVal, 'p1')
const ctx2 = bind(ctx1, 'many', pVal, 'p2')

ok(
  'proofs p1, p2 : P convert definitionally (proof irrelevance)',
  areConvertible(ctx2.level, ctx2.env[1], ctx2.env[0]),
)
ok(
  'propositions P, Q : Prop do NOT convert (only proofs are irrelevant)',
  !areConvertible(ctx0.level, pVal, qVal),
)

let reflPropOk = true
try {
  check(
    ctx2,
    reflTerm(kc('P'), kv(1)),
    evaluate(ctx2.env, idTerm(kc('P'), kv(1), kv(0))),
  )
} catch (error) {
  reflPropOk = false
  console.log('  unexpected error:', error)
}
ok('refl checks Id P p1 p2 for any proofs p1, p2 : P (P : Prop)', reflPropOk)

rejects('refl refuses Id Prop P Q for distinct propositions P, Q', () => {
  check(
    ctx0,
    reflTerm(prop, kc('P')),
    evaluate(ctx0.env, idTerm(prop, kc('P'), kc('Q'))),
  )
})

// Polymorphic identity on Prop checks
ok(
  'Prop identity term (P : Prop) -> P -> P checks',
  checks(
    { tag: 'lam', body: { tag: 'lam', body: kv(0) } },
    pi('many', prop, pi('many', kv(0), kv(1))),
  ),
)

// ---- Part 4: End-to-end Term surface syntax & kernel elaboration ----

function compileSource(source: string) {
  return compile({ file: 'universes-prop-test.tree', text: source })
}

function formatDiagnostics(
  out: ReturnType<typeof compileSource>,
): string {
  return (out.diagnostics ?? [])
    .map(d => `${d.name}: ${d.message}`)
    .join(' | ')
}

function rejectsCompile(
  name: string,
  source: string,
  needle?: string,
): void {
  const out = compileSource(source)
  const text = formatDiagnostics(out)
  const good = !out.ok && (!needle || text.includes(needle))
  ok(name, good, out.ok ? '(expected error, compiled clean)' : text)
}

function compilesClean(name: string, source: string): void {
  const out = compileSource(source)
  ok(name, out.ok, formatDiagnostics(out))
}

// 4a. `mark hold` empty form `false` eliminates into Type (subsingleton)
compilesClean(
  'mark hold empty form `false` eliminates into Type (subsingleton)',
  `
form my-false
  mark hold

task exfalso
  take h, like my-false
  like number
  fork case, read h
`,
)

// 4b. `mark hold` 1-case Prop-field form `and` eliminates into Prop and into Type (subsingleton)
compilesClean(
  'mark hold `and` (Prop fields only) eliminates into Prop and into Type (subsingleton)',
  `
form my-and
  head p, like hold
  head q, like hold
  mark hold
  case both
    link left, like p
    link right, like q

task and-left
  head p, like hold
  head q, like hold
  take h, like my-and
    head p
    head q
  like p
  fork case, read h
    case both
      link left
      send back
        read left

task and-to-num
  head p, like hold
  head q, like hold
  take h, like my-and
    head p
    head q
  like number
  fork case, read h
    case both
      send back, 1
`,
)

// 4c. `mark hold` 2-case `or`: allowed into Prop, REFUSED into Type (non-subsingleton)
compilesClean(
  'mark hold `or` eliminates into Prop (allowed)',
  `
form my-or
  head p, like hold
  head q, like hold
  mark hold
  case left
    link value, like p
  case right
    link value, like q

task or-sym
  head p, like hold
  head q, like hold
  take h, like my-or
    head p
    head q
  like my-or
    head q
    head p
  fork case, read h
    case left
      link value
      send back
        make right
          bind value, read value
    case right
      link value
      send back
        make left
          bind value, read value
`,
)

rejectsCompile(
  'mark hold `or` into Type is REFUSED (non-subsingleton)',
  `
form my-or
  head p, like hold
  head q, like hold
  mark hold
  case left
    link value, like p
  case right
    link value, like q

task or-to-num
  head p, like hold
  head q, like hold
  take h, like my-or
    head p
    head q
  like number
  fork case, read h
    case left
      send back, 0
    case right
      send back, 1
`,
  'subsingleton',
)

// 4d. `mark hold` `exists` (data field `witness : a`): allowed into Prop, REFUSED into Type
compilesClean(
  'mark hold `exists` with `like p(witness)` eliminates into Prop (allowed)',
  `
form my-exists
  head a
  head p
    like task
      take x, like a
      like hold
  mark hold
  case witness-of
    link witness, like a
    link proof, like p(witness)

task exists-self
  head a
  take p
    like task
      take x, like a
      like hold
  take e, like my-exists(a, p)
  like my-exists(a, p)
  fork case, read e
    case witness-of
      link witness
      link proof
      send back
        make witness-of
          bind witness, read witness
          bind proof, read proof
`,
)

rejectsCompile(
  'mark hold `exists` into Type (extracting witness) is REFUSED (non-subsingleton)',
  `
form my-exists
  head a
  head p
    like task
      take x, like a
      like hold
  mark hold
  case witness-of
    link witness, like a
    link proof, like p(witness)

task extract-witness
  head a
  take p
    like task
      take x, like a
      like hold
  take e, like my-exists(a, p)
  like a
  fork case, read e
    case witness-of
      link witness
      send back
        read witness
`,
  'subsingleton',
)

// 4e. Dependent type application: trim `like p(value)` and long `like p, bind x, read value`
compilesClean(
  'dependent type application: trim `like p(value)` and long `like p, bind x, read value` both check',
  `
task use-trim
  head a
  take p
    like task
      take x, like a
      like hold
  take v, like a
  take h, like p(v)
  like p(v)
  send back
    read h

task use-long
  head a
  take p
    like task
      take x, like a
      like hold
  take v, like a
  take h
    like p
      bind x, read v
  like p
    bind x, read v
  send back
    read h
`,
)

// 4f. `form subtype` with `like p(value)` + proof irrelevance on `holds`
compilesClean(
  'subtype with `like p(value)` compiles, projects, and identifies proofs definitionally',
  `
form my-subtype
  head a
  head p
    like task
      take x, like a
      like hold
  link value, like a
  link holds, like p(value)

task sub-val
  head a
  take p
    like task
      take x, like a
      like hold
  take s, like my-subtype(a, p)
  like a
  send back
    read s/value

task sub-make
  head a
  take p
    like task
      take x, like a
      like hold
  take v, like a
  take h, like p(v)
  like my-subtype(a, p)
  send back
    make my-subtype
      bind value, read v
      bind holds, read h

rule subtype-proof-irrel
  head a
  seat p
    like task
      take x, like a
      like hold
  seat v, like a
  seat h1, like p(v)
  seat h2, like p(v)
  show hold
    call is-equal
      call sub-make
        read p
        read v
        read h1
      call sub-make
        read p
        read v
        read h2
  calm hold
`,
)

// 4g. Universe-polymorphic struct `form category` (`head u, like rank`, `like, rank u`) projects `object` cleanly
compilesClean(
  'universe-polymorphic `form category` with `head u, like rank` and `like, rank u` projects `object` cleanly',
  `
form category
  head u, like rank
  head v, like rank
  link object, like, rank u
  link hom
    like task
      take a, like object
      take b, like object
      like, rank v

task cat-object
  head u, like rank
  head v, like rank
  take c, like category
  like, rank u
  send back
    read c/object
`,
)

// 4h. Bare `like` (`Type`) and `like sort u` (`Sort u`) compile cleanly
compilesClean(
  'bare `like` and `like sort, rank u` parse and compile cleanly',
  `
task type-id
  head u, like rank
  take t, like, rank u
  like, rank u
  send back
    read t

task bare-like-id
  take t, like
  like
  send back
    read t

task sort-id
  head u, like rank
  take s, like sort, rank u
  like sort, rank u
  send back
    read s
`,
)

// 4i. Negative control: un-ranked `form box / link t, like type` STILL refuses projection (Hurkens K0)
rejectsCompile(
  'un-ranked `form box` carrying `like type` still refuses projection (Hurkens K0)',
  `
form box
  link t, like type

task open-box
  take b, like box
  like type
  send back
    read b/t
`,
  'is large',
)

console.log(`\nuniverses-prop (Phase 1A): ${pass} pass, ${fail} fail`)
if (fail > 0) {
  process.exitCode = 1
}
