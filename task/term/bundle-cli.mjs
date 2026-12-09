// Bundle all six CLI entry points concurrently with esbuild.
//
// Invoked by `pnpm run make:cli:steps` right after `pnpm run make:port`.

import { build } from 'esbuild'
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { performance } from 'node:perf_hooks'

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

const elapsed = Math.round(performance.now() - start)
console.log(`bundled ${entries.length} CLI entries in ${elapsed}ms`)
