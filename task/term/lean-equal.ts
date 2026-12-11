// Longhand and concise compile to the same program, held over every code `.term` file that exists (self-hosting-0013,
// H2 in note/project/term/self-host/03-lean.md).
//
// WHY A CORPUS. Concise syntax is Term 3.5.0's default. Every defect so far was found by a real file held against
// another implementation ("a worked example only carries the shapes its author thought of", lean.md), so this takes
// every code-role file somebody already wrote, converts it with `task/term/lean-convert.ts`, and requires the original
// and converted spellings to emit the exact same bytes under concise-default compilation (or from `mark base` baseline
// with `--from-base`).
//
// WHAT IS COMPARED. The emitted TypeScript, and with `--rust` the emitted Rust too. Spans are not compared because
// the concise file has fewer lines, so `program-json` would differ on every node; the emitted code carries no spans.
// Only the ENTRY file is converted: imported modules use each package's actual role lean setting (default `true`,
// `false` only on `mark base`), so a difference is about the entry.
//
// WHAT A RESULT MEANS.
//   equal      the two spellings emit the same bytes
//   differ     both compile and the output differs: a concise defect, or a converter rule that is wrong
//   lean-fail  the original compiles and the converted does not: the same, louder
//   skip       not a code-role file (`mill`, `host`, `data`, `mark draft`, `mark base`), or original does not compile
//
//   pnpm term:lean-equal                       every corpus, TypeScript only
//   pnpm term:lean-equal --rust                 also the Rust
//   pnpm term:lean-equal --from-base            compare `lean=false` baseline against `lean=true` converted
//   pnpm term:lean-equal --only deck/cli        one corpus, or any path substring
//   pnpm term:lean-equal --show 5               print the first five differences in full
//
// Reports and writes nothing. Exits 1 on any differ or lean-fail.

import { existsSync, readFileSync, readdirSync, lstatSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { compileText, emitTypescript } from '@term/compiler/host/port/code/compile/program-entry'
import { emitRust as emitRustPort } from '@term/compiler/host/port/code/compile/rust-program'
import { isDataFile } from '@term/compiler/host/port/code/compile/host-data'
import { makeProjectResolver } from '@term/cli/host/port/code/work/build/project-resolving'
import { leanOf as roleLeanOf, makeRoleReader, roleOf } from '@term/cli/host/port/code/work/build/role-reading'
import { memoHands, projectRequest } from '@term/cli/host/port/code/work/build/project-compiling'
import { freshParseMemo } from '@term/compiler/host/port/code/compile/loading-parses'
import type { CompileCache } from '@term/compiler/host/port/code/compile/cache-store'
import { projectCache } from '@term/cli/host/port/code/work/cache/compile-store'
import { compileCacheClean, compileCacheState } from '@term/cli/host/port/code/work/cache/node-compile-cache'
import { toLean } from './lean-convert'
import { TERM_ROOT, parentPaths } from './root'

const emitRust = (program: Parameters<typeof emitRustPort>[0]): string =>
  emitRustPort(program, [], false, reason => {
    throw new Error(reason)
  })

// ONE PARSE MEMO FOR THE WHOLE RUN. Every file compiles its import closure twice, and without a shared memo the
// stdlib closure was re-parsed for every file: ten files a minute over the stdlib's 872. Keyed by text, so the
// converted entry file and its original twin never share an entry.
const parsed = freshParseMemo(2048)

// and the project's build cache, one per package, exactly what `term build` uses, so each imported module is milled
// once rather than twice per file. Its keys carry the text and the lean flag (`#lean`, compile/compile.ts), so a
// concise entry can never be served a verbose twin's answer.
const caches = new Map<string, { state: CompileCache; clean: (file: string) => boolean }>()
const readers = new Map<string, ReturnType<typeof makeRoleReader>>()

function cacheOf(root: string): { state: CompileCache; clean: (file: string) => boolean } {
  const known = caches.get(root)

  if (known) {
    return known
  }

  const box = projectCache(root)
  const made = { state: compileCacheState(box), clean: compileCacheClean(box) }
  caches.set(root, made)

  return made
}

function readerOf(root: string): ReturnType<typeof makeRoleReader> {
  const known = readers.get(root)

  if (known) {
    return known
  }

  const made = makeRoleReader(root)
  readers.set(root, made)

  return made
}

// Names the compiler derives from a SOURCE POSITION, which a concise file moves by having fewer lines. They are
// deterministic and carry no meaning, so they are compared with the position taken out: `walk-head-94-2` (a walk's
// sequence held in a local, compile/mint-bridge.ts) emits as `walkHead942`.
function positionless(text: string): string {
  return text
    .replace(/\bwalkHead\d+\b/g, 'walkHead#')
    .replace(/\bwalk_head_\d+_\d+\b/g, 'walk_head_#')
    .replace(/\.(term|tree):\d+/g, '.$1:#')
}

// run from the Term root, the way every other term task is
const TERM = TERM_ROOT
const HOME = TERM_ROOT

const CORPORA = [
  join(TERM, 'deck/compiler/code'),
  join(TERM, 'deck/cli/code'),
  join(TERM, 'deck/base/code'),
  join(TERM, 'deck/data/code'),
  join(TERM, 'deck/application/code'),
  join(TERM, 'deck/interface/code'),
  join(TERM, 'deck/native/code'),
  join(TERM, 'deck/package/code'),
  join(TERM, 'deck/platform/code'),
  join(TERM, 'deck/language-server/code'),
  join(TERM, 'deck/audit/code'),
  join(TERM, 'deck/benchmark'),
  join(TERM, 'deck/test/code'),
  join(TERM, 'deck/grammar/code'),
  join(TERM, 'task'),
  ...parentPaths('deck/zone/code'),
]

const argv = process.argv.slice(2)
const rust = argv.includes('--rust')
const fromBase = argv.includes('--from-base')
const onlyAt = argv.indexOf('--only')
const only = onlyAt >= 0 ? argv[onlyAt + 1] : undefined
const showAt = argv.indexOf('--show')
const show = showAt >= 0 ? Number(argv[showAt + 1]) : 3

const SKIP = new Set(['node_modules', 'host', '.base', 'tmp', 'link', 'target', '.build', 'test'])
const SKIP_FILES = new Set([
  'draft.term',
  'draft.tree',
  'role.term',
  'role.tree',
  'deck.term',
  'deck.tree',
  'mine.term',
  'mine.tree',
  'mint.term',
  'mint.tree',
])

function trees(dir: string, out: string[]): void {
  if (!existsSync(dir)) {
    return
  }

  // a draft.term shelves its directory and everything under it
  if (existsSync(join(dir, 'draft.term')) || existsSync(join(dir, 'draft.tree'))) {
    return
  }

  for (const name of readdirSync(dir).sort()) {
    if (SKIP.has(name) || name.endsWith('-cache')) {
      continue
    }

    const full = join(dir, name)
    const stat = lstatSync(full)

    if (stat.isSymbolicLink()) {
      continue
    }

    if (stat.isDirectory()) {
      trees(full, out)
    } else if ((name.endsWith('.term') || name.endsWith('.tree')) && !SKIP_FILES.has(name)) {
      out.push(full)
    }
  }
}

// the package a file builds in: the nearest directory above it with a deck.term
function rootOf(file: string): string {
  let dir = dirname(file)

  while (dir !== dirname(dir)) {
    if (existsSync(join(dir, 'deck.term')) || existsSync(join(dir, 'deck.tree'))) {
      return dir
    }

    dir = dirname(dir)
  }

  return dirname(file)
}

function isNonCodeFile(file: string, text: string, root: string): boolean {
  const head = text.slice(0, 2000)

  if (/^(mark|note) draft\s*$/m.test(head)) {
    return true
  }

  if (!fromBase && /^mark base\s*$/m.test(head)) {
    return true
  }

  if (/^(mine|mint)\b/m.test(head)) {
    return true
  }

  const reader = readerOf(root)

  try {
    const role = roleOf(reader, file)

    if (role.form === 'some') {
      if (role.value !== 'code') {
        return true
      }
    } else if (isDataFile({ file, text })) {
      return true
    }

    if (!fromBase && !roleLeanOf(reader, file)) {
      return true
    }
  } catch {
    return false
  }

  return false
}

type Emit = { ok: true; ts: string; rs?: string } | { ok: false; why: string }

function emit(file: string, text: string, root: string, lean: boolean): Emit {
  const resolver = makeProjectResolver(root, 'node')
  // the role a file is read in, exactly as `term build` passes it: without it the CONTENT rule decides, and a file
  // of `host` constants whose `text '...'` concise drops reads as a data file instead of the code its role says it is
  const reader = readerOf(root)

  try {
    const cache = cacheOf(root)
    const nodeRequest = projectRequest(file, text, resolver, reader)
    // imported modules keep each package's actual role lean setting (default `true`, `false` only on `mark base`)
    const baseLeanOf = nodeRequest.leanOf
    const leanOf = (unit: string) => (unit === file ? lean : baseLeanOf(unit))
    const hands = memoHands(resolver, parsed)
    hands.clean = cache.clean
    nodeRequest.hands = { form: 'some', value: hands }
    nodeRequest.cache = { form: 'some', value: cache.state }
    nodeRequest.leanOf = leanOf
    const node = compileText(nodeRequest)

    if (!node.ok) {
      return { ok: false, why: node.diagnostics.slice(0, 2).map(d => `${d.name}: ${d.message}`).join(' | ') }
    }

    const ts = positionless(emitTypescript(node))

    if (!rust) {
      return { ok: true, ts }
    }

    const rustResolver = makeProjectResolver(root, 'rust')
    const rustRequest = projectRequest(file, text, rustResolver, reader)
    const rustHands = memoHands(rustResolver, parsed)
    rustHands.clean = cache.clean
    rustRequest.hands = { form: 'some', value: rustHands }
    rustRequest.cache = { form: 'some', value: cache.state }
    rustRequest.env = 'rust'
    rustRequest.leanOf = leanOf
    const native = compileText(rustRequest)

    if (!native.ok) {
      return { ok: false, why: `rust: ${native.diagnostics.slice(0, 2).map(d => `${d.name}: ${d.message}`).join(' | ')}` }
    }

    return { ok: true, ts, rs: positionless(emitRust(native.program)) }
  } catch (cause) {
    return { ok: false, why: `threw ${String(cause).split('\n')[0]}` }
  }
}

// the first line where two texts part, with a little context
function firstDiff(a: string, b: string): string {
  const x = a.split('\n')
  const y = b.split('\n')

  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if (x[i] !== y[i]) {
      return `line ${i + 1}\n      orig: ${(x[i] ?? '<end>').slice(0, 150)}\n      lean: ${(y[i] ?? '<end>').slice(0, 150)}`
    }
  }

  return 'identical'
}

function main(): void {
  const files: string[] = []

  for (const corpus of CORPORA) {
    trees(corpus, files)
  }

  const chosen = only ? files.filter(file => file.includes(only)) : files
  const tally = { equal: 0, differ: 0, leanFail: 0, skip: 0, untouched: 0 }
  const bad: string[] = []
  const baselineLean = !fromBase

  console.log(
    `term lean-equal: ${chosen.length} files, TypeScript${rust ? ' and Rust' : ''}${fromBase ? ' (from-base)' : ''}`,
  )

  let at = 0

  for (const file of chosen) {
    at++
    const started = Date.now()
    const text = readFileSync(file, 'utf8')

    // progress on stderr, one line a file, so a long run shows where it is and a file that hangs names itself
    process.stderr.write(`  [${at}/${chosen.length}] ${relative(HOME, file)}\n`)

    const slow = (): void => {
      const took = Date.now() - started

      if (took > 30_000) {
        bad.push(`  SLOW ${relative(HOME, file)} took ${Math.round(took / 1000)}s`)
      }
    }

    const root = rootOf(file)

    if (isNonCodeFile(file, text, root)) {
      tally.skip++
      continue
    }

    const converted = toLean({ file, text })

    if (!converted.ok) {
      tally.skip++
      continue
    }

    if (Object.values(converted.count).every(n => n === 0)) {
      tally.untouched++
      continue
    }

    const baseline = emit(file, text, root, baselineLean)

    if (!baseline.ok) {
      tally.skip++
      continue
    }

    const lean = emit(file, converted.text, root, true)
    const name = relative(HOME, file)

    slow()

    if (!lean.ok) {
      tally.leanFail++
      bad.push(`  LEAN-FAIL ${name}\n      ${lean.why.slice(0, 300)}`)
      continue
    }

    if (lean.ts !== baseline.ts) {
      tally.differ++
      bad.push(`  DIFFER ts ${name}\n      ${firstDiff(baseline.ts, lean.ts)}`)
      continue
    }

    if (rust && lean.rs !== baseline.rs) {
      tally.differ++
      bad.push(`  DIFFER rs ${name}\n      ${firstDiff(baseline.rs ?? '', lean.rs ?? '')}`)
      continue
    }

    tally.equal++
  }

  console.log('')

  for (const line of bad.slice(0, show)) {
    console.log(line)
  }

  if (bad.length > show) {
    console.log(`  ... and ${bad.length - show} more (--show <n>)`)
  }

  console.log('')
  console.log(
    `term lean-equal: ${tally.equal} equal, ${tally.differ} differ, ${tally.leanFail} lean-fail, ${tally.untouched} nothing to convert, ${tally.skip} skipped`,
  )

  if (tally.differ + tally.leanFail > 0) {
    process.exitCode = 1
  }
}

main()
