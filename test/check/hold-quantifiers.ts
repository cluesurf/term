// Phase 1D: Unified `hold` Propositions & Nested Quantifiers (`seat` = ∀, `have` = →, `find` = ∃,
// `conj` = ∧, `disj` = ∨, `neg` = ¬, `iff` = ↔, `equal` = =), including epsilon-delta continuity
// and negative controls (swapped ∀/∃ order refused, non-subsingleton elimination refused).
// Run: npx tsx test/check/hold-quantifiers.ts

import { existsSync, readFileSync } from 'node:fs'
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

function formatDiag(out: ReturnType<typeof compile>): string {
  return (out.diagnostics ?? [])
    .map(d => `${d.name}: ${d.message}`)
    .join(' | ')
}

function compilesClean(name: string, source: string): void {
  const out = compile({ file: 'hold-quantifiers-test.tree', text: source })
  ok(name, out.ok, formatDiag(out))
}

function rejectsCompile(name: string, source: string, needle?: string): void {
  const out = compile({ file: 'hold-quantifiers-test.tree', text: source })
  const text = formatDiag(out)
  ok(
    name,
    !out.ok && (!needle || text.includes(needle)),
    out.ok ? '(expected error, compiled clean)' : text,
  )
}

// ---- Part 1: Full `seed.tree/code/logic/core.tree` compiles & verifies cleanly ----

// seed.tree is its own repository (deck/term/deck/seed.tree in the parent), so its core is read only from
// TERM_PARENT_ROOT, and every part skips without one: the Term repository reads nothing outside its root (decision
// term/004)
const PARENT = process.env.TERM_PARENT_ROOT
if (!PARENT) {
  console.log('skip  hold-quantifiers: TERM_PARENT_ROOT is unset, and seed.tree is not in this repository')
  process.exit(0)
}
const corePath = `${PARENT}/deck/term/deck/seed.tree/code/logic/core.tree`
if (!existsSync(corePath)) {
  throw new Error(`core.tree not found at ${corePath}`)
}
const coreSource = readFileSync(corePath, 'utf8')

compilesClean(
  'seed.tree/code/logic/core.tree (all hold connectives, lemmas, quantifier swap, id epsilon-delta continuity)',
  coreSource,
)

// ---- Part 2: Constant function epsilon-delta continuity (uses reflexivity of `near`) ----

compilesClean(
  'epsilon-delta continuity of constant function f(x) = c using nested seat/have/find/conj',
  `${coreSource}

task const-continuous-at
  take pos
    like task
      take e, like number
      like hold
  take near
    like task
      take x, like number
      take y, like number
      take d, like number
      like hold
  take near-refl
    like hold
      seat a, like number
      seat e, like number
      have he, like pos(e)
      like near(a, a, e)
  take c, like number
  take x0, like number
  like hold
    seat eps, like number
    have h-eps, like pos(eps)
    find delta, like number
    like conj
      like pos(delta)
      like hold
        seat x, like number
        have h-near, like near(x, x0, delta)
        like near(c, c, eps)
  send back
    task
      take eps
      take h-eps
      send back
        make witness-of
          bind witness, read eps
          bind proof
            make both
              bind left, read h-eps
              bind right
                task
                  take x
                  take h-near
                  send back
                    call near-refl
                      read c
                      read eps
                      read h-eps
`,
)

// ---- Part 3: Deep 3-alternation quantifier proof: (∀ x, P x → ∃ y, Q x y ∧ ∀ z, R y z) ----

compilesClean(
  '3-level quantifier alternation (∀ x, P x → ∃ y, Q x y ∧ ∀ z, R y z) constructs and eliminates cleanly',
  `${coreSource}

task three-alt-extract
  head a
  head b
  head c
  take p
    like task
      take x, like a
      like hold
  take q
    like task
      take x, like a
      take y, like b
      like hold
  take r
    like task
      take y, like b
      take z, like c
      like hold
  take h
    like hold
      seat x, like a
      have hx, like p(x)
      find y, like b
      like conj
        like q(x, y)
        like hold
          seat z, like c
          like r(y, z)
  take x0, like a
  take hx0, like p(x0)
  take z0, like c
  like hold
    find y, like b
    like r(y, z0)
  save ex, call h(x0, hx0)
  fork case, read ex
    case witness-of
      link witness
      link proof
      fork case, read proof
        case both
          link left
          link right
          send back
            make witness-of
              bind witness, read witness
              bind proof
                call right
                  read z0
`,
)

// ---- Part 4: Negative control — swapped ∀/∃ order REFUSED by kernel ----

rejectsCompile(
  'NEGATIVE CONTROL: bogus quantifier swap (∀ x, ∃ y, R x y) → (∃ y, ∀ x, R x y) is REFUSED by kernel',
  `${coreSource}

task bogus-swap
  head a
  head b
  take rel
    like task
      take x, like a
      take y, like b
      like hold
  take x0, like a
  take h
    like hold
      seat x, like a
      find y, like b
      like rel(x, y)
  like hold
    find y, like b
    seat x, like a
    like rel(x, y)
  save ex, call h(x0)
  fork case, read ex
    case witness-of
      link witness
      link proof
      send back
        make witness-of
          bind witness, read witness
          bind proof
            task
              take x
              send back
                read proof
`,
  'type-mismatch',
)

// ---- Part 5: Negative control — epsilon-delta with wrong witness (x0 instead of eps) REFUSED ----

rejectsCompile(
  'NEGATIVE CONTROL: broken epsilon-delta proof using wrong witness delta = x0 is REFUSED by kernel',
  `${coreSource}

task broken-continuity
  take pos
    like task
      take e, like number
      like hold
  take near
    like task
      take x, like number
      take y, like number
      take d, like number
      like hold
  take x0, like number
  like hold
    seat eps, like number
    have h-eps, like pos(eps)
    find delta, like number
    like conj
      like pos(delta)
      like hold
        seat x, like number
        have h-near, like near(x, x0, delta)
        like near(id-num(x), id-num(x0), eps)
  send back
    task
      take eps
      take h-eps
      send back
        make witness-of
          bind witness, read x0
          bind proof
            make both
              bind left, read h-eps
              bind right
                task
                  take x
                  take h-near
                  send back
                    read h-near
`,
  'type-mismatch',
)

// ---- Part 6: Negative control — `core.tree` disj & exists into Type REFUSED (subsingleton) ----

rejectsCompile(
  'NEGATIVE CONTROL: core.tree `disj` eliminating into Type (`number`) is REFUSED (non-subsingleton)',
  `${coreSource}

task disj-to-num
  head p, like hold
  head q, like hold
  take h, like disj(p, q)
  like number
  fork case, read h
    case left
      send back, 1
    case right
      send back, 2
`,
  'subsingleton',
)

rejectsCompile(
  'NEGATIVE CONTROL: core.tree `exists` extracting witness into Type (`a`) is REFUSED (non-subsingleton)',
  `${coreSource}

task exists-extract-data
  head a
  take p
    like task
      take x, like a
      like hold
  take h
    like hold
      find x, like a
      like p(x)
  like a
  fork case, read h
    case witness-of
      link witness
      send back
        read witness
`,
  'subsingleton',
)

console.log(`\nhold-quantifiers (Phase 1D): ${pass} pass, ${fail} fail`)
if (fail > 0) {
  process.exitCode = 1
}
