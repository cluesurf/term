// THE LAUNCHER (decision 140 of change 001-finish-self-host): runs a Term task under `task/` on STAGE0, before any
// `term` exists. `make:port` is `node task/launch.mjs port-build`, and `term:fixpoint` calls it the same way.
//
//   node task/launch.mjs <name> [argument ...]
//
// It does this and nothing else, so it holds no decision of the build (an F7 script, task/term/floor.ts HOST_SCRIPTS):
//
//   1. reads task/stage0.json and loads the pinned bundle `~/.base/@term/code/stage0/<id>/compile.mjs` (the path
//      deck/cli/code/home.ts `userHome('stage0', id, 'compile.mjs')` names, held equal by test/call/launch-home.ts).
//      A missing bundle exits 1 naming the command that installs it
//   2. compiles `task/<name>.tree` as ONE merged node program with stage0's own names (compile, nativePrelude,
//      projectResolver, projectLeanOf), never a name stage0 does not already export. A refused compile prints its
//      first diagnostics and exits 1
//   3. writes the program, its native prelude in front, to `.base/@term/code/task/<name>/<sha256 of its text>.ts`
//      (never over other bytes: the name is the hash) and runs it with the repository's tsx, the arguments after the
//      name passed on, `TERM_TASK_PROGRAM` set to that file, and exits with its code
//
// Run from the Term root, the way every script under task/ is. Imports only `node:*`.

import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, extname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = process.cwd()
const rawArguments = process.argv.slice(2)
let bypassCache = false
let startIndex = 0

if (rawArguments[0] === '--no-cache') {
  bypassCache = true
  startIndex = 1
}

const name = rawArguments[startIndex]
const rest = rawArguments.slice(startIndex + 1)

if (!name) {
  console.error('usage: node task/launch.mjs [--no-cache] <task name under task/> [argument ...]')
  process.exit(2)
}

function isCacheDisabledValue(value) {
  if (typeof value !== 'string') {
    return false
  }
  const normalized = value.trim().toLowerCase()
  return normalized === 'off' || normalized === '0' || normalized === 'false'
}

let bypassReason = ''
if (rawArguments[0] === '--no-cache' || rest.includes('--no-cache')) {
  bypassCache = true
  bypassReason = '--no-cache flag'
} else if (isCacheDisabledValue(process.env.TERM_MEMO)) {
  bypassCache = true
  bypassReason = `TERM_MEMO=${process.env.TERM_MEMO}`
} else if (isCacheDisabledValue(process.env.TERM_LAUNCH_CACHE)) {
  bypassCache = true
  bypassReason = `TERM_LAUNCH_CACHE=${process.env.TERM_LAUNCH_CACHE}`
}

const traceCache =
  process.env.TERM_LAUNCH_TRACE === '1' ||
  process.env.TERM_LAUNCH_TIMINGS === '1' ||
  rest.includes('--timings')
const sha = data => createHash('sha256').update(data).digest('hex')

const NON_BUILD_TERM_ENV_VARS = new Set([
  'TERM_LAUNCH_TRACE',
  'TERM_LAUNCH_TIMINGS',
  'TERM_LAUNCH_CACHE',
  'TERM_MEMO',
  'TERM_TASK_PROGRAM',
  'TERM_STAGE0',
  'TERM_PROGRAM',
  'TERM_PROGRAM_VERSION',
  'TERM_SESSION_ID',
  'TERM_FEATURES',
  'TERM_COLOR',
])

function captureBuildEnv(env) {
  const snapshot = {}
  const keys = Object.keys(env).sort()
  for (const key of keys) {
    const value = env[key]
    if (typeof value !== 'string') {
      continue
    }
    if (key === 'NODE_ENV') {
      snapshot[key] = value
      continue
    }
    if (key.startsWith('TERM_') && !NON_BUILD_TERM_ENV_VARS.has(key)) {
      snapshot[key] = value
    }
  }
  return snapshot
}

function firstEnvDiffReason(previousEnv, currentEnv) {
  const prev = previousEnv && typeof previousEnv === 'object' ? previousEnv : {}
  const curr = currentEnv && typeof currentEnv === 'object' ? currentEnv : {}
  const allKeys = [...new Set([...Object.keys(prev), ...Object.keys(curr)])].sort()
  for (const key of allKeys) {
    if (prev[key] !== curr[key]) {
      return `env ${key} changed`
    }
  }
  return undefined
}

function displayPath(filePath) {
  if (typeof filePath !== 'string' || filePath.length === 0) {
    return '<empty>'
  }
  const rel = relative(ROOT, filePath)
  return rel && !rel.startsWith('..') ? rel : filePath
}

function writeAtomic(targetPath, content) {
  mkdirSync(dirname(targetPath), { recursive: true })
  const temporaryPath = `${targetPath}.${process.pid}.part`
  writeFileSync(temporaryPath, content)
  renameSync(temporaryPath, targetPath)
}

function makeStatEntry(filePath, knownHash) {
  const fileStat = statSync(filePath)
  const digest = typeof knownHash === 'string' && knownHash.length > 0 ? knownHash : sha(readFileSync(filePath))
  return {
    size: fileStat.size,
    mtimeMs: fileStat.mtimeMs,
    sha256: digest,
  }
}

function fileMatchesEntry(filePath, entry, expectedHash) {
  if (!entry || typeof entry !== 'object') {
    return false
  }
  if (!existsSync(filePath)) {
    return false
  }
  let fileStat
  try {
    fileStat = statSync(filePath)
  } catch {
    return false
  }
  const targetHash = expectedHash || entry.sha256
  if (
    fileStat.size === entry.size &&
    fileStat.mtimeMs === entry.mtimeMs &&
    entry.sha256 === targetHash
  ) {
    return true
  }
  try {
    return sha(readFileSync(filePath)) === targetHash
  } catch {
    return false
  }
}

function recordNearestDeckManifests(filePath, recordedInputs, absentProbes) {
  let current = dirname(filePath)
  while (true) {
    for (const manifestName of ['deck.term', 'deck.tree']) {
      const candidate = join(current, manifestName)
      if (!recordedInputs.has(candidate)) {
        if (existsSync(candidate)) {
          try {
            recordedInputs.set(candidate, makeStatEntry(candidate))
          } catch {
            // Ignore unreadable ancestor file
          }
        } else if (absentProbes) {
          absentProbes.add(candidate)
        }
      }
    }
    if (current === ROOT) {
      break
    }
    const parent = dirname(current)
    if (parent === current) {
      break
    }
    current = parent
  }
}

function recordInputFile(filePath, recordedInputs, absentProbes) {
  if (typeof filePath !== 'string' || filePath.length === 0) {
    return
  }
  if (recordedInputs.has(filePath) || !existsSync(filePath)) {
    return
  }
  try {
    recordedInputs.set(filePath, makeStatEntry(filePath))
    recordNearestDeckManifests(filePath, recordedInputs, absentProbes)
    if (absentProbes && filePath.endsWith('.tree')) {
      const termSibling = `${filePath.slice(0, -'.tree'.length)}.term`
      if (!existsSync(termSibling)) {
        absentProbes.add(termSibling)
      }
    }
  } catch {
    // Skip non-regular or vanished paths
  }
}

function recordMissingResolverProbes(spec, from, absentProbes) {
  if (typeof spec !== 'string' || spec.length === 0 || typeof from !== 'string' || from.length === 0) {
    return
  }
  if (!spec.startsWith('./') && !spec.startsWith('../')) {
    return
  }
  const baseDir = dirname(from)
  const rawTarget = resolve(baseDir, spec)
  const candidates = extname(rawTarget)
    ? [rawTarget]
    : [
        `${rawTarget}.term`,
        `${rawTarget}.tree`,
        join(rawTarget, 'base.term'),
        join(rawTarget, 'base.tree'),
      ]
  for (const candidate of candidates) {
    if (!existsSync(candidate)) {
      absentProbes.add(candidate)
    }
  }
}

function checkBootstrapCache(manifestPath, expected) {
  if (!existsSync(manifestPath)) {
    return { hit: false, reason: 'manifest missing' }
  }
  let manifest
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  } catch {
    return { hit: false, reason: 'manifest unreadable' }
  }
  if (!manifest || manifest.schema !== 1) {
    return { hit: false, reason: `manifest schema mismatch (${manifest?.schema})` }
  }
  if (manifest.stage0Id !== expected.stage0Id) {
    return {
      hit: false,
      reason: `stage0Id changed (${String(manifest.stage0Id ?? '').slice(0, 8)} -> ${expected.stage0Id.slice(0, 8)})`,
    }
  }
  if (manifest.launcherHash !== expected.launcherHash) {
    return { hit: false, reason: 'launcher hash changed' }
  }
  if (manifest.taskFile !== expected.taskFile) {
    return { hit: false, reason: `taskFile changed (${displayPath(manifest.taskFile)} -> ${displayPath(expected.taskFile)})` }
  }
  if (manifest.stdlib !== expected.stdlib) {
    return { hit: false, reason: 'TERM_STDLIB changed' }
  }
  if (!manifest.envSnapshot || typeof manifest.envSnapshot !== 'object') {
    return { hit: false, reason: 'manifest missing envSnapshot' }
  }
  const envDiff = firstEnvDiffReason(manifest.envSnapshot, expected.envSnapshot)
  if (envDiff) {
    return { hit: false, reason: envDiff }
  }
  if (!fileMatchesEntry(expected.bundlePath, manifest.bundle, expected.stage0Id)) {
    return { hit: false, reason: 'stage0 bundle changed' }
  }
  if (
    typeof manifest.programPath !== 'string' ||
    typeof manifest.programHash !== 'string' ||
    !fileMatchesEntry(manifest.programPath, manifest.programStat, manifest.programHash)
  ) {
    return { hit: false, reason: 'cached program missing or changed' }
  }
  if (!manifest.inputs || typeof manifest.inputs !== 'object') {
    return { hit: false, reason: 'manifest missing inputs' }
  }
  for (const [inputPath, entry] of Object.entries(manifest.inputs)) {
    if (!fileMatchesEntry(inputPath, entry)) {
      return { hit: false, reason: `input changed: ${displayPath(inputPath)}` }
    }
  }
  if (manifest.runtimeShims && typeof manifest.runtimeShims === 'object') {
    for (const [shimPath, entry] of Object.entries(manifest.runtimeShims)) {
      if (!fileMatchesEntry(shimPath, entry)) {
        return { hit: false, reason: `runtime shim changed: ${displayPath(shimPath)}` }
      }
    }
  }
  if (Array.isArray(manifest.absentShims)) {
    for (const absentPath of manifest.absentShims) {
      if (existsSync(absentPath)) {
        return { hit: false, reason: `absent shim now exists: ${displayPath(absentPath)}` }
      }
    }
  }
  if (Array.isArray(manifest.absentProbes)) {
    for (const probePath of manifest.absentProbes) {
      if (existsSync(probePath)) {
        return { hit: false, reason: `absent probe now exists: ${displayPath(probePath)}` }
      }
    }
  }
  return { hit: true, manifest }
}

function runCompiledTask(programPath) {
  const run = spawnSync(process.execPath, ['--import', 'tsx', programPath, ...rest], {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, TERM_TASK_PROGRAM: programPath },
  })
  process.exit(run.status ?? 1)
}

const resolveTaskFile = taskName => {
  const termFile = join(ROOT, 'task', `${taskName}.term`)
  return existsSync(termFile) ? termFile : join(ROOT, 'task', `${taskName}.tree`)
}

// the stdlib every task loads is the working tree's: stage0's file sits under the user home, where the compiler's walk
// up from its own file finds none (the same folder that walk finds from deck/compiler)
process.env.TERM_STDLIB ??= join(ROOT, 'deck', 'base')

// 1. stage0 (native binary when kind === 'native', else legacy JS compile bundle)
const pin = JSON.parse(readFileSync(join(ROOT, 'task', 'stage0.json'), 'utf8'))
let jsId = pin.id

if (pin.kind === 'native') {
  const platformKey = `${process.platform}-${process.arch}`
  const nativeEntry = (pin.platforms && pin.platforms[platformKey]) || pin
  const nativeId = nativeEntry.id
  const binaryName = nativeEntry.binary || (process.platform === 'win32' ? 'term.exe' : 'term')
  const nativeBin = join(homedir(), '.base', '@term', 'code', 'stage0', nativeId, binaryName)

  if (existsSync(nativeBin) && sha(readFileSync(nativeBin)) === nativeId) {
    const file = resolveTaskFile(name)
    const run = spawnSync(nativeBin, ['run', file, '--', ...rest], {
      cwd: ROOT,
      stdio: 'inherit',
      env: { ...process.env, TERM_STAGE0: nativeBin },
    })

    process.exit(run.status ?? 1)
  }

  if (typeof pin.js_id === 'string' && pin.js_id) {
    jsId = pin.js_id
  } else {
    console.error(
      `launch: native stage0 ${nativeId} (${platformKey}) is not installed at ${nativeBin}. Pin it: pnpm --dir ${ROOT} stage0:pin -- --native`,
    )
    process.exit(1)
  }
}

const bundle = join(homedir(), '.base', '@term', 'code', 'stage0', jsId, 'compile.mjs')
const file = resolveTaskFile(name)
const launcherPath = fileURLToPath(import.meta.url)
const launcherHash = sha(readFileSync(launcherPath))
const taskDirectory = join(ROOT, '.base', '@term', 'code', 'task', name)
const manifestPath = join(taskDirectory, 'manifest.json')
const envSnapshot = captureBuildEnv(process.env)

// Fast path: reuse previously compiled task program when every input, env var, absent probe, and stage0 pin still holds
let missReason = bypassCache ? `cache bypassed (${bypassReason})` : ''
if (!bypassCache) {
  const checked = checkBootstrapCache(manifestPath, {
    stage0Id: jsId,
    launcherHash,
    taskFile: file,
    stdlib: process.env.TERM_STDLIB,
    bundlePath: bundle,
    envSnapshot,
  })
  if (checked.hit) {
    if (traceCache) {
      console.error(`launch: cache hit for ${name} (${checked.manifest.programHash.slice(0, 12)})`)
    }
    runCompiledTask(checked.manifest.programPath)
  }
  missReason = checked.reason
}

if (!existsSync(bundle) || sha(readFileSync(bundle)) !== jsId) {
  console.error(`launch: stage0 ${jsId} is not installed at ${bundle}. Install it: pnpm --dir ${ROOT} term:boot --install`)
  process.exit(1)
}

const stage0 = await import(pathToFileURL(bundle).href)

// 2. the task, compiled whole (recording every resolved input, absent probe, and runtime shim for the input-keyed manifest)
const recordedInputs = new Map()
const absentProbes = new Set()
if (file.endsWith('.tree')) {
  const preferredTerm = `${file.slice(0, -'.tree'.length)}.term`
  if (!existsSync(preferredTerm)) {
    absentProbes.add(preferredTerm)
  }
}
recordInputFile(file, recordedInputs, absentProbes)

const baseResolve = stage0.projectResolver(ROOT)
const trackedResolve = (spec, from, how) => {
  const found = baseResolve(spec, from, how)
  if (found && typeof found.file === 'string') {
    recordInputFile(found.file, recordedInputs, absentProbes)
  } else if (typeof found === 'string') {
    recordInputFile(found, recordedInputs, absentProbes)
  } else {
    recordMissingResolverProbes(spec, from, absentProbes)
  }
  return found
}

const baseLeanOf = stage0.projectLeanOf(ROOT)
const trackedLeanOf = (...args) => {
  const found = baseLeanOf(...args)
  if (found && typeof found.file === 'string') {
    recordInputFile(found.file, recordedInputs, absentProbes)
  } else if (typeof found === 'string' && existsSync(found)) {
    recordInputFile(found, recordedInputs, absentProbes)
  } else if (typeof args[0] === 'string') {
    const leanCandidate = args[0].replace(/\.(term|tree)$/, '.lean')
    if (leanCandidate !== args[0] && !existsSync(leanCandidate)) {
      absentProbes.add(leanCandidate)
    }
  }
  return found
}

const compileStartMs = performance.now()
const result = stage0.compile(
  { file, text: readFileSync(file, 'utf8') },
  { resolve: trackedResolve, leanOf: trackedLeanOf },
)
const compileMs = Math.round((performance.now() - compileStartMs) * 10) / 10

if (!result.ok) {
  console.error(`launch: ${file.startsWith(ROOT) ? file.slice(ROOT.length + 1) : file} does not compile (stage0.compile=${compileMs}ms)`)

  for (const d of result.diagnostics.slice(0, 5)) {
    const at = d.file ? ` (${d.file.startsWith(ROOT) ? d.file.slice(ROOT.length + 1) : d.file}${d.span ? `:${d.span.start.line + 1}` : ''})` : ''

    console.error(`  ${d.name}${at}: ${d.message}`)
  }

  process.exit(1)
}

// the native runtime shims the program docks, each file once (a second path to one file, as a case-insensitive disk
// gives, reads as empty)
const given = new Set()
const recordedShims = new Map()
const absentShims = new Set()
const prelude = stage0.nativePrelude(result.program, 'node', shimPath => {
  if (!existsSync(shimPath)) {
    absentShims.add(shimPath)
    return undefined
  }

  if (!recordedShims.has(shimPath)) {
    recordedShims.set(shimPath, makeStatEntry(shimPath))
  }

  const stat = statSync(shimPath)
  const key = `${stat.dev}:${stat.ino}`

  if (given.has(key)) {
    return ''
  }

  given.add(key)
  return readFileSync(shimPath, 'utf8')
})
const text = `${prelude ? `${prelude}\n` : ''}${result.typescript}`

// 3. the program, by its hash, with atomic input-keyed manifest, then run
const programHash = sha(text)
const program = join(taskDirectory, `${programHash}.ts`)

if (!existsSync(program)) {
  writeAtomic(program, text)
}

try {
  const manifestPayload = {
    schema: 1,
    stage0Id: jsId,
    launcherHash,
    taskFile: file,
    stdlib: process.env.TERM_STDLIB,
    envSnapshot,
    bundle: makeStatEntry(bundle, jsId),
    inputs: Object.fromEntries([...recordedInputs.entries()].sort(([a], [b]) => a.localeCompare(b))),
    runtimeShims: Object.fromEntries([...recordedShims.entries()].sort(([a], [b]) => a.localeCompare(b))),
    absentShims: [...absentShims].sort(),
    absentProbes: [...absentProbes].sort(),
    compileMs,
    missReason,
    programPath: program,
    programHash,
    programStat: makeStatEntry(program, programHash),
  }
  writeAtomic(manifestPath, `${JSON.stringify(manifestPayload, null, 2)}\n`)
} catch {
  // Never fail a task launch if the manifest cache cannot be written
}

if (traceCache) {
  console.error(`launch: cache miss for ${name} (${programHash.slice(0, 12)}) reason=${missReason} stage0.compile=${compileMs}ms`)
}

runCompiledTask(program)
