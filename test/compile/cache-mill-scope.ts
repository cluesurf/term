// A MILL CHANGE REBUILDS THE OUTPUT (item term-self-host-001-0343). The output kind's version must move whenever the
// mill kind's does, or an output entry built by the old mill is served. compile.ts reaches the mill only through
// ports: unit-mill.tree docks compile/mill.ts, and minting.tree docks the baked code-role grammar
// (compile/mill-grammar.tree's port), so the scope walk must follow an emitted port's dock imports.
//
// For each mill file below, the test touches it (its mtime only, restored after; the version is a stat of each scoped
// file), asks a fresh process for every kind's version, and checks that mill and output both moved. Then it builds a
// program under the old versions twice (a miss, then a hit) and once under the new ones, which must miss output and
// answer the same.
//
// Run: npx tsx test/compile/cache-mill-scope.ts

import { spawnSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { compile } from '@term/make/code/compile/compile'
import { CompileCache } from '@term/make/code/compile/cache'
import {
  compilerVersions,
  sharedCacheStore,
} from '@term/call/code/cache-store'
import { cacheScope } from '@term/make/code/compile/cache-scope'

const CACHE_SCOPE: Record<string, string[]> = Object.fromEntries(cacheScope())

if (process.argv.includes('--versions')) {
  process.stdout.write(JSON.stringify(compilerVersions()))
  process.exit(0)
}

let pass = 0
let fail = 0

function ok(name: string, cond: boolean, info = ''): void {
  if (cond) {
    pass++
    console.log(`ok    ${name}`)
  } else {
    fail++
    console.log(`FAIL  ${name}  ${info}`)
  }
}

const TERM = process.cwd()

// mill files in the live mill cache scope: the grammar text and port, the mill engine, and its runner source and port
const MILL_FILES = [
  'deck/make/code/compile/mill-grammar.tree',
  'deck/make/host/port/code/compile/mill-grammar.ts',
  'deck/make/code/compile/minting.tree',
  'deck/make/code/compile/mill-running.tree',
  'deck/make/host/port/code/compile/mill-running.ts',
]

function versionsNow(): Record<string, string> {
  const run = spawnSync(
    process.execPath,
    [...process.execArgv, process.argv[1]!, '--versions'],
    {
      cwd: TERM,
      encoding: 'utf8',
    },
  )

  if (run.status !== 0) {
    throw new Error(`versions child failed: ${run.stderr}`)
  }

  return JSON.parse(run.stdout) as Record<string, string>
}

const output = new Set(CACHE_SCOPE['output'] ?? [])
const escaped = (CACHE_SCOPE['mill'] ?? []).filter(
  file => !output.has(file),
)
ok(
  'every mill-scope file is in the output scope',
  escaped.length === 0,
  escaped.join(', '),
)

for (const file of MILL_FILES) {
  ok(
    `${file} is in the mill scope`,
    (CACHE_SCOPE['mill'] ?? []).includes(file),
  )
}

const SOURCE = `
task double
  take n, like number
  like number
  send back
    call multiply
      read n
      code 2
`

const work = fs.mkdtempSync(
  path.join(os.tmpdir(), 'term-cache-mill-scope-'),
)
const main = path.join(work, 'main.tree')
fs.writeFileSync(main, SOURCE)
const local = path.join(work, 'local')
const shared = path.join(work, 'shared')
fs.mkdirSync(local, { recursive: true })
fs.mkdirSync(shared, { recursive: true })

function build(versions: Record<string, string>): {
  cache: CompileCache
  ok: boolean
  text: string
} {
  const forKind = (kind: string): string => versions[kind] ?? ''
  const cache = new CompileCache(
    sharedCacheStore(local, shared, forKind),
    forKind,
  )
  const result = compile({ file: main, text: SOURCE }, { cache })

  return {
    cache,
    ok: result.ok,
    text: result.ok ? result.typescript : '',
  }
}

const mtimes = new Map(
  MILL_FILES.map(file => [
    file,
    Math.floor(fs.statSync(path.join(TERM, file)).mtimeMs),
  ]),
)
const before = versionsNow()
const first = build(before)
ok('the program compiles', first.ok)
const again = build(before)
ok(
  'an unchanged compiler hits',
  again.cache.misses === 0 &&
    again.cache.hits + again.cache.diskHits > 0,
  `${again.cache.misses} misses`,
)

try {
  for (const file of MILL_FILES) {
    const full = path.join(TERM, file)
    const stat = fs.statSync(full)
    const was = before

    try {
      // one second past the latest of now and the old mtime, so the stat must differ
      const at = new Date(Math.max(Date.now(), stat.mtimeMs) + 1000)
      fs.utimesSync(full, stat.atime, at)
      const now = versionsNow()

      ok(
        `touching ${file} moves the mill version`,
        now['mill'] !== was['mill'],
      )
      ok(
        `touching ${file} moves the output version`,
        now['output'] !== was['output'],
      )

      const rebuilt = build(now)
      ok(
        `touching ${file} rebuilds the output`,
        rebuilt.cache.misses > 0,
        `${rebuilt.cache.misses} misses`,
      )
      ok(
        `touching ${file} builds the same answer`,
        rebuilt.text === first.text,
      )
    } finally {
      // never stat.mtime: that Date is mtimeMs ROUNDED to the millisecond, and the version reads Math.floor(mtimeMs), so
      // a file last written at a fraction of .5 or more (a port just rebuilt) came back one millisecond later and every
      // version moved (item term-self-host-001-0527). The middle of its own millisecond floors the same through
      // utimes' seconds-as-a-double, which no fraction nearer the edge of the millisecond does
      fs.utimesSync(
        full,
        stat.atime,
        (Math.floor(stat.mtimeMs) + 0.5) / 1000,
      )
    }
  }
} finally {
  fs.rmSync(work, { recursive: true, force: true })
}

// the files themselves, not the versions: another session's edit to any scoped file moves a version too
const moved = MILL_FILES.filter(
  file =>
    Math.floor(fs.statSync(path.join(TERM, file)).mtimeMs) !==
    mtimes.get(file),
)
ok(
  'every touched mtime is restored',
  moved.length === 0,
  moved.join(', '),
)

console.log(`\ncache-mill-scope: ${pass} passed, ${fail} failed`)

if (fail > 0) {
  process.exitCode = 1
}
