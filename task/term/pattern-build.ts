// Builds one Term program for one backend on its real toolchain, runs it, and answers what it printed: the value of
// its `compute` task. Used by the pattern benchmark (task/term/pattern-bench.ts). Importing it runs nothing.
//
// Rust builds with cargo against the crates the native gate declares (the regex crate among them), in the target
// directory every Rust harness shares, so the crates build once. Swift and Kotlin take the stdlib's dependency flags.

import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  compileText,
  emitTypescript,
  textRequest,
  type CallerHands,
} from '@term/compiler/host/port/code/compile/program-entry'
import {
  freshParseMemo,
  parseRemembered,
} from '@term/compiler/host/port/code/compile/loading-parses'
import type {
  LoadHow,
  Maybe,
  Source,
  WalkedModule,
} from '@term/compiler/host/port/code/compile/loading'
import type { Program, Twin } from '@term/compiler/code/compile/node'
import type { TokenSource } from '@term/compiler/host/port/code/parser/token'
import {
  applyPackageResolver,
  codeRootOnDisk,
  makeCodeRoots,
  stdlibResolverFrom,
} from '@term/compiler/host/port/code/package-paths-disk'
import {
  nativeCandidates,
  nativePrelude as nativePreludePort,
} from '@term/compiler/host/port/code/compile/runtime-prelude'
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
import { nativeFlags } from './cask/native-flags'
import { TERM_ROOT } from './root'

export type Backend = 'node' | 'rust' | 'swift' | 'kotlin'

const TERM = TERM_ROOT
const BASE = join(TERM, 'deck', 'base')
const PREFIX = /^@term\/base\//

const NONE: Maybe<never> = { form: 'none' }

const maybeOf = <T>(value: T | undefined): Maybe<T> =>
  value === undefined ? { form: 'none' } : { form: 'some', value }

const failEmit = (reason: string): boolean => {
  throw new Error(reason)
}

const codeRoots = makeCodeRoots()
const stdlibFound = stdlibResolverFrom(join(BASE, 'base.term'), dir =>
  codeRootOnDisk(codeRoots, dir),
)
if (stdlibFound.form !== 'some') {
  throw new Error(`stdlib not found under ${BASE}`)
}
const stdlibPackages = stdlibFound.value

const stdlibBase = (): Maybe<string> => ({ form: 'some', value: BASE })

const emitRust = (program: Program): string =>
  emitRustPort(program, [], false, failEmit)
const emitSwift = (program: Program): string =>
  emitSwiftPort(program, [], false)
const emitKotlin = (program: Program): string =>
  emitKotlinPort(program, [], false, failEmit)

function nativePrelude(
  program: Program,
  env: Backend,
  readRuntimeFn: (path: string) => string | undefined,
  usedIn?: string,
): string {
  const answer = nativePreludePort(
    program,
    env,
    path => maybeOf(readRuntimeFn(path)),
    maybeOf(usedIn),
    stdlibBase,
    swiftMapText,
    swiftListText,
    '',
  )

  if (answer.form === 'refused') {
    throw new Error(answer.reason)
  }

  return answer.text
}

// A run's own directory in the system temp, removed when the process ends unless TERM_KEEP_RUNS=1.
const madeRuns: string[] = []

if (process.env.TERM_KEEP_RUNS !== '1') {
  process.on('exit', () => {
    for (const dir of madeRuns) {
      rmSync(dir, { recursive: true, force: true })
    }
  })
}

function runDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  madeRuns.push(dir)

  return dir
}

export const readRuntime = (path: string): string | undefined => {
  if (existsSync(path)) {
    return readFileSync(path, 'utf8')
  }

  const file = join(BASE, path.replace(PREFIX, ''))

  return existsSync(file) ? readFileSync(file, 'utf8') : undefined
}

const CARGO_TOML = readFileSync(
  join(TERM, 'task/term/native-gate.ts'),
  'utf8',
)
  .match(/const CARGO_TOML = `([\s\S]*?)`/)![1]!
  .replace('term-native-gate', 'term-pattern-native')

const BIG = { maxBuffer: 256 * 1024 * 1024 }

// the program's printed answer, or a thrown Error carrying the first lines of the compiler's or toolchain's errors
export function runProgram(
  backend: Backend,
  text: string,
  entry: string,
): string {
  const memo = freshParseMemo(2048)
  const hands: CallerHands = {
    hasResolve: true,
    resolve: (
      importPath: string,
      _from: string,
      how: Maybe<LoadHow>,
    ): Maybe<Source> => {
      const base =
        how.form === 'some' && how.value.base !== undefined
          ? ({ form: 'some', value: how.value.base } as const)
          : NONE

      for (const candidate of nativeCandidates(backend, importPath)) {
        const found = applyPackageResolver(stdlibPackages, candidate, base)

        if (found.form === 'some') {
          return found
        }
      }

      return NONE
    },
    parse: (unit: TokenSource) =>
      parseRemembered(memo, { file: unit.file, text: unit.text }),
    walked: new Map<string, WalkedModule>(),
    keepsWalked: false,
    adjusted: false,
    adjust: (twins: Twin[]) => twins,
    clean: () => true,
    onLoad: () => true,
  }
  const request = textRequest(entry, text)
  request.env = backend
  request.hands = { form: 'some', value: hands }
  const compiled = compileText(request)

  if (!compiled.ok) {
    throw new Error(
      `did not compile: ${compiled.diagnostics
        .slice(0, 3)
        .map(
          d =>
            `${d.file.split('/').slice(-2).join('/')}:${d.span.start.line + 1} ${d.message}`,
        )
        .join('; ')}`,
    )
  }

  const dir = runDir(`term-pattern-${backend}-`)

  try {
    if (backend === 'node') {
      const file = join(dir, 'program.ts')
      const typescript = emitTypescript(compiled)
      writeFileSync(
        file,
        `${nativePrelude(compiled.program, 'node', readRuntime)}\n${typescript}\nprocess.stdout.write(String(compute()))\n`,
      )

      return execFileSync('npx', ['tsx', file], {
        ...BIG,
        stdio: ['ignore', 'pipe', 'pipe'],
      }).toString()
    }

    if (backend === 'rust') {
      const emitted = emitRust(compiled.program)
      const answer = /fn compute\(\) -> std::result::Result</.test(
        emitted,
      )
        ? 'match compute() { Ok(v) => v, Err(e) => e.to_string() }'
        : 'compute()'
      mkdirSync(join(dir, 'src'), { recursive: true })
      writeFileSync(join(dir, 'Cargo.toml'), CARGO_TOML)
      writeFileSync(
        join(dir, 'src', 'main.rs'),
        `#![allow(warnings)]\n${nativePrelude(compiled.program, 'rust', readRuntime, emitted)}\n${emitted}\nfn main() { print!("{}", ${answer}); }\n`,
      )
      const env = {
        ...process.env,
        CARGO_TARGET_DIR: join(tmpdir(), 'seed-rust-runtime', 'target'),
      }
      execFileSync('cargo', ['build', '--release', '--quiet'], {
        ...BIG,
        cwd: dir,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
      })

      return execFileSync(
        join(env.CARGO_TARGET_DIR, 'release', 'term-pattern-native'),
        [],
        BIG,
      ).toString()
    }

    if (backend === 'swift') {
      const emitted = emitSwift(compiled.program)
      const answer = /func compute\(\) throws/.test(emitted)
        ? 'try! compute()'
        : 'compute()'
      const file = join(dir, 'program.swift')
      writeFileSync(
        file,
        `${nativePrelude(compiled.program, 'swift', readRuntime, emitted)}\n${emitted}\nprint(${answer}, terminator: "")\n`,
      )
      execFileSync(
        'swiftc',
        [
          ...nativeFlags('swift'),
          '-O',
          '-o',
          join(dir, 'program'),
          file,
        ],
        { ...BIG, stdio: ['ignore', 'pipe', 'pipe'] },
      )

      return execFileSync(join(dir, 'program'), [], BIG).toString()
    }

    const emitted = emitKotlin(compiled.program)
    const file = join(dir, 'program.kt')
    const jar = join(dir, 'program.jar')
    writeFileSync(
      file,
      hoistKotlinImports(
        `${nativePrelude(compiled.program, 'kotlin', readRuntime, emitted)}\n${emitted}\nfun main() { print(compute()) }\n`,
      ),
    )
    execFileSync(
      'kotlinc',
      [file, ...nativeFlags('kotlin'), '-include-runtime', '-d', jar],
      { ...BIG, stdio: ['ignore', 'pipe', 'pipe'] },
    )

    return execFileSync(
      'java',
      ['-Xss64m', '-jar', jar],
      BIG,
    ).toString()
  } catch (error) {
    const text = String((error as { stderr?: Buffer }).stderr ?? error)
    const lines = text
      .split('\n')
      .filter(line => /error/.test(line))
      .slice(0, 6)

    throw new Error(
      `build or run failed\n        ${(lines.length ? lines : text.split('\n').slice(0, 6)).join('\n        ')}`,
    )
  }
}

// a long text as a Term list of text literals, each under Kotlin's 64 KB constant. The text must hold no `<`, `>`,
// `{` or `}`: callers write digits and separators
export function chunked(data: string, size = 4000): string {
  const chunks: string[] = []

  for (let at = 0; at < data.length; at += size) {
    chunks.push(`    text <${data.slice(at, at + size)}>`)
  }

  return chunks.join('\n')
}
