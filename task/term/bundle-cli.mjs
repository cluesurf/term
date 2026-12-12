// Bundle all six CLI entry points concurrently with esbuild.
//
// Invoked by `pnpm run make:cli:steps` right after `pnpm run make:port`.

import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { performance } from 'node:perf_hooks'

function sha256File(filePath) {
  if (!existsSync(filePath)) {
    return ''
  }
  return createHash('sha256').update(readFileSync(filePath)).digest('hex')
}

function readStage0Identifier() {
  try {
    const parsed = JSON.parse(readFileSync('task/stage0.json', 'utf8'))
    return typeof parsed?.id === 'string' ? parsed.id : ''
  } catch {
    return ''
  }
}

function readGitHead() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}

function writeAtomicJson(targetPath, payload) {
  mkdirSync(dirname(targetPath), { recursive: true })
  const temporaryPath = `${targetPath}.${process.pid}.part`
  writeFileSync(temporaryPath, `${JSON.stringify(payload, null, 2)}\n`)
  renameSync(temporaryPath, targetPath)
}

const common = {
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  tsconfig: 'tsconfig.json',
  metafile: true,
}

const entries = [
  {
    entry: 'deck/cli/host/port/code/line/base-run.ts',
    outfile: 'host/line.js',
    metafile: '.base/@term/code/line-meta.json',
    banner: { js: '#!/usr/bin/env node' },
    executable: true,
  },
  {
    entry: 'deck/cli/host/port/code/work/hook/running.ts',
    outfile: 'host/dock.mjs',
    metafile: '.base/@term/code/dock-meta.json',
  },
  {
    entry: 'deck/cli/host/port/code/work/need/version-dispatch.ts',
    outfile: 'host/need.mjs',
    metafile: '.base/@term/code/need-meta.json',
  },
  {
    entry: 'deck/cli/host/port/code/work/need/choice-report.ts',
    outfile: 'host/need-hand.mjs',
    metafile: '.base/@term/code/need-hand-meta.json',
  },
  {
    entry: 'deck/cli/host/port/code/work/workers/file-worker.ts',
    outfile: 'host/build-worker.mjs',
    metafile: '.base/@term/code/build-worker-meta.json',
  },
  {
    entry: 'deck/cli/host/port/code/work/workers/unit-worker.ts',
    outfile: 'host/separate-worker.mjs',
    metafile: '.base/@term/code/separate-worker-meta.json',
  },
]

const start = performance.now()

await Promise.all(
  entries.map(async item => {
    mkdirSync(dirname(item.outfile), { recursive: true })
    mkdirSync(dirname(item.metafile), { recursive: true })

    const result = await build({
      ...common,
      entryPoints: [item.entry],
      outfile: item.outfile,
      ...(item.banner ? { banner: item.banner } : {}),
    })

    if (result.metafile) {
      writeFileSync(item.metafile, JSON.stringify(result.metafile))
    }

    if (item.executable) {
      chmodSync(item.outfile, 0o755)
    }
  }),
)

const entryHashes = {}
const outputHashes = {}

for (const item of entries) {
  entryHashes[item.entry] = sha256File(item.entry)
  outputHashes[item.outfile] = sha256File(item.outfile)
}

const stage0Id = readStage0Identifier()
const portManifestHash = sha256File('.base/@term/code/port-build.json')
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

writeAtomicJson('host/artifact-manifest.json', {
  schema: 1,
  target: 'node-cli',
  stage0Id,
  portManifestHash,
  entryHashes,
  outputHashes,
  artifactHash,
  builtAt: new Date().toISOString(),
  gitHead: readGitHead(),
})

const elapsed = Math.round(performance.now() - start)
console.log(`bundled ${entries.length} CLI entries in ${elapsed}ms (artifact ${artifactHash.slice(0, 12)})`)
