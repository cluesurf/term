// Phase 1C: Foundational Axioms (`base true`), Transitive Axiom Ledger (`check/axiom-ledger`),
// and `term roll base` (standard ceiling `{prop-ext, quotient-sound, choice}` + non-standard flagging).
// Run: npx tsx test/check/axiom-ledger.ts

import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { compile } from '@term/make/code/compile/compile'
import { buildRoll, showRoll } from '@term/make/code/compile/roll'
import {
  axiomLedgerOf,
  axiomsOf,
  isStandardAxiom,
  nonStandardAxioms,
} from '@term/make/code/check/axiom-ledger'
import { rollKinds, rollNounOf } from '@term/call/code/roll-words'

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

function sameList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i])
}

// ---- Part 1: Standard ceiling & roll-words ----

ok('isStandardAxiom accepts prop-ext', isStandardAxiom('prop-ext'))
ok('isStandardAxiom accepts quotient-sound', isStandardAxiom('quotient-sound'))
ok('isStandardAxiom accepts choice', isStandardAxiom('choice'))
ok('isStandardAxiom strips module suffix __in0_1', isStandardAxiom('prop-ext__in0_1'))
ok('isStandardAxiom rejects custom axiom', !isStandardAxiom('my-custom-axiom'))
ok('rollKinds includes base', rollKinds().includes('base'))
ok(
  'rollNounOf(base) is axioms/axiom',
  rollNounOf('base').many === 'axioms' && rollNounOf('base').one === 'axiom',
)

// ---- Part 2: Transitive attribution via cite AND expression calls ----

const source = `
form nonempty
  head a
  mark hold
  case intro
    link witness, like a

# Standard type-level axiom (choice) via claim-shaped rule + base true
rule choice
  head a
  take h, like nonempty(a)
  like a
  base true

# Standard show-hold axiom (prop-ext)
rule prop-ext
  seat x, like number
  show hold
    call is-equal
      read x
      read x
  base true

# Non-standard custom axiom
rule magic-oracle
  seat x, like number
  show hold
    call is-equal
      read x
      read x
  base true

# Direct cite of prop-ext
rule lemma-direct
  seat x, like number
  show hold
    call is-equal
      read x
      read x
  cite prop-ext
  calm hold

# Two-hop transitive cite: theorem-two-hop -> lemma-direct -> prop-ext
rule theorem-two-hop
  seat x, like number
  show hold
    call is-equal
      read x
      read x
  cite lemma-direct
  calm hold

# Combines prop-ext (via lemma-direct) AND non-standard magic-oracle
rule theorem-mixed
  seat x, like number
  show hold
    call is-equal
      read x
      read x
  cite lemma-direct
  cite magic-oracle
  calm hold

# Task calling type-level axiom choice
task pick-elem
  head a
  take h, like nonempty(a)
  like a
  send back
    call choice
      read h

# Transitive caller of pick-elem -> choice
task pick-wrapper
  head a
  take h, like nonempty(a)
  like a
  send back
    call pick-elem
      read h

# Pure axiom-free theorem
rule pure-refl
  seat x, like number
  show hold
    call is-equal
      read x
      read x
  calm hold

# Shadowed parameter named choice does NOT falsely attribute axiom choice
task uses-shadowed-param
  take choice, like number
  like number
  send back
    read choice
`

const compiled = compile({ file: 'axiom-ledger-test.tree', text: source })
ok(
  'program with base true axioms (both show-hold and claim-shaped choice) compiles cleanly',
  compiled.ok,
  (compiled.diagnostics ?? []).map(d => `${d.name}: ${d.message}`).join(' | '),
)

const program = compiled.program!
const ledger = axiomLedgerOf(program)

ok(
  'ledger finds all 3 base true axioms',
  ledger.axioms.length === 3,
  ledger.axioms.map(a => a.written).join(','),
)
ok(
  'nonStandardAxioms flags magic-oracle only',
  sameList(nonStandardAxioms(ledger), ['magic-oracle']),
  nonStandardAxioms(ledger).join(','),
)
ok(
  'lemma-direct attributes [prop-ext]',
  sameList(axiomsOf(ledger, 'lemma-direct'), ['prop-ext']),
  axiomsOf(ledger, 'lemma-direct').join(','),
)
ok(
  'theorem-two-hop transitively attributes [prop-ext]',
  sameList(axiomsOf(ledger, 'theorem-two-hop'), ['prop-ext']),
  axiomsOf(ledger, 'theorem-two-hop').join(','),
)
ok(
  'theorem-mixed attributes [magic-oracle, prop-ext]',
  sameList(axiomsOf(ledger, 'theorem-mixed'), ['magic-oracle', 'prop-ext']),
  axiomsOf(ledger, 'theorem-mixed').join(','),
)
ok(
  'pick-elem attributes [choice] via expression call',
  sameList(axiomsOf(ledger, 'pick-elem'), ['choice']),
  axiomsOf(ledger, 'pick-elem').join(','),
)
ok(
  'pick-wrapper transitively attributes [choice]',
  sameList(axiomsOf(ledger, 'pick-wrapper'), ['choice']),
  axiomsOf(ledger, 'pick-wrapper').join(','),
)
ok(
  'pure-refl has empty axiom set []',
  sameList(axiomsOf(ledger, 'pure-refl'), []),
  axiomsOf(ledger, 'pure-refl').join(','),
)
ok(
  'shadowed parameter named choice has empty axiom set []',
  sameList(axiomsOf(ledger, 'uses-shadowed-param'), []),
  axiomsOf(ledger, 'uses-shadowed-param').join(','),
)

// ---- Part 3: Roll integration (`buildRoll` + `showRoll`) ----

const roll = buildRoll(program, 'axiom-ledger-test.tree')
const baseEntries = roll.base ?? []
ok('buildRoll emits 3 base entries', baseEntries.length === 3, String(baseEntries.length))

const propExtEntry = baseEntries.find(e => e.name === 'prop-ext')
const choiceEntry = baseEntries.find(e => e.name === 'choice')
const magicEntry = baseEntries.find(e => e.name === 'magic-oracle')

ok(
  'prop-ext roll entry is standard: true with transitive used-by',
  Boolean(propExtEntry) &&
    propExtEntry!.standard === true &&
    sameList(propExtEntry!['used-by'] as string[], [
      'lemma-direct',
      'theorem-mixed',
      'theorem-two-hop',
    ]),
  JSON.stringify(propExtEntry),
)
ok(
  'choice roll entry is standard: true with transitive used-by [pick-elem, pick-wrapper]',
  Boolean(choiceEntry) &&
    choiceEntry!.standard === true &&
    sameList(choiceEntry!['used-by'] as string[], ['pick-elem', 'pick-wrapper']),
  JSON.stringify(choiceEntry),
)
ok(
  'magic-oracle roll entry is standard: false with used-by [theorem-mixed]',
  Boolean(magicEntry) &&
    magicEntry!.standard === false &&
    sameList(magicEntry!['used-by'] as string[], ['theorem-mixed']),
  JSON.stringify(magicEntry),
)

const shownBase = showRoll(roll, 'base')
ok(
  'showRoll(roll, "base") renders base entries and used-by',
  shownBase.includes('base @local/prop-ext') &&
    shownBase.includes('base @local/choice') &&
    shownBase.includes('base @local/magic-oracle') &&
    shownBase.includes('used-by theorem-two-hop'),
  shownBase,
)

const shownSummary = showRoll(roll)
ok(
  'showRoll(roll) summary includes `base 3`',
  shownSummary.includes('base 3'),
  shownSummary,
)

// Axiom-free program omits `base` key from roll (zero regression on existing rolls)
const cleanOut = compile({
  file: 'clean.tree',
  text: `task add-one\n  take n, like number\n  like number\n  send back\n    call add\n      read n\n      1\n`,
})
const cleanRoll = buildRoll(cleanOut.program!, 'clean.tree')
ok(
  'axiom-free program has no base entries in roll',
  (cleanRoll.base ?? []).length === 0,
)

// ---- Part 4: CLI `node host/line.js roll base --json` ----

const scratchDir = mkdtempSync(join(tmpdir(), 'term-roll-base-'))
try {
  mkdirSync(join(scratchDir, 'code'), { recursive: true })
  writeFileSync(
    join(scratchDir, 'deck.tree'),
    `deck @test/axioms\n  mark <0.0.1>\n`,
  )
  writeFileSync(join(scratchDir, 'code', 'base.tree'), source)

  const lineJs = new URL('../../host/line.js', import.meta.url).pathname
  const cliJsonText = execFileSync(
    process.execPath,
    [lineJs, 'roll', 'base', '--json'],
    { cwd: scratchDir, encoding: 'utf8' },
  )
  const cliParsed = JSON.parse(cliJsonText) as {
    base?: Array<{ name: string; standard: boolean; 'used-by': string[] }>
    entries?: Array<{ name: string; standard: boolean; 'used-by': string[] }>
  }
  const cliEntries = Array.isArray(cliParsed)
    ? (cliParsed as Array<{ name: string; standard: boolean; 'used-by': string[] }>)
    : (cliParsed.base ?? cliParsed.entries ?? [])
  ok(
    'CLI `node host/line.js roll base --json` reports all 3 axioms with standard flags',
    cliEntries.length === 3 &&
      cliEntries.some(e => e.name === 'prop-ext' && e.standard === true) &&
      cliEntries.some(e => e.name === 'choice' && e.standard === true) &&
      cliEntries.some(e => e.name === 'magic-oracle' && e.standard === false),
    cliJsonText,
  )
} finally {
  rmSync(scratchDir, { recursive: true, force: true })
}

console.log(`\naxiom-ledger (Phase 1C): ${pass} pass, ${fail} fail`)
if (fail > 0) {
  process.exitCode = 1
}
