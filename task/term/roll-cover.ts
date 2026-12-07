// Is a project's roll the roll of its ROOT entries alone? `projectRoll` merges every entry's roll, keeping the first
// entry of each name, and every entry's roll covers its whole closure, so on @term/platform 3,091 rolls are computed to
// keep one copy of each name (note/project/term/incremental-best-in-class.md, step 5). If an entry of one name is the same
// whichever entry computed it, the entries nothing else in the project imports cover every file, and the roll needs
// those alone. This computes every entry's roll, reports each name two entries disagree on, and compares the roll
// merged from every entry with the one merged from the roots. A deck's `file` count is the computing entry's closure
// and is compared apart: the merged roll's is whichever entry sorted first, and the right one is the build's.
//
// Run: pnpm term:roll-cover --dir deck/grammar      exit 1 when two entries give one name two entries
//
// What it found, 2026-10-05, and what was fixed: a native shim raised `failure` only when its closure held the
// `failure` form (check/effects.ts), and the merge keyed by name without the site (compile/roll.ts), 51 names on
// @term/feed between them. Both now 0. The roots' roll does NOT equal the project's, since each entry's is shaken

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { buildable } from '@term/cli/host/port/code/work/build/build-input'
import { findTreeFiles } from '@term/cli/host/port/code/work/build/tree-finding'
import { isWholeFile } from '@term/cli/host/port/code/work/build/unit-naming'
import { makeProjectResolver, resolveInProject } from '@term/cli/host/port/code/work/build/project-resolving'
import { makeDeckFinder } from '@term/cli/host/port/code/work/build/deck-finding'
import { makeRoleReader, roleOf } from '@term/cli/host/port/code/work/build/role-reading'
import { entryRoll } from '@term/cli/host/port/code/work/roll/roll-making'
import { projectCache } from '@term/cli/host/port/code/work/cache/compile-store'
import { collectModules, scanParsed } from '@term/compiler/host/port/code/compile/loading'
import type { WalkedModule } from '@term/compiler/host/port/code/compile/loading'
import { freshParseMemo, parseRemembered } from '@term/compiler/host/port/code/compile/loading-parses'
import { finishMerge, makeRollMerger, mergeRoll } from '@term/compiler/host/port/code/compile/rolling'
import { plainRoll, rollKindsOf } from '@term/compiler/host/port/code/compile/rolling-plain'
import { units as unitsOf } from '@term/compiler/host/port/code/compile/unit-graph'

type RollEntry = { host: string; kind: string; name: string; site: string } & Record<string, unknown>
type Roll = Record<string, RollEntry[]>

function mergeRolls(list: Roll[]): Roll {
  const merger = makeRollMerger()
  for (const roll of list) {
    mergeRoll(merger, rollKindsOf(roll))
  }
  return plainRoll(finishMerge(merger), undefined) as Roll
}

const at = process.argv.indexOf('--dir')
// `--dir`, else ROLL_COVER_DIR (the gate's way to name it), else here
const root = path.resolve(at === -1 ? (process.env.ROLL_COVER_DIR ?? process.cwd()) : process.argv[at + 1]!)
const link = path.join(root, 'link') + path.sep
const files = findTreeFiles(root, 'node', root).filter(f => !f.startsWith(link))
const resolver = makeProjectResolver(root, 'node')
const parsed = freshParseMemo(2048)
const cache = projectCache(root)
const finder = makeDeckFinder()
const reader = makeRoleReader(root)
const roleText = (file: string): string => {
  const r = roleOf(reader, file)
  return r.form === 'some' ? r.value : ''
}

const rolls = new Map<string, Roll>()
const edges = new Map<string, string[]>()
const walked = new Map<string, WalkedModule>()
const entries: string[] = []

for (const file of files) {
  const role = roleText(file)
  const unit = buildable(file, readFileSync(file, 'utf8'), role)

  if (unit.form === 'refused' || isWholeFile(file, unit.text, role)) {
    continue
  }

  entries.push(file)

  const closure = collectModules(
    { file, text: unit.text },
    (p, from, how) => resolveInProject(resolver, p, from, how),
    src => scanParsed(parseRemembered(parsed, src)),
    walked,
    true,
  )

  for (const source of closure.sources) {
    edges.set(source.file, walked.get(source.file)?.edges ?? [])
  }

  const one = entryRoll(file, unit.text, resolver, reader, finder, cache, parsed)

  if (one.ok && one.roll.form === 'some') {
    rolls.set(file, plainRoll(one.roll.value, undefined) as Roll)
  }
}

// the roots: one entry of each unit no other unit reaches
const units = unitsOf([...edges.keys()], edges)
const unitOf = new Map<string, number>()
units.forEach((unit, index) => unit.forEach(file => unitOf.set(file, index)))
const reached = new Set<number>()

for (const [file, to] of edges) {
  for (const edge of to) {
    if (unitOf.get(edge) !== unitOf.get(file) && unitOf.has(edge)) {
      reached.add(unitOf.get(edge)!)
    }
  }
}

const roots = entries.filter(file => !reached.has(unitOf.get(file)!) && units[unitOf.get(file)!]!.find(f => entries.includes(f)) === file)

// every name, and every distinct value two entries gave it
const values = new Map<string, Set<string>>()

for (const roll of rolls.values()) {
  for (const kind of Object.keys(roll)) {
    if (kind === 'deck') {
      continue
    }

    for (const entry of roll[kind] ?? []) {
      const key = `${kind} ${entry.host} ${entry.kind} ${entry.name} ${entry.site}`
      const seen = values.get(key) ?? new Set<string>()
      seen.add(JSON.stringify(entry))
      values.set(key, seen)
    }
  }
}

const split = [...values].filter(([, seen]) => seen.size > 1)

for (const [key, seen] of split.slice(0, 10)) {
  console.log(`differs  ${key}`)

  for (const value of seen) {
    console.log(`  ${value.slice(0, 300)}`)
  }
}

const strip = (roll: Roll): string => JSON.stringify({ ...roll, deck: (roll.deck ?? []).map(d => ({ ...d, file: 0 })) })
const all = mergeRolls([...rolls.values()])
const fromRoots = mergeRolls(roots.flatMap(file => (rolls.has(file) ? [rolls.get(file)!] : [])))
const same = strip(all) === strip(fromRoots)

// what the roots' roll lacks, and an entry that has it
const keyed = (roll: Roll): Set<string> =>
  new Set(Object.keys(roll).filter(k => k !== 'deck').flatMap(k => (roll[k] ?? []).map(e => `${k} ${e.host} ${e.name} ${e.site}`)))
const covered = keyed(fromRoots)
const missing = [...keyed(all)].filter(key => !covered.has(key))

for (const key of missing.slice(0, 10)) {
  const from = [...rolls].find(([, roll]) => keyed(roll).has(key))?.[0]
  console.log(`missing  ${key}  (from ${from ? path.relative(root, from) : '?'})`)
}

console.log(`${entries.length} entries, ${rolls.size} rolled, ${roots.length} roots, ${values.size} names, ${split.length} given two values, ${missing.length} missing from the roots' roll`)
// the roots' roll is information, not the gate: an entry's roll is tree-shaken to what it reaches, so a task nothing
// imports is on its own file's roll alone, and the roots miss it (note/project/term/incremental-best-in-class.md, step 5)
console.log(`the roots' roll ${same ? 'equals' : 'differs from'} every entry's, deck counts aside`)
process.exit(split.length === 0 ? 0 : 1)
