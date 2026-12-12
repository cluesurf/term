// The separate build against the merged build, file by file (`pnpm term:separate-diff`).
//
// `term make` compiles one unit at a time (deck/compiler/code/compile/separate.ts), each module checked against the STUBS
// of what it loads, and `term make --merged` compiles each file with everything it loads. The two must agree on what
// every file builds and refuses: a stub that leaves out something a whole-program analysis reads of a body makes the
// separate build refuse, or allow, what the merged one does not, and nothing else notices. Every disagreement this
// found on 2026-10-05 was one of those (note/project/term/compiler/incremental-compilation.md, "What a stub carries").
//
// Compiles every file of each package both ways, each path with its own disk cache under tmp/, cold and then warm,
// and prints the time of each, the count that agree, and every file that does not with both answers. Exit 1 on any
// disagreement. A data file, stylesheet or mill definition goes through `compile` on both paths, as `term make` sends
// it.
//
//   pnpm term:separate-diff                   every package below
//   pnpm term:separate-diff deck/zone         the packages named, relative to the repository root
//
// Reads every file of a package and writes nothing outside tmp/.

import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { compileText } from '@term/compiler/host/port/code/compile/program-entry'
import { isLookStylesheet } from '@term/compiler/host/port/code/compile/side-files'
import { isDataFile } from '@term/compiler/host/port/code/compile/host-data'
import { freshParseMemo, parseRemembered } from '@term/compiler/host/port/code/compile/loading-parses'
import type { WalkedModule } from '@term/compiler/host/port/code/compile/loading'
import { buildable } from '@term/cli/host/port/code/work/build/build-input'
import { findTreeFiles } from '@term/cli/host/port/code/work/build/tree-finding'
import { makeProjectResolver } from '@term/cli/host/port/code/work/build/project-resolving'
import { makeDeckFinder } from '@term/cli/host/port/code/work/build/deck-finding'
import { makeRoleReader, roleOf } from '@term/cli/host/port/code/work/build/role-reading'
import { faceDeckFinder, faceLeanReader, faceProjectResolver, faceRoleReader } from '@term/cli/host/port/code/work/build/host-faces'
import { buildRequest } from '@term/cli/host/port/code/work/build/project-compiling'
import { compileSeparateEntry } from '@term/cli/host/port/code/work/build/separate-compiling'
import { projectCache } from '@term/cli/host/port/code/work/cache/compile-store'
import { compileCacheClean, compileCacheState } from '@term/cli/host/port/code/work/cache/node-compile-cache'
import { assertCompilePackagesExist, COMPILE_PACKAGES } from './gate/compile-packages'
import {
  type Answer,
  type ComparableOutcome,
  type FourWayComparison,
  captureOutcome,
  compareFourWayOutcomes,
  formatOutcomeLines,
  parseShardSpecification,
} from './gate/diff-soundness'
import { TERM_ROOT } from './root'

function runMain(): void {
  const repositoryRoot = TERM_ROOT
  const named = process.argv.slice(2)
  const packages = named.length
    ? named
    : process.env.SEPARATE_DIFF_PACKAGE
      ? [process.env.SEPARATE_DIFF_PACKAGE]
      : COMPILE_PACKAGES

  const shardParsed = parseShardSpecification(process.env.SEPARATE_DIFF_SHARD ?? '0/1')
  if (!shardParsed.ok) {
    console.error(`separate-diff: ${shardParsed.reason}`)
    process.exit(2)
  }
  const { shardAt, shardOf } = shardParsed

  assertCompilePackagesExist(repositoryRoot, packages)

  const scratch = path.join(repositoryRoot, 'tmp', 'separate-diff')
  mkdirSync(scratch, { recursive: true })

  let disagreeing = 0
  let agreeing = 0
  let crashedCount = 0

  for (const pkg of packages) {
    const root = path.resolve(repositoryRoot, pkg)
    const resolver = makeProjectResolver(root, 'node')
    const finder = makeDeckFinder()
    const reader = makeRoleReader(root)
    const resolveFace = faceProjectResolver(resolver)
    const deckFace = faceDeckFinder(finder)
    const roleFace = faceRoleReader(reader)
    const leanFace = faceLeanReader(reader)
    const roleText = (file: string): string => {
      const r = roleOf(reader, file)
      return r.form === 'some' ? r.value : ''
    }

    const whole = (file: string, text: string): boolean => {
      const role = roleText(file)
      return role === 'mill' || role === 'host' || (!role && isDataFile({ file, text })) || isLookStylesheet({ file, text })
    }

    const sources = [...findTreeFiles(root, 'node', root)]
      .sort()
      .filter((_, index) => index % shardOf === shardAt)
      .flatMap(file => {
        const role = roleText(file)
        const unit = buildable(file, readFileSync(file, 'utf8'), role)
        return unit.form === 'refused' || role === 'mill' ? [] : [{ file, text: unit.text }]
      })

    const timeLeg = (
      makeRunner: () => () => Map<string, ComparableOutcome>,
    ): {
      cold: Map<string, ComparableOutcome>
      warm: Map<string, ComparableOutcome>
      coldMs: number
      warmMs: number
    } => {
      let started = Date.now()
      const cold = makeRunner()()
      const coldMs = Date.now() - started
      started = Date.now()
      const warm = makeRunner()()
      const warmMs = Date.now() - started
      return { cold, warm, coldMs, warmMs }
    }

    const mergedDirectory = mkdtempSync(path.join(scratch, 'merged-'))
    const separateDirectory = mkdtempSync(path.join(scratch, 'separate-'))

    const compileMerged = (
      source: { file: string; text: string },
      cache: any,
      parsed: ReturnType<typeof freshParseMemo>,
      walked: Map<string, WalkedModule>,
    ): Answer => {
      const request = buildRequest(
        source.file,
        source.text,
        resolver,
        reader,
        '',
        finder,
        compileCacheState(cache),
        compileCacheClean(cache),
        { form: 'some', value: parsed },
      )
      if (request.hands.form === 'some') {
        request.hands.value.walked = walked
        request.hands.value.keepsWalked = true
      }
      return compileText(request)
    }

    const merged = timeLeg(() => {
      const cache = projectCache(mergedDirectory)
      const parsed = freshParseMemo(2048)
      const walked = new Map<string, WalkedModule>()
      return () =>
        new Map(sources.map(source => [source.file, captureOutcome(repositoryRoot, source.file, () => compileMerged(source, cache, parsed, walked))]))
    })

    const separate = timeLeg(() => {
      const cache = projectCache(separateDirectory)
      const parsed = freshParseMemo(2048)
      const parsedFn = (unit: { file: string; text: string }) => parseRemembered(parsed, unit)
      const units = new Map<string, unknown>()
      const walked = new Map<string, WalkedModule>()
      return () =>
        new Map(
          sources.map(source => [
            source.file,
            captureOutcome(repositoryRoot, source.file, () =>
              whole(source.file, source.text)
                ? compileMerged(source, cache, parsed, walked)
                : compileSeparateEntry(source, {
                    resolve: resolveFace,
                    cache,
                    parsed: parsedFn,
                    units,
                    walked,
                    deckOf: deckFace,
                    modules: (file: string) => `./${path.basename(file)}`,
                    roleOf: roleFace,
                    leanOf: leanFace,
                  }),
            ),
          ]),
        )
    })

    const differences: { file: string; comparison: FourWayComparison }[] = []
    for (const { file } of sources) {
      const comparison = compareFourWayOutcomes(
        merged.cold.get(file)!,
        merged.warm.get(file)!,
        separate.cold.get(file)!,
        separate.warm.get(file)!,
      )
      if (!comparison.ok) {
        differences.push({ file, comparison })
        if (comparison.crashed) {
          crashedCount++
        }
      }
    }

    console.log(`${pkg}${shardOf > 1 ? ` shard ${shardAt}/${shardOf}` : ''}`)
    console.log(`  merged    cold ${String(merged.coldMs).padStart(7)} ms   warm ${String(merged.warmMs).padStart(7)} ms`)
    console.log(`  separate  cold ${String(separate.coldMs).padStart(7)} ms   warm ${String(separate.warmMs).padStart(7)} ms`)
    console.log(`  ${sources.length - differences.length} of ${sources.length} agree`)

    for (const { file, comparison } of differences) {
      const mcLines = formatOutcomeLines(merged.cold.get(file)!)
      const mwLines = formatOutcomeLines(merged.warm.get(file)!)
      const scLines = formatOutcomeLines(separate.cold.get(file)!)
      const swLines = formatOutcomeLines(separate.warm.get(file)!)
      console.log(`  ${path.relative(root, file)} (${comparison.reasons.join('; ')})`)
      console.log(`    merged cold:   ${mcLines.join('\n                   ')}`)
      if (JSON.stringify(mcLines) !== JSON.stringify(mwLines)) {
        console.log(`    merged warm:   ${mwLines.join('\n                   ')}`)
      }
      console.log(`    separate cold: ${scLines.join('\n                   ')}`)
      if (JSON.stringify(scLines) !== JSON.stringify(swLines)) {
        console.log(`    separate warm: ${swLines.join('\n                   ')}`)
      }
    }

    disagreeing += differences.length
    agreeing += sources.length - differences.length
  }

  console.log(`\nseparate-diff: ${agreeing} pass, ${disagreeing} fail${crashedCount > 0 ? ` (${crashedCount} crashed)` : ''}`)
  if (agreeing + disagreeing === 0 && process.env.TERM_ALLOW_EMPTY_SHARD !== '1') {
    console.error('separate-diff: 0 files were compared (empty selection or shard)')
    process.exit(2)
  }
  process.exit(disagreeing === 0 ? 0 : 1)
}

const invokedPath = process.argv[1] ? pathToFileURL(existsSync(process.argv[1]) ? realpathSync(process.argv[1]) : path.resolve(process.argv[1])).href : ''
if (import.meta.url === invokedPath) {
  runMain()
}
