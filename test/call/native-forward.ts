// A FORWARDED VERB answers as the node build it forwards to (07-the-binary.md "Forwarding, during the transition",
// item term-self-host-001-0161 requirement 5). A probe console whose `host` verb docks <node:os> is built for Rust by
// this checkout's CLI, so its arm forwards (item 0800), and the binary is installed as the forward expects it,
// <folder>/native/tool beside <folder>/line.js. That line.js is a stand-in node program that reports its words, its
// working folder, an environment variable and its standard input, exits with a given code, or waits for a signal.
// Each case runs the native binary and its node twin (`node <folder>/line.js` with the same words, environment, working
// folder and input) and asks for the same stdout, stderr and exit code, a signal death read as 128 plus its number:
// a success, a failure exit code, stdin piped through, a non-default working folder, an environment variable, TERM
// sent to the parent (handled by the child, and the child's default death), and INT sent to the terminal's group.
// The probe answers --version with its own deck's mark and --help under its program hook's name, and a console whose
// folder an enclosing deck's `line` names is handed that deck's mark (term/compiler decision 018). When the native
// term is built (`pnpm make:native`, host/native/term), its --version and --help equal node's host/line.js byte for
// byte, and a forwarded verb of the real CLI is run against node's too. Every verb its build record lists as native
// must have cases here, run against node's, or this fails naming it (item 1456), and each such verb's --help byte for
// byte, its global takes after and before the verb, and the runs where its task throws (item 1409).
// Run: npx tsx test/call/native-forward.ts   (NATIVE_FORWARD_RECORD=<file> reads another build record)

import { spawn, spawnSync } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { binaryArches } from '../../task/term/native-build'

const TERM = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const LINE = join(TERM, 'host', 'line.js')

let pass = 0
let fail = 0
// the runs a filed item says differ (each names its item): neither a pass nor a fail
let known = 0

function ok(name: string, holds: boolean, detail = ''): void {
  if (holds) {
    pass++
    console.log(`ok    ${name}`)
  } else {
    fail++
    console.log(`FAIL  ${name}${detail ? `\n        ${detail}` : ''}`)
  }
}

const CONSOLE = `# The tool
hook tool
  # Greet someone
  hook greet
    # who to greet
    slot name
      like text
      need true
    task greet

  # Ask the node build
  hook host
    # the exit code to answer
    take code
      like number
      bind code 0
    # yes to read standard input
    take input
      like text
      bind <no>
    # handle or die: wait for a signal
    take wait
      like text
      bind <no>
    task host-name

dock load
  load <node:os>, name os

task greet
  take name, like text
  like number

  send back, code 0

task host-name
  take code, like number
  take input, like text
  take wait, like text
  like number

  call os/hostname
  send back, code 4
`

// the node build the forward runs: its words, folder, TERM_PROBE_VALUE and input, as one JSON line on stdout
const STAND_IN = `const argv = process.argv.slice(2)
const flag = name => { const at = argv.indexOf('--' + name); return at >= 0 ? argv[at + 1] : undefined }
const report = extra => process.stdout.write(JSON.stringify({ argv, cwd: process.cwd(), probe: process.env.TERM_PROBE_VALUE ?? null, ...extra }) + '\\n')
const code = Number(flag('code') ?? 0)
if (flag('input') === 'yes') {
  let text = ''
  process.stdin.setEncoding('utf8')
  process.stdin.on('data', chunk => { text += chunk })
  process.stdin.on('end', () => { report({ stdin: text }); process.exit(code) })
} else if (flag('wait') === 'handle') {
  process.on('SIGTERM', () => { process.stdout.write('got TERM\\n'); process.exit(42) })
  process.on('SIGINT', () => { process.stdout.write('got INT\\n'); process.exit(43) })
  process.stderr.write('ready ' + process.pid + '\\n')
  setInterval(() => {}, 1000)
} else if (flag('wait') === 'die') {
  process.stderr.write('ready ' + process.pid + '\\n')
  setInterval(() => {}, 1000)
} else {
  report({})
  process.stderr.write('a line on stderr\\n')
  process.exit(code)
}
`

const out = mkdtempSync(join(tmpdir(), 'term-native-forward-'))
const project = join(out, 'project')
mkdirSync(join(project, 'code'), { recursive: true })
mkdirSync(join(project, 'link', '@term'), { recursive: true })
// a deck with no `line` above it: the console shows its program hook's name and its own deck's mark
writeFileSync(join(project, 'deck.tree'), 'deck @probe/tool\n  mark <3.4.5>\n')
writeFileSync(join(project, 'code', 'base.tree'), CONSOLE)
for (const name of ['base', 'call']) symlinkSync(join(TERM, 'deck', name), join(project, 'link', '@term', name))
const folderAt = (name: string): string => {
  mkdirSync(join(out, name), { recursive: true })
  return realpathSync(join(out, name))
}
const cwd = folderAt('cwd')
const other = folderAt('another folder')

const env: NodeJS.ProcessEnv = { ...process.env, NO_COLOR: '1' }
for (const name of ['TERM_DEPTH', 'TERM_LINE_NAME', 'TERM_LINE_LOCK', 'TERM_LINE_LOCK_BY', 'TERM_ROOT', 'TERM_STDLIB', 'TERM_PROBE_VALUE', 'FORCE_COLOR', 'CI', 'ANTHROPIC_API_KEY', 'TERM_TOKEN', 'TERM_OCI_TOKEN', 'TERM_OCI_HOST'])
  delete env[name]

const tail = (r: { stdout: string; stderr: string }, size: number): string => `${r.stdout}${r.stderr}`.slice(-size)

let tool: string | undefined
let folder: string | undefined
const cargo = spawnSync('cargo', ['--version'], { encoding: 'utf8' })
if (cargo.status !== 0) {
  console.log('skip  the probe build and its forwards  (cargo not installed)')
} else {
  const built = spawnSync('node', [LINE, 'make', 'code/base.tree', '--emit', 'rust', '--build', '--out', join(out, 'rust')], { cwd: project, encoding: 'utf8', env, maxBuffer: 1 << 26 })
  ok('probe: term make --emit rust --build builds the console', built.status === 0, tail(built, 6000))
  if (built.status === 0) {
    const files = readdirSync(join(out, 'rust'))
    const isBin = (f: string): boolean => existsSync(f) && statSync(f).isFile() && (statSync(f).mode & 0o111) !== 0 && !/\.(rs|d|toml)$/.test(f)
    const cargoBins = files.filter(f => f.endsWith('-cargo')).map(f => join(out, 'rust', f, 'target', 'release', f.slice(0, -6)))
    const found = [...files.map(f => join(out, 'rust', f)), ...cargoBins].find(isBin)
    ok('probe: the build leaves a binary', found !== undefined, files.join(', '))
    if (found) {
      folder = join(out, 'install')
      mkdirSync(join(folder, 'native'), { recursive: true })
      tool = join(folder, 'native', 'tool')
      copyFileSync(found, tool)
      spawnSync('chmod', ['755', tool])
      writeFileSync(join(folder, 'line.js'), STAND_IN)
    }
  }
}

type Ran = { out: string; err: string; code: number | null; pid: number | undefined }

// a run's exit as a shell reads it: a signal death is 128 plus the signal's number
const SIGNALS: Record<string, number> = { SIGHUP: 1, SIGINT: 2, SIGQUIT: 3, SIGKILL: 9, SIGTERM: 15 }
const shellCode = (code: number | null, signal: NodeJS.Signals | null): number | null =>
  code !== null ? code : signal !== null ? 128 + (SIGNALS[signal] ?? 0) : null

// one run: the input written and closed, and once the child says `ready` on stderr, `signal` sent to the process
// (`group` false) or to its whole group (`group` true, the way a terminal sends ctrl-c to its foreground group)
function run(command: string[], ask: { words: string[]; cwd: string; env: NodeJS.ProcessEnv; input?: string; signal?: NodeJS.Signals; group?: boolean }): Promise<Ran> {
  return new Promise(resolve => {
    const child = spawn(command[0]!, [...command.slice(1), ...ask.words], { cwd: ask.cwd, env: ask.env, detached: ask.group === true, stdio: ['pipe', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    let sent = false
    let readyPid: number | undefined
    let settled = false
    const kill = (pid: number | undefined): void => {
      try {
        if (pid !== undefined) process.kill(pid, 'SIGKILL')
      } catch {}
    }
    const limit = setTimeout(() => {
      kill(ask.group ? -child.pid! : child.pid!)
      kill(readyPid)
    }, 30000)
    const settle = (code: number | null, signal: NodeJS.Signals | null): void => {
      if (settled) return
      settled = true
      clearTimeout(limit)
      resolve({ out: stdout, err: stderr.replace(/ready \d+/g, 'ready PID'), code: shellCode(code, signal), pid: readyPid })
    }
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', chunk => {
      stdout += chunk
    })
    child.stderr.on('data', chunk => {
      stderr += chunk
      const ready = /ready (\d+)/.exec(stderr)
      if (ready && ask.signal && !sent) {
        sent = true
        readyPid = Number(ready[1])
        // a little time for the parent to be waiting on the child, as a person's ctrl-c comes after the start
        setTimeout(() => process.kill(ask.group ? -child.pid! : child.pid!, ask.signal!), 200)
      }
    })
    if (ask.input !== undefined) child.stdin.write(ask.input)
    child.stdin.end()
    child.on('close', (code, signal) => settle(code, signal))
    // a child left behind holds the pipes open, and then no close comes: the answer is the exit, 2 s on
    child.on('exit', (code, signal) => setTimeout(() => settle(code, signal), 2000))
  })
}

const alive = (pid: number | undefined): boolean => {
  if (pid === undefined) return false
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

type Case = { name: string; words: string[]; cwd?: string; env?: NodeJS.ProcessEnv; input?: string; signal?: NodeJS.Signals; group?: boolean; code: number; out?: (text: string) => boolean }

const parsed = (text: string): Record<string, unknown> => {
  try {
    return JSON.parse(text.split('\n')[0] ?? '') as Record<string, unknown>
  } catch {
    return {}
  }
}

const CASES: Case[] = [
  { name: 'a success', words: ['host'], code: 0, out: t => JSON.stringify(parsed(t).argv) === '["host"]' },
  { name: 'a failure exit code', words: ['host', '--code', '9'], code: 9, out: t => JSON.stringify(parsed(t).argv) === '["host","--code","9"]' },
  { name: 'stdin piped through', words: ['host', '--input', 'yes'], input: 'piped words\nand a second line\n', code: 0, out: t => parsed(t).stdin === 'piped words\nand a second line\n' },
  { name: 'a non-default working folder', words: ['host'], cwd: other, code: 0, out: t => parsed(t).cwd === other },
  { name: 'an environment variable read by the verb', words: ['host'], env: { ...env, TERM_PROBE_VALUE: 'forty two' }, code: 0, out: t => parsed(t).probe === 'forty two' },
  { name: 'TERM sent to the parent, handled by the child', words: ['host', '--wait', 'handle'], signal: 'SIGTERM', code: 42, out: t => t === 'got TERM\n' },
  { name: 'TERM sent to the parent, the child ended by it', words: ['host', '--wait', 'die'], signal: 'SIGTERM', code: 143, out: t => t === '' },
  { name: 'INT sent to the terminal group', words: ['host', '--wait', 'handle'], signal: 'SIGINT', group: true, code: 43, out: t => t === 'got INT\n' },
]

// THE NAME AND MARK (term/compiler decision 018): the probe's own deck has no `line` above it, so --version is its mark
if (tool) {
  const version = await run([tool], { words: ['--version'], cwd, env })
  ok('probe: --version prints its own deck\'s mark, 3.4.5', version.code === 0 && version.out === '3.4.5\n', `exit ${version.code} ${JSON.stringify(version.out)} ${JSON.stringify(version.err)}`)
  const help = await run([tool], { words: ['--help'], cwd, env })
  ok('probe: --help names the program hook, tool', help.code === 0 && /\btool\b/.test(help.out) && !/@probe/.test(help.out), JSON.stringify(help.out.slice(0, 300)))
}

// a console whose folder an enclosing deck's `line` names shows THAT deck's mark, not its own deck's. Emitted only:
// the mark is a text the run is handed (`console_decide("tool", "<mark>", ...)`)
{
  const outer = join(out, 'outer')
  const inner = join(outer, 'inner')
  mkdirSync(join(inner, 'code'), { recursive: true })
  mkdirSync(join(inner, 'link', '@term'), { recursive: true })
  writeFileSync(join(outer, 'deck.tree'), 'deck @probe/outer\n  mark <7.8.9>\n  line ./inner/code\n')
  writeFileSync(join(inner, 'deck.tree'), 'deck @probe/inner\n  mark <0.0.2>\n')
  writeFileSync(join(inner, 'code', 'base.tree'), CONSOLE)
  for (const name of ['base', 'call']) symlinkSync(join(TERM, 'deck', name), join(inner, 'link', '@term', name))
  const emitted = spawnSync('node', [LINE, 'make', 'code/base.tree', '--emit', 'rust', '--out', join(out, 'line.rs')], { cwd: inner, encoding: 'utf8', env, maxBuffer: 1 << 26 })
  ok('line probe: term make --emit rust writes the console', emitted.status === 0, tail(emitted, 4000))
  if (emitted.status === 0) {
    const rs = readFileSync(join(out, 'line.rs'), 'utf8')
    // the call, not the definition: its first argument is the name, a text literal
    const decide = /console_decide\(\s*"[^\n]{0,200}/.exec(rs)?.[0] ?? ''
    ok('line probe: the run is handed the line deck\'s mark 7.8.9, not its own 0.0.2', decide.includes('"7.8.9"') && !decide.includes('"0.0.2"'), decide)
    ok('line probe: the run is handed the program hook\'s name', decide.includes('"tool"'), decide)
  }
}

if (tool && folder) {
  for (const one of CASES) {
    const ask = { words: one.words, cwd: one.cwd ?? cwd, env: one.env ?? env, input: one.input, signal: one.signal, group: one.group }
    const twin = await run(['node', join(folder, 'line.js')], ask)
    const native = await run([tool], ask)
    ok(`node twin: ${one.name} exits ${one.code}`, twin.code === one.code, `exit ${twin.code}\n${twin.out}${twin.err}`)
    ok(`node twin: ${one.name} writes what the case asks`, one.out ? one.out(twin.out) : true, JSON.stringify(twin.out))
    ok(`forward: ${one.name}: exit equals the node twin's`, native.code === twin.code, `twin ${twin.code}, native ${native.code}\nnative stderr ${JSON.stringify(native.err)}`)
    ok(`forward: ${one.name}: stdout equals the node twin's`, native.out === twin.out, `twin ${JSON.stringify(twin.out)}\nnative ${JSON.stringify(native.out)}`)
    ok(`forward: ${one.name}: stderr equals the node twin's`, native.err === twin.err, `twin ${JSON.stringify(twin.err)}\nnative ${JSON.stringify(native.err)}`)
    if (one.signal) {
      const left = alive(native.pid)
      ok(`forward: ${one.name}: the child is gone once the parent answers`, native.pid !== undefined && !left, `child pid ${native.pid}`)
      if (left) process.kill(native.pid!, 'SIGKILL')
    }
  }
}

// the command lines each NATIVE verb is checked with against node, by the task host/native/build.json names it by
// (`nativeTasks`). A verb the build makes native lands with its lines here (decision 167 point 6), its globals among
// them (`--log json`, `--plain`), since the native run opens through the entry's open-console (term/compiler decision
// 019)
//
// halt, mind and wake (item term-self-host-001-1451: the printer split made their closures build on Rust): the runs of
// tmp/self-host/1434/part2's capture that leave the folder as they found it, in the line view, under --log json and
// --plain, the exit-1 runs among them, each global after the verb. Node's twin runs first in the same folder, so a run
// that writes (wake into a new folder, mind remembering or forgetting a fact) would hand the native run a different
// folder: the capture (capture2.sh) compares those, each side in a folder of its own. `halt` bare is left out: outside
// a project it stops every term boot on the machine
const VERB_CASES: Record<string, string[][]> = {
  halt: [
    ['halt', '-p', '59997'],
    ['halt', '-p', '59997', '--log', 'json'],
    ['halt', '-p', '59997', '--plain'],
  ],
  mind: [
    ['mind'],
    ['mind', '--log', 'json'],
    ['mind', '--plain'],
    ['mind', '--back', 'json'],
    ['mind', '--find', 'tabs'],
    ['mind', '--find', 'tabs', '--log', 'json'],
    ['mind', '--forget', 'nope'],
    ['mind', '--forget', 'nope', '--log', 'json'],
    ['mind', '--forget', 'nope', '--plain'],
    ['mind', '--forget', 'nope', '--back', 'json'],
  ],
  wake: [
    ['wake', '/dev/null/demo'],
    ['wake', '/dev/null/demo', '--log', 'json'],
    ['wake', '/dev/null/demo', '--plain'],
    // item term-self-host-001-1465: a folder two below the refusal, which node's mkdir names by the full path given
    ['wake', '/dev/null/a/b'],
    ['wake', '/dev/null/a/b', '--log', 'json'],
    ['wake', '/dev/null/a/b', '--plain'],
  ],
  // feed (item term-self-host-001-1381: browser-serving.tree's printer calls on printer.tree's typed run made its
  // closure build on Rust): `term feed` refuses and names `term boot` (refuse-feed, exit 2), bare and with the entry,
  // port and env the retired line named, in the line view, under --log json and --plain. The server itself is
  // `term boot`'s, which stays forwarded
  feed: [
    ['feed'],
    ['feed', '--log', 'json'],
    ['feed', '--plain'],
    ['feed', 'code/app.tree', '-p', '4100', '--env', 'node'],
    ['feed', 'code/app.tree', '-p', '4100', '--env', 'node', '--log', 'json'],
    ['feed', 'code/app.tree', '-p', '4100', '--env', 'node', '--plain'],
    ['feed', '-p', '4100'],
    ['feed', '-p', '4100', '--log', 'json'],
    ['feed', '-p', '4100', '--plain'],
  ],
  // move (item term-self-host-001-1410: 1401 put manifest-reading and registry-naming on @term/base, so the hook's
  // bump-code builds on Rust): in an empty folder, `move mark` finds no deck.tree (a caught raise, exit 1), a target
  // that names nothing and a level that is no part of the version are usage (exit 2), in the line view, under --log
  // json and --plain. The runs that write a deck.tree are the surface cases, each compared with the file node writes
  'bump-code': [
    ['move', 'mark'],
    ['move', 'mark', '--log', 'json'],
    ['move', 'mark', '--plain'],
    ['move', 'nope'],
    ['move', 'nope', '--log', 'json'],
    ['move', 'nope', '--plain'],
    ['move', 'mark', '1.5'],
    ['move', 'mark', '1.5', '--log', 'json'],
    ['move', 'mark', '1.5', '--plain'],
  ],
  // note (item term-self-host-001-1523: term/compiler decision 022 admits big.tree's opaque handle, note's only seed):
  // in an empty folder, no deck.tree to read, and a deck that names nothing, in the line view, under --log json and
  // --plain. The runs over a deck.tree are the surface cases. A linked deck, an in-tree deck and @term/base are 1504's
  note: [
    ['note'],
    ['note', '--log', 'json'],
    ['note', '--plain'],
    ['note', 'nope'],
    ['note', 'nope', '--log', 'json'],
    ['note', 'nope', '--plain'],
  ],
  // wash (item term-self-host-001-1505: washing.tree's own-key table read in Term, where its two node-only binds kept
  // the closure forwarded): in an empty folder, no deck.tree for the build output, deck, tail or boot, a word that
  // names nothing and the empty word refused (usage, exit 2), and the words every object has, refused as any unknown
  // word (cli-in-term decision 019), in the line view, under --log json and --plain. `base` and `store` touch the
  // machine-wide cache, so they are the surface cases, under a TERM_CACHE_HOME of their own
  wash: [
    ['wash'],
    ['wash', '--log', 'json'],
    ['wash', '--plain'],
    ['wash', 'deck'],
    ['wash', 'tail'],
    ['wash', 'boot'],
    ['wash', 'nope'],
    ['wash', 'nope', '--log', 'json'],
    ['wash', 'nope', '--plain'],
    ['wash', ''],
    ['wash', 'constructor'],
    ['wash', 'constructor', '--log', 'json'],
    ['wash', 'constructor', '--plain'],
    ['wash', '__proto__'],
    ['wash', 'toString'],
    ['wash', 'hasOwnProperty'],
  ],
  // fill (item term-self-host-001-1433: app-verbs.tree reads SHELL through @term/base/environment, its node dock gone,
  // so the closure builds on Rust): the completion script for the shell SHELL names, in the line view, under --log json
  // and --plain. These run under the ambient SHELL; zsh and bash, each set, are the surface cases
  fill: [
    ['fill'],
    ['fill', '--log', 'json'],
    ['fill', '--plain'],
  ],
  // form, lint, look, hunt, scan, view, zone, mark-bench, walk-project, self-list, self-toss, self-back (item
  // term-self-host-001-1411): non-mutating runs in an empty folder in line, --log json, and --plain views. Runs over
  // real .tree files live in SURFACE_CASES
  form: [
    ['form'],
    ['form', '--check'],
    ['form', '--log', 'json'],
    ['form', '--plain'],
  ],
  lint: [
    ['lint'],
    ['lint', '--log', 'json'],
    ['lint', '--plain'],
  ],
  look: [
    ['look'],
    ['look', '--log', 'json'],
    ['look', '--plain'],
    ['look', 'missing.tree'],
    ['look', 'missing.tree', '--log', 'json'],
    ['look', 'missing.tree', '--plain'],
  ],
  hunt: [
    ['hunt', '--runs', '0'],
    ['hunt', '--runs', '0', '--log', 'json'],
    ['hunt', '--runs', '0', '--plain'],
    ['hunt', '--runs', '0', '--json'],
    ['hunt', 'missing', '--runs', '0'],
  ],
  scan: [
    ['scan', 'missing.tree'],
    ['scan', 'missing.tree', '--log', 'json'],
    ['scan', 'missing.tree', '--plain'],
    ['scan', 'missing.tree', '--back', 'json'],
  ],
  view: [
    ['view'],
    ['view', '--log', 'json'],
    ['view', '--plain'],
    ['view', '--back', 'json'],
  ],
  zone: [
    ['zone', '--help'],
  ],
  'mark-bench': [
    ['mark', '--help'],
  ],
  'walk-project': [
    ['walk'],
    ['walk', '--log', 'json'],
    ['walk', '--plain'],
  ],
  'self-list': [
    ['self', 'list'],
    ['self', 'list', '--log', 'json'],
    ['self', 'list', '--plain'],
  ],
  'self-find': [
    ['self', 'find', '--help'],
  ],
  'self-toss': [
    ['self', 'toss', '9.9.9-nope'],
    ['self', 'toss', '9.9.9-nope', '--log', 'json'],
    ['self', 'toss', '9.9.9-nope', '--plain'],
  ],
  'self-back': [
    ['self', 'back'],
    ['self', 'back', '--log', 'json'],
    ['self', 'back', '--plain'],
  ],
  // link (item term-self-host-001-1412): non-mutating runs in an empty folder in line, --log json, and --plain views.
  // Mutating runs (global register, local path link, global consume, unlink) live in SURFACE_CASES under a redirected HOME
  link: [
    ['link'],
    ['link', '--log', 'json'],
    ['link', '--plain'],
    ['link', 'nope-unregistered-package'],
    ['link', 'nope-unregistered-package', '--log', 'json'],
    ['link', 'nope-unregistered-package', '--plain'],
    ['link', '--toss'],
    ['link', '--toss', '--log', 'json'],
    ['link', '--toss', '--plain'],
    ['link', '--toss', 'nope'],
    ['link', '--toss', 'nope', '--log', 'json'],
    ['link', '--toss', 'nope', '--plain'],
  ],
  // make and work + newly-native verbs (items term-self-host-001-1414, 1415): non-mutating runs in an empty folder in
  // line, --log json, and --plain views. Real-project compile runs for `make` live in SURFACE_CASES
  'make-project': [
    ['make', 'demo.tree'],
    ['make', 'demo.tree', '--log', 'json'],
    ['make', 'demo.tree', '--plain'],
  ],
  work: [
    ['work', '--target', 'nope', '-p', '0'],
    ['work', '--target', 'nope', '-p', '0', '--log', 'json'],
    ['work', '--target', 'nope', '-p', '0', '--plain'],
  ],
  bind: [
    ['bind', '--help'],
  ],
  'self-load': [
    ['self', 'load', '--help'],
  ],
  'self-pick': [
    ['self', 'pick', '9.9.9-nope'],
    ['self', 'pick', '9.9.9-nope', '--log', 'json'],
    ['self', 'pick', '9.9.9-nope', '--plain'],
  ],
  'self-need': [
    ['self', 'need'],
    ['self', 'need', '--log', 'json'],
    ['self', 'need', '--plain'],
  ],
  'self-show': [
    ['self', 'show'],
    ['self', 'show', '--log', 'json'],
    ['self', 'show', '--plain'],
  ],
  'self-wash': [
    ['self', 'wash'],
    ['self', 'wash', '--log', 'json'],
    ['self', 'wash', '--plain'],
  ],
  'self-check': [
    ['self', 'check', '--help'],
  ],
  'self-update': [
    ['self', 'update', '--help'],
  ],
  time: [
    ['time'],
    ['time', '--log', 'json'],
    ['time', '--plain'],
  ],
  cast: [
    ['cast'],
    ['cast', '--log', 'json'],
    ['cast', '--plain'],
  ],
  roll: [
    ['roll'],
    ['roll', '--log', 'json'],
    ['roll', '--plain'],
    ['roll', '--json'],
  ],
  mold: [
    ['mold', 'missing.tree'],
    ['mold', 'missing.tree', '--log', 'json'],
    ['mold', 'missing.tree', '--plain'],
  ],
  show: [
    ['show', 'kink', 'type-mismatch'],
    ['show', 'kink', 'type-mismatch', '--back', 'json'],
    ['show', 'kink', 'nope-kink'],
    ['show', 'kink', 'nope-kink', '--back', 'json'],
    ['show', 'mark'],
    ['show', 'mark', '--log', 'json'],
    ['show', 'mark', '--plain'],
  ],
  // load, save, toss, seek, host, test-project, boot, hold, knit (items term-self-host-001-1413 and 1416):
  // non-mutating, non-networked runs in an empty folder in line, --log json and --plain views. Runs over real
  // projects, packages, --global, --commit, tests and booted CLIs live in SURFACE_CASES
  load: [
    ['load'],
    ['load', '--log', 'json'],
    ['load', '--plain'],
    ['load', '--offline'],
    ['load', '--clean', '--offline'],
  ],
  save: [
    ['save'],
    ['save', '--log', 'json'],
    ['save', '--plain'],
    ['save', '@demo/pkg'],
    ['save', '@demo/pkg', '--log', 'json'],
    ['save', '@demo/pkg', '--plain'],
  ],
  toss: [
    ['toss'],
    ['toss', '--log', 'json'],
    ['toss', '--plain'],
    ['toss', '@demo/pkg'],
    ['toss', '@demo/pkg', '--log', 'json'],
    ['toss', '@demo/pkg', '--plain'],
  ],
  seek: [
    ['seek'],
    ['seek', '--log', 'json'],
    ['seek', '--plain'],
    ['seek', '--audit', '--code', '--format', 'json'],
    ['seek', '--audit', '--format', 'sarif'],
  ],
  host: [
    ['host'],
    ['host', '--log', 'json'],
    ['host', '--plain'],
    ['host', '--dry'],
    ['host', '--dry', '--log', 'json'],
    ['host', '--dry', '--plain'],
  ],
  'test-project': [
    ['test'],
    ['test', '--log', 'json'],
    ['test', '--plain'],
    ['test', '--merged'],
    ['test', '--env', 'nonesuch'],
  ],
  boot: [
    ['boot'],
    ['boot', '--log', 'json'],
    ['boot', '--plain'],
    ['boot', 'missing.tree'],
    ['boot', 'missing.tree', '--log', 'json'],
    ['boot', 'missing.tree', '--plain'],
  ],
  hold: [
    ['hold'],
    ['hold', '--log', 'json'],
    ['hold', '--plain'],
    ['hold', '--json'],
  ],
  knit: [
    ['knit'],
    ['knit', '--log', 'json'],
    ['knit', '--plain'],
    ['knit', 'a counter', '--law', 'nope'],
    ['knit', 'a counter', '--name', 'demo'],
    ['knit', 'a counter', '--name', 'demo', '--log', 'json'],
    ['knit', 'a counter', '--name', 'demo', '--plain'],
    ['knit', 'a counter'],
  ],
}
// the command words of a native task the hook binds under another name or subcommand, for its --help
const VERB_WORDS: Record<string, string[]> = {
  'bump-code': ['move'],
  'make-project': ['make'],
  'mark-bench': ['mark'],
  'test-project': ['test'],
  'walk-project': ['walk'],
  'self-list': ['self', 'list'],
  'self-find': ['self', 'find'],
  'self-load': ['self', 'load'],
  'self-pick': ['self', 'pick'],
  'self-need': ['self', 'need'],
  'self-show': ['self', 'show'],
  'self-toss': ['self', 'toss'],
  'self-wash': ['self', 'wash'],
  'self-check': ['self', 'check'],
  'self-update': ['self', 'update'],
  'self-back': ['self', 'back'],
}
const NATIVE_RECORD = process.env.NATIVE_FORWARD_RECORD ?? join(TERM, 'host', 'native', 'build.json')

// THE REAL CLI, when it is built: a forwarded verb against node's host/line.js, in an empty folder
const real = join(TERM, 'host', 'native', 'term')
// host/native/term is not tracked, so a copy of a checkout carries the last build's binary, made for whatever cargo's
// default toolchain was then: one for another machine cannot spawn here (EBADARCH on an arm64 Mac without Rosetta,
// item term-self-host-001-2106), and one that runs translated is not this machine's build
const realArches = existsSync(real) ? binaryArches(real) : undefined
if (!existsSync(real)) {
  console.log('skip  the real native term  (host/native/term not built: pnpm make:native)')
} else if (realArches !== undefined && !realArches.includes(process.arch)) {
  console.log(`skip  the real native term  (host/native/term is built for ${realArches.join(', ')}, this machine is ${process.arch}: pnpm make:native)`)
} else {
  const mask = (text: string): string =>
    text
      .replace(/\d\d:\d\d:\d\d\.\d\d\d/g, 'HH:MM:SS.mmm')
      // under --color always the unit is coloured apart from its number: `3\e[90mms\e[0m` or `1.18\e[90ms\e[0m` (must run before plain elapsed mask so `\e[90ms` is not misread as `90ms`)
      .replace(/\b\d+(\.\d+)?(\x1b\[\d+m)(ms|s)\b/g, 'ELAPSED$2UNIT')
      .replace(/(?<!\x1b\[)\b\d+(\.\d+)?(ms|s)\b/g, 'ELAPSED')
      // --log json and hunt --json give elapsed time as a number field, as the line view's `4ms`
      .replace(/"ms":\s*\d+(\.\d+)?/g, '"ms":ELAPSED')
      // items >= 1000ms show a leading clock before elapsed (`clock-from 1000` in standard.tree); node and native cross 1s at different speeds
      .replace(/(?:\x1b\[[0-9;]*m)*HH:MM:SS\.mmm(?:\x1b\[[0-9;]*m)*\s+(?:\x1b\[[0-9;]*m)*·(?:\x1b\[[0-9;]*m)*\s+(?=(?:\x1b\[[0-9;]*m)*ELAPSED)/g, '')
      // knit default run names carry an ISO timestamp
      .replace(/\bknit-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\b/g, 'knit-TIMESTAMP')
  const empty = folderAt('empty')

  // EACH NATIVE VERB'S SURFACE (item term-self-host-001-1409, procedure task/native-surface.md section B): every other
  // global take of the program hook (--quiet, --strict, --color, --utc) after the verb and before it, and the runs
  // where the verb's task throws (node's fail-run: `✗ <verb> <message>` then `✗ <verb> Failed`, exit 1). Each side
  // runs in the SAME folder path, made again between the two, so a path the run prints is byte-equal and a run that
  // writes hands the other side nothing. A run `known` to differ names the item that owns the difference: it prints
  // `known` while it differs and passes once it does not, and its mark goes with the fix
  type Ran2 = { out: string; err: string; code: number | null }
  type SurfaceCase = {
    verb: string
    name: string
    words: string[]
    setup?: (dir: string) => void
    env?: NodeJS.ProcessEnv
    known?: string
    // a further check over both runs: the empty text when it holds, else what is wrong
    check?: (node: Ran2, native: Ran2) => string
  }
  const memoryAt = (dir: string): string => join(dir, '.base', '@term', 'code', 'memory')
  const memoryFile = (dir: string): void => {
    mkdirSync(join(dir, '.base', '@term', 'code'), { recursive: true })
    writeFileSync(memoryAt(dir), 'not a folder\n')
  }
  const factFolder = (dir: string): void => {
    mkdirSync(join(memoryAt(dir), 'tabs.md'), { recursive: true })
  }
  const memoryLocked = (dir: string): void => {
    mkdirSync(memoryAt(dir), { recursive: true })
    chmodSync(memoryAt(dir), 0o000)
  }
  const colourless: NodeJS.ProcessEnv = { ...env }
  delete colourless.NO_COLOR
  // fourteen hours ahead of UTC all year, so a local clock never reads as a UTC one
  const kiritimati: NodeJS.ProcessEnv = { ...env, TZ: 'Pacific/Kiritimati' }
  const clockHours = (text: string): string[] => [...text.matchAll(/^\s*(\d\d):\d\d:\d\d\.\d\d\d$/gm)].map(m => m[1]!)
  let utcHours: string[] = []
  const inUtc = (twin: Ran2, native: Ran2): string => {
    const node = clockHours(twin.err)
    const ran = clockHours(native.err)
    if (node.length === 0 || ran.length === 0) return `no clock line: node ${JSON.stringify(node)}, native ${JSON.stringify(ran)}`
    const wrong = [...node, ...ran].filter(hour => !utcHours.includes(hour))
    return wrong.length === 0 ? '' : `clock hours ${JSON.stringify(wrong)} are not UTC's ${JSON.stringify(utcHours)}`
  }
  const ON_PORT = ['halt', '-p', '59997']
  const NOPE = ['mind', '--forget', 'nope']
  const NO_DIR = ['wake', '/dev/null/demo']
  // A THROWN RUN (item term-self-host-001-1460, term/compiler decision 021): the host's file failure raises node's
  // wording natively (1463) and the console's catch-console prints node's fail-run (1464), so each side exits 1 with
  // `x mind <message>` then `x mind Failed`, under --log json and --plain alike, and a fact that cannot be written leaves
  // the memory file as it was
  const thrownOnNode = (twin: Ran2): string => (twin.code === 1 ? '' : `node exit ${twin.code}, not 1`)
  const memoryKept = (twin: Ran2): string => {
    const wrong = thrownOnNode(twin)
    if (wrong !== '') return wrong
    let kept = ''
    try {
      kept = readFileSync(memoryAt(join(out, 'surface')), 'utf8')
    } catch (problem) {
      return `the memory file is gone after the native run: ${String(problem)}`
    }
    return kept === 'not a folder\n' ? '' : `the memory file reads ${JSON.stringify(kept)} after the native run`
  }
  const THROWN: Array<{ name: string; words: string[]; setup: (dir: string) => void; check: (twin: Ran2, native: Ran2) => string }> = [
    { name: 'the memory folder is a file, listed', words: ['mind'], setup: memoryFile, check: thrownOnNode },
    { name: 'the memory folder is a file, a fact remembered', words: ['mind', 'Use tabs'], setup: memoryFile, check: memoryKept },
    { name: 'a fact file is a folder', words: ['mind'], setup: factFolder, check: thrownOnNode },
    { name: 'the memory folder cannot be read', words: ['mind'], setup: memoryLocked, check: thrownOnNode },
  ]
  const thrownCases: SurfaceCase[] = THROWN.flatMap(one => [
    { verb: 'mind', name: `thrown: ${one.name}`, words: one.words, setup: one.setup, check: one.check },
    { verb: 'mind', name: `thrown: ${one.name}, --log json`, words: [...one.words, '--log', 'json'], setup: one.setup, check: one.check },
    { verb: 'mind', name: `thrown: ${one.name}, --plain`, words: [...one.words, '--plain'], setup: one.setup, check: one.check },
  ])
  // MOVE WRITES deck.tree (item term-self-host-001-1410): node runs again in a folder of its own made the same way, and
  // the deck.tree the native run left must equal the one node left there, byte for byte, and differ from the one given
  // when the run moved the version
  const deckOf = (text: string) => (dir: string): void => writeFileSync(join(dir, 'deck.tree'), text)
  const RELEASED = 'deck demo\n  head <A demo>\n  mark <1.4.2>\n'
  const PRERELEASED = 'deck demo\n  mark <1.4.2-rc.1>\n'
  const deckRead = (dir: string): string => {
    try {
      return readFileSync(join(dir, 'deck.tree'), 'utf8')
    } catch (problem) {
      return `unread: ${(problem as NodeJS.ErrnoException).code ?? String(problem)}`
    }
  }
  const writtenAlike = (words: string[], given: string, moves: boolean, runEnv: NodeJS.ProcessEnv = env) => (twin: Ran2): string => {
    const twinDir = join(out, 'surface-node')
    rmSync(twinDir, { recursive: true, force: true })
    mkdirSync(twinDir, { recursive: true })
    deckOf(given)(twinDir)
    const again = spawnSync(process.execPath, [LINE, ...words], { cwd: twinDir, env: runEnv, encoding: 'utf8' })
    const wrong: string[] = []
    if (again.status !== twin.code) wrong.push(`node in a folder of its own exit ${again.status}, ${twin.code} in the first`)
    const node = deckRead(twinDir)
    const native = deckRead(join(out, 'surface'))
    if (node !== native) wrong.push(`deck.tree: node ${JSON.stringify(node)}, native ${JSON.stringify(native)}`)
    if (moves && node === given) wrong.push(`node left deck.tree as given: ${JSON.stringify(node)}`)
    return wrong.join('\n        ')
  }
  const MOVES: Array<{ name: string; words: string[]; given: string; moves: boolean; env?: NodeJS.ProcessEnv }> = [
    { name: 'the patch', words: ['move', 'mark'], given: RELEASED, moves: true },
    { name: 'the patch, --log json', words: ['move', 'mark', '--log', 'json'], given: RELEASED, moves: true },
    { name: 'the patch, --plain', words: ['move', 'mark', '--plain'], given: RELEASED, moves: true },
    { name: 'the minor', words: ['move', 'mark', '2'], given: RELEASED, moves: true },
    { name: 'the major', words: ['move', 'mark', '1'], given: RELEASED, moves: true },
    { name: 'the patch named 3', words: ['move', 'mark', '3'], given: RELEASED, moves: true },
    { name: 'a pre-release started', words: ['move', 'mark', 'rc'], given: RELEASED, moves: true },
    { name: 'a pre-release moved', words: ['move', 'mark', 'rc'], given: PRERELEASED, moves: true },
    { name: 'a pre-release renamed', words: ['move', 'mark', 'beta'], given: PRERELEASED, moves: true },
    { name: 'a pre-release released', words: ['move', 'mark'], given: PRERELEASED, moves: true },
    { name: 'code, the old spelling', words: ['move', 'code', '2'], given: RELEASED, moves: true },
    { name: 'a level that is no part of the version', words: ['move', 'mark', '1.5'], given: RELEASED, moves: false },
    { name: 'a target that names nothing', words: ['move', 'nope'], given: RELEASED, moves: false },
    { name: 'a deck.tree with no mark', words: ['move', 'mark'], given: 'deck demo\n', moves: false },
    { name: '--quiet after the verb', words: ['move', 'mark', '--quiet'], given: RELEASED, moves: true },
    { name: '--strict after the verb', words: ['move', 'mark', '--strict'], given: RELEASED, moves: true },
    { name: '--color never after the verb, NO_COLOR unset', words: ['move', 'mark', '--color', 'never'], given: RELEASED, moves: true, env: colourless },
    { name: '--color always after the verb', words: ['move', 'mark', '--color', 'always'], given: RELEASED, moves: true },
  ]
  const moveCases: SurfaceCase[] = MOVES.map(one => ({
    verb: 'bump-code',
    name: one.name,
    words: one.words,
    setup: deckOf(one.given),
    env: one.env,
    check: writtenAlike(one.words, one.given, one.moves, one.env ?? env),
  }))
  // a deck.tree that is a folder: the read raises, node's fail-run words (exit 1) in each view
  const deckFolder = (dir: string): void => {
    mkdirSync(join(dir, 'deck.tree'), { recursive: true })
  }
  for (const view of [[], ['--log', 'json'], ['--plain']]) {
    moveCases.push({ verb: 'bump-code', name: `thrown: deck.tree is a folder${view.length > 0 ? `, ${view.join(' ')}` : ''}`, words: ['move', 'mark', ...view], setup: deckFolder, check: thrownOnNode })
  }
  // NOTE READS deck.tree (item term-self-host-001-1523): the project's own manifest in each view, one with no mark, and
  // a deck.tree that is a folder (the read raises: node's words, exit 1)
  const noteCases: SurfaceCase[] = []
  for (const view of [[], ['--log', 'json'], ['--plain']]) {
    const shown = view.length > 0 ? `, ${view.join(' ')}` : ''
    noteCases.push({ verb: 'note', name: `the project's deck.tree${shown}`, words: ['note', ...view], setup: deckOf(RELEASED) })
    noteCases.push({ verb: 'note', name: `thrown: deck.tree is a folder${shown}`, words: ['note', ...view], setup: deckFolder, check: thrownOnNode })
  }
  noteCases.push({ verb: 'note', name: 'a deck.tree with no mark', words: ['note'], setup: deckOf('deck demo\n') })
  noteCases.push({ verb: 'note', name: '--quiet after the verb', words: ['note', '--quiet'], setup: deckOf(RELEASED) })
  noteCases.push({ verb: 'note', name: '--color never after the verb, NO_COLOR unset', words: ['note', '--color', 'never'], setup: deckOf(RELEASED), env: colourless })
  noteCases.push({ verb: 'note', name: '--color always after the verb', words: ['note', '--color', 'always'], setup: deckOf(RELEASED) })
  // NOTE OF A NAMED DECK (item term-self-host-001-1504): each leg of package-note.tree's resolution (decision 168), the
  // link dir (a linked deck, one with its own code root, a link shadowing the in-tree @term/deck, a link to nothing),
  // a deck under the project's deck/ (no leg finds it: node's refusal), and the stdlib walk from the program's own file
  // (@term/base, and the in-tree decks beside it), in the line view, under --log json and --plain. The linked decks live outside the project
  // folder, made once, so both sides read the same targets
  const noteStore = folderAt('note store')
  const manifestAt = (at: string, text: string, code = 'code'): void => {
    mkdirSync(join(at, code), { recursive: true })
    writeFileSync(join(at, 'deck.tree'), text)
    writeFileSync(join(at, code, 'base.tree'), 'task hello\n  like text\n  back <hello>\n')
  }
  manifestAt(join(noteStore, 'linked'), 'deck @demo/linked\n  head <A linked one>\n  mark <0.3.0>\n')
  manifestAt(join(noteStore, 'rooted'), 'deck @demo/rooted\n  code ./src\n  mark <0.4.0>\n', 'src')
  manifestAt(join(noteStore, 'shadow'), 'deck @term/deck\n  head <A linked copy>\n  mark <9.9.9>\n')
  const NOTING = 'deck @demo/tools\n  head <Small tools>\n  mark <1.4.2>\n  link @term/base, mark <0.0.x>\n  link @term/deck, mark <0.0.x>\n'
  const noteProject = (dir: string): void => {
    writeFileSync(join(dir, 'deck.tree'), NOTING)
    const link = (scope: string, name: string, target: string): void => {
      mkdirSync(join(dir, 'link', scope), { recursive: true })
      symlinkSync(target, join(dir, 'link', scope, name))
    }
    link('@demo', 'linked', join(noteStore, 'linked'))
    link('@demo', 'rooted', join(noteStore, 'rooted'))
    link('@term', 'deck', join(noteStore, 'shadow'))
    link('@demo', 'gone', join(noteStore, 'nowhere'))
    manifestAt(join(dir, 'deck', 'inner'), 'deck @demo/inner\n  mark <0.2.0>\n')
  }
  const NOTE_LEGS: Array<[string, string]> = [
    ['@demo/linked', 'a linked deck'],
    ['@demo/rooted', 'a linked deck with its own code root'],
    ['@term/deck', 'a link shadowing the in-tree @term/deck'],
    ['@demo/gone', 'a link to nothing'],
    ['@demo/inner', 'a deck under the project\'s deck/, which names no package'],
    ['@term/base', 'the stdlib'],
  ]
  for (const [deck, what] of NOTE_LEGS) {
    for (const view of [[], ['--log', 'json'], ['--plain']]) {
      const shown = view.length > 0 ? `, ${view.join(' ')}` : ''
      noteCases.push({ verb: 'note', name: `${what}${shown}`, words: ['note', deck, ...view], setup: noteProject })
    }
  }
  // the in-tree decks, the stdlib's siblings found by the same walk, and the stdlib, in a project that links nothing
  noteCases.push({ verb: 'note', name: 'an in-tree deck, @term/deck unlinked', words: ['note', '@term/deck'], setup: deckOf(RELEASED) })
  noteCases.push({ verb: 'note', name: 'an in-tree deck, @term/make unlinked', words: ['note', '@term/make'], setup: deckOf(RELEASED) })
  noteCases.push({ verb: 'note', name: 'the stdlib, @term/base unlinked', words: ['note', '@term/base'], setup: deckOf(RELEASED) })
  // WASH REMOVES FOLDERS (item term-self-host-001-1505): a project holding every folder a target names, each target in
  // each view, and after the native run the folders the target names are gone and the others kept. `base` and `store`
  // wash a TERM_CACHE_HOME inside the case's own folder, never the machine's. The logs under a home that refuses the
  // removal print node's own message (file/remove remove-all, item 1489)
  const surfaceDir = join(out, 'surface')
  const washHome = (dir: string): string => join(dir, '.base', '@term', 'code')
  const WASH_FOLDERS = ['host', 'make', 'hold', '.base/@term/code/cache', '.base/@term/code/log', '.base/@term/code/boot', '.base/@term/code/client', 'build', 'work']
  const washProject = (dir: string): void => {
    writeFileSync(join(dir, 'deck.tree'), RELEASED)
    for (const folder of WASH_FOLDERS) {
      mkdirSync(join(dir, folder), { recursive: true })
      writeFileSync(join(dir, folder, 'kept.txt'), 'a file\n')
    }
  }
  // the build output under the two names the cache had before (.base/@cluesurf/term/, .base/term/) as well
  const washOldNames = (dir: string): void => {
    washProject(dir)
    for (const folder of ['.base/@cluesurf/term/cache', '.base/term/cache']) {
      mkdirSync(join(dir, folder), { recursive: true })
      writeFileSync(join(dir, folder, 'kept.txt'), 'a file\n')
    }
  }
  const cacheHome = join(surfaceDir, 'cache-home')
  const cached: NodeJS.ProcessEnv = { ...env, TERM_CACHE_HOME: cacheHome }
  const withCache = (inProject: boolean) => (dir: string): void => {
    if (inProject) washProject(dir)
    for (const folder of ['mill', 'unit', 'blobs']) {
      mkdirSync(join(dir, 'cache-home', folder), { recursive: true })
      writeFileSync(join(dir, 'cache-home', folder, 'kept.txt'), 'a file\n')
    }
  }
  const washLocked = (dir: string): void => {
    washProject(dir)
    chmodSync(washHome(dir), 0o555)
  }
  // node's exit, then each folder the target names gone after the native run and each other one the setup made kept
  const washed = (goneFolders: string[], keptFolders: string[], code: number | null = 0) => (twin: Ran2): string => {
    const wrong: string[] = []
    if (twin.code !== code) wrong.push(`node exit ${twin.code}, not ${code}`)
    const there = (folder: string): boolean => existsSync(join(surfaceDir, folder))
    for (const folder of goneFolders) if (there(folder)) wrong.push(`${folder} is still there after the native run`)
    for (const folder of keptFolders) if (!there(folder)) wrong.push(`${folder} is gone after the native run`)
    return wrong.join('\n        ')
  }
  const BUILD = ['host', 'make', 'hold', '.base/@term/code/cache']
  const LOG = ['.base/@term/code/log']
  const BOOT = ['.base/@term/code/boot', '.base/@term/code/client', 'build', 'work']
  const SHARED = ['cache-home/mill', 'cache-home/unit']
  const BLOBS = ['cache-home/blobs']
  const washCases: SurfaceCase[] = []
  for (const view of [[], ['--log', 'json'], ['--plain']]) {
    const shown = view.length > 0 ? `, ${view.join(' ')}` : ''
    washCases.push({ verb: 'wash', name: `the build output${shown}`, words: ['wash', ...view], setup: washProject, check: washed(BUILD, [...LOG, ...BOOT]) })
    washCases.push({ verb: 'wash', name: `deck${shown}`, words: ['wash', 'deck', ...view], setup: washProject, check: washed(BUILD, [...LOG, ...BOOT]) })
    washCases.push({ verb: 'wash', name: `the logs${shown}`, words: ['wash', 'tail', ...view], setup: washProject, check: washed(LOG, [...BUILD, ...BOOT]) })
    washCases.push({ verb: 'wash', name: `boot output${shown}`, words: ['wash', 'boot', ...view], setup: washProject, check: washed(BOOT, [...BUILD, ...LOG]) })
    washCases.push({ verb: 'wash', name: `the shared cache in a project${shown}`, words: ['wash', 'base', ...view], setup: withCache(true), env: cached, check: washed(SHARED, [...BLOBS, ...BUILD, ...LOG, ...BOOT]) })
    washCases.push({ verb: 'wash', name: `store, the old word for base${shown}`, words: ['wash', 'store', ...view], setup: withCache(true), env: cached, check: washed(SHARED, [...BLOBS, ...BUILD, ...LOG, ...BOOT]) })
    washCases.push({
      verb: 'wash',
      name: `the logs, their home refusing the removal${shown}`,
      words: ['wash', 'tail', ...view],
      setup: washLocked,
      check: (twin: Ran2): string => {
        const kept = washed([], [...BUILD, ...LOG, ...BOOT], twin.code)(twin)
        const told = `${twin.out}${twin.err}`.includes('could not be removed') ? '' : 'node did not print that the logs could not be removed'
        return [kept, told].filter(one => one !== '').join('\n        ')
      },
    })
  }
  washCases.push({ verb: 'wash', name: 'the build output under the old cache names', words: ['wash'], setup: washOldNames, check: washed([...BUILD, '.base/@cluesurf/term/cache', '.base/term/cache'], [...LOG, ...BOOT]) })
  // a deck.tree that links to itself (ELOOP) and one that is a folder, each in each view (1401's eloop probe)
  for (const view of [[], ['--log', 'json'], ['--plain']]) {
    const shown = view.length > 0 ? `, ${view.join(' ')}` : ''
    washCases.push({ verb: 'wash', name: `deck.tree links to itself${shown}`, words: ['wash', ...view], setup: dir => symlinkSync('deck.tree', join(dir, 'deck.tree')) })
    washCases.push({ verb: 'wash', name: `deck.tree is a folder${shown}`, words: ['wash', ...view], setup: deckFolder })
  }
  washCases.push({ verb: 'wash', name: 'the logs, none there', words: ['wash', 'tail'], setup: deckOf(RELEASED) })
  washCases.push({ verb: 'wash', name: 'the build output, none there', words: ['wash'], setup: deckOf(RELEASED) })
  washCases.push({ verb: 'wash', name: 'the shared cache outside a project', words: ['wash', 'base'], setup: withCache(false), env: cached, check: washed(SHARED, BLOBS) })
  washCases.push({ verb: 'wash', name: 'the shared cache, none there', words: ['wash', 'base'], env: cached })
  for (const word of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf']) {
    washCases.push({ verb: 'wash', name: `${word} in a project, refused as an unknown word`, words: ['wash', word], setup: washProject, check: washed([], [...BUILD, ...LOG, ...BOOT], 2) })
  }
  washCases.push({ verb: 'wash', name: '--quiet after the verb', words: ['wash', '--quiet'], setup: washProject, check: washed(BUILD, [...LOG, ...BOOT]) })
  washCases.push({ verb: 'wash', name: '--strict after the verb', words: ['wash', 'store', '--strict'], setup: withCache(true), env: cached })
  washCases.push({ verb: 'wash', name: '--color never after the verb, NO_COLOR unset', words: ['wash', '--color', 'never'], setup: washProject, env: colourless, check: washed(BUILD, [...LOG, ...BOOT]) })
  washCases.push({ verb: 'wash', name: '--color always after the verb', words: ['wash', 'nope', '--color', 'always'] })
  const SURFACE_CASES: SurfaceCase[] = [
    ...moveCases,
    ...noteCases,
    ...washCases,
    { verb: 'halt', name: '--quiet after the verb', words: [...ON_PORT, '--quiet'] },
    { verb: 'halt', name: '--strict after the verb (a warning fails the run)', words: [...ON_PORT, '--strict'], check: (twin: Ran2) => (twin.code === 1 ? '' : `node exit ${twin.code}, not 1`) },
    { verb: 'halt', name: '--color never after the verb, NO_COLOR unset', words: [...ON_PORT, '--color', 'never'], env: colourless },
    { verb: 'halt', name: '--utc after the verb, TZ fourteen hours ahead', words: [...ON_PORT, '--utc'], env: kiritimati, check: inUtc },
    { verb: 'halt', name: 'no lsof, ps or netstat on the PATH', words: ON_PORT, env: { ...env, PATH: '/nonexistent' } },
    { verb: 'mind', name: '--quiet after the verb', words: [...NOPE, '--quiet'] },
    { verb: 'mind', name: '--strict after the verb', words: ['mind', '--strict'] },
    { verb: 'mind', name: '--color never after the verb, NO_COLOR unset', words: [...NOPE, '--color', 'never'], env: colourless },
    { verb: 'mind', name: '--color always after the verb', words: [...NOPE, '--color', 'always'] },
    ...thrownCases,
    { verb: 'wake', name: '--quiet after the verb', words: [...NO_DIR, '--quiet'] },
    { verb: 'wake', name: '--strict after the verb', words: [...NO_DIR, '--strict'] },
    { verb: 'wake', name: '--color never after the verb, NO_COLOR unset', words: [...NO_DIR, '--color', 'never'], env: colourless },
    { verb: 'wake', name: 'a file where the project folder goes', words: ['wake', 'demo'], setup: dir => writeFileSync(join(dir, 'demo'), 'a file\n') },
    { verb: 'feed', name: 'in a project', words: ['feed'], setup: dir => writeFileSync(join(dir, 'deck.tree'), 'deck demo\n  mark <0.0.1>\n') },
    { verb: 'feed', name: '--quiet after the verb', words: ['feed', '--quiet'] },
    { verb: 'feed', name: '--strict after the verb', words: ['feed', '--strict'] },
    { verb: 'feed', name: '--color never after the verb, NO_COLOR unset', words: ['feed', '--color', 'never'], env: colourless },
    { verb: 'feed', name: '--color always after the verb', words: ['feed', '-p', '4100', '--color', 'always'] },
    { verb: 'feed', name: 'exits 2, usage', words: ['feed'], check: (twin: Ran2) => (twin.code === 2 ? '' : `node exit ${twin.code}, not 2`) },
    // fill's two scripts (item 2169): SHELL names zsh or bash, and node's script is the one for that shell
    ...(['zsh', 'bash'] as const).flatMap(shell =>
      [[], ['--log', 'json'], ['--plain']].map((view): SurfaceCase => ({
        verb: 'fill',
        name: `SHELL /bin/${shell}${view.length > 0 ? ` ${view.join(' ')}` : ''}`,
        words: ['fill', ...view],
        env: { ...env, SHELL: `/bin/${shell}` },
        check: (twin: Ran2) => {
          if (twin.code !== 0) return `node exit ${twin.code}, not 0`
          const zsh = twin.out.includes('#compdef term')
          return zsh === (shell === 'zsh') ? '' : `node's script ${zsh ? 'is' : 'is not'} the zsh one under SHELL /bin/${shell}`
        },
      })),
    ),
    // form, lint, look, scan, hunt over a real .tree file (item term-self-host-001-1411)
    ...(() => {
      const SAMPLE = 'task answer\n  like number\n  send back\n    code 42\n'
      const sampleProject = (dir: string): void => {
        mkdirSync(join(dir, 'code'), { recursive: true })
        writeFileSync(join(dir, 'deck.tree'), RELEASED)
        writeFileSync(join(dir, 'code', 'answer.tree'), SAMPLE)
      }
      return [
        { verb: 'form', name: 'formats a .tree file with --check', words: ['form', '--check', 'code/answer.tree'], setup: sampleProject },
        { verb: 'form', name: 'prints formatted source with --list', words: ['form', '--list', 'code/answer.tree'], setup: sampleProject },
        { verb: 'lint', name: 'lints a clean .tree file', words: ['lint', 'code/answer.tree'], setup: sampleProject },
        { verb: 'lint', name: 'lints a clean .tree file, --log json', words: ['lint', 'code/answer.tree', '--log', 'json'], setup: sampleProject },
        { verb: 'look', name: 'inspects a .tree file as table', words: ['look', 'code/answer.tree'], setup: sampleProject },
        { verb: 'look', name: 'inspects a .tree file as json', words: ['look', 'code/answer.tree', '--json'], setup: sampleProject },
        { verb: 'look', name: 'inspects a .tree file as csv', words: ['look', 'code/answer.tree', '--csv'], setup: sampleProject },
        { verb: 'scan', name: 'scans a valid .tree file', words: ['scan', 'code/answer.tree'], setup: sampleProject },
        { verb: 'scan', name: 'scans a valid .tree file, --back json', words: ['scan', 'code/answer.tree', '--back', 'json'], setup: sampleProject },
        { verb: 'hunt', name: 'hunts a project with 2 fuzz runs and 1 seed', words: ['hunt', '--runs', '2', '--seeds', '1', '--json'], setup: sampleProject },
      ] as SurfaceCase[]
    })(),
    // link over real packages under an isolated HOME (item term-self-host-001-1412)
    ...(() => {
      const linkHome = join(surfaceDir, 'link-home')
      const linkEnv: NodeJS.ProcessEnv = { ...env, HOME: linkHome }
      const linkColourless: NodeJS.ProcessEnv = { ...colourless, HOME: linkHome }
      const linkPkg = (dir: string): void => {
        mkdirSync(join(dir, 'link-home'), { recursive: true })
        writeFileSync(join(dir, 'deck.tree'), 'deck @demo/pkg\n  mark <0.1.0>\n')
      }
      const linkLocal = (dir: string): void => {
        mkdirSync(join(dir, 'link-home'), { recursive: true })
        mkdirSync(join(dir, 'local-pkg'), { recursive: true })
        writeFileSync(join(dir, 'deck.tree'), RELEASED)
        writeFileSync(join(dir, 'local-pkg', 'deck.tree'), 'deck @demo/local\n  mark <0.2.0>\n')
      }
      const linkGlobalReady = (dir: string): void => {
        mkdirSync(join(dir, 'link-home', '.base', '@term', 'code', 'link', '@demo'), { recursive: true })
        mkdirSync(join(dir, 'reg-pkg'), { recursive: true })
        writeFileSync(join(dir, 'deck.tree'), RELEASED)
        writeFileSync(join(dir, 'reg-pkg', 'deck.tree'), 'deck @demo/reg\n  mark <0.3.0>\n')
        symlinkSync(join(dir, 'reg-pkg'), join(dir, 'link-home', '.base', '@term', 'code', 'link', '@demo', 'reg'))
      }
      const linkToToss = (dir: string): void => {
        linkLocal(dir)
        mkdirSync(join(dir, 'link', '@demo'), { recursive: true })
        symlinkSync(join(dir, 'local-pkg'), join(dir, 'link', '@demo', 'local'))
      }
      const expectPath = (rel: string, present: boolean) => (twin: Ran2): string => {
        if (twin.code !== 0) return `node exit ${twin.code}, not 0`
        const has = existsSync(join(surfaceDir, rel))
        return has === present ? '' : `${rel} ${has ? 'exists' : 'is missing'} after the native run`
      }
      const cases: SurfaceCase[] = []
      for (const view of [[], ['--log', 'json'], ['--plain']]) {
        const shown = view.length > 0 ? `, ${view.join(' ')}` : ''
        cases.push({ verb: 'link', name: `registers global link${shown}`, words: ['link', ...view], setup: linkPkg, env: linkEnv, check: expectPath('link-home/.base/@term/code/link/@demo/pkg', true) })
        cases.push({ verb: 'link', name: `links local package path${shown}`, words: ['link', './local-pkg', ...view], setup: linkLocal, env: linkEnv, check: expectPath('link/@demo/local', true) })
        cases.push({ verb: 'link', name: `consumes global link${shown}`, words: ['link', '@demo/reg', ...view], setup: linkGlobalReady, env: linkEnv, check: expectPath('link/@demo/reg', true) })
        cases.push({ verb: 'link', name: `unlinks existing link${shown}`, words: ['link', '--toss', '@demo/local', ...view], setup: linkToToss, env: linkEnv, check: expectPath('link/@demo/local', false) })
      }
      cases.push({ verb: 'link', name: '--quiet after the verb', words: ['link', './local-pkg', '--quiet'], setup: linkLocal, env: linkEnv, check: expectPath('link/@demo/local', true) })
      cases.push({ verb: 'link', name: '--strict after the verb', words: ['link', './local-pkg', '--strict'], setup: linkLocal, env: linkEnv, check: expectPath('link/@demo/local', true) })
      cases.push({ verb: 'link', name: '--color never after the verb, NO_COLOR unset', words: ['link', './local-pkg', '--color', 'never'], setup: linkLocal, env: linkColourless, check: expectPath('link/@demo/local', true) })
      cases.push({ verb: 'link', name: '--color always after the verb', words: ['link', '--toss', '--color', 'always'], env: linkEnv })
      return cases
    })(),
    // make over a real .tree project and global flags (item term-self-host-001-1415)
    ...(() => {
      const SAMPLE = 'task answer\n  like number\n  send back\n    code 42\n'
      const sampleProject = (dir: string): void => {
        mkdirSync(join(dir, 'code'), { recursive: true })
        writeFileSync(join(dir, 'deck.tree'), RELEASED)
        writeFileSync(join(dir, 'code', 'answer.tree'), SAMPLE)
      }
      return [
        { verb: 'make-project', name: 'emits a .tree file for node', words: ['make', '--emit', 'node', 'code/answer.tree'], setup: sampleProject },
        { verb: 'make-project', name: '--quiet after the verb', words: ['make', 'demo.tree', '--quiet'] },
        { verb: 'make-project', name: '--strict after the verb', words: ['make', 'demo.tree', '--strict'] },
        { verb: 'make-project', name: '--color never after the verb, NO_COLOR unset', words: ['make', 'demo.tree', '--color', 'never'], env: colourless },
        { verb: 'make-project', name: '--color always after the verb', words: ['make', 'demo.tree', '--color', 'always'] },
        { verb: 'work', name: '--quiet after the verb', words: ['work', '--target', 'nope', '-p', '0', '--quiet'] },
        { verb: 'work', name: '--color never after the verb, NO_COLOR unset', words: ['work', '--target', 'nope', '-p', '0', '--color', 'never'], env: colourless },
      ] as SurfaceCase[]
    })(),
    // load, save, toss, seek, host, test-project, boot, hold, knit (items term-self-host-001-1413 and 1416)
    ...(() => {
      const SAMPLE = 'task answer\n  like number\n  back 42\n'
      const UNGUARDED = 'task first\n  take items, like list, like number\n  like number\n  save head, items/0\n  back head\n'
      const CLI_TREE = [
        'load @term/base/console',
        '  find log',
        '',
        'hook cli',
        '  hook say',
        '    slot who, like text',
        '    take times',
        '      like number',
        '      bind code 2',
        '    task say-who',
        '  hook greet',
        '    take loud, like boolean',
        '    task do-greet',
        '',
        'task say-who',
        '  take who, like text',
        '  take times, like number',
        '  like number',
        '  log(<{who}:{times}>)',
        '  back 0',
        '',
        'task do-greet',
        '  take loud, like boolean',
        '  like number',
        '  fork test, is-equal(loud, true)',
        '    hold',
        '      log(<HI>)',
        '    miss',
        '      log(<hi>)',
        '  back 0',
        '',
      ].join('\n')
      const isoHome = join(surfaceDir, 'home')
      const isoEnv: NodeJS.ProcessEnv = { ...env, HOME: isoHome }
      const isoColourless: NodeJS.ProcessEnv = { ...colourless, HOME: isoHome }
      const kp = generateKeyPairSync('ed25519')
      const fixedKeyJson = JSON.stringify({
        publicKey: kp.publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
        privateKey: kp.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'),
      }, null, 2)
      const pkgBase = 'deck @demo/pkg\n  mark <0.1.0>\n  head <Demo>\n'
      const samplePkg = (dir: string): void => {
        mkdirSync(join(dir, 'code'), { recursive: true })
        writeFileSync(join(dir, 'deck.tree'), pkgBase)
        writeFileSync(join(dir, 'code', 'base.tree'), SAMPLE)
      }
      const cleanLoadSetup = (dir: string): void => {
        samplePkg(dir)
        mkdirSync(join(dir, 'link', '@demo', 'dep'), { recursive: true })
      }
      const globalEmptySetup = (dir: string): void => {
        mkdirSync(join(dir, 'home'), { recursive: true })
      }
      const tossSetup = (dir: string): void => {
        samplePkg(dir)
        writeFileSync(join(dir, 'deck.tree'), `${pkgBase}  link @demo/dep, mark <0.1.0>\n`)
        mkdirSync(join(dir, 'link', '@demo', 'dep'), { recursive: true })
      }
      const seekMissingSetup = (dir: string): void => {
        samplePkg(dir)
        writeFileSync(join(dir, 'deck.tree'), `${pkgBase}  link @demo/missing, mark <0.1.0>\n`)
      }
      const hostKeySetup = (dir: string): void => {
        samplePkg(dir)
        mkdirSync(join(dir, 'home', '.base', '@term', 'code'), { recursive: true })
        writeFileSync(join(dir, 'home', '.base', '@term', 'code', 'key'), fixedKeyJson)
      }
      const testSetup = (dir: string): void => {
        samplePkg(dir)
        mkdirSync(join(dir, 'test'), { recursive: true })
        mkdirSync(join(dir, 'link', '@term'), { recursive: true })
        symlinkSync(join(TERM, 'deck', 'base'), join(dir, 'link', '@term', 'base'))
        writeFileSync(join(dir, 'test', 'answer.tree'), 'load ../code/base\n  find answer\n\ntest <checks answer>\n  want hold, is-equal(answer(), 42)\n')
      }
      const testFailSetup = (dir: string): void => {
        testSetup(dir)
        writeFileSync(join(dir, 'test', 'answer.tree'), 'load ../code/base\n  find answer\n\ntest <checks answer>\n  want hold, is-equal(answer(), 99)\n')
      }
      const cliSetup = (dir: string): void => {
        samplePkg(dir)
        mkdirSync(join(dir, 'link', '@term'), { recursive: true })
        symlinkSync(join(TERM, 'deck', 'base'), join(dir, 'link', '@term', 'base'))
        writeFileSync(join(dir, 'code', 'cli.tree'), CLI_TREE)
      }
      const unguardedSetup = (dir: string): void => {
        samplePkg(dir)
        writeFileSync(join(dir, 'code', 'first.tree'), UNGUARDED)
      }
      const knitExistingSetup = (dir: string): void => {
        mkdirSync(join(dir, 'tmp', 'knit', 'demo', 'project'), { recursive: true })
      }
      const checkBootedCli = (twin: Ran2): string => {
        if (twin.code !== 0) return `node exit ${twin.code}, not 0`
        const runJs = join(surfaceDir, 'dist', 'run.mjs')
        if (!existsSync(runJs)) return 'dist/run.mjs is missing after the native run'
        const expected: Array<[string[], number, string]> = [
          [['say', 'alice', '--times', '5'], 0, 'alice:5\n'],
          [['say', 'bob'], 0, 'bob:2\n'],
          [['greet', '--loud'], 0, 'HI\n'],
          [['--version'], 0, '0.1.0\n'],
        ]
        for (const [args, code, outText] of expected) {
          const ran = spawnSync(process.execPath, [runJs, ...args], { cwd: surfaceDir, encoding: 'utf8', timeout: 10000 })
          if (ran.status !== code || ran.stdout !== outText) {
            return `booted run ${args.join(' ')}: exit ${ran.status}, stdout ${JSON.stringify(ran.stdout)}`
          }
        }
        return ''
      }
      return [
        // load
        { verb: 'load', name: 'cleans unreferenced link offline', words: ['load', '--clean', '--offline'], setup: cleanLoadSetup, check: (twin: Ran2) => (twin.code !== 0 ? `node exit ${twin.code}` : existsSync(join(surfaceDir, 'link', '@demo', 'dep')) ? 'stale link remains' : '') },
        { verb: 'load', name: 'initializes global base offline', words: ['load', '--global', '--offline'], setup: globalEmptySetup, env: isoEnv, check: (twin: Ran2) => (twin.code !== 0 ? `node exit ${twin.code}` : existsSync(join(surfaceDir, 'home', '.base', 'deck.tree')) ? '' : '~/.base/deck.tree missing') },
        { verb: 'load', name: '--quiet after the verb', words: ['load', '--offline', '--quiet'] },
        { verb: 'load', name: '--strict after the verb', words: ['load', '--offline', '--strict'] },
        { verb: 'load', name: '--color never after the verb, NO_COLOR unset', words: ['load', '--offline', '--color', 'never'], env: colourless },
        { verb: 'load', name: '--color always after the verb', words: ['load', '--offline', '--color', 'always'] },
        // save
        { verb: 'save', name: '--global without deck', words: ['save', '--global'], setup: globalEmptySetup, env: isoEnv },
        { verb: 'save', name: '--quiet after the verb', words: ['save', '--quiet'] },
        { verb: 'save', name: '--strict after the verb', words: ['save', '--strict'] },
        { verb: 'save', name: '--color never after the verb, NO_COLOR unset', words: ['save', '--color', 'never'], env: colourless },
        { verb: 'save', name: '--color always after the verb', words: ['save', '--color', 'always'] },
        // toss
        { verb: 'toss', name: 'removes declared dependency and link', words: ['toss', '@demo/dep'], setup: tossSetup, check: (twin: Ran2) => (twin.code !== 0 ? `node exit ${twin.code}` : existsSync(join(surfaceDir, 'link', '@demo', 'dep')) ? 'link/@demo/dep still exists' : deckRead(surfaceDir) === pkgBase ? '' : `deck.tree left ${JSON.stringify(deckRead(surfaceDir))}`) },
        { verb: 'toss', name: '--quiet after the verb', words: ['toss', '--quiet'] },
        { verb: 'toss', name: '--strict after the verb', words: ['toss', '--strict'] },
        { verb: 'toss', name: '--color never after the verb, NO_COLOR unset', words: ['toss', '--color', 'never'], env: colourless },
        { verb: 'toss', name: '--color always after the verb', words: ['toss', '--color', 'always'] },
        // seek
        { verb: 'seek', name: 'clean project', words: ['seek'], setup: samplePkg },
        { verb: 'seek', name: 'missing declared package', words: ['seek'], setup: seekMissingSetup },
        { verb: 'seek', name: 'missing declared package, --log json', words: ['seek', '--log', 'json'], setup: seekMissingSetup },
        { verb: 'seek', name: 'missing declared package, --plain', words: ['seek', '--plain'], setup: seekMissingSetup },
        { verb: 'seek', name: '--audit --code --sarif writes SARIF cleanly', words: ['seek', '--audit', '--code', '--sarif', 'out.sarif'], setup: samplePkg, check: (twin: Ran2) => (twin.code !== 0 ? `node exit ${twin.code}` : existsSync(join(surfaceDir, 'out.sarif')) ? '' : 'out.sarif missing') },
        { verb: 'seek', name: '--quiet after the verb', words: ['seek', '--quiet'], setup: seekMissingSetup },
        { verb: 'seek', name: '--strict after the verb', words: ['seek', '--strict'], setup: samplePkg },
        { verb: 'seek', name: '--color never after the verb, NO_COLOR unset', words: ['seek', '--color', 'never'], setup: seekMissingSetup, env: colourless },
        { verb: 'seek', name: '--color always after the verb', words: ['seek', '--color', 'always'], setup: seekMissingSetup },
        // host
        { verb: 'host', name: 'dry run with saved keypair', words: ['host', '--dry'], setup: hostKeySetup, env: isoEnv },
        { verb: 'host', name: 'dry run with saved keypair, --log json', words: ['host', '--dry', '--log', 'json'], setup: hostKeySetup, env: isoEnv },
        { verb: 'host', name: 'dry run with saved keypair, --plain', words: ['host', '--dry', '--plain'], setup: hostKeySetup, env: isoEnv },
        { verb: 'host', name: '--quiet after the verb', words: ['host', '--dry', '--quiet'], setup: hostKeySetup, env: isoEnv },
        { verb: 'host', name: '--strict after the verb', words: ['host', '--dry', '--strict'], setup: hostKeySetup, env: isoEnv },
        { verb: 'host', name: '--color never after the verb, NO_COLOR unset', words: ['host', '--dry', '--color', 'never'], setup: hostKeySetup, env: isoColourless },
        { verb: 'host', name: '--color always after the verb', words: ['host', '--dry', '--color', 'always'], setup: hostKeySetup, env: isoEnv },
        // test-project
        { verb: 'test-project', name: 'runs passing test merged', words: ['test', '--merged'], setup: testSetup },
        { verb: 'test-project', name: 'runs passing test merged, --log json', words: ['test', '--merged', '--log', 'json'], setup: testSetup },
        { verb: 'test-project', name: 'runs passing test merged, --plain', words: ['test', '--merged', '--plain'], setup: testSetup },
        { verb: 'test-project', name: 'filters by --case merged', words: ['test', '--merged', '--case', 'checks'], setup: testSetup },
        { verb: 'test-project', name: 'reports failing want comparison merged', words: ['test', '--merged'], setup: testFailSetup },
        { verb: 'test-project', name: 'refuses unknown env on project', words: ['test', '--env', 'nonesuch'], setup: testSetup },
        { verb: 'test-project', name: '--quiet after the verb', words: ['test', '--merged', '--quiet'], setup: testSetup },
        { verb: 'test-project', name: '--strict after the verb', words: ['test', '--merged', '--strict'], setup: testSetup },
        { verb: 'test-project', name: '--color never after the verb, NO_COLOR unset', words: ['test', '--merged', '--color', 'never'], setup: testSetup, env: colourless },
        { verb: 'test-project', name: '--color always after the verb', words: ['test', '--merged', '--color', 'always'], setup: testSetup },
        // boot
        { verb: 'boot', name: 'builds CLI bundle with --out dist', words: ['boot', 'code/cli.tree', '--out', 'dist'], setup: cliSetup, env: { ...env, TERM_BOOT_MERGED: '1' }, check: checkBootedCli },
        { verb: 'boot', name: 'runs CLI command after --', words: ['boot', 'code/cli.tree', '--', 'say', 'alice', '--times', '4'], setup: cliSetup, env: { ...env, TERM_BOOT_MERGED: '1' } },
        { verb: 'boot', name: 'refuses non-cli --out dist', words: ['boot', 'code/base.tree', '--out', 'dist'], setup: samplePkg, env: { ...env, TERM_BOOT_MERGED: '1' } },
        { verb: 'boot', name: '--quiet after the verb', words: ['boot', 'missing.tree', '--quiet'] },
        { verb: 'boot', name: '--strict after the verb', words: ['boot', 'missing.tree', '--strict'] },
        { verb: 'boot', name: '--color never after the verb, NO_COLOR unset', words: ['boot', 'missing.tree', '--color', 'never'], env: colourless },
        { verb: 'boot', name: '--color always after the verb', words: ['boot', 'missing.tree', '--color', 'always'] },
        // hold
        { verb: 'hold', name: 'passes clean project', words: ['hold'], setup: samplePkg },
        { verb: 'hold', name: 'prints JSON report on clean project', words: ['hold', '--json'], setup: samplePkg },
        { verb: 'hold', name: 'refuses unguarded index', words: ['hold'], setup: unguardedSetup },
        { verb: 'hold', name: 'commits baseline to hold.json', words: ['hold', '--commit'], setup: unguardedSetup, check: (twin: Ran2) => (twin.code !== 0 ? `node exit ${twin.code}` : existsSync(join(surfaceDir, 'hold.json')) && readFileSync(join(surfaceDir, 'hold.json'), 'utf8').includes('code/first.tree first index 0') ? '' : `hold.json mismatch: ${existsSync(join(surfaceDir, 'hold.json')) ? readFileSync(join(surfaceDir, 'hold.json'), 'utf8') : 'missing'}`) },
        { verb: 'hold', name: '--quiet after the verb', words: ['hold', '--quiet'], setup: unguardedSetup },
        { verb: 'hold', name: '--strict after the verb', words: ['hold', '--strict'], setup: samplePkg },
        { verb: 'hold', name: '--color never after the verb, NO_COLOR unset', words: ['hold', '--color', 'never'], setup: unguardedSetup, env: colourless },
        { verb: 'hold', name: '--color always after the verb', words: ['hold', '--color', 'always'], setup: unguardedSetup },
        // knit
        { verb: 'knit', name: 'refuses existing run directory', words: ['knit', 'a counter', '--name', 'demo'], setup: knitExistingSetup },
        { verb: 'knit', name: 'thrown: missing --spec-file', words: ['knit', '--spec-file', 'missing.txt'], check: thrownOnNode },
        { verb: 'knit', name: '--quiet after the verb', words: ['knit', '--quiet'] },
        { verb: 'knit', name: '--strict after the verb', words: ['knit', '--strict'] },
        { verb: 'knit', name: '--color never after the verb, NO_COLOR unset', words: ['knit', '--color', 'never'], env: colourless },
        { verb: 'knit', name: '--color always after the verb', words: ['knit', '--color', 'always'] },
      ] as SurfaceCase[]
    })(),
  ]
  // GLOBALS BEFORE THE VERB (item term-self-host-001-1459): a global take written before the verb is the same take as
  // after it, short or valued, inline or not, on node and natively. Each case names the line with the take after the
  // verb (`after`), which node runs first in the same folder, made again for it: node's run of the line as written must
  // equal it (the take applied, never read as a command word), and the native run must equal node's, as every surface
  // case. A word that names no command past a valued global is refused naming that word, the same after it
  type BeforeCase = SurfaceCase & { after: string[] }
  const BEFORE_CASES: BeforeCase[] = [
    { verb: 'halt', name: '-q before the verb', words: ['-q', ...ON_PORT], after: [...ON_PORT, '-q'] },
    { verb: 'halt', name: '--utc before the verb, TZ fourteen hours ahead', words: ['--utc', ...ON_PORT], after: [...ON_PORT, '--utc'], env: kiritimati, check: inUtc },
    { verb: 'halt', name: '--log json before the verb', words: ['--log', 'json', ...ON_PORT], after: [...ON_PORT, '--log', 'json'] },
    { verb: 'halt', name: '--color=never before the verb, NO_COLOR unset', words: ['--color=never', ...ON_PORT], after: [...ON_PORT, '--color=never'], env: colourless },
    { verb: 'mind', name: '--strict before the verb', words: ['--strict', 'mind'], after: ['mind', '--strict'] },
    { verb: 'mind', name: '--log json before the verb', words: ['--log', 'json', 'mind'], after: ['mind', '--log', 'json'] },
    { verb: 'mind', name: '-q before the verb', words: ['-q', ...NOPE], after: [...NOPE, '-q'] },
    { verb: 'mind', name: '--color never before the verb, NO_COLOR unset', words: ['--color', 'never', ...NOPE], after: [...NOPE, '--color', 'never'], env: colourless },
    { verb: 'mind', name: '--back json before the verb (a take mind declares too)', words: ['--back', 'json', 'mind'], after: ['mind', '--back', 'json'] },
    { verb: 'mind', name: '--log json before a word that names no command', words: ['--log', 'json', 'nope'], after: ['nope', '--log', 'json'] },
    { verb: 'wake', name: '-q before the verb', words: ['-q', ...NO_DIR], after: [...NO_DIR, '-q'] },
    { verb: 'wake', name: '--log json before the verb', words: ['--log', 'json', ...NO_DIR], after: [...NO_DIR, '--log', 'json'] },
    { verb: 'wake', name: '--color never before the verb, NO_COLOR unset', words: ['--color', 'never', ...NO_DIR], after: [...NO_DIR, '--color', 'never'], env: colourless },
    { verb: 'feed', name: '--log json before the verb', words: ['--log', 'json', 'feed', '-p', '4100'], after: ['feed', '-p', '4100', '--log', 'json'] },
    { verb: 'feed', name: '-q before the verb', words: ['-q', 'feed'], after: ['feed', '-q'] },
    { verb: 'bump-code', name: '--log json before the verb', words: ['--log', 'json', 'move', 'mark'], after: ['move', 'mark', '--log', 'json'] },
    { verb: 'bump-code', name: '-q before the verb', words: ['-q', 'move', 'nope'], after: ['move', 'nope', '-q'] },
    { verb: 'note', name: '--log json before the verb', words: ['--log', 'json', 'note'], after: ['note', '--log', 'json'] },
    { verb: 'note', name: '-q before the verb', words: ['-q', 'note', 'nope'], after: ['note', 'nope', '-q'] },
    { verb: 'wash', name: '--log json before the verb', words: ['--log', 'json', 'wash', 'nope'], after: ['wash', 'nope', '--log', 'json'] },
    { verb: 'wash', name: '-q before the verb', words: ['-q', 'wash', 'nope'], after: ['wash', 'nope', '-q'] },
    { verb: 'link', name: '--log json before the verb', words: ['--log', 'json', 'link', '--toss'], after: ['link', '--toss', '--log', 'json'] },
    { verb: 'link', name: '-q before the verb', words: ['-q', 'link', '--toss', 'nope'], after: ['link', '--toss', 'nope', '-q'] },
    { verb: 'scan', name: '--log json before the verb', words: ['--log', 'json', 'scan', 'missing.tree'], after: ['scan', 'missing.tree', '--log', 'json'] },
    { verb: 'scan', name: '-q before the verb', words: ['-q', 'scan', 'missing.tree'], after: ['scan', 'missing.tree', '-q'] },
    { verb: 'make-project', name: '--log json before the verb', words: ['--log', 'json', 'make', 'demo.tree'], after: ['make', 'demo.tree', '--log', 'json'] },
    { verb: 'make-project', name: '-q before the verb', words: ['-q', 'make', 'demo.tree'], after: ['make', 'demo.tree', '-q'] },
    { verb: 'work', name: '--log json before the verb', words: ['--log', 'json', 'work', '--target', 'nope', '-p', '0'], after: ['work', '--target', 'nope', '-p', '0', '--log', 'json'] },
    { verb: 'work', name: '-q before the verb', words: ['-q', 'work', '--target', 'nope', '-p', '0'], after: ['work', '--target', 'nope', '-p', '0', '-q'] },
    { verb: 'load', name: '--log json before the verb', words: ['--log', 'json', 'load', '--offline'], after: ['load', '--offline', '--log', 'json'] },
    { verb: 'load', name: '-q before the verb', words: ['-q', 'load', '--offline'], after: ['load', '--offline', '-q'] },
    { verb: 'save', name: '--log json before the verb', words: ['--log', 'json', 'save'], after: ['save', '--log', 'json'] },
    { verb: 'save', name: '-q before the verb', words: ['-q', 'save'], after: ['save', '-q'] },
    { verb: 'toss', name: '--log json before the verb', words: ['--log', 'json', 'toss'], after: ['toss', '--log', 'json'] },
    { verb: 'toss', name: '-q before the verb', words: ['-q', 'toss'], after: ['toss', '-q'] },
    { verb: 'seek', name: '--log json before the verb', words: ['--log', 'json', 'seek'], after: ['seek', '--log', 'json'] },
    { verb: 'seek', name: '-q before the verb', words: ['-q', 'seek'], after: ['seek', '-q'] },
    { verb: 'host', name: '--log json before the verb', words: ['--log', 'json', 'host', '--dry'], after: ['host', '--dry', '--log', 'json'] },
    { verb: 'host', name: '-q before the verb', words: ['-q', 'host', '--dry'], after: ['host', '--dry', '-q'] },
    { verb: 'test-project', name: '--log json before the verb', words: ['--log', 'json', 'test'], after: ['test', '--log', 'json'] },
    { verb: 'test-project', name: '-q before the verb', words: ['-q', 'test'], after: ['test', '-q'] },
    { verb: 'boot', name: '--log json before the verb', words: ['--log', 'json', 'boot', 'missing.tree'], after: ['boot', 'missing.tree', '--log', 'json'] },
    { verb: 'boot', name: '-q before the verb', words: ['-q', 'boot', 'missing.tree'], after: ['boot', 'missing.tree', '-q'] },
    { verb: 'hold', name: '--log json before the verb', words: ['--log', 'json', 'hold'], after: ['hold', '--log', 'json'] },
    { verb: 'hold', name: '-q before the verb', words: ['-q', 'hold'], after: ['hold', '-q'] },
    { verb: 'knit', name: '--log json before the verb', words: ['--log', 'json', 'knit'], after: ['knit', '--log', 'json'] },
    { verb: 'knit', name: '-q before the verb', words: ['-q', 'knit'], after: ['knit', '-q'] },
  ]
  for (const one of BEFORE_CASES) {
    const dir = join(out, 'surface')
    rmSync(dir, { recursive: true, force: true })
    mkdirSync(dir, { recursive: true })
    const after = await run([process.execPath, LINE], { words: one.after, cwd: dir, env: one.env ?? env })
    const further = one.check
    one.check = (twin: Ran2, native: Ran2): string => {
      const wrong: string[] = []
      if (twin.code !== after.code) wrong.push(`node exit ${twin.code}, ${after.code} with the take after the verb`)
      if (mask(twin.out) !== mask(after.out)) wrong.push(`node stdout ${JSON.stringify(twin.out.slice(0, 400))}, with the take after the verb ${JSON.stringify(after.out.slice(0, 400))}`)
      if (mask(twin.err) !== mask(after.err)) wrong.push(`node stderr ${JSON.stringify(twin.err.slice(0, 400))}, with the take after the verb ${JSON.stringify(after.err.slice(0, 400))}`)
      const more = further?.(twin, native) ?? ''
      if (more !== '') wrong.push(more)
      return wrong.join('\n        ')
    }
    SURFACE_CASES.push(one)
  }
  const unlock = (dir: string): void => {
    try {
      chmodSync(memoryAt(dir), 0o755)
    } catch {}
    // wash's locked home (item 1505)
    try {
      chmodSync(washHome(dir), 0o755)
    } catch {}
  }
  const surfaceCase = async (one: SurfaceCase): Promise<void> => {
    const dir = join(out, 'surface')
    const fresh = (): void => {
      unlock(dir)
      rmSync(dir, { recursive: true, force: true })
      mkdirSync(dir, { recursive: true })
      one.setup?.(dir)
    }
    const shown = `verb ${one.verb}: ${one.name}: term ${one.words.join(' ')}`
    const before = new Date().getUTCHours()
    fresh()
    const twin = await run([process.execPath, LINE], { words: one.words, cwd: dir, env: one.env ?? env })
    fresh()
    const native = await run([real], { words: one.words, cwd: dir, env: one.env ?? env })
    unlock(dir)
    utcHours = [before, new Date().getUTCHours()].map(hour => String(hour).padStart(2, '0'))
    const wrong: string[] = []
    if (native.code !== twin.code) wrong.push(`exit: node ${twin.code}, native ${native.code}`)
    if (mask(native.out) !== mask(twin.out)) wrong.push(`stdout: node ${JSON.stringify(twin.out.slice(0, 400))}\n        native ${JSON.stringify(native.out.slice(0, 400))}`)
    if (mask(native.err) !== mask(twin.err)) wrong.push(`stderr: node ${JSON.stringify(twin.err.slice(0, 400))}\n        native ${JSON.stringify(native.err.slice(0, 400))}`)
    const further = one.check?.(twin, native) ?? ''
    if (further !== '') wrong.push(further)
    if (one.known !== undefined && wrong.length > 0) {
      known++
      console.log(`known ${shown}  (${one.known})`)
      return
    }
    ok(`${shown}: exit, stdout and stderr equal node's`, wrong.length === 0, wrong.join('\n        '))
  }
  // the dispatcher's own answers (term/compiler decision 018): `term` and the root deck's mark. --version and a verb's
  // --help byte for byte. The program's --help byte for byte from its second line on, and its first line PINNED on
  // each side (decision 018 rule 3's exception, item 1361 option b): node's CLI prints the program hook's note there
  // (work/dispatch.tree show-help), the console runtime the native term runs prints `<name> [command]` (work/hook/
  // deciding.tree help-of). Item term-self-host-001-1365 removes the pins
  const PINNED_NODE = 'Usage: term <verb> [objects] [options]'
  const PINNED_NATIVE = 'term [command]'
  const firstLine = (text: string): string => text.slice(0, Math.max(0, text.indexOf('\n')))
  const afterFirst = (text: string): string => text.slice(text.indexOf('\n') + 1)
  for (const words of [['--version'], ['make', '--help'], ['self', '--help'], ['--help'], ['--hint'], ['make', '--hint'], ['knit', '--hint']]) {
    const ask = { words, cwd: empty, env }
    const twin = await run(['node', LINE], ask)
    const native = await run([real], ask)
    const shown = words.join(' ')
    ok(`real: term ${shown} exit equals node's`, native.code === twin.code, `node ${twin.code}, native ${native.code}`)
    if (shown === '--help' || shown === '--hint') {
      ok(`real: term ${shown} line 1 on node is the pinned ${JSON.stringify(PINNED_NODE)}`, firstLine(twin.out) === PINNED_NODE, JSON.stringify(firstLine(twin.out)))
      ok(`real: term ${shown} line 1 natively is the pinned ${JSON.stringify(PINNED_NATIVE)}`, firstLine(native.out) === PINNED_NATIVE, JSON.stringify(firstLine(native.out)))
      ok(`real: term ${shown} stdout equals node's byte for byte from line 2 on`, afterFirst(native.out) === afterFirst(twin.out) && twin.out.length > 0, `node ${JSON.stringify(afterFirst(twin.out).slice(0, 400))}\nnative ${JSON.stringify(afterFirst(native.out).slice(0, 400))}`)
    } else {
      ok(`real: term ${shown} stdout equals node's byte for byte`, native.out === twin.out && twin.out.length > 0, `node ${JSON.stringify(twin.out.slice(0, 400))}\nnative ${JSON.stringify(native.out.slice(0, 400))}`)
    }
    ok(`real: term ${shown} stderr equals node's`, native.err === twin.err, `node ${JSON.stringify(twin.err)}\nnative ${JSON.stringify(native.err)}`)
  }
  // a forwarded verb that refuses in an empty folder (`term base status` was this case until the base verbs left
  // Term, change 001 decision 129)
  for (const words of [['note']]) {
    const ask = { words, cwd: empty, env }
    const twin = await run(['node', LINE], ask)
    const native = await run([real], ask)
    ok(`real: term ${words.join(' ')} exit equals node's`, native.code === twin.code, `node ${twin.code}, native ${native.code}`)
    ok(`real: term ${words.join(' ')} stdout equals node's`, mask(native.out) === mask(twin.out), `node ${JSON.stringify(twin.out)}\nnative ${JSON.stringify(native.out)}`)
    ok(`real: term ${words.join(' ')} stderr equals node's`, mask(native.err) === mask(twin.err), `node ${JSON.stringify(twin.err)}\nnative ${JSON.stringify(native.err)}`)
  }

  // A LINE OF ONLY PROGRAM TAKES NAMES NO COMMAND (item term-self-host-001-1468): `term -q` and `term --log json` are
  // refused as usage, exit 2, on node as natively, `No command given` when the takes are the whole line and the word
  // they stop at named otherwise (`term --`, a valued take with no value). Only `term` alone is the bare line
  const ONLY_TAKES: Array<{ words: string[]; said: string }> = [
    { words: ['-q'], said: 'No command given' },
    { words: ['--quiet'], said: 'No command given' },
    { words: ['--log', 'json'], said: 'No command given' },
    { words: ['--log=json'], said: 'No command given' },
    { words: ['--color', 'never'], said: 'No command given' },
    { words: ['-q', '--log', 'json', '--plain'], said: 'No command given' },
    { words: ['--strict', '--utc', '-y'], said: 'No command given' },
    { words: ['--no-motion'], said: 'No command given' },
    { words: ['--'], said: 'Unknown command "--"' },
    { words: ['-q', '--'], said: 'Unknown command "--"' },
    { words: ['--source'], said: 'Unknown command "--source"' },
  ]
  for (const one of ONLY_TAKES) {
    const ask = { words: one.words, cwd: empty, env }
    const twin = await run([process.execPath, LINE], ask)
    const native = await run([real], ask)
    const shown = `only takes: term ${one.words.join(' ')}`
    ok(`${shown}: node exits 2, usage`, twin.code === 2, `exit ${twin.code}\n${twin.out.slice(0, 200)}${twin.err.slice(0, 400)}`)
    ok(`${shown}: node says ${one.said} and prints nothing on stdout`, twin.err.includes(`term ${one.said}\n`) && twin.out === '', JSON.stringify(twin.err.slice(0, 400)))
    ok(`${shown}: exit equals node's`, native.code === twin.code, `node ${twin.code}, native ${native.code}`)
    ok(`${shown}: stdout equals node's`, native.out === twin.out, `node ${JSON.stringify(twin.out.slice(0, 400))}\nnative ${JSON.stringify(native.out.slice(0, 400))}`)
    ok(`${shown}: stderr equals node's`, mask(native.err) === mask(twin.err), `node ${JSON.stringify(twin.err.slice(0, 400))}\nnative ${JSON.stringify(native.err.slice(0, 400))}`)
  }

  // THE BARE LINE PRINTS THE BANNER (item term-self-host-001-1946, lead ruling 2026-11-30): `term` alone prints the
  // banner on stdout with exit 0 on node, and the native term answers the same through its entry's bare-console, where
  // its decision printed the program help with exit 2. Plain, and with FORCE_COLOR=1, so the colours are the same too
  // (NO_COLOR left out there: node warns on stderr when both are set)
  const { NO_COLOR: _plain, ...colorEnv } = env
  for (const [shown, bareEnv] of [['bare: term', env], ['bare: term (FORCE_COLOR=1)', { ...colorEnv, FORCE_COLOR: '1' }]] as const) {
    const ask = { words: [] as string[], cwd: empty, env: bareEnv }
    const twin = await run([process.execPath, LINE], ask)
    const native = await run([real], ask)
    ok(`${shown}: node exits 0 with the banner on stdout and nothing on stderr`, twin.code === 0 && twin.out.includes('Usage: term <verb> [objects] [options]') && twin.err === '', `exit ${twin.code}\n${twin.out.slice(0, 300)}${twin.err.slice(0, 300)}`)
    ok(`${shown}: exit equals node's`, native.code === twin.code, `node ${twin.code}, native ${native.code}`)
    ok(`${shown}: stdout equals node's byte for byte`, native.out === twin.out, `node ${JSON.stringify(twin.out.slice(0, 400))}\nnative ${JSON.stringify(native.out.slice(0, 400))}`)
    ok(`${shown}: stderr equals node's`, native.err === twin.err, `node ${JSON.stringify(twin.err.slice(0, 400))}\nnative ${JSON.stringify(native.err.slice(0, 400))}`)
  }

  // A VERB GOES NATIVE ONLY WITH ITS CASES (decision 167 point 6 of term/self-host/change/001-finish-self-host, item
  // term-self-host-001-1456): every task host/native/build.json lists as native has its command lines here, each run
  // on the real native term against node's, so a closure that starts to build on Rust never turns a verb native
  // unseen (trap T-1451 (4)). The build alone decides what is native, and this fails, naming the verb, for one with
  // no case
  let record: { nativeTasks?: unknown } | undefined
  try {
    record = JSON.parse(readFileSync(NATIVE_RECORD, 'utf8')) as { nativeTasks?: unknown }
  } catch {
    record = undefined
  }
  const nativeTasks = record && Array.isArray(record.nativeTasks) ? record.nativeTasks.filter((one): one is string => typeof one === 'string') : undefined
  if (nativeTasks === undefined) {
    ok('guard: host/native/build.json beside host/native/term lists its native verbs', false, `${NATIVE_RECORD} is missing or holds no nativeTasks list: run pnpm make:native`)
  } else {
    // mark-pass verbs forward `--help` straight to their child console rather than printing Term's own usage text
    const PASS_VERBS = new Set(['zone', 'mark-bench'])
    for (const task of nativeTasks) {
      const cases = VERB_CASES[task] ?? []
      ok(`guard: native verb ${task} has native-forward cases`, cases.length > 0, `host/native/build.json lists ${task} as native and native-forward has no case for it: add its command lines to VERB_CASES`)
      // mark boots deck/mark/code/line.tree, whose first run builds the boot cache and subsequent runs hit it: warm
      // once before comparing so node and native see the same cached build state
      if (task === 'mark-bench') {
        await run([process.execPath, LINE], { words: ['mark', '--help'], cwd: empty, env })
      }
      for (const words of cases) {
        const ask = { words, cwd: empty, env }
        const twin = await run(['node', LINE], ask)
        const native = await run([real], ask)
        const shown = words.join(' ')
        ok(`verb ${task}: term ${shown} exit equals node's`, native.code === twin.code, `node ${twin.code}, native ${native.code}`)
        ok(`verb ${task}: term ${shown} stdout equals node's`, mask(native.out) === mask(twin.out), `node ${JSON.stringify(twin.out.slice(0, 400))}\nnative ${JSON.stringify(native.out.slice(0, 400))}`)
        ok(`verb ${task}: term ${shown} stderr equals node's`, mask(native.err) === mask(twin.err), `node ${JSON.stringify(twin.err.slice(0, 400))}\nnative ${JSON.stringify(native.err.slice(0, 400))}`)
      }
      // the verb's own --help, byte for byte: it is the console's usage text, no clock in it (item 1409); pass verbs
      // run their forwarded child instead, so elapsed time is masked and stdout may be empty on failure
      if (cases.length > 0) {
        const verbWords = VERB_WORDS[task] ?? [task]
        const verb = verbWords.join(' ')
        const ask = { words: [...verbWords, '--help'], cwd: empty, env }
        const twin = await run([process.execPath, LINE], ask)
        const native = await run([real], ask)
        ok(`verb ${task}: term ${verb} --help exit equals node's`, native.code === twin.code, `node ${twin.code}, native ${native.code}`)
        if (PASS_VERBS.has(task)) {
          ok(`verb ${task}: term ${verb} --help stdout equals node's`, mask(native.out) === mask(twin.out), `node ${JSON.stringify(twin.out.slice(0, 400))}\nnative ${JSON.stringify(native.out.slice(0, 400))}`)
          ok(`verb ${task}: term ${verb} --help stderr equals node's`, mask(native.err) === mask(twin.err), `node ${JSON.stringify(twin.err.slice(0, 400))}\nnative ${JSON.stringify(native.err.slice(0, 400))}`)
        } else {
          ok(`verb ${task}: term ${verb} --help stdout equals node's byte for byte`, native.out === twin.out && twin.out.length > 0, `node ${JSON.stringify(twin.out.slice(0, 400))}\nnative ${JSON.stringify(native.out.slice(0, 400))}`)
          ok(`verb ${task}: term ${verb} --help stderr equals node's byte for byte`, native.err === twin.err, `node ${JSON.stringify(twin.err.slice(0, 400))}\nnative ${JSON.stringify(native.err.slice(0, 400))}`)
        }
      }
      for (const one of SURFACE_CASES.filter(c => c.verb === task)) await surfaceCase(one)
    }
  }
}

// the probe's own folder goes, as the gate's --temp-strict asks
rmSync(out, { recursive: true, force: true })

console.log(`\nnative-forward: ${pass} pass, ${fail} fail${known > 0 ? `, ${known} known` : ''}`)

if (fail > 0 || pass === 0) {
  process.exitCode = 1
}
