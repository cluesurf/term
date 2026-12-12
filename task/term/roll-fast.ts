// The fast roll against the full one, file by file (`pnpm term:roll-fast`, note/project/term/incremental-best-in-class.md,
// step 5).
//
// `term make` writes host/roll.json from a roll of every entry, read off the entry's whole program. Compiled in full,
// that program goes through the kernel, the provers and every pass after them, none of which the roll reads, and on
// a cold @term/platform that was most of the build. `rollFast` (compile/compile.ts) builds the roll once the program is
// typed and its async tasks are resolved, and only for an entry the build already knows builds. That is safe exactly
// while no pass it skips changes anything the roll reads, which nothing but this comparison can show: for every file
// that builds, the two rolls must be the same JSON. Exit 1 on any difference, naming the file and the first line
// that differs.
//
//   pnpm term:roll-fast                    every package below
//   pnpm term:roll-fast deck/zone          the packages named, relative to the repository root
//
// Writes nothing.

import { existsSync, readFileSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { compileText } from '@term/compiler/host/port/code/compile/program-entry'
import { freshParseMemo } from '@term/compiler/host/port/code/compile/loading-parses'
import { plainRoll } from '@term/compiler/host/port/code/compile/rolling-plain'
import { buildable } from '@term/cli/host/port/code/work/build/build-input'
import { findTreeFiles } from '@term/cli/host/port/code/work/build/tree-finding'
import { isWholeFile } from '@term/cli/host/port/code/work/build/unit-naming'
import { makeProjectResolver } from '@term/cli/host/port/code/work/build/project-resolving'
import { makeDeckFinder } from '@term/cli/host/port/code/work/build/deck-finding'
import { makeRoleReader, roleOf } from '@term/cli/host/port/code/work/build/role-reading'
import { buildRequest } from '@term/cli/host/port/code/work/build/project-compiling'
import { compileCacheClean, compileCacheState, newCompileCache } from '@term/cli/host/port/code/work/cache/node-compile-cache'
import { assertCompilePackagesExist, COMPILE_PACKAGES } from './gate/compile-packages'
import { type RollOutcome, compareRollOutcomes, parseShardSpecification } from './gate/diff-soundness'
import { TERM_ROOT } from './root'

function runMain(): void {
  const repositoryRoot = TERM_ROOT
  const named = process.argv.slice(2)
  const packages = named.length
    ? named
    : process.env.ROLL_FAST_PACKAGE
      ? [process.env.ROLL_FAST_PACKAGE]
      : COMPILE_PACKAGES

  const shardParsed = parseShardSpecification(process.env.ROLL_FAST_SHARD ?? '0/1')
  if (!shardParsed.ok) {
    console.error(`roll-fast: ${shardParsed.reason}`)
    process.exit(2)
  }
  const { shardAt, shardOf } = shardParsed
  const maxFullFailures = Number(process.env.ROLL_FAST_MAX_FULL_FAILS ?? '0')

  assertCompilePackagesExist(repositoryRoot, packages)

  let totalAttempted = 0
  let totalSkippedByRole = 0
  let totalFullBuildFailed = 0
  let totalCompared = 0
  let same = 0
  let differ = 0

  for (const pkg of packages) {
    const root = path.resolve(repositoryRoot, pkg)
    const resolver = makeProjectResolver(root, 'node')
    const finder = makeDeckFinder()
    const reader = makeRoleReader(root)
    const parsed = freshParseMemo(2048)
    const cache = newCompileCache(null, undefined, null)
    const cacheState = compileCacheState(cache)
    const cacheClean = compileCacheClean(cache)

    let packageAttempted = 0
    let packageSkippedByRole = 0
    let packageFullFailed = 0
    let packageCompared = 0
    let packageAgreed = 0
    let packageDiffered = 0

    const shardFiles = [...findTreeFiles(root, 'node', root)].sort().filter((_, index) => index % shardOf === shardAt)

    for (const file of shardFiles) {
      packageAttempted++
      const roleMaybe = roleOf(reader, file)
      const role = roleMaybe.form === 'some' ? roleMaybe.value : ''
      const unit = buildable(file, readFileSync(file, 'utf8'), role)

      if (unit.form === 'refused' || isWholeFile(file, unit.text, role)) {
        packageSkippedByRole++
        continue
      }

      let full: ReturnType<typeof compileText>
      try {
        const fullRequest = buildRequest(file, unit.text, resolver, reader, '', finder, cacheState, cacheClean, { form: 'some', value: parsed })
        fullRequest.roll = true
        fullRequest.rollOnly = true
        full = compileText(fullRequest)
      } catch (error) {
        packageFullFailed++
        packageDiffered++
        console.log(`  ${path.relative(root, file)}: full roll CRASHED: ${String((error as Error)?.message ?? error)}`)
        continue
      }

      if (!full.ok) {
        packageFullFailed++
        const message = full.diagnostics.map(diagnostic => diagnostic.message).join(' | ')
        console.log(`  ${path.relative(root, file)}: full roll failed: ${message}`)
        continue
      }

      packageCompared++

      const rollOf = (result: typeof full): unknown =>
        result.roll.form === 'some'
          ? plainRoll(result.roll.value, undefined)
          : result.fastRoll.form === 'some'
            ? result.fastRoll.value
            : undefined

      const fullOutcome: RollOutcome = { ok: true, value: rollOf(full) }
      let fastOutcome: RollOutcome
      try {
        const fastRequest = buildRequest(file, unit.text, resolver, reader, '', finder, cacheState, cacheClean, { form: 'some', value: parsed })
        fastRequest.roll = true
        fastRequest.rollOnly = true
        fastRequest.rollFast = true
        const fast = compileText(fastRequest)
        fastOutcome = fast.ok
          ? { ok: true, value: rollOf(fast) }
          : { ok: false, error: fast.diagnostics.map(diagnostic => diagnostic.message).join(' | ') }
      } catch (error) {
        fastOutcome = { ok: false, error: `CRASH ${String((error as Error)?.message ?? error)}` }
      }

      const comparison = compareRollOutcomes(fullOutcome, fastOutcome)
      if (comparison.agreed) {
        packageAgreed++
        continue
      }

      packageDiffered++
      if (comparison.reason) {
        console.log(`  ${path.relative(root, file)}: ${comparison.reason}`)
      } else {
        console.log(`  ${path.relative(root, file)}: line ${comparison.firstDiffLine}`)
        console.log(`    full: ${comparison.fullLine}`)
        console.log(`    fast: ${comparison.fastLine}`)
      }
    }

    console.log(
      `${pkg}${shardOf > 1 ? ` shard ${shardAt}/${shardOf}` : ''}: ${packageAgreed} of ${packageCompared} rolls the same` +
        ` (attempted ${packageAttempted}, skipped-by-role ${packageSkippedByRole}, full-failed ${packageFullFailed})`,
    )
    totalAttempted += packageAttempted
    totalSkippedByRole += packageSkippedByRole
    totalFullBuildFailed += packageFullFailed
    totalCompared += packageCompared
    same += packageAgreed
    differ += packageDiffered
  }

  console.log(
    `coverage: attempted=${totalAttempted} skipped-by-role=${totalSkippedByRole} full-failed=${totalFullBuildFailed} compared=${totalCompared} agreed=${same} differed=${differ}`,
  )
  console.log(`\nroll-fast: ${same} pass, ${differ} fail`)

  if (differ > 0 || totalFullBuildFailed > maxFullFailures) {
    process.exit(1)
  }
  if (totalCompared === 0 && process.env.TERM_ALLOW_EMPTY_SHARD !== '1') {
    console.error('roll-fast: 0 files were compared (empty selection or shard)')
    process.exit(2)
  }
  process.exit(0)
}

const invokedPath = process.argv[1] ? pathToFileURL(existsSync(process.argv[1]) ? realpathSync(process.argv[1]) : path.resolve(process.argv[1])).href : ''
if (import.meta.url === invokedPath) {
  runMain()
}
