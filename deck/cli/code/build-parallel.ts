// The parallel batch build driver (node). It fans the project's .tree files out across a pool of worker threads, each
// running the ordinary `compile()` on one file at a time, so routes / env / every whole-program transform is handled
// exactly as in the sequential `compileProject`. The on-disk `.base/@term/code/cache` is shared across workers, so the stdlib is
// parsed and milled once for the whole pool. Output is byte-identical to the sequential build; only the work is spread
// across cores. All filesystem writes stay on the main thread (workers only compile and post the emitted text back).
//
// This lives in its own module (not make.ts) so that the worker, which imports make.ts for the project resolver, never
// pulls esbuild (used here only to bundle the worker) into its own bundle.

import path from 'node:path'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { Worker } from 'node:worker_threads'
import { cpus, tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { buildSync } from 'esbuild'
import { compilerVersions } from '@term/cli/code/cache-store'
import { findTreeFiles } from '@term/cli/code/make'
import type { BuildProblem } from '@term/cli/code/make'
import type { Diagnostic } from '@term/compiler/code/parser/diagnostic'
import { stdlibBase } from '@term/compiler/code/resolve'
import { addOwed } from '@term/compiler/code/check/holds'
import type { Owed } from '@term/compiler/code/check/holds'
import {
  isOutOfMemory,
  outOfMemoryDiagnostic,
  workerHeapMb,
} from '@term/cli/code/worker-heap'

const HERE = path.dirname(fileURLToPath(import.meta.url))

// `import.meta.url` is `deck/cli/code/` when running from source under tsx, but `host/`
// when running from the bundled CLI, where no `.ts` sits beside the bundle. So both the
// worker source and the package root are LOCATED rather than reached by a fixed number of
// `..` hops. Getting this wrong is silent: esbuild prints a resolve error and throws, the
// caller falls back to the sequential build, and the parallel path simply never runs.
function findUp(relative: string): string | undefined {
  let dir = HERE

  for (let level = 0; level < 8; level += 1) {
    const candidate = path.join(dir, relative)

    if (existsSync(candidate)) {
      return candidate
    }

    const parent = path.dirname(dir)

    if (parent === dir) {
      break
    }

    dir = parent
  }

  return undefined
}

// the package root, whose tsconfig carries the `@term/...` path mappings
const TSCONFIG = findUp('tsconfig.json')

// bundle the per-file build worker once per process. worker_threads needs a runnable module path and does not inherit
// the tsx `@/` resolution, so esbuild bundles the worker (resolving `@/...` from the package tsconfig) into a
// self-contained ESM file under /tmp. Mirrors the per-definition pool's bundling.
let buildWorkerBundle: string | undefined

function ensureBuildWorkerBundle(): string {
  buildWorkerBundle ??= bundleWorker('build-worker')

  return buildWorkerBundle
}

// A worker module, bundled once per process. `name` is a file beside this one, `deck/cli/code/<name>.ts`
export function bundleWorker(name: string): string {
  const source =
    findUp(`${name}.ts`) ??
    findUp(path.join('deck', 'cli', 'code', `${name}.ts`))

  if (!source || !TSCONFIG) {
    // fail before esbuild does, so the caller's fallback is taken without esbuild first
    // printing a resolve error that looks like a broken build
    throw new Error(
      `parallel build unavailable: could not locate ${name}.ts or tsconfig.json`,
    )
  }

  const out = path.join(tmpdir(), `term-${name}-${process.pid}.mjs`)
  buildSync({
    entryPoints: [source],
    outfile: out,
    bundle: true,
    platform: 'node',
    format: 'esm',
    tsconfig: TSCONFIG,
    // the worker imports make.ts for the project resolver, and make.ts dynamically imports THIS module for the parallel
    // build. The worker never runs that path, so keep this module (and the esbuild it pulls) out of the worker bundle
    // rather than bundling esbuild's native binary into a /tmp worker.
    external: [
      '@term/cli/code/build-parallel',
      '@term/cli/code/build-separate-parallel',
    ],
    // a CJS module in the compiler graph uses `require(...)` (e.g. a node builtin); esbuild's ESM output does not shim
    // dynamic require, so define one from import.meta.url. Without this the worker dies with "Dynamic require not supported".
    banner: {
      js: "import { createRequire as __seedCreateRequire } from 'module'; const require = __seedCreateRequire(import.meta.url);",
    },
  })
  // the bundle is this process's alone (its pid is in the name): removed when the process ends, so no build leaves one
  // in the temporary folder (term-cli-in-term-0178)
  process.once('exit', () => rmSync(out, { force: true }))

  return out
}

type Reply = {
  file: string
  ok: boolean
  isCss?: boolean
  output?: string
  style?: string
  styleDark?: string
  error?: string
  openClaims?: string[]
  warnings?: string[]
  // the file's diagnostics whole, errors on a failure and its own warnings on a success, and the compiled text when
  // it is not the file on disk (the test preprocessor rewrote it)
  problems?: Diagnostic[]
  text?: string
  obligations?: Owed
}

export function compileProjectParallel(
  root: string,
  options?: { concurrency?: number; env?: string; platform?: string },
): Promise<{
  compiled: number
  failed: number
  errors: string[]
  warnings: string[]
  problems: BuildProblem[]
  faults: string[]
  open: string[]
  obligations: Owed
}> {
  // the SAME selection the sequential build makes. A build targets one platform, and the
  // other platforms' native trees are not compiled: without this filter the pool picks up
  // every `native/<other>` tree and fails on code that was never meant to build here.
  // Defaults to the worker's own default env, so the two cannot drift apart.
  const platform = options?.platform ?? options?.env ?? 'node'
  const files = findTreeFiles(root, [], platform)

  if (files.length === 0) {
    return Promise.resolve({
      compiled: 0,
      failed: 0,
      errors: [],
      warnings: [],
      problems: [],
      faults: [],
      open: [],
      obligations: { total: 0, proven: 0 },
    })
  }

  const size = Math.max(
    1,
    Math.min(
      options?.concurrency ?? Math.max(1, cpus().length - 1),
      files.length,
    ),
  )

  const bundle = ensureBuildWorkerBundle()
  // the worker bundle lives under /tmp, from where stdlibBase() cannot walk up to deck/seed: pin the stdlib for it
  // (worker_threads share process.env)
  const stdlib = stdlibBase()

  if (stdlib && !process.env.TERM_STDLIB) {
    process.env.TERM_STDLIB = stdlib
  }

  // The compiler version travels WITH the worker. A worker's own module is this bundle in the temp directory, so it
  // cannot find the package root to fingerprint the compiler, and left to itself it would key its cache under a hash
  // of the bundle and never read a single entry its parent wrote. See projectCache in cache-store.ts.
  //
  // Each worker's heap is limited, so one that runs out of memory ends alone: its file is reported as `out-of-memory`
  // and a new worker takes its place (worker-heap.ts)
  const heapMb = workerHeapMb(size)
  const spawn = (): Worker =>
    new Worker(bundle, {
      workerData: { version: compilerVersions() },
      resourceLimits: { maxOldGenerationSizeMb: heapMb },
    })

  const workers = Array.from({ length: size }, spawn)
  // the file each busy worker holds, so a worker's death is reported against it
  const holding = new Map<Worker, string>()

  let compiled = 0
  let failed = 0

  const errors: string[] = []
  const warnings: string[] = []
  const problems: BuildProblem[] = []
  const faults: string[] = []
  const open = new Set<string>()
  const obligations: Owed = { total: 0, proven: 0 }

  let next = 0
  let done = 0

  const write = (reply: Reply): void => {
    for (const claim of reply.openClaims ?? []) {
      open.add(claim)
    }

    warnings.push(...(reply.warnings ?? []))

    for (const diagnostic of reply.problems ?? []) {
      problems.push({
        diagnostic,
        text: diagnostic.file === reply.file ? reply.text : undefined,
      })
    }

    // a failure with no diagnostic behind it (a worker that threw, or died) is still reported, as a line
    if (!reply.ok && !reply.problems?.length) {
      faults.push(reply.error ?? `${reply.file}: compile failed`)
    }

    addOwed(obligations, reply.obligations)

    if (reply.ok) {
      const outPath = path.join(
        root,
        'host',
        path
          .relative(root, reply.file)
          .replace(/\.(term|tree)$/, reply.isCss ? '.css' : '.ts'),
      )

      mkdirSync(path.dirname(outPath), { recursive: true })
      writeFileSync(outPath, reply.output ?? '')

      // and a look sheet's style table beside its CSS, for a host with no CSS engine (native-dom-0008)
      if (reply.isCss && reply.style !== undefined) {
        writeFileSync(outPath.replace(/\.css$/, '.style'), reply.style)
      }

      if (reply.isCss && reply.styleDark !== undefined) {
        writeFileSync(
          outPath.replace(/\.css$/, '.dark.style'),
          reply.styleDark,
        )
      }

      compiled++
    } else {
      failed++
      errors.push(reply.error ?? `${reply.file}: compile failed`)
    }
  }

  const run = new Promise<void>(finish => {
    const dispatch = (worker: Worker): void => {
      if (next >= files.length) {
        return
      }

      const file = files[next++]!
      holding.set(worker, file)
      worker.postMessage({
        type: 'job',
        id: next,
        root,
        file,
        env: options?.env,
      })
    }

    const settle = (reply: Reply): void => {
      write(reply)
      done++

      if (done === files.length) {
        finish()
      }
    }

    const listen = (worker: Worker): void => {
      worker.on('message', (reply: Reply) => {
        holding.delete(worker)
        settle(reply)
        dispatch(worker)
      })
      // a worker that dies mid-job: surface it as a build failure rather than hanging the pool. One that ran out of
      // its heap fails its file as `out-of-memory` and is replaced, so the files still queued are built
      worker.on('error', error => {
        const file = holding.get(worker) ?? '<worker>'
        holding.delete(worker)

        if (isOutOfMemory(error)) {
          const diagnostic = outOfMemoryDiagnostic(file, heapMb)
          settle({
            file,
            ok: false,
            error: `${file}: ${diagnostic.message}`,
            problems: [diagnostic],
          })

          const replacement = spawn()
          workers.push(replacement)
          listen(replacement)
          dispatch(replacement)

          return
        }

        settle({ file, ok: false, error: String(error) })
      })
    }

    for (const worker of workers) {
      listen(worker)
    }

    for (const worker of workers) {
      dispatch(worker)
    }
  })

  return run
    .then(() => Promise.all(workers.map(worker => worker.terminate())))
    .then(() => ({
      compiled,
      failed,
      errors,
      warnings,
      problems,
      faults,
      open: [...open].sort(),
      obligations,
    }))
}
