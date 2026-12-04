// `term test` AT A WORKSPACE (decision 022 T5 part 3 as decision 134 amends it, item 0159). A deck.tree with `deck ./x`
// members runs every member's tests, each with that member as its project root, in one process and one --jobs pool:
//
//   - test folders are `code/` plus each `test <dir>` the manifest declares, else `test/`
//   - members are collected recursively, each once by its real path (a repeated line, a member naming another back,
//     a member with no deck.tree)
//   - each file's counts equal a run inside its member, printed paths and the filter are from the invocation root
//   - each file's seconds are kept in its own member's cache, by its path from that member
//   - each member's session turns once a round (decision 097 per session)
//
// Run: npx tsx test/call/test-workspace.ts
// A draft's emitted test-command module may stand in for the port (TEST_COMMAND_MODULE, an absolute path).

import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tempDir } from '../temp'
import { LINE } from './cli'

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

const root = realpathSync(tempDir('test-workspace-'))
const write = (path: string, text: string): void => {
  mkdirSync(dirname(join(root, path)), { recursive: true })
  writeFileSync(join(root, path), text)
}

// the workspace: its own `spec` folder, two members named three times over, and one with no deck.tree
write('deck.tree', 'deck @probe/workspace\n  mark <0.0.1>\n  deck ./one\n  deck ./two\n  deck ./two\n  deck ./gone\n  test ./spec\n')
write('spec/top.tree', 'test <the workspace holds>\n  want hold, is-equal(1, 1)\n')
write('gone/test/never.tree', 'test <a folder with no deck.tree is no member>\n  want hold, is-equal(1, 1)\n')
// one: code beside its tests, and a line back to two, which is collected once
write('one/deck.tree', 'deck @probe/one\n  mark <0.0.1>\n  deck ../two\n')
write('one/code/base.tree', 'task double\n  take n, like number\n  like number\n  send back, multiply(n, 2)\n')
write(
  'one/test/a.tree',
  'load ../code/base\n  find double\n\ntest <one doubles two>\n  want hold, is-equal(double(2), 4)\n\ntest <one doubles three>\n  want hold, is-equal(double(3), 6)\n',
)
// two: a declared `checks` folder, so its `test` folder is not walked, and a test beside its code
write('two/deck.tree', 'deck @probe/two\n  mark <0.0.1>\n  test ./checks\n')
write('two/checks/b.tree', 'test <two checks>\n  want hold, is-equal(2, 2)\n')
write('two/code/inline.tree', 'test <two inline>\n  want hold, is-equal(3, 3)\n\ntest <two inline again>\n  want hold, is-equal(4, 4)\n')
write('two/test/ignored.tree', 'test <never collected: two declares checks>\n  want hold, is-equal(1, 2)\n')

type Item = { kind?: string; verb?: string; subject?: string; counts?: Record<string, number> }

const run = (cwd: string, ...args: string[]): { code: number | null; out: string; items: Item[] } => {
  const ran = spawnSync('node', [LINE, 'test', ...args, '--log', 'json'], { cwd, encoding: 'utf8', timeout: 600_000 })
  const out = `${ran.stdout}${ran.stderr}`
  const items: Item[] = []
  for (const line of out.split('\n')) {
    if (!line.startsWith('{')) continue
    try {
      items.push(JSON.parse(line) as Item)
    } catch {
      // a line that is not an item
    }
  }
  return { code: ran.status, out, items }
}

// each file's item, `<subject> <counts>`, its subject prefixed as the workspace prints it
const perFile = (items: Item[], prefix = ''): string[] =>
  items
    .filter(item => item.kind === 'step' && item.verb === 'test')
    .map(item => `${prefix}${item.subject} ${JSON.stringify(item.counts)}`)
    .sort()

const whole = run(root, '--jobs', '2')
ok('the workspace run passes', whole.code === 0, whole.out)
const subjects = perFile(whole.items).map(line => line.split(' ')[0])
const expected = ['one/test/a.tree', 'spec/top.tree', 'two/checks/b.tree', 'two/code/inline.tree']
ok('every member file once, from the invocation root, nothing undeclared', subjects.join(' ') === expected.join(' '), subjects.join(' '))

const one = run(join(root, 'one'), '--jobs', '2')
const two = run(join(root, 'two'), '--jobs', '2')
ok('each member passes alone', one.code === 0 && two.code === 0, `${one.out}\n${two.out}`)
// one names ../two, so a run inside one is a workspace of one and two: its own files are those under test/
const alone = [...perFile(one.items, 'one/').filter(line => line.startsWith('one/test/')), ...perFile(two.items, 'two/')].sort()
const inWorkspace = perFile(whole.items).filter(line => !line.startsWith('spec/'))
ok('per-file counts equal the runs inside each member', alone.join('\n') === inWorkspace.join('\n'), `${alone.join(' | ')} against ${inWorkspace.join(' | ')}`)
const close = (items: Item[]): Record<string, number> | undefined => items.find(item => item.kind === 'close')?.counts
ok('the totals count 6 tests', JSON.stringify(close(whole.items)).includes('6'), JSON.stringify(close(whole.items)))

// the filter is from the invocation root
const filtered = run(root, 'two/checks/b.tree')
ok('a filter from the invocation root runs that one file', filtered.code === 0 && perFile(filtered.items).length === 1 && perFile(filtered.items)[0]!.startsWith('two/checks/b.tree '), filtered.out)

// the seconds of each file are kept in its own member's cache, by its path from that member
const seconds = (member: string): Record<string, Record<string, number>> => {
  const file = join(root, member, '.base', '@term', 'code', 'cache', 'test', 'seconds.json')
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, Record<string, number>>) : {}
}
ok('one keeps test/a.tree', typeof seconds('one').node?.['test/a.tree'] === 'number', JSON.stringify(seconds('one')))
ok('two keeps checks/b.tree and code/inline.tree', ['checks/b.tree', 'code/inline.tree'].every(rel => typeof seconds('two').node?.[rel] === 'number'), JSON.stringify(seconds('two')))
ok('the workspace keeps only its own spec/top.tree', Object.keys(seconds('.').node ?? {}).join(' ') === 'spec/top.tree', JSON.stringify(seconds('.')))

// one turn per member per round, in one process
process.env.TERM_CACHE_HOME = join(root, '.store')
const { callTest, readLastTestTurns } = (await import(
  process.env.TEST_COMMAND_MODULE ?? '@term/call/host/port/code/work/testing/test-command'
)) as {
  callTest: (input: Record<string, unknown>) => Promise<void>
  readLastTestTurns: () => { rounds: number; turns: number; members: number }
}
const was = process.exitCode
await callTest({ root, filter: undefined, merged: false, case: undefined, env: undefined, ride: false, update: false, jobs: '2' })
const turns = readLastTestTurns()
ok('in process: the run passed', (process.exitCode ?? 0) === 0, `exit ${process.exitCode}`)
ok('three roots built, one round, one turn each', turns.members === 3 && turns.rounds === 1 && turns.turns === 3, JSON.stringify(turns))
process.exitCode = was

console.log(`\ntest-workspace: ${pass} pass, ${fail} fail`)
process.exit(fail > 0 ? 1 : 0)
