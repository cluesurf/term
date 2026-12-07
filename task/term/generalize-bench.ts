// What `generalize` costs inside inference (`pnpm term:generalize-bench`).
//
// `generalize` (deck/compiler/code/check/scheme.tree) quantifies the variables free in a binding's type and not free in the
// environment, and finds the second set by walking EVERY scheme in the environment, at every generalized `save` or
// `host`. OCaml avoids the walk with levels (Remy): each variable carries the `let` depth it was made at, and a variable
// deeper than the current one is generalizable without looking at the environment at all. The inference guide named
// the walk as unmeasured (guides/architecture/types/inference, "What is missing"), and decisions-2026-10.md, D10, asks
// for the measurement before any levels are written.
//
// Compiles every file of each package the way `term make --merged` does, with inference profiled
// (check/inferring-main.tree `infer-program`), and prints per package: the time inside `check`, the generalizes, their
// time and share of `check`, and the environment entries the average one walked.
//
//   pnpm term:generalize-bench                    the packages below
//   pnpm term:generalize-bench deck/zone          the packages named, relative to the repository root
//
// Writes nothing.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import {
  freshCompileState,
  givenOf,
  readingOf,
} from '@term/compiler/host/port/code/compile/program-entry'
import {
  loadGraph,
  startRun,
  type ProgramInput,
} from '@term/compiler/host/port/code/compile/program-driver'
import {
  graphTemplates,
  millUnit,
} from '@term/compiler/host/port/code/compile/unit-mill'
import { deriveMarks } from '@term/compiler/host/port/code/compile/derive-marks'
import { programGate, type GateGiven } from '@term/compiler/host/port/code/compile/program-gate'
import { stampModule } from '@term/compiler/host/port/code/check/module-binding'
import {
  inferProgram,
  type InferProfile,
} from '@term/compiler/host/port/code/check/inferring-main'
import {
  freshParseMemo,
  parseRemembered,
  type ParseMemo,
} from '@term/compiler/host/port/code/compile/loading-parses'
import type { Maybe } from '@term/compiler/host/port/code/compile/loading'
import type { Statement, Twin } from '@term/compiler/code/compile/node'
import type { TokenSource } from '@term/compiler/host/port/code/parser/token'
import { buildable } from '@term/cli/host/port/code/work/build/build-input'
import { findTreeFiles } from '@term/cli/host/port/code/work/build/tree-finding'
import {
  makeProjectResolver,
  type ProjectResolver,
} from '@term/cli/host/port/code/work/build/project-resolving'
import {
  makeDeckFinder,
  type DeckFinder,
} from '@term/cli/host/port/code/work/build/deck-finding'
import {
  leanOf,
  makeRoleReader,
  roleOf,
  type RoleReader,
} from '@term/cli/host/port/code/work/build/role-reading'
import {
  memoHands,
  projectRequestFor,
} from '@term/cli/host/port/code/work/build/project-compiling'
import { TERM_ROOT, parentPaths } from './root'

// run from the Term root, where the `@term/*` paths resolve
const REPO = TERM_ROOT
const TERM = 'deck'

const PACKAGES = [`${TERM}/base`, `${TERM}/compiler`, `${TERM}/cli`, `${TERM}/application`, ...parentPaths('deck/zone')]

const named = process.argv.slice(2)
const packages = named.length ? named : PACKAGES

const NONE: Maybe<never> = { form: 'none' }

function profileFile(
  source: TokenSource,
  resolver: ProjectResolver,
  reader: RoleReader,
  finder: DeckFinder,
  parsed: ParseMemo,
  profile: InferProfile,
): void {
  const request = projectRequestFor(source.file, source.text, resolver, reader, '', finder)
  request.hands = { form: 'some', value: memoHands(resolver, parsed) }
  const state = freshCompileState()
  const reading = readingOf(request, state)
  const loaded = loadGraph(source, reading)

  if (loaded.refused.form === 'some') {
    return
  }

  const graph = loaded.graph
  const parseFn = (unit: TokenSource) => parseRemembered(parsed, { file: unit.file, text: unit.text })
  const templateSet = graphTemplates(graph.sources, parseFn)
  let program: Statement[] = []
  const twins: Twin[] = []
  const roots: string[] = []

  for (const unit of graph.sources) {
    const foundRole = roleOf(reader, unit.file)
    const unitRole = foundRole.form === 'some' ? foundRole.value : undefined
    const milled = millUnit(unit, parseFn, templateSet.templates, unitRole, leanOf(reader, unit.file))

    if (!milled.ok) {
      return
    }

    const stamped = stampModule(milled.program ?? [], unit.file)

    for (const stmt of stamped) {
      program.push(stmt)

      if (unit.file === source.file && (stmt.form === 'function' || stmt.form === 'record-type')) {
        roots.push(stmt.name)
      }
    }

    for (const twin of milled.twins ?? []) {
      twins.push(twin)
    }
  }

  program = deriveMarks(program, new Map<string, boolean>()).program
  const given = givenOf(request, state)
  const input: ProgramInput = {
    program,
    file: source.file,
    hasRoots: true,
    roots,
    merged: true,
    hasModules: false,
    raw: false,
    env: '',
    hasEnv: false,
    treeShake: graph.treeShake,
    wantRoll: 'no_roll',
    scopes: graph.scopes,
    hasSelected: false,
    expose: false,
    twins,
    choices: [],
    library: false,
    naming: source.file,
    scoped: false,
    emitOnly: [],
    renderFile: '',
    cover: graph.cover,
    sources: graph.sources,
  }
  const run = startRun(input, given)
  const gateIn: GateGiven = {
    hasRoots: input.hasRoots,
    treeShake: input.treeShake,
    env: input.env,
    hasEnv: input.hasEnv,
    naming: input.naming,
    renderFile: input.renderFile,
    scopes: input.scopes,
    deckOf: given.deckOf,
    scoped: input.scoped,
    emitOnly: input.emitOnly,
    hasSelected: input.hasSelected,
    expose: input.expose,
    twins: input.twins,
    choices: input.choices,
    sources: input.sources,
  }
  const gated = programGate(run, gateIn)

  if (gated.refused.form === 'some') {
    return
  }

  const groups = new Map<string, string[]>()

  for (const group of run.overloadGroups) {
    groups.set(group.name, group.members)
  }

  const start = performance.now()

  try {
    inferProgram(run.program, source.file, true, NONE, given.switches, { form: 'some', value: profile }, groups)
  } finally {
    profile.checks += 1
    profile.checkMs += performance.now() - start
  }
}

const rows: string[][] = [['package', 'files', 'check ms', 'generalizes', 'generalize ms', 'share', 'walked each']]
const total: InferProfile = { checks: 0, checkMs: 0, generalizes: 0, generalizeMs: 0, walked: 0 }

for (const pkg of packages) {
  const root = path.resolve(REPO, pkg)
  const resolver = makeProjectResolver(root)
  const finder = makeDeckFinder()
  const reader = makeRoleReader(root)
  const parsed = freshParseMemo(2048)

  const sources = findTreeFiles(root, 'node', root).flatMap(file => {
    const foundRole = roleOf(reader, file)
    const role = foundRole.form === 'some' ? foundRole.value : ''
    const unit = buildable(file, readFileSync(file, 'utf8'), role)

    return unit.form === 'refused' || role === 'mill' ? [] : [{ file, text: unit.text }]
  })

  const profile: InferProfile = { checks: 0, checkMs: 0, generalizes: 0, generalizeMs: 0, walked: 0 }

  for (const source of sources) {
    try {
      profileFile(source, resolver, reader, finder, parsed, profile)
    } catch {
      // a file that crashes the compiler is the gate's to report, not this measurement's
    }
  }

  for (const key of Object.keys(total) as (keyof InferProfile)[]) {
    total[key] += profile[key]
  }

  rows.push(row(pkg.replace(`${TERM}/`, ''), sources.length, profile))
}

rows.push(row('all', rows.slice(1).reduce((sum, r) => sum + Number(r[1]), 0), total))

function row(name: string, files: number, p: InferProfile): string[] {
  return [
    name,
    String(files),
    p.checkMs.toFixed(0),
    String(p.generalizes),
    p.generalizeMs.toFixed(1),
    p.checkMs > 0 ? `${((p.generalizeMs / p.checkMs) * 100).toFixed(2)}%` : '0%',
    p.generalizes > 0 ? (p.walked / p.generalizes).toFixed(0) : '0',
  ]
}

const widths = rows[0]!.map((_, i) => Math.max(...rows.map(r => r[i]!.length)))

for (const r of rows) {
  console.log(r.map((cell, i) => (i === 0 ? cell.padEnd(widths[i]!) : cell.padStart(widths[i]!))).join('  '))
}
