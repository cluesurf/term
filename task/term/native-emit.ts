// Emit one stdlib module for one native backend, to stdout: the runtime-shim prelude plus the compiled source, exactly
// what `pnpm term:native-gate` hands to cargo / swiftc / kotlinc.
//
// The gate answers pass or fail. This answers WHY, which is the question you have while writing a native module: what
// did the shim resolve to, what did the form become, where did the `.await` land. Reading emitted code is the only way
// to see a mangled name (`move` -> `move_`, `dir-list` -> `dirList`) or a missing shim before a toolchain error does.
//
//   pnpm term:native-emit rust deck/base/code/native/rust/file/asynchronous.tree
//   pnpm term:native-emit kotlin deck/base/code/file.tree
//
// Paths are relative to `the Term root`, the way every other term task runs. Check errors print to stderr and do
// not stop the emit, so a half-checked module can still be read.

import { existsSync, readFileSync } from 'node:fs'
import { join, resolve as resolvePath, dirname } from 'node:path'
import { parse } from '@term/compiler/host/port/code/parser/tree'
import {
  applyPackageResolver,
  codeRootOnDisk,
  makeCodeRoots,
  stdlibBaseFrom,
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
import { resolveAsync } from '@term/compiler/host/port/code/check/async-resolve'
import { simplifyProgram } from '@term/compiler/host/port/code/ir/simplifying-program'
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
import {
  nativeCandidates,
  nativePrelude as nativePreludePort,
} from '@term/compiler/host/port/code/compile/runtime-prelude'
import { expandTemplates } from '@term/compiler/host/port/code/compile/templates'
import {
  emitTypeScript as emitTypeScriptPort,
  newRaiseMemo,
} from '@term/compiler/host/port/code/compile/ts-program'
import { emitRust as emitRustPort } from '@term/compiler/host/port/code/compile/rust-program'
import {
  emitSwift as emitSwiftPort,
  swiftListText,
  swiftMapText,
} from '@term/compiler/host/port/code/compile/swift-program'
import {
  emitKotlin as emitKotlinPort,
  hoistKotlinImports,
} from '@term/compiler/host/port/code/compile/kotlin-program'
import type { Program, Statement } from '@term/compiler/host/port/code/compile/node'
import { TERM_ROOT } from './root'

type Env = 'rust' | 'swift' | 'kotlin' | 'node' | 'browser'

const NONE: Maybe<never> = { form: 'none' }
const maybeOf = <T>(value: T | undefined): Maybe<T> =>
  value === undefined ? NONE : { form: 'some', value }
const failEmit = (reason: string): boolean => {
  throw new Error(reason)
}

const TERM = TERM_ROOT
const SEED = join(TERM, 'deck/base')

const env = process.argv[2] as Env
const target = process.argv[3]

if (!env || !target) {
  console.error(
    'usage: pnpm term:native-emit <rust|swift|kotlin|node|browser> <path/to/module.term>',
  )
  process.exit(2)
}

const file = resolvePath(target)

// the stdlib, by the package path rule every resolver calls (`stdlibResolverFrom` in deck/compiler/host/port/code/package-paths-disk)
// and a relative path beside its importer
const codeRoots = makeCodeRoots()
const stdlibFound = stdlibResolverFrom(join(SEED, 'base.term'), dir =>
  codeRootOnDisk(codeRoots, dir),
)
const stdlibPackages =
  stdlibFound.form === 'some' ? stdlibFound.value : undefined
const stdlibBase = () => {
  const found = stdlibBaseFrom(import.meta.url)
  return found.form === 'some' ? found : stdlibBaseFrom(join(SEED, 'base.term'))
}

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

  for (const candidate of [`${base}.term`, `${base}.tree`, join(base, 'base.term'), join(base, 'base.tree')]) {
    if (existsSync(candidate)) {
      return {
        form: 'some',
        value: { file: candidate, text: readFileSync(candidate, 'utf8') },
      }
    }
  }

  return NONE
}

const withNativeEnv =
  (targetEnv: Env) =>
  (importPath: string, fromFile: string, how: Maybe<LoadHow>): Maybe<Source> => {
    for (const candidate of nativeCandidates(targetEnv, importPath)) {
      const found = resolver(candidate, fromFile, how)

      if (found.form === 'some') {
        return found
      }
    }

    return NONE
  }

const readRuntime = (path: string): string | undefined =>
  existsSync(path) ? readFileSync(path, 'utf8') : undefined

const text = readFileSync(file, 'utf8')
const memo = freshParseMemo(2048)
const { sources, scope } = collectModules(
  { file, text },
  withNativeEnv(env),
  source => scanParsed(parseRemembered(memo, source)),
  new Map<string, WalkedModule>(),
  false,
)
let program: Program = []
const ownNames = new Set<string>()

for (const unit of sources) {
  const parsed = parse(unit)

  if (!parsed.ok) {
    console.error(`parse  ${unit.file}  ${parsed.diagnostics[0]?.message}`)
    process.exit(1)
  }

  const built = mill(
    expandTemplates(parsed.tree, new Map(), new Map(), []),
    unit.file,
    NONE,
    false,
  )

  if (!built.ok) {
    console.error(`mill  ${unit.file}  ${built.diagnostics[0]?.message}`)
    process.exit(1)
  }

  if (unit.file === file) {
    for (const statement of built.program) {
      if (statement.form === 'function') {
        ownNames.add(statement.name)
      }
    }
  }

  program.push(...stampModule(built.program, unit.file))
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

for (const error of modulesBound.diagnostics) {
  console.error(
    `scope  ${error.span.file ?? file}:${error.span.start.line + 1}  ${error.message}`,
  )
  process.exit(1)
}

resolveProgram(program, file, bound.groups, NONE, NONE)

for (const error of inferProgram(
  program,
  file,
  false,
  NONE,
  switchesFromEnv(),
  NONE,
  bound.groups,
).diagnostics.filter(d => d.severity !== 'warning')) {
  console.error(`check  ${error.message}`)
}

program = resolveAsync(program)

const roots =
  ownNames.size > 0
    ? [...ownNames]
    : program
        .filter(
          (s): s is Extract<Statement, { form: 'function' }> =>
            s.form === 'function',
        )
        .map(s => s.name)
const simple = simplifyProgram(program, { form: 'some', value: roots })

// node and browser are TypeScript. Falling through to the kotlin emitter for them printed kotlin syntax under a
// node heading, which reads as a compiler bug for as long as it takes to notice the `suspend fun`.
const emitted =
  env === 'rust'
    ? emitRustPort(simple, [], false, failEmit)
    : env === 'swift'
      ? emitSwiftPort(simple, [], false)
      : env === 'kotlin'
        ? emitKotlinPort(simple, [], false, failEmit)
        : emitTypeScriptPort(
            simple,
            NONE,
            [],
            false,
            [],
            false,
            env,
            false,
            false,
            [],
            [],
            newRaiseMemo(),
            failEmit,
          )
const preludeAnswer = nativePreludePort(
  simple,
  env,
  path => maybeOf(readRuntime(path)),
  NONE,
  stdlibBase,
  swiftMapText,
  swiftListText,
  '',
)
if (preludeAnswer.form === 'refused') {
  throw new Error(preludeAnswer.reason)
}
const prelude = preludeAnswer.text

console.log(
  env === 'kotlin'
    ? hoistKotlinImports(`${prelude}\n${emitted}`)
    : `${prelude}\n${emitted}`,
)
