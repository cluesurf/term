// Bundle all six CLI entry points concurrently with esbuild, skipping unchanged
// entries via host/artifact-manifest.json and per-entry metafile caches.
//
// Invoked by `pnpm run make:cli:steps` right after `pnpm run make:port`.

import { build, version as esbuildVersion } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { performance } from 'node:perf_hooks'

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

function readStage0Identifier() {
  const parsed = readJsonOrUndefined('task/stage0.json')
  return typeof parsed?.id === 'string' ? parsed.id : ''
}

function readGitHead() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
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

function readBridgeEnv(fateName, termName) {
  const fateValue = process.env[fateName]
  if (typeof fateValue === 'string' && fateValue.length > 0) {
    return fateValue
  }
  return process.env[termName]
}

function resolveCacheScope() {
  if (existsSync('deck.fate')) {
    return '@fate'
  }
  if (existsSync('deck.term')) {
    try {
      if (readFileSync('deck.term', 'utf8').includes('deck @fate/code')) {
        return '@fate'
      }
    } catch {
      // Fallback to @term scope
    }
  }
  return '@term'
}

function resolvePortManifestPath() {
  const fateManifest = '.base/@fate/code/port-build.json'
  if (existsSync(fateManifest)) {
    return fateManifest
  }
  const termManifest = '.base/@term/code/port-build.json'
  if (existsSync(termManifest)) {
    return termManifest
  }
  return fateManifest
}

const cacheScope = resolveCacheScope()
const cacheBase = `.base/${cacheScope}/code`

const cliArguments = new Set(process.argv.slice(2))
const forceRebuild =
  cliArguments.has('--force') ||
  cliArguments.has('--fresh') ||
  readBridgeEnv('FATE_BUNDLE_FORCE', 'TERM_BUNDLE_FORCE') === '1'

const common = {
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  tsconfig: 'tsconfig.json',
  metafile: true,
  write: false,
}

const entries = [
  {
    name: 'line',
    entry: 'deck/command/host/port/code/line/base-run.ts',
    outfile: 'host/line.js',
    metafile: `${cacheBase}/line-meta.json`,
    entryManifest: `${cacheBase}/line-bundle.json`,
    banner: { js: '#!/usr/bin/env node' },
    executable: true,
  },
  {
    name: 'dock',
    entry: 'deck/command/host/port/code/work/hook/running.ts',
    outfile: 'host/dock.mjs',
    metafile: `${cacheBase}/dock-meta.json`,
    entryManifest: `${cacheBase}/dock-bundle.json`,
  },
  {
    name: 'need',
    entry: 'deck/command/host/port/code/work/need/version/dispatch.ts',
    outfile: 'host/need.mjs',
    metafile: `${cacheBase}/need-meta.json`,
    entryManifest: `${cacheBase}/need-bundle.json`,
  },
  {
    name: 'need-hand',
    entry: 'deck/command/host/port/code/work/need/choice-report.ts',
    outfile: 'host/need-hand.mjs',
    metafile: `${cacheBase}/need-hand-meta.json`,
    entryManifest: `${cacheBase}/need-hand-bundle.json`,
  },
  {
    name: 'build-worker',
    entry: 'deck/command/host/port/code/work/workers/file/worker.ts',
    outfile: 'host/build-worker.mjs',
    metafile: `${cacheBase}/build-worker-meta.json`,
    entryManifest: `${cacheBase}/build-worker-bundle.json`,
  },
  {
    name: 'separate-worker',
    entry: 'deck/command/host/port/code/work/workers/unit/worker.ts',
    outfile: 'host/separate-worker.mjs',
    metafile: `${cacheBase}/separate-worker-meta.json`,
    entryManifest: `${cacheBase}/separate-worker-bundle.json`,
  },
]

const start = performance.now()
const stage0Id = readStage0Identifier()
const portManifestHash = sha256File(resolvePortManifestPath())
const tsconfigHash = sha256File('tsconfig.json')

function canSkipWholeBundle(previous) {
  if (forceRebuild || !previous || previous.schema !== 1 || previous.target !== 'node-cli') {
    return false
  }
  if (
    previous.stage0Id !== stage0Id ||
    previous.portManifestHash !== portManifestHash ||
    previous.tsconfigHash !== tsconfigHash ||
    previous.esbuildVersion !== esbuildVersion
  ) {
    return false
  }
  if (typeof previous.artifactHash !== 'string' || previous.artifactHash.length === 0) {
    return false
  }
  for (const item of entries) {
    const expectedEntry = previous.entryHashes?.[item.entry]
    const expectedOutput = previous.outputHashes?.[item.outfile]
    if (!expectedEntry || !expectedOutput) {
      return false
    }
    if (!fileMatchesTuple(item.entry, previous.entryStats?.[item.entry], expectedEntry)) {
      return false
    }
    if (!fileMatchesTuple(item.outfile, previous.outputStats?.[item.outfile], expectedOutput)) {
      return false
    }
  }
  if (!previous.inputStats || typeof previous.inputStats !== 'object') {
    return false
  }
  for (const [inputPath, tuple] of Object.entries(previous.inputStats)) {
    if (!fileMatchesTuple(inputPath, tuple)) {
      return false
    }
  }
  return true
}

const existingArtifactManifest = readJsonOrUndefined('host/artifact-manifest.json')
if (canSkipWholeBundle(existingArtifactManifest)) {
  const elapsed = Math.round(performance.now() - start)
  console.log(
    `bundled 0/${entries.length} CLI entries unchanged in ${elapsed}ms (artifact ${existingArtifactManifest.artifactHash.slice(0, 12)})`,
  )
  process.exit(0)
}

function canSkipSingleEntry(item) {
  if (forceRebuild) {
    return undefined
  }
  const previous = readJsonOrUndefined(item.entryManifest)
  if (
    !previous ||
    previous.schema !== 1 ||
    previous.entry !== item.entry ||
    previous.esbuildVersion !== esbuildVersion ||
    previous.tsconfigHash !== tsconfigHash ||
    !previous.inputs ||
    typeof previous.inputs !== 'object'
  ) {
    return undefined
  }
  if (!fileMatchesTuple(item.outfile, previous.outputStat, previous.outputHash)) {
    return undefined
  }
  for (const [inputPath, tuple] of Object.entries(previous.inputs)) {
    if (!fileMatchesTuple(inputPath, tuple)) {
      return undefined
    }
  }
  return previous
}

let bundledCount = 0
let writtenCount = 0
const combinedInputStats = {}

await Promise.all(
  entries.map(async item => {
    const cached = canSkipSingleEntry(item)
    if (cached) {
      for (const [inputPath, tuple] of Object.entries(cached.inputs)) {
        combinedInputStats[inputPath] = tuple
      }
      return
    }

    mkdirSync(dirname(item.outfile), { recursive: true })
    mkdirSync(dirname(item.metafile), { recursive: true })

    const result = await build({
      ...common,
      entryPoints: [item.entry],
      outfile: item.outfile,
      ...(item.banner ? { banner: item.banner } : {}),
    })

    const outputFile = result.outputFiles?.[0]
    if (!outputFile) {
      throw new Error(`bundle-cli: esbuild produced no output for ${item.entry}`)
    }

    const outputBytes = outputFile.contents
    const outputHash = sha256Bytes(outputBytes)
    const changed = writeIfChangedAtomic(item.outfile, outputBytes, outputHash)
    bundledCount += 1
    if (changed) {
      writtenCount += 1
    }

    if (item.executable) {
      chmodSync(item.outfile, 0o755)
    }

    const entryInputs = {}
    if (result.metafile) {
      writeAtomicBytes(item.metafile, JSON.stringify(result.metafile))
      for (const inputPath of Object.keys(result.metafile.inputs ?? {}).sort()) {
        const tuple = statTupleOf(inputPath)
        if (tuple) {
          entryInputs[inputPath] = tuple
          combinedInputStats[inputPath] = tuple
        }
      }
    }

    const outputStat = statTupleOf(item.outfile, outputHash)
    writeAtomicJson(item.entryManifest, {
      schema: 1,
      entry: item.entry,
      outfile: item.outfile,
      esbuildVersion,
      tsconfigHash,
      outputHash,
      outputStat,
      inputs: entryInputs,
    })
  }),
)

const entryHashes = {}
const entryStats = {}
const outputHashes = {}
const outputStats = {}

for (const item of entries) {
  const entryTuple = statTupleOf(item.entry)
  const outputTuple = statTupleOf(item.outfile)
  entryHashes[item.entry] = entryTuple ? entryTuple[2] : ''
  outputHashes[item.outfile] = outputTuple ? outputTuple[2] : ''
  if (entryTuple) {
    entryStats[item.entry] = entryTuple
  }
  if (outputTuple) {
    outputStats[item.outfile] = outputTuple
  }
}

const artifactHash = createHash('sha256')
  .update(
    JSON.stringify({
      schema: 1,
      target: 'node-cli',
      stage0Id,
      portManifestHash,
      entryHashes,
      outputHashes,
    }),
  )
  .digest('hex')

const sortedInputStats = Object.fromEntries(
  Object.entries(combinedInputStats).sort(([left], [right]) => left.localeCompare(right)),
)

writeAtomicJson('host/artifact-manifest.json', {
  schema: 1,
  target: 'node-cli',
  stage0Id,
  portManifestHash,
  esbuildVersion,
  tsconfigHash,
  entryHashes,
  entryStats,
  outputHashes,
  outputStats,
  inputStats: sortedInputStats,
  artifactHash,
  builtAt: new Date().toISOString(),
  gitHead: readGitHead(),
})

const elapsed = Math.round(performance.now() - start)
if (bundledCount === 0) {
  console.log(`bundled 0/${entries.length} CLI entries unchanged in ${elapsed}ms (artifact ${artifactHash.slice(0, 12)})`)
} else {
  console.log(
    `bundled ${bundledCount}/${entries.length} CLI entries (${writtenCount} written) in ${elapsed}ms (artifact ${artifactHash.slice(0, 12)})`,
  )
}
