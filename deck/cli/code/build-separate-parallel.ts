// THE PARALLEL SEPARATE BUILD (note/project/term/incremental-best-in-class.md, step 5).
//
// The separate build checks one unit at a time, a module or a cycle of modules, against the stubs of the units it
// reaches (compile/separate.ts). Units that do not reach one another can be checked at once, and on @term/platform that is
// most of them. This walks every entry's closure on the main thread, cuts the union of the closures into its units,
// and hands each unit to a pool of workers (separate-worker.ts) the moment every unit it reaches is built
// (compile/schedule.tree). Each worker compiles the unit's module as its own entry, which is the answer every entry
// reaching it looks up, and leaves it in the cache the pool shares on disk.
//
// A project file's answer comes back whole, and `compileProjectSeparate` takes it as built: it writes the artifacts
// and reports the problems on the main thread, as it does for an entry it compiles itself. Anything the pool did not
// answer, it compiles. So a pool that fails part way costs time, never a wrong build. The one exception is a unit
// whose worker ran out of its heap (worker-heap.ts): it is answered here as its own `out-of-memory` failure, since the
// main thread compiling it again would run out the same way, with no limit to stop it short of the whole process.
//
// It lives apart from make.ts so that the worker, which imports make.ts, never bundles esbuild.

import { readFileSync } from 'node:fs'
import { Worker } from 'node:worker_threads'
import { cpus } from 'node:os'
import {
  compilerVersions,
  projectCache,
} from '@term/cli/code/cache-store'
import { buildable, isWholeFile } from '@term/cli/code/make'
import type { SessionFace } from '@term/cli/code/make'
import { bundleWorker } from '@term/cli/code/build-parallel'
import { collectModules } from '@term/compiler/code/compile/load'
import {
  provedHeads,
  units as unitsOf,
} from '@term/compiler/code/compile/separate'
import type { SeparateResult } from '@term/compiler/code/compile/separate'
import {
  finish,
  first,
  makeSchedule,
} from '@term/compiler/code/compile/schedule'
import { stdlibBase } from '@term/compiler/code/resolve'
import { projectRoleOf } from '@term/cli/code/role-of'
import {
  isOutOfMemory,
  outOfMemoryDiagnostic,
  workerHeapMb,
} from '@term/cli/code/worker-heap'

type Reply = {
  file: string
  result?: SeparateResult
  error?: string
  built?: number
  spent?: { building: number; rolling: number }
}

export async function compileUnitsParallel(
  root: string,
  files: string[],
  // the build graph's session as the compiler reads it (make.ts `sessionFace`, decision 094)
  session: SessionFace,
  options?: { concurrency?: number },
): Promise<{
  results: Map<string, SeparateResult>
  jobs: number
  workers: number
  failures: string[]
  // the units whose worker ran out of its heap, each answered in `results` as an `out-of-memory` failure
  outOfMemory: Set<string>
  // the heap limit each worker had, in MB
  heapMb: number
  // the units built for modules outside the project, which no entry's answer counts
  built: number
  // the workers' time, summed: walking the closures before the pool starts, building units, computing rolls
  spent: { walking: number; building: number; rolling: number }
}> {
  const walkedAt = Date.now()
  const cache = projectCache(root)
  const roleOf = projectRoleOf(root)

  // every program entry's closure, walked once through the session, so the main build after this walks nothing new
  const entries = new Set<string>()
  const modules = new Set<string>()

  for (const file of files) {
    const unit = buildable(
      file,
      readFileSync(file, 'utf8'),
      roleOf(file),
    )

    if (
      'faults' in unit ||
      isWholeFile(file, unit.text, roleOf(file))
    ) {
      continue
    }

    entries.add(file)

    const walked = collectModules(
      { file, text: unit.text },
      session.resolve,
      session.parsed,
      (source, compute) =>
        cache.scanned(source.file, source.text, compute),
      session.walked,
    )

    for (const source of walked.sources) {
      modules.add(source.file)
    }
  }

  // the union of the closures, cut into units, each named by its first file. A unit's job is that file compiled as its
  // own entry. A project file a cycle holds beside another is its own entry too, once the cycle is built, since an
  // entry checks its unit as itself
  const edges = new Map<string, string[]>()

  for (const file of modules) {
    edges.set(
      file,
      (session.walked.get(file)?.edges ?? []).filter(edge =>
        modules.has(edge),
      ),
    )
  }

  const units = unitsOf([...modules], edges)
  const spent = {
    walking: Date.now() - walkedAt,
    building: 0,
    rolling: 0,
  }

  const unitOf = new Map<string, string>()

  for (const unit of units) {
    for (const file of unit) {
      unitOf.set(file, unit[0]!)
    }
  }

  const graph = new Map<string, string[]>()
  // the units another unit's deps name: a cycle among them is asked as an import, by its importers
  const imported = new Set<string>()

  for (const unit of units) {
    const deps = new Set<string>()

    for (const file of unit) {
      for (const edge of edges.get(file) ?? []) {
        const dep = unitOf.get(edge)!

        if (dep !== unit[0]) {
          deps.add(dep)
          imported.add(dep)
        }
      }
    }

    graph.set(unit[0]!, [...deps])

    for (const file of unit.slice(1)) {
      if (entries.has(file)) {
        graph.set(file, [unit[0]!])
      }
    }
  }

  // EVERY KEY HAS ONE OWNING JOB (decision 088 of term/self-host/change/001-finish-self-host): a cycle's import answer
  // (`<head>#unit`) is built by its head's job, which every importer waits on already, so importers started together
  // read it back. A cycle no unit imports is never asked as an import, so its head is not flagged
  const asImport = new Set(
    units
      .filter(unit => unit.length > 1 && imported.has(unit[0]!))
      .map(unit => unit[0]!),
  )
  // A UNIT'S UNDER-PROOF KEY IS BUILT BY ITS OWN JOB (decision 093): every unit a rule-stating unit reaches is asked
  // under the key with bodies by that unit's walk, so its own job answers that key too
  const proved = provedHeads(units, edges, session.walked, session.parsed)

  // at most eight: each worker holds every unit it has read, which on @term/platform is the standard library and more, and
  // fourteen of them held more than the machine had
  const size = Math.max(
    1,
    Math.min(
      options?.concurrency ??
        Math.min(8, Math.max(1, cpus().length - 1)),
      graph.size,
    ),
  )

  const bundle = bundleWorker('separate-worker')
  const stdlib = stdlibBase()

  // the worker bundle lives in the temp directory, from where stdlibBase() cannot walk up to the standard library
  if (stdlib && !process.env.TERM_STDLIB) {
    process.env.TERM_STDLIB = stdlib
  }

  // `TERM_POOL_PROFILE=<dir>` writes each worker's CPU profile there, to see where a pool's time goes
  const profile = process.env.TERM_POOL_PROFILE
  // each worker's heap is limited, so one that runs out of memory ends alone and its unit is reported (worker-heap.ts)
  const heapMb = workerHeapMb(size)
  const spawn = (): Worker =>
    new Worker(bundle, {
      workerData: { version: compilerVersions() },
      resourceLimits: { maxOldGenerationSizeMb: heapMb },
      ...(profile
        ? { execArgv: ['--cpu-prof', `--cpu-prof-dir=${profile}`] }
        : {}),
    })

  const workers = Array.from({ length: size }, spawn)
  const plan = makeSchedule(graph)
  const ready = first(plan)
  const results = new Map<string, SeparateResult>()
  const failures: string[] = []
  // the units whose worker ran out of memory: each is answered here as its own `out-of-memory` failure, so the main
  // build never compiles it again on its own thread, where the same growth would end the whole process
  const outOfMemory = new Set<string>()
  const idle: Worker[] = []
  // the job each busy worker holds
  const holding = new Map<Worker, string>()

  let alive = workers.length
  let done = 0
  let built = 0

  await new Promise<void>(settle => {
    const dispatch = (): void => {
      while (idle.length > 0 && ready.length > 0) {
        const file = ready.shift()!
        const worker = idle.pop()!
        holding.set(worker, file)
        worker.postMessage({
          type: 'job',
          root,
          file,
          entry: entries.has(file),
          asImport: asImport.has(file),
          underProof: proved.has(file),
        })
      }

      // every job answered, or nobody left to answer the rest, which the main build then compiles itself (all but an
      // out-of-memory unit, which is answered as its failure)
      if (done === graph.size || alive === 0) {
        settle()
      }
    }

    // a unit that failed still releases what waits on it: each of those then fails or builds on its own terms, as it
    // would in the sequential build, and the main build compiles whatever has no answer here
    const release = (file: string): void => {
      done++
      ready.push(...finish(plan, file))
    }

    const listen = (worker: Worker): void => {
      worker.on('message', (reply: Reply) => {
        holding.delete(worker)

        if (reply.result) {
          results.set(reply.file, reply.result)
        } else {
          built += reply.built ?? 0
        }

        if (reply.error) {
          failures.push(`${reply.file}: ${reply.error}`)
        }

        spent.building += reply.spent?.building ?? 0
        spent.rolling += reply.spent?.rolling ?? 0

        release(reply.file)
        idle.push(worker)
        dispatch()
      })

      // a worker that dies takes its job with it. One that ran out of its heap answers its unit as an `out-of-memory`
      // failure and is replaced, so the pool keeps its size. Any other death releases the job with no answer, and the
      // pool goes on without that worker
      worker.on('error', error => {
        const file = holding.get(worker)
        holding.delete(worker)

        if (idle.includes(worker)) {
          idle.splice(idle.indexOf(worker), 1)
        }

        alive--
        failures.push(`${file ?? '<worker>'}: ${String(error)}`)

        if (isOutOfMemory(error)) {
          if (file !== undefined) {
            outOfMemory.add(file)
            results.set(file, {
              ok: false,
              diagnostics: [outOfMemoryDiagnostic(file, heapMb)],
            })
          }

          const replacement = spawn()
          workers.push(replacement)
          alive++
          listen(replacement)
        }

        if (file !== undefined) {
          release(file)
        }

        dispatch()
      })

      idle.push(worker)
    }

    for (const worker of workers) {
      listen(worker)
    }

    dispatch()
  })

  await Promise.all(workers.map(worker => worker.terminate()))

  return {
    results,
    jobs: graph.size,
    workers: size,
    failures,
    outOfMemory,
    heapMb,
    built,
    spent,
  }
}
