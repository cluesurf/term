// Compile and bundle `task/release.term` (with its real Node runtime prelude and
// `dock.mjs` CLI dispatcher) into a reusable precompiled Node release driver at
// `host/release.mjs` plus an input-keyed manifest at `host/release-manifest.json`.
//
// Skips in <50ms when every input, compiler digest, tsconfig, and output matches.
// Usage:
//   node task/term/bundle-release.mjs [--force]
//   TERM_LINE_JS=/abs/path/to/host/line.js node task/term/bundle-release.mjs

import { build, version as esbuildVersion } from 'esbuild'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { fileURLToPath } from 'node:url'

const ROOT = process.env.TERM_ROOT ? resolve(process.cwd(), process.env.TERM_ROOT) : process.cwd()

function flagValue(flagName, fallbackValue) {
  const argv = process.argv.slice(2)
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (token === flagName && index + 1 < argv.length) {
      return argv[index + 1]
    }
    if (token.startsWith(`${flagName}=`)) {
      return token.slice(flagName.length + 1)
    }
  }
  return fallbackValue
}

const ENTRY_RELATIVE = flagValue('--entry', 'task/release.term')
const OUTFILE_RELATIVE = flagValue('--outfile', 'host/release.mjs')
const MANIFEST_RELATIVE = flagValue('--manifest', 'host/release-manifest.json')
const STAGE_DIR_RELATIVE = flagValue('--stage-dir', '.base/@term/code/release-driver-stage')

const cliArguments = new Set(process.argv.slice(2))
const forceRebuild =
  cliArguments.has('--force') ||
  cliArguments.has('--fresh') ||
  process.env.TERM_BUNDLE_FORCE === '1'

function sha256Bytes(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

function sha256File(filePath) {
  if (!existsSync(filePath)) {
    return ''
  }
  return sha256Bytes(readFileSync(filePath))
}

function statTupleOf(filePath, knownHash) {
  if (!existsSync(filePath)) {
    return undefined
  }
  const fileStat = statSync(filePath)
  const digest = typeof knownHash === 'string' && knownHash.length > 0 ? knownHash : sha256File(filePath)
  return [fileStat.size, fileStat.mtimeMs, digest]
}

function fileMatchesTuple(filePath, tuple, expectedHash) {
  if (!existsSync(filePath)) {
    return false
  }
  const targetHash = expectedHash || (Array.isArray(tuple) ? tuple[2] : '')
  if (!targetHash) {
    return false
  }
  if (Array.isArray(tuple) && tuple.length === 3) {
    try {
      const fileStat = statSync(filePath)
      if (fileStat.size === tuple[0] && fileStat.mtimeMs === tuple[1] && tuple[2] === targetHash) {
        return true
      }
    } catch {
      return false
    }
  }
  try {
    return sha256File(filePath) === targetHash
  } catch {
    return false
  }
}

function readJsonOrUndefined(filePath) {
  if (!existsSync(filePath)) {
    return undefined
  }
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'))
  } catch {
    return undefined
  }
}

function readGitHead() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return ''
  }
}

function writeAtomicBytes(targetPath, payload) {
  mkdirSync(dirname(targetPath), { recursive: true })
  const temporaryPath = `${targetPath}.${process.pid}.part`
  writeFileSync(temporaryPath, payload)
  renameSync(temporaryPath, targetPath)
}

function writeAtomicJson(targetPath, payload) {
  writeAtomicBytes(targetPath, `${JSON.stringify(payload, null, 2)}\n`)
}

function writeIfChangedAtomic(targetPath, bytes, newHash) {
  const existingHash = sha256File(targetPath)
  if (existingHash === newHash) {
    return false
  }
  writeAtomicBytes(targetPath, bytes)
  return true
}

function resolveCandidateFile(basePath) {
  const candidates = [
    `${basePath}.term`,
    `${basePath}.tree`,
    join(basePath, 'base.term'),
    join(basePath, 'base.tree'),
    basePath,
  ]
  for (const candidate of candidates) {
    try {
      if (existsSync(candidate) && statSync(candidate).isFile()) {
        return candidate
      }
    } catch {
      // ignore stat errors
    }
  }
  return undefined
}

function resolveLoadSpec(spec, fromFile) {
  if (spec.startsWith('./') || spec.startsWith('../')) {
    return resolveCandidateFile(resolve(dirname(fromFile), spec))
  }
  if (spec.startsWith('@term/')) {
    const rest = spec.slice('@term/'.length)
    const slashIndex = rest.indexOf('/')
    const packageName = slashIndex < 0 ? rest : rest.slice(0, slashIndex)
    const subPath = slashIndex < 0 ? 'base' : rest.slice(slashIndex + 1)
    const packageRoot = join(ROOT, 'deck', packageName)
    const direct = resolveCandidateFile(join(packageRoot, 'code', subPath))
    if (direct) {
      return direct
    }
    return resolveCandidateFile(join(packageRoot, subPath))
  }
  return undefined
}

function collectTermClosure(entryFile) {
  const visited = new Set()
  const queue = [entryFile]
  const extraFiles = new Set()

  const recordDeckMetadata = (filePath) => {
    const rel = relative(ROOT, filePath).split('\\').join('/')
    const match = /^deck\/([^/]+)\//.exec(rel)
    if (!match) {
      return
    }
    const deckDir = join(ROOT, 'deck', match[1])
    for (const metaName of ['deck.term', 'deck.tree', 'role.term', 'role.tree']) {
      const metaPath = join(deckDir, metaName)
      if (existsSync(metaPath)) {
        extraFiles.add(metaPath)
      }
    }
  }

  while (queue.length > 0) {
    const current = queue.pop()
    if (!current || visited.has(current) || !existsSync(current)) {
      continue
    }
    visited.add(current)
    recordDeckMetadata(current)
    let text
    try {
      text = readFileSync(current, 'utf8')
    } catch {
      continue
    }
    const loadPattern = /^\s*load\s+([^\s,#]+)/gm
    for (const hit of text.matchAll(loadPattern)) {
      const spec = hit[1].replace(/^['"]|['"]$/g, '')
      if (spec === '' || spec.startsWith('node:')) {
        continue
      }
      const target = resolveLoadSpec(spec, current)
      if (target && !visited.has(target)) {
        queue.push(target)
      }
    }
  }

  for (const extra of extraFiles) {
    visited.add(extra)
  }

  for (const rootMeta of ['deck.term', 'deck.tree', 'task/stage0.json', 'tsconfig.json']) {
    const full = join(ROOT, rootMeta)
    if (existsSync(full)) {
      visited.add(full)
    }
  }

  return [...visited].sort()
}

function resolveCompiler() {
  const explicitNative = (process.env.TERM_NATIVE_BIN ?? '').trim()
  if (explicitNative !== '') {
    const resolved = isAbsolute(explicitNative) ? explicitNative : resolve(ROOT, explicitNative)
    if (!existsSync(resolved)) {
      throw new Error(`bundle-release: TERM_NATIVE_BIN does not exist: ${resolved}`)
    }
    return {
      kind: 'native',
      command: resolved,
      prefixArgs: [],
      binaryPath: resolved,
      digest: sha256File(resolved),
    }
  }

  const explicitLine = (process.env.TERM_LINE_JS ?? '').trim()
  if (explicitLine !== '') {
    const resolved = isAbsolute(explicitLine) ? explicitLine : resolve(ROOT, explicitLine)
    if (!existsSync(resolved)) {
      throw new Error(`bundle-release: TERM_LINE_JS does not exist: ${resolved}`)
    }
    return {
      kind: 'node-line',
      command: process.execPath,
      prefixArgs: [resolved],
      binaryPath: resolved,
      digest: sha256File(resolved),
    }
  }

  const nativeCandidate = join(ROOT, 'host', 'native', process.platform === 'win32' ? 'term.exe' : 'term')
  const nativeManifest = readJsonOrUndefined(join(ROOT, 'host', 'native', 'artifact-manifest.json'))
  const dockPath = join(ROOT, 'host', 'dock.mjs')
  const strict = process.env.TERM_VERIFY_STRICT === '1'
  if (existsSync(nativeCandidate) && existsSync(dockPath)) {
    const actualNativeHash = sha256File(nativeCandidate)
    if (nativeManifest?.schema === 1) {
      const expectedNativeHash = nativeManifest?.outputHashes?.['host/native/term'] ?? ''
      if (!expectedNativeHash || expectedNativeHash === actualNativeHash) {
        return {
          kind: 'native',
          command: nativeCandidate,
          prefixArgs: [],
          binaryPath: nativeCandidate,
          digest: actualNativeHash,
        }
      }
    } else if (!strict) {
      return {
        kind: 'native',
        command: nativeCandidate,
        prefixArgs: [],
        binaryPath: nativeCandidate,
        digest: actualNativeHash,
      }
    }
  }

  const localLine = join(ROOT, 'host', 'line.js')
  if (existsSync(localLine)) {
    return {
      kind: 'node-line',
      command: process.execPath,
      prefixArgs: [localLine],
      binaryPath: localLine,
      digest: sha256File(localLine),
    }
  }

  throw new Error(
    `bundle-release: no Term CLI found at ${localLine} or ${nativeCandidate}. Run \`pnpm run make:cli\` first or set TERM_NATIVE_BIN / TERM_LINE_JS.`,
  )
}

function toManifestKey(filePath) {
  const rel = relative(ROOT, filePath).split('\\').join('/')
  if (!rel.startsWith('..') && !isAbsolute(rel)) {
    return rel
  }
  return filePath
}

function fromManifestKey(key) {
  return isAbsolute(key) ? key : join(ROOT, key)
}

function canSkipReleaseBundle(previous, expected) {
  if (
    forceRebuild ||
    !previous ||
    previous.schema !== 1 ||
    previous.target !== 'node-release-driver' ||
    previous.entry !== ENTRY_RELATIVE ||
    previous.outfile !== OUTFILE_RELATIVE
  ) {
    return false
  }
  if (
    previous.compilerDigest !== expected.compilerDigest ||
    previous.bundlerHash !== expected.bundlerHash ||
    previous.tsconfigHash !== expected.tsconfigHash ||
    previous.esbuildVersion !== esbuildVersion ||
    previous.nodeAbi !== process.versions.modules
  ) {
    return false
  }
  if (typeof previous.outputHash !== 'string' || previous.outputHash.length === 0) {
    return false
  }
  const targetOutfile = isAbsolute(OUTFILE_RELATIVE) ? OUTFILE_RELATIVE : join(ROOT, OUTFILE_RELATIVE)
  if (!fileMatchesTuple(targetOutfile, previous.outputStat, previous.outputHash)) {
    return false
  }
  if (!previous.inputStats || typeof previous.inputStats !== 'object') {
    return false
  }
  for (const [key, tuple] of Object.entries(previous.inputStats)) {
    if (!fileMatchesTuple(fromManifestKey(key), tuple)) {
      return false
    }
  }
  return true
}

const started = performance.now()
const entryFile = isAbsolute(ENTRY_RELATIVE) ? ENTRY_RELATIVE : join(ROOT, ENTRY_RELATIVE)
const outfilePath = isAbsolute(OUTFILE_RELATIVE) ? OUTFILE_RELATIVE : join(ROOT, OUTFILE_RELATIVE)
const manifestPath = isAbsolute(MANIFEST_RELATIVE) ? MANIFEST_RELATIVE : join(ROOT, MANIFEST_RELATIVE)
const stageDir = isAbsolute(STAGE_DIR_RELATIVE) ? STAGE_DIR_RELATIVE : join(ROOT, STAGE_DIR_RELATIVE)
const bundlerPath = fileURLToPath(import.meta.url)

if (!existsSync(entryFile)) {
  console.error(`bundle-release: entry file not found: ${entryFile}`)
  process.exit(1)
}

const compiler = resolveCompiler()
const bundlerHash = sha256File(bundlerPath)
const tsconfigHash = sha256File(join(ROOT, 'tsconfig.json'))
const stage0Json = readJsonOrUndefined(join(ROOT, 'task', 'stage0.json'))
const stage0Id = typeof stage0Json?.id === 'string' ? stage0Json.id : ''

const existingManifest = readJsonOrUndefined(manifestPath)
if (
  canSkipReleaseBundle(existingManifest, {
    compilerDigest: compiler.digest,
    bundlerHash,
    tsconfigHash,
  })
) {
  const elapsed = Math.round(performance.now() - started)
  console.log(
    `bundled release driver unchanged in ${elapsed}ms (artifact ${existingManifest.outputHash.slice(0, 12)})`,
  )
  process.exit(0)
}

mkdirSync(stageDir, { recursive: true })

const compileEnvironment = { ...process.env, TERM_ROOT: ROOT }
if (!/max-old-space-size/.test(compileEnvironment.NODE_OPTIONS ?? '')) {
  compileEnvironment.NODE_OPTIONS = `${compileEnvironment.NODE_OPTIONS ?? ''} --max-old-space-size=8192`.trim()
}
for (const stripped of ['TERM_LINE_NAME', 'TERM_DEPTH']) {
  delete compileEnvironment[stripped]
}

const compiled = spawnSync(
  compiler.command,
  [...compiler.prefixArgs, 'run', entryFile, '--output', stageDir, '--color', 'never', '--no-progress'],
  {
    cwd: ROOT,
    env: compileEnvironment,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  },
)

if (compiled.status !== 0) {
  const output = `${compiled.stdout ?? ''}${compiled.stderr ?? ''}${compiled.error ? `\n${compiled.error.message}` : ''}`.trim()
  console.error(`bundle-release: compiling ${ENTRY_RELATIVE} failed (exit ${compiled.status ?? compiled.signal}):\n${output}`)
  process.exit(compiled.status ?? 1)
}

const runEntry = join(stageDir, 'run.mjs')
if (!existsSync(runEntry)) {
  console.error(`bundle-release: expected ${runEntry} after \`term run --output\``)
  process.exit(1)
}

const bundled = await build({
  absWorkingDir: ROOT,
  entryPoints: [runEntry],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  packages: 'external',
  banner: { js: '#!/usr/bin/env node' },
  logLevel: 'warning',
  metafile: true,
  write: false,
})

const outputFile = bundled.outputFiles?.[0]
if (!outputFile) {
  console.error('bundle-release: esbuild produced no output for host/release.mjs')
  process.exit(1)
}

const outputBytes = outputFile.contents
const outputHash = sha256Bytes(outputBytes)
const changed = writeIfChangedAtomic(outfilePath, outputBytes, outputHash)
chmodSync(outfilePath, 0o755)

const closureFiles = collectTermClosure(entryFile)
const dockFile = join(dirname(compiler.binaryPath), 'dock.mjs')
if (existsSync(dockFile)) {
  closureFiles.push(dockFile)
}

const inputStats = {}
for (const filePath of [...new Set(closureFiles)].sort()) {
  const tuple = statTupleOf(filePath)
  if (tuple) {
    inputStats[toManifestKey(filePath)] = tuple
  }
}

const outputStat = statTupleOf(outfilePath, outputHash)

writeAtomicJson(manifestPath, {
  schema: 1,
  target: 'node-release-driver',
  entry: ENTRY_RELATIVE,
  outfile: OUTFILE_RELATIVE,
  compilerKind: compiler.kind,
  compilerDigest: compiler.digest,
  stage0Id,
  bundlerHash,
  esbuildVersion,
  tsconfigHash,
  nodeAbi: process.versions.modules,
  outputHash,
  outputStat,
  inputCount: Object.keys(inputStats).length,
  inputStats,
  builtAt: new Date().toISOString(),
  gitHead: readGitHead(),
})

const elapsed = Math.round(performance.now() - started)
console.log(
  `bundled release driver ${OUTFILE_RELATIVE} (${changed ? 'written' : 'identical'}, ${Object.keys(inputStats).length} inputs) in ${elapsed}ms (artifact ${outputHash.slice(0, 12)})`,
)
