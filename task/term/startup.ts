// How long `term` takes to start, per invocation, against the budget in note/project/term/self-host/07-the-binary.md.
//
// THE NUMBER THIS EXISTS FOR. The native binary is meant to answer `--help` in under 10 ms, and that is a measurement
// or it is a hope. Measured on 2026-10-02 the node build took 150 to 180 ms for the same answer, about 120 ms of it
// spent loading host/line.js before any work started. This records that baseline now, so every later phase (the split
// bundle in P1, the native binary in P10) is held against a number taken before it, not against memory.
//
// WHAT IT TIMES. Wall clock from spawn to exit, which is what a person waiting at a prompt feels. Each invocation runs
// twice to warm the file cache and then RUNS times, and the median and the 95th percentile are reported. A minimum is
// not reported: it is the number most flattering to a regression.
//
// WHAT IT RUNS. By default the shipped node build (`node host/line.js`). `--bin <path>` times a native binary instead,
// and then the budget is enforced: a median or p95 over budget fails. The node build has no budget, because it is the
// baseline the budget is measured against.
//
// A ROW THE NATIVE BUILD FORWARDS (07 "Forwarding, during the transition", item term-self-host-001-0162). A verb whose
// closure is not yet native runs `node <install>/host/line.js` with the same words, so its time is node's, never the
// native binary's. Each row is asked once with a `node` on the PATH that only exits 97: a row that exits 97 forwarded,
// and is marked `forwarded`, timed for the record but never held to the budget. The build's own record
// (host/native/build.json beside the binary, `pnpm term:native-verbs`) is read beside it, and a row where the two
// disagree is named.
//
// `--make` adds a no-op `term make --trees` on the stdlib, five runs. It is off by default because the first run of it
// may be a real build. `--commit` writes the result to note/project/term/self-host/startup.json, under `node` or
// `native` by what was timed, the other kept as it was. `--note <text>` writes the conditions of the run beside it
// (quiet machine, on battery, under load), and the load average at the start is written with it.
//
//   pnpm term:startup
//   pnpm term:startup --bin /path/to/term
//   pnpm term:startup --bin host/native/term --make --commit --note "<conditions>"

import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { loadavg, tmpdir } from 'node:os'
import { delimiter, dirname, join, resolve } from 'node:path'
import { CALLER_CWD, TERM_ROOT, parentRoot } from './root'

const TERM = TERM_ROOT
const BASE = join(TERM, 'deck/base')
const OUT = (): string => join(parentRoot(), 'note/project/term/self-host/startup.json')

const argv = process.argv.slice(2)
const binAt = argv.indexOf('--bin')
const bin = binAt >= 0 ? resolve(CALLER_CWD, argv[binAt + 1]!) : undefined
const withMake = argv.includes('--make')
const commit = argv.includes('--commit')
// the conditions of the run, written into the record: a number taken under load is not a baseline
const noteAt = argv.indexOf('--note')
const note = noteAt >= 0 ? argv[noteAt + 1] : undefined

const RUNS = 20
const WARM = 2
// what the stand-in `node` exits with: a row that answers it forwarded
const FORWARD_CODE = 97
const EMPTY = mkdtempSync(join(tmpdir(), 'term-startup-empty-'))

type Case = {
  name: string
  args: string[]
  cwd: string
  runs: number
  // median and p95 budgets in ms, enforced only on a native binary
  budget: [number, number]
}

const CASES: Case[] = [
  { name: '--version', args: ['--version'], cwd: TERM, runs: RUNS, budget: [3, 5] },
  { name: '--help', args: ['--help'], cwd: TERM, runs: RUNS, budget: [5, 10] },
  { name: 'make --help', args: ['make', '--help'], cwd: TERM, runs: RUNS, budget: [5, 10] },
  { name: 'unknown verb', args: ['nonesuch'], cwd: TERM, runs: RUNS, budget: [5, 10] },
  // compiler-free: prints the shell completion script and touches no project
  { name: 'fill', args: ['fill'], cwd: TERM, runs: RUNS, budget: [10, 15] },
  // the verbs the native term runs itself (item term-self-host-001-1409), each a compiler-free verb on a small input
  // that leaves the disk as it found it: halt on a port nothing serves, mind listing, wake refused its folder
  { name: 'halt -p 59997', args: ['halt', '-p', '59997'], cwd: TERM, runs: RUNS, budget: [10, 15] },
  { name: 'mind', args: ['mind'], cwd: TERM, runs: RUNS, budget: [10, 15] },
  { name: 'wake /dev/null/demo', args: ['wake', '/dev/null/demo'], cwd: TERM, runs: RUNS, budget: [10, 15] },
  // feed, native since item term-self-host-001-1381: it refuses and names `term boot` (exit 2), serving nothing
  { name: 'feed', args: ['feed'], cwd: TERM, runs: RUNS, budget: [10, 15] },
  // note, native since item term-self-host-001-1523 (its line item 1504): the Term root's own deck.tree, read only
  { name: 'note', args: ['note'], cwd: TERM, runs: RUNS, budget: [10, 15] },
  // move, native since item term-self-host-001-1523 (its line item 1410): a target that names nothing is refused,
  // deck.tree left as it was
  { name: 'move nope', args: ['move', 'nope'], cwd: TERM, runs: RUNS, budget: [10, 15] },
  // wash, native since item term-self-host-001-1505: a target that names nothing is refused, nothing removed
  { name: 'wash nope', args: ['wash', 'nope'], cwd: TERM, runs: RUNS, budget: [10, 15] },
  // link and scan, native since items term-self-host-001-1411 and 1412: fast non-mutating refusals
  { name: 'link --toss', args: ['link', '--toss'], cwd: TERM, runs: RUNS, budget: [10, 15] },
  { name: 'scan missing', args: ['scan', 'missing.tree'], cwd: TERM, runs: RUNS, budget: [10, 15] },
  // make and work, native since items term-self-host-001-1414 and 1415: fast non-mutating refusals
  { name: 'make demo.tree', args: ['make', 'demo.tree'], cwd: TERM, runs: RUNS, budget: [10, 15] },
  { name: 'work --help', args: ['work', '--help'], cwd: TERM, runs: RUNS, budget: [5, 10] },
  // final 9 native verbs, items term-self-host-001-1413 and 1416: fast non-mutating refusals in empty/root dirs
  { name: 'load --offline', args: ['load', '--offline'], cwd: EMPTY, runs: RUNS, budget: [10, 15] },
  { name: 'save', args: ['save'], cwd: EMPTY, runs: RUNS, budget: [10, 15] },
  { name: 'toss', args: ['toss'], cwd: EMPTY, runs: RUNS, budget: [10, 15] },
  { name: 'seek', args: ['seek'], cwd: EMPTY, runs: RUNS, budget: [10, 15] },
  { name: 'host', args: ['host'], cwd: EMPTY, runs: RUNS, budget: [10, 15] },
  { name: 'test missing', args: ['test', 'missing.tree'], cwd: EMPTY, runs: RUNS, budget: [10, 15] },
  { name: 'boot missing', args: ['boot', 'missing.tree'], cwd: EMPTY, runs: RUNS, budget: [10, 15] },
  { name: 'hold missing', args: ['hold', 'missing.tree'], cwd: EMPTY, runs: RUNS, budget: [10, 15] },
  { name: 'knit', args: ['knit'], cwd: TERM, runs: RUNS, budget: [10, 15] },
]

if (withMake) {
  CASES.push({
    name: 'make, stdlib, no change',
    args: ['make', '--trees'],
    cwd: BASE,
    runs: 5,
    budget: [50, 80],
  })
}

function command(args: string[]): [string, string[]] {
  return bin ? [bin, args] : [process.execPath, [join(TERM, 'host/line.js'), ...args]]
}

function once(c: Case): number {
  const [file, args] = command(c.args)
  const start = process.hrtime.bigint()

  spawnSync(file, args, { cwd: c.cwd, stdio: 'ignore' })

  return Number(process.hrtime.bigint() - start) / 1e6
}

// a folder holding a `node` that only exits FORWARD_CODE, first on the PATH of the probe
function standInNode(): string {
  const dir = mkdtempSync(join(tmpdir(), 'term-startup-'))
  const node = join(dir, 'node')
  writeFileSync(node, `#!/bin/sh\nexit ${FORWARD_CODE}\n`)
  chmodSync(node, 0o755)
  return dir
}

// whether the native binary hands this row to the node build: one run with the stand-in node first on the PATH
function probeForwards(c: Case, standIn: string): boolean {
  const [file, args] = command(c.args)
  const env = { ...process.env, PATH: `${standIn}${delimiter}${process.env.PATH ?? ''}` }
  const ran = spawnSync(file, args, { cwd: c.cwd, stdio: 'ignore', env })
  return ran.status === FORWARD_CODE
}

// the build record's forwarded command lines ("term make", "term self list"), when the record sits beside the binary
function recordForwarded(): string[] | undefined {
  if (bin === undefined) return undefined
  const record = join(dirname(bin), 'build.json')
  if (!existsSync(record)) return undefined
  const read = JSON.parse(readFileSync(record, 'utf8')) as { forwarded?: string[] }
  return read.forwarded
}

// whether the record names the row's route: its words start with a forwarded line's words, and it asks no --help
function recordSaysForwards(c: Case, lines: string[]): boolean {
  if (c.args.includes('--help') || c.args.includes('--version')) return false
  return lines.some(line => {
    const words = line.split(' ').slice(1)
    return words.length > 0 && words.every((word, at) => c.args[at] === word)
  })
}

function percentile(sorted: number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)]!
}

type Verdict = 'within' | 'over' | 'forwarded' | 'baseline'

type Row = { name: string; median: number; p95: number; runs: number; budget: [number, number]; verdict: Verdict }

function main(): void {
  const rows: Row[] = []
  const load = loadavg().map(n => Number(n.toFixed(2)))
  const standIn = bin === undefined ? undefined : standInNode()
  const lines = recordForwarded()
  const disagree: string[] = []

  console.log(`term startup: ${bin ? bin : `node ${process.version}, host/line.js`}`)
  console.log(`load average at the start: ${load.join(' ')}`)
  console.log('')

  for (const c of CASES) {
    const forwards = standIn === undefined ? false : probeForwards(c, standIn)

    if (lines !== undefined && recordSaysForwards(c, lines) !== forwards) {
      disagree.push(`${c.name}: the run ${forwards ? 'forwarded' : 'answered natively'}, build.json says the opposite`)
    }

    for (let i = 0; i < WARM; i++) {
      once(c)
    }

    const times: number[] = []

    for (let i = 0; i < c.runs; i++) {
      times.push(once(c))
    }

    times.sort((a, b) => a - b)

    const median = percentile(times, 50)
    const p95 = percentile(times, 95)
    const verdict: Verdict =
      bin === undefined ? 'baseline' : forwards ? 'forwarded' : median > c.budget[0] || p95 > c.budget[1] ? 'over' : 'within'

    rows.push({ name: c.name, median, p95, runs: c.runs, budget: c.budget, verdict })

    console.log(
      `  ${verdict.padEnd(9)} ${c.name.padEnd(26)} median ${median.toFixed(1).padStart(7)} ms   p95 ${p95
        .toFixed(1)
        .padStart(7)} ms   runs ${String(c.runs).padStart(2)}   budget ${c.budget[0]} / ${c.budget[1]} ms`,
    )
  }

  const over = rows.filter(row => row.verdict === 'over').length
  const forwarded = rows.filter(row => row.verdict === 'forwarded').length

  console.log('')
  for (const line of disagree) console.log(`  DISAGREES ${line}`)
  console.log(
    bin === undefined
      ? 'term startup: node baseline, no budget enforced'
      : `term startup: ${rows.length - over - forwarded} within budget, ${over} over, ${forwarded} forwarded (timed as node, not held to the budget)`,
  )

  if (commit) {
    const record = {
      taken: new Date().toISOString(),
      ...(note ? { note } : {}),
      load,
      subject: bin ?? `node ${process.version} host/line.js`,
      platform: `${process.platform}-${process.arch}`,
      row: rows.map(({ name, median, p95, runs, budget, verdict }) => ({
        name,
        median: Number(median.toFixed(1)),
        p95: Number(p95.toFixed(1)),
        runs,
        budget,
        verdict,
      })),
    }

    // one record per subject: the node baseline stays when the native one is written, and the reverse. A file of the
    // older shape (one record at the top) is the node baseline
    const out = OUT()
    const kept: Record<string, unknown> = {}
    if (existsSync(out)) {
      const was = JSON.parse(readFileSync(out, 'utf8')) as Record<string, unknown>
      if ('row' in was) kept.node = was
      else Object.assign(kept, was)
    }
    kept[bin === undefined ? 'node' : 'native'] = record

    writeFileSync(out, `${JSON.stringify(kept, null, 2)}\n`)
    console.log(`wrote ${out}`)
  }

  if (over > 0 || disagree.length > 0) {
    process.exitCode = 1
  }
}

try {
  main()
} finally {
  rmSync(EMPTY, { recursive: true, force: true })
}
