// THE LAUNCHER (decision 140 of change 001-finish-self-host): runs a Term task under `task/` on STAGE0, before any
// `term` exists. `make:port` is `node task/launch.mjs port-build`, and `term:fixpoint` calls it the same way.
//
//   node task/launch.mjs <name> [argument ...]
//
// It does this and nothing else, so it holds no decision of the build (an F7 script, task/fate/floor.ts HOST_SCRIPTS):
//
//   1. reads task/stage0.json and loads the pinned bundle `~/.base/@fate/code/stage0/<id>/compile.mjs` (the path
//      deck/command/code/home.ts `userHome('stage0', id, 'compile.mjs')` names, held equal by test/call/launch-home.ts).
//      A missing bundle exits 1 naming the command that installs it
//   2. compiles `task/<name>.tree` as ONE merged node program with stage0's own names (compile, nativePrelude,
//      projectResolver, projectLeanOf), never a name stage0 does not already export. A refused compile prints its
//      first diagnostics and exits 1
//   3. writes the program, its native prelude in front, to `.base/@fate/code/task/<name>/<sha256 of its text>.ts`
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
function readBridgeEnv(fateName, termName) {
  const fateValue = process.env[fateName]
  if (typeof fateValue === 'string' && fateValue.length > 0) {
    return fateValue
  }
  return process.env[termName]
}

function isFateWorkspace(rootDirectory) {
  const fateManifest = join(rootDirectory, 'deck.fate')
  if (existsSync(fateManifest)) {
    return true
  }
  const termManifest = join(rootDirectory, 'deck.term')
  if (existsSync(termManifest)) {
    try {
      return readFileSync(termManifest, 'utf8').includes('deck @fate/code')
    } catch {
      return false
    }
  }
  return false
}

const WORKSPACE_CACHE_SCOPE = isFateWorkspace(ROOT) ? '@fate' : '@term'

const launchStartMs = performance.now()
const rawArguments = process.argv.slice(2)
let bypassCache = false
let preferNative = readBridgeEnv('FATE_LAUNCH_NATIVE', 'TERM_LAUNCH_NATIVE') === '1'
let forceNode = readBridgeEnv('FATE_LAUNCH_ENGINE', 'TERM_LAUNCH_ENGINE') === 'node'
let forceNodeWorkers =
  readBridgeEnv('FATE_NODE_WORKERS', 'TERM_NODE_WORKERS') === '1' ||
  readBridgeEnv('FATE_NODE_WORKERS', 'TERM_NODE_WORKERS') === 'true'
let enableCpuProf = readBridgeEnv('FATE_LAUNCH_CPU_PROF', 'TERM_LAUNCH_CPU_PROF') === '1'
let startIndex = 0

while (startIndex < rawArguments.length) {
  const token = rawArguments[startIndex]
  if (token === '--no-cache') {
    bypassCache = true
    startIndex += 1
  } else if (token === '--native') {
    preferNative = true
    startIndex += 1
  } else if (token === '--node') {
    forceNode = true
    startIndex += 1
  } else if (token === '--node-workers') {
    forceNodeWorkers = true
    startIndex += 1
  } else if (token === '--cpu-prof') {
    enableCpuProf = true
    startIndex += 1
  } else {
    break
  }
}

const name = rawArguments[startIndex]
const rest = rawArguments.slice(startIndex + 1)
if (rest.includes('--node-workers')) {
  forceNodeWorkers = true
} else if (forceNodeWorkers && name === 'port-build') {
  rest.push('--node-workers')
}

if (!name) {
  console.error(
    'usage: node task/launch.mjs [--no-cache] [--native|--node] [--node-workers] [--cpu-prof] <task name under task/> [argument ...]',
  )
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
if (bypassCache || rest.includes('--no-cache')) {
  bypassCache = true
  bypassReason = '--no-cache flag'
} else if (isCacheDisabledValue(process.env.FATE_MEMO)) {
  bypassCache = true
  bypassReason = `FATE_MEMO=${process.env.FATE_MEMO}`
} else if (isCacheDisabledValue(process.env.TERM_MEMO)) {
  bypassCache = true
  bypassReason = `TERM_MEMO=${process.env.TERM_MEMO}`
} else if (isCacheDisabledValue(process.env.FATE_LAUNCH_CACHE)) {
  bypassCache = true
  bypassReason = `FATE_LAUNCH_CACHE=${process.env.FATE_LAUNCH_CACHE}`
} else if (isCacheDisabledValue(process.env.TERM_LAUNCH_CACHE)) {
  bypassCache = true
  bypassReason = `TERM_LAUNCH_CACHE=${process.env.TERM_LAUNCH_CACHE}`
}

const traceCache =
  readBridgeEnv('FATE_LAUNCH_TRACE', 'TERM_LAUNCH_TRACE') === '1' ||
  readBridgeEnv('FATE_LAUNCH_TIMINGS', 'TERM_LAUNCH_TIMINGS') === '1' ||
  rest.includes('--timings')
const timingsOutputPath = String(readBridgeEnv('FATE_LAUNCH_TIMINGS_FILE', 'TERM_LAUNCH_TIMINGS_FILE') ?? '').trim()
const sha = data => createHash('sha256').update(data).digest('hex')

const NON_BUILD_TERM_ENV_VARS = new Set([
  'FATE_LAUNCH_TRACE',
  'FATE_LAUNCH_TIMINGS',
  'FATE_LAUNCH_TIMINGS_FILE',
  'FATE_LAUNCH_CACHE',
  'FATE_LAUNCH_ENGINE',
  'FATE_LAUNCH_NATIVE',
  'FATE_LAUNCH_CPU_PROF',
  'FATE_NATIVE_DRIVER',
  'FATE_NODE_WORKERS',
  'FATE_PORT_SCOPE',
  'FATE_PORT_WORKERS',
  'FATE_TRUST_FRESH_PORTS',
  'FATE_BUNDLE_FORCE',
  'FATE_PORT_METRICS',
  'FATE_PORT_TIMINGS_FILE',
  'FATE_REMOTE_CACHE',
  'FATE_REMOTE_CACHE_TOKEN',
  'FATE_REMOTE_CACHE_READ_ONLY',
  'FATE_BINARY_UNIT_CACHE',
  'FATE_UNIT_CACHE_COMPRESS',
  'FATE_MEMO',
  'FATE_TASK_PROGRAM',
  'FATE_STAGE0',
  'TERM_LAUNCH_TRACE',
  'TERM_LAUNCH_TIMINGS',
  'TERM_LAUNCH_TIMINGS_FILE',
  'TERM_LAUNCH_CACHE',
  'TERM_LAUNCH_ENGINE',
  'TERM_LAUNCH_NATIVE',
  'TERM_LAUNCH_CPU_PROF',
  'TERM_NATIVE_DRIVER',
  'TERM_NODE_WORKERS',
  'TERM_PORT_SCOPE',
  'TERM_PORT_WORKERS',
  'TERM_TRUST_FRESH_PORTS',
  'TERM_BUNDLE_FORCE',
  'TERM_PORT_METRICS',
  'TERM_PORT_TIMINGS_FILE',
  'TERM_REMOTE_CACHE',
  'TERM_REMOTE_CACHE_TOKEN',
  'TERM_REMOTE_CACHE_READ_ONLY',
  'TERM_BINARY_UNIT_CACHE',
  'TERM_UNIT_CACHE_COMPRESS',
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
    if ((key.startsWith('FATE_') || key.startsWith('TERM_')) && !NON_BUILD_TERM_ENV_VARS.has(key)) {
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
    for (const manifestName of ['deck.fate', 'deck.term', 'deck.tree']) {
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
      const fateSibling = `${filePath.slice(0, -'.tree'.length)}.fate`
      if (!existsSync(fateSibling)) {
        absentProbes.add(fateSibling)
      }
      const termSibling = `${filePath.slice(0, -'.tree'.length)}.term`
      if (!existsSync(termSibling)) {
        absentProbes.add(termSibling)
      }
    } else if (absentProbes && filePath.endsWith('.term')) {
      const fateSibling = `${filePath.slice(0, -'.term'.length)}.fate`
      if (!existsSync(fateSibling)) {
        absentProbes.add(fateSibling)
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
        `${rawTarget}.fate`,
        `${rawTarget}.term`,
        `${rawTarget}.tree`,
        join(rawTarget, 'base.fate'),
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

function recordLaunchTelemetry(summary) {
  if (traceCache) {
    console.error(
      `launch: ${summary.task} engine=${summary.engine} cache=${summary.cacheStatus} stage0_check=${summary.stage0CheckMs}ms cache_check=${summary.cacheCheckMs}ms compile=${summary.compileMs}ms exec=${summary.execMs}ms total=${summary.totalMs}ms`,
    )
  }
  if (timingsOutputPath) {
    try {
      mkdirSync(dirname(timingsOutputPath), { recursive: true })
      const line = `${JSON.stringify({ schema: 1, kind: 'launch_timing', ...summary })}\n`
      const existing = existsSync(timingsOutputPath) ? readFileSync(timingsOutputPath, 'utf8') : ''
      writeAtomic(timingsOutputPath, `${existing}${line}`)
    } catch {
      // Telemetry write errors must never break task execution
    }
  }
}

function resolveCpuProfileDirectory() {
  const flagIndex = rest.indexOf('--cpu-prof-dir')
  if (flagIndex >= 0 && typeof rest[flagIndex + 1] === 'string' && rest[flagIndex + 1]) {
    return resolve(ROOT, rest[flagIndex + 1])
  }
  return join(ROOT, '.base', WORKSPACE_CACHE_SCOPE, 'code', 'profile')
}

function probeNativeBinary(binaryPath) {
  if (typeof binaryPath !== 'string' || binaryPath.length === 0 || !existsSync(binaryPath)) {
    return false
  }
  try {
    const probe = spawnSync(binaryPath, ['--version'], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 3000,
    })
    if (probe.status !== 0) {
      return false
    }
    const output = `${probe.stdout ?? ''}${probe.stderr ?? ''}`.trim()
    return output.length > 0
  } catch {
    return false
  }
}

function resolveFreshHostNativeBinary() {
  const verified = resolveWorkspaceNativeBinary()
  if (verified && probeNativeBinary(verified.binary)) {
    return verified
  }
  const binaryCandidates = process.platform === 'win32' ? ['fate.exe', 'term.exe'] : ['fate', 'term']
  const bundlePath = join(ROOT, 'host', 'line.js')
  let bundleMtimeMs = 0
  if (existsSync(bundlePath)) {
    try {
      bundleMtimeMs = statSync(bundlePath).mtimeMs
    } catch {
      bundleMtimeMs = 0
    }
  }
  for (const binaryName of binaryCandidates) {
    const candidate = join(ROOT, 'host', 'native', binaryName)
    if (!existsSync(candidate)) {
      continue
    }
    try {
      const candidateStat = statSync(candidate)
      if (!candidateStat.isFile()) {
        continue
      }
      if (bundleMtimeMs > 0 && bundleMtimeMs > candidateStat.mtimeMs) {
        continue
      }
      if (probeNativeBinary(candidate)) {
        return { binary: candidate, digest: '' }
      }
    } catch {
      // Try next candidate
    }
  }
  return undefined
}

function resolveNativeFateDriver(pin) {
  const explicitDriver = readBridgeEnv('FATE_NATIVE_DRIVER', 'TERM_NATIVE_DRIVER')
  if (explicitDriver && probeNativeBinary(explicitDriver)) {
    return { binary: explicitDriver, source: 'env' }
  }
  const hostNative = resolveFreshHostNativeBinary()
  if (hostNative) {
    return { binary: hostNative.binary, source: 'workspace' }
  }
  const stage0Native = resolveVerifiedNativeStage0(pin)
  if (stage0Native && !stage0Native.missing && probeNativeBinary(stage0Native.binary)) {
    return { binary: stage0Native.binary, source: 'stage0' }
  }
  return undefined
}

function runCompiledTask(programPath, timingState, nativeDriverPath) {
  const nodeArguments = []
  if (enableCpuProf) {
    const profileDirectory = resolveCpuProfileDirectory()
    mkdirSync(profileDirectory, { recursive: true })
    nodeArguments.push('--cpu-prof', `--cpu-prof-dir=${profileDirectory}`)
  }
  nodeArguments.push('--import', 'tsx', programPath, ...rest)
  const childEnvironment = {
    ...process.env,
    FATE_TASK_PROGRAM: programPath,
    TERM_TASK_PROGRAM: programPath,
  }
  if (name === 'port-build') {
    // `--node` / `FATE_LAUNCH_ENGINE=node` selects the Node coordinator only;
    // keep `FATE_NATIVE_DRIVER` intact unless `--node-workers` or `FATE_NODE_WORKERS=1` is explicitly requested.
    if (forceNodeWorkers) {
      childEnvironment.FATE_NODE_WORKERS = '1'
      delete childEnvironment.FATE_NATIVE_DRIVER
      delete childEnvironment.TERM_NATIVE_DRIVER
    } else if (typeof nativeDriverPath === 'string' && nativeDriverPath.length > 0) {
      childEnvironment.FATE_NATIVE_DRIVER = nativeDriverPath
    }
  }
  const execStartMs = performance.now()
  const run = spawnSync(process.execPath, nodeArguments, {
    cwd: ROOT,
    stdio: 'inherit',
    env: childEnvironment,
  })
  const execMs = Math.round((performance.now() - execStartMs) * 10) / 10
  const totalMs = Math.round((performance.now() - launchStartMs) * 10) / 10
  recordLaunchTelemetry({
    task: name,
    engine: 'node',
    cacheStatus: timingState.cacheStatus,
    stage0CheckMs: timingState.stage0CheckMs,
    cacheCheckMs: timingState.cacheCheckMs,
    compileMs: timingState.compileMs,
    execMs,
    totalMs,
    exitCode: run.status ?? 1,
  })
  process.exit(run.status ?? 1)
}

function resolvePortManifestPath() {
  const fateManifest = join(ROOT, '.base', '@fate', 'code', 'port-build.json')
  if (existsSync(fateManifest)) {
    return fateManifest
  }
  return join(ROOT, '.base', '@term', 'code', 'port-build.json')
}

function resolveWorkspaceNativeBinary() {
  const binaryCandidates = process.platform === 'win32' ? ['fate.exe', 'term.exe'] : ['fate', 'term']
  const manifestPath = join(ROOT, 'host', 'native', 'artifact-manifest.json')
  if (!existsSync(manifestPath)) {
    return undefined
  }
  let manifest
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  } catch {
    return undefined
  }
  if (manifest?.schema !== 1) {
    return undefined
  }
  const portManifestPath = resolvePortManifestPath()
  if (existsSync(portManifestPath) && manifest.portManifestHash) {
    try {
      const currentPortHash = sha(readFileSync(portManifestPath))
      if (currentPortHash !== manifest.portManifestHash) {
        return undefined
      }
    } catch {
      return undefined
    }
  }
  for (const binaryName of binaryCandidates) {
    const candidate = join(ROOT, 'host', 'native', binaryName)
    if (!existsSync(candidate)) {
      continue
    }
    try {
      const expectedHash =
        manifest?.outputHashes?.[`host/native/${binaryName}`] ||
        manifest?.outputHashes?.['host/native/fate'] ||
        manifest?.outputHashes?.['host/native/term'] ||
        ''
      const actualHash = sha(readFileSync(candidate))
      if (expectedHash && expectedHash === actualHash) {
        return { binary: candidate, digest: actualHash }
      }
    } catch {
      // Try next candidate
    }
  }
  return undefined
}

function resolveVerifiedNativeStage0(pin) {
  const platformKey = `${process.platform}-${process.arch}`
  const defaultBinaryName = process.platform === 'win32' ? 'term.exe' : 'term'
  const fateBinaryName = process.platform === 'win32' ? 'fate.exe' : 'fate'
  const nativeEntry =
    pin.kind === 'native'
      ? (pin.platforms && pin.platforms[platformKey]) || pin
      : (pin.native_platforms && pin.native_platforms[platformKey]) ||
        (typeof pin.native_id === 'string' && pin.native_id
          ? { id: pin.native_id, binary: pin.native_binary || defaultBinaryName }
          : undefined)
  if (!nativeEntry || typeof nativeEntry.id !== 'string' || !nativeEntry.id) {
    return undefined
  }
  const binaryCandidates = nativeEntry.binary
    ? [nativeEntry.binary, fateBinaryName, defaultBinaryName]
    : [fateBinaryName, defaultBinaryName]
  const uniqueBinaries = [...new Set(binaryCandidates)]
  for (const scopeDir of ['@fate', '@term']) {
    for (const binaryName of uniqueBinaries) {
      const nativeBin = join(homedir(), '.base', scopeDir, 'code', 'stage0', nativeEntry.id, binaryName)
      if (existsSync(nativeBin) && sha(readFileSync(nativeBin)) === nativeEntry.id) {
        return { binary: nativeBin, digest: nativeEntry.id, required: pin.kind === 'native', platformKey }
      }
    }
  }
  const primaryBinary = nativeEntry.binary || defaultBinaryName
  const missingPath = join(homedir(), '.base', WORKSPACE_CACHE_SCOPE, 'code', 'stage0', nativeEntry.id, primaryBinary)
  if (pin.kind === 'native') {
    return { missing: true, binary: missingPath, digest: nativeEntry.id, required: true, platformKey }
  }
  return undefined
}

const resolveTaskFile = taskName => {
  const fateFile = join(ROOT, 'task', `${taskName}.fate`)
  if (existsSync(fateFile)) {
    return fateFile
  }
  const termFile = join(ROOT, 'task', `${taskName}.term`)
  return existsSync(termFile) ? termFile : join(ROOT, 'task', `${taskName}.tree`)
}

// the stdlib every task loads is the working tree's: stage0's file sits under the user home, where the compiler's walk
// up from its own file finds none (the same folder that walk finds from deck/compiler)
const resolvedStdlib = readBridgeEnv('FATE_STDLIB', 'TERM_STDLIB') || join(ROOT, 'deck', 'base')
process.env.TERM_STDLIB ??= resolvedStdlib
if (process.env.FATE_STDLIB !== undefined) {
  process.env.FATE_STDLIB = resolvedStdlib
}

// 1. stage0 (verified native binary fast path when pinned or explicitly requested, else JS stage0 bundle)
const stage0CheckStartMs = performance.now()
const pin = JSON.parse(readFileSync(join(ROOT, 'task', 'stage0.json'), 'utf8'))
let jsId = pin.id

// Node-hosted bootstrap tasks (`case node` / `role typescript` binds using stage0 `compile.mjs`, `esbuild`, and `tsx`)
// must run on the JS stage0 bundle even when `task/stage0.json` also carries a hybrid `native_platforms` pin.
const NODE_BOOTSTRAP_TASKS = new Set(['port-build', 'stage0', 'port-trace/probe'])
const skipNativeStage0 = forceNode || (NODE_BOOTSTRAP_TASKS.has(name) && !preferNative)
const nativeStage0 = skipNativeStage0 ? undefined : resolveVerifiedNativeStage0(pin)
if (nativeStage0 && !nativeStage0.missing && probeNativeBinary(nativeStage0.binary)) {
  const stage0CheckMs = Math.round((performance.now() - stage0CheckStartMs) * 10) / 10
  const file = resolveTaskFile(name)
  const execStartMs = performance.now()
  const run = spawnSync(nativeStage0.binary, ['run', file, '--', ...rest], {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, FATE_STAGE0: nativeStage0.binary, TERM_STAGE0: nativeStage0.binary },
  })
  const execMs = Math.round((performance.now() - execStartMs) * 10) / 10
  const totalMs = Math.round((performance.now() - launchStartMs) * 10) / 10
  recordLaunchTelemetry({
    task: name,
    engine: 'native-stage0',
    cacheStatus: 'native',
    stage0CheckMs,
    cacheCheckMs: 0,
    compileMs: 0,
    execMs,
    totalMs,
    exitCode: run.status ?? 1,
  })
  process.exit(run.status ?? 1)
}

if (nativeStage0 && nativeStage0.missing) {
  if (typeof pin.js_id === 'string' && pin.js_id) {
    jsId = pin.js_id
  } else {
    console.error(
      `launch: native stage0 ${nativeStage0.digest} (${nativeStage0.platformKey}) is not installed at ${nativeStage0.binary}. Pin it: pnpm --dir ${ROOT} stage0:pin -- --native`,
    )
    process.exit(1)
  }
}

// Optional verified workspace native binary fast path (never used for port-build to preserve stage0 isolation)
if (!forceNode && preferNative && name !== 'port-build') {
  const workspaceNative = resolveWorkspaceNativeBinary()
  if (workspaceNative && probeNativeBinary(workspaceNative.binary)) {
    const stage0CheckMs = Math.round((performance.now() - stage0CheckStartMs) * 10) / 10
    const file = resolveTaskFile(name)
    const execStartMs = performance.now()
    const run = spawnSync(workspaceNative.binary, ['run', file, '--', ...rest], {
      cwd: ROOT,
      stdio: 'inherit',
      env: { ...process.env, FATE_STAGE0: workspaceNative.binary, TERM_STAGE0: workspaceNative.binary },
    })
    const execMs = Math.round((performance.now() - execStartMs) * 10) / 10
    const totalMs = Math.round((performance.now() - launchStartMs) * 10) / 10
    recordLaunchTelemetry({
      task: name,
      engine: 'native-workspace',
      cacheStatus: 'native',
      stage0CheckMs,
      cacheCheckMs: 0,
      compileMs: 0,
      execMs,
      totalMs,
      exitCode: run.status ?? 1,
    })
    process.exit(run.status ?? 1)
  }
}
const portBuildNativeDriver =
  name === 'port-build' && !forceNodeWorkers ? resolveNativeFateDriver(pin)?.binary ?? '' : ''
const stage0CheckMs = Math.round((performance.now() - stage0CheckStartMs) * 10) / 10

const fateBundle = join(homedir(), '.base', '@fate', 'code', 'stage0', jsId, 'compile.mjs')
const termBundle = join(homedir(), '.base', '@term', 'code', 'stage0', jsId, 'compile.mjs')
const bundle = existsSync(fateBundle) ? fateBundle : termBundle
const file = resolveTaskFile(name)
const launcherPath = fileURLToPath(import.meta.url)
const launcherHash = sha(readFileSync(launcherPath))
const taskDirectory = join(ROOT, '.base', WORKSPACE_CACHE_SCOPE, 'code', 'task', name)
const manifestPath = join(taskDirectory, 'manifest.json')
const envSnapshot = captureBuildEnv(process.env)

// Fast path: reuse previously compiled task program when every input, env var, absent probe, and stage0 pin still holds
let missReason = bypassCache ? `cache bypassed (${bypassReason})` : ''
const cacheCheckStartMs = performance.now()
if (!bypassCache) {
  const checked = checkBootstrapCache(manifestPath, {
    stage0Id: jsId,
    launcherHash,
    taskFile: file,
    stdlib: resolvedStdlib,
    bundlePath: bundle,
    envSnapshot,
  })
  const cacheCheckMs = Math.round((performance.now() - cacheCheckStartMs) * 10) / 10
  if (checked.hit) {
    if (traceCache) {
      console.error(`launch: cache hit for ${name} (${checked.manifest.programHash.slice(0, 12)})`)
    }
    runCompiledTask(
      checked.manifest.programPath,
      {
        cacheStatus: 'hit',
        stage0CheckMs,
        cacheCheckMs,
        compileMs: 0,
      },
      portBuildNativeDriver,
    )
  }
  missReason = checked.reason
}
const cacheCheckMs = Math.round((performance.now() - cacheCheckStartMs) * 10) / 10

if (!existsSync(bundle) || sha(readFileSync(bundle)) !== jsId) {
  console.error(`launch: stage0 ${jsId} is not installed at ${bundle}. Install it: pnpm --dir ${ROOT} term:boot --install`)
  process.exit(1)
}

const stage0 = await import(pathToFileURL(bundle).href)

// 2. the task, compiled whole (recording every resolved input, absent probe, and runtime shim for the input-keyed manifest)
const recordedInputs = new Map()
const absentProbes = new Set()
if (file.endsWith('.tree')) {
  const preferredFate = `${file.slice(0, -'.tree'.length)}.fate`
  if (!existsSync(preferredFate)) {
    absentProbes.add(preferredFate)
  }
  const preferredTerm = `${file.slice(0, -'.tree'.length)}.term`
  if (!existsSync(preferredTerm)) {
    absentProbes.add(preferredTerm)
  }
} else if (file.endsWith('.term')) {
  const preferredFate = `${file.slice(0, -'.term'.length)}.fate`
  if (!existsSync(preferredFate)) {
    absentProbes.add(preferredFate)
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
    const leanCandidate = args[0].replace(/\.(fate|term|tree)$/, '.lean')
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
  const diagnostics = Array.isArray(result.diagnostics) ? result.diagnostics : []
  const maximumDiagnostics = 50
  console.error(`launch: ${file.startsWith(ROOT) ? file.slice(ROOT.length + 1) : file} does not compile (stage0.compile=${compileMs}ms)`)

  for (const d of diagnostics.slice(0, maximumDiagnostics)) {
    const at = d.file ? ` (${d.file.startsWith(ROOT) ? d.file.slice(ROOT.length + 1) : d.file}${d.span ? `:${d.span.start.line + 1}` : ''})` : ''

    console.error(`  ${d.name}${at}: ${d.message}`)
  }

  if (diagnostics.length > maximumDiagnostics) {
    console.error(`  ... showing first ${maximumDiagnostics} of ${diagnostics.length} diagnostics`)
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
    stdlib: resolvedStdlib,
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

runCompiledTask(
  program,
  {
    cacheStatus: bypassCache ? 'bypass' : 'miss',
    stage0CheckMs,
    cacheCheckMs,
    compileMs,
  },
  portBuildNativeDriver,
)
