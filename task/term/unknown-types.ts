// Every `like <name>` in the stdlib that names no form, enum, primitive, generic, mask or alias, per the checker's
// `unknown-type` warning (compiler-hygiene-0010). Compiles every non-shelved module under deck/base/code with its
// closure in its own native env (rust for native/rust, and so on), and counts each module's OWN sites, the way the
// per-module warning reports them. The count must stay at zero: a site here compiled clean and emitted a type the
// backend never defined.
//
//   pnpm term:unknown-types
//
// Shelved modules (`mark draft` in the file, or a `draft.tree` in an ancestor directory) are skipped and counted,
// matching the build walk. A module that fails to parse or mill is listed as failed, and fails the run. Exit 1 on
// any failure or any site.

import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { join, relative, resolve as resolvePath, dirname } from 'node:path'
import { parse } from '@term/compiler/code/parser/tree'
import {
  applyPackageResolver,
  codeRootOnDisk,
  makeCodeRoots,
  stdlibResolverFrom,
} from '@term/compiler/host/port/code/package-paths-disk'
import { mill } from '@term/compiler/host/port/code/compile/minting'
import {
  bindModules,
  stampModule,
} from '@term/compiler/host/port/code/check/module-binding'
import { bindFormsByImport } from '@term/compiler/host/port/code/check/scope'
import { extendForms } from '@term/compiler/host/port/code/check/extend'
import {
  disambiguate,
  freshOverloadBound,
  keepOverloadBound,
} from '@term/compiler/host/port/code/check/disambiguate'
import { resolveProgram } from '@term/compiler/host/port/code/check/resolving'
import { inferProgram } from '@term/compiler/host/port/code/check/inferring-main'
import { switchesFromEnv } from '@term/compiler/host/port/code/check/checker-switches'
import {
  collectModules,
  scanParsed,
  scopeList,
  type LoadHow,
  type Maybe,
  type Source,
  type WalkedModule,
} from '@term/compiler/host/port/code/compile/loading'
import {
  freshParseMemo,
  parseRemembered,
} from '@term/compiler/host/port/code/compile/loading-parses'
import { nativeCandidates } from '@term/compiler/host/port/code/compile/runtime-prelude'
import { expandTemplates } from '@term/compiler/host/port/code/compile/templates'
import type { Statement } from '@term/compiler/code/compile/node'
import { TERM_ROOT } from './root'

const ROOT = TERM_ROOT
const TERM = TERM_ROOT
const SEED = join(TERM, 'deck/base')

const NONE: Maybe<never> = { form: 'none' }
const switches = switchesFromEnv()
const codeRoots = makeCodeRoots()
const stdlibFound = stdlibResolverFrom(join(SEED, 'base.term'), dir =>
  codeRootOnDisk(codeRoots, dir),
)
const stdlibPackages = stdlibFound.form === 'some' ? stdlibFound.value : undefined

// the stdlib, by the package path rule every resolver calls (`stdlibResolverFrom` in deck/compiler/host/port/code/package-paths-disk)
// and a relative path beside its importer
const resolver = (
  path: string,
  from: string,
  how: Maybe<LoadHow>,
): Maybe<Source> => {
  if (path.startsWith('@term/base')) {
    if (!stdlibPackages) {
      return NONE
    }

    const base =
      how.form === 'some' && how.value.base !== undefined
        ? ({ form: 'some', value: how.value.base } as const)
        : NONE

    return applyPackageResolver(stdlibPackages, path, base)
  }

  if (!path.startsWith('.') || !from) {
    return NONE
  }

  const base = resolvePath(dirname(from), path)

  for (const file of [`${base}.term`, `${base}.tree`, join(base, 'base.term'), join(base, 'base.tree')]) {
    if (existsSync(file)) {
      return { form: 'some', value: { file, text: readFileSync(file, 'utf8') } }
    }
  }

  return NONE
}

const withNativeEnv =
  (env: 'node' | 'rust' | 'swift' | 'kotlin') =>
  (importPath: string, fromFile: string, how: Maybe<LoadHow>): Maybe<Source> => {
    for (const candidate of nativeCandidates(env, importPath)) {
      const found = resolver(candidate, fromFile, how)

      if (found.form === 'some') {
        return found
      }
    }

    return NONE
  }

function walk(dir: string, into: string[] = []): string[] {
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name)

    if (statSync(path).isDirectory()) {
      walk(path, into)
    } else if (name.endsWith('.term') || name.endsWith('.tree')) {
      into.push(path)
    }
  }

  return into
}

// the draft markers the build walk honors: `mark draft` (or the old `note draft`) in the file, `draft.term` in an ancestor directory
const isDraft = (file: string, text: string): boolean => {
  if (/^(mark|note) draft$/m.test(text)) {
    return true
  }

  let dir = dirname(file)

  while (dir.startsWith(SEED)) {
    if (existsSync(join(dir, 'draft.term')) || existsSync(join(dir, 'draft.tree'))) {
      return true
    }

    dir = dirname(dir)
  }

  return false
}

const envOf = (rel: string): 'node' | 'rust' | 'swift' | 'kotlin' =>
  rel.includes('native/rust/')
    ? 'rust'
    : rel.includes('native/swift/')
      ? 'swift'
      : rel.includes('native/kotlin/')
        ? 'kotlin'
        : 'node'

const byFile = new Map<string, string[]>()
const failures: string[] = []
let modules = 0
let shelved = 0
let sites = 0

for (const file of walk(join(SEED, 'code'))) {
  const rel = relative(SEED, file)
  const text = readFileSync(file, 'utf8')

  if (isDraft(file, text)) {
    shelved++
    continue
  }

  try {
    const memo = freshParseMemo(2048)
    const { sources, scope } = collectModules(
      { file, text },
      withNativeEnv(envOf(rel)),
      source => scanParsed(parseRemembered(memo, source)),
      new Map<string, WalkedModule>(),
      false,
    )
    let program: Statement[] = []
    let bad = ''

    for (const unit of sources) {
      const parsed = parse(unit)

      if (!parsed.ok) {
        bad = `parse: ${parsed.diagnostics[0]?.message ?? ''}`
        break
      }

      const expanded = expandTemplates(parsed.tree, new Map(), new Map(), [])
      const built = mill(expanded, unit.file, NONE, false)

      if (!built.ok) {
        bad = `mill: ${built.diagnostics[0]?.message ?? ''}`
        break
      }

      program.push(...stampModule(built.program, unit.file))
    }

    if (bad) {
      failures.push(`${rel}  (${bad.slice(0, 120)})`)
      continue
    }

    // module scope and form extension, as `compileProgram` runs them (check/module-binding.tree)
    const bound = freshOverloadBound()
    const scopes = scopeList(scope)
    const modulesBound = bindModules(
      program,
      current => bindFormsByImport(current, scopes, file, []),
      current => extendForms(current, file, []),
      current => {
        const answer = disambiguate(current, scopes, [], '', file)
        current.splice(0, current.length, ...answer.program)
        keepOverloadBound(bound, answer.groups, answer.runtime)

        return answer.diagnostics
      },
    )
    program = modulesBound.program
    resolveProgram(program, file, bound.groups, NONE, NONE)
    const checked = inferProgram(
      program,
      file,
      false,
      NONE,
      switches,
      NONE,
      bound.groups,
    )
    const warnings = checked.diagnostics.filter(
      d =>
        d.severity === 'warning' &&
        /is not a type this build knows/.test(d.message),
    )
    modules++

    for (const warning of warnings) {
      const name = /"([^"]+)"/.exec(warning.message)?.[1] ?? '?'
      byFile.set(rel, [...(byFile.get(rel) ?? []), name])
      sites++
    }
  } catch (error) {
    failures.push(`${rel}  (${String(error).slice(0, 120)})`)
  }
}

for (const [file, names] of [...byFile.entries()].sort()) {
  console.log(`${file} -> ${names.join(', ')}`)
}

for (const failure of failures) {
  console.log(`FAIL  ${failure}`)
}

console.log(
  `unknown-types: ${sites} sites across ${modules} modules, ${failures.length} failed to compile, ${shelved} shelved (skipped)`,
)

if (sites > 0 || failures.length > 0) {
  process.exit(1)
}
