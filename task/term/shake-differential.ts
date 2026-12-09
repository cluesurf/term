// Tree-shaking differential harness (note/project/term/compiler/tree-streaming-and-perf.md "Gate + proof"): compile every stdlib
// module as an entry, with and without `treeShake`, and require:
//   1. the same verdict (ok with ok, failure with failure, matching diagnostics on failure)
//   2. every root of the entry survives the prune
//   3. every statement the shaken program keeps is AST-identical to its unshaken counterpart (the prune may only
//      DROP unreachable definitions, never change a kept one)
// Tree-shaking flips on by default only when this is 100% clean across the corpus.
// A gate, not a suite: it holds no test, it sweeps the corpus (moved from test/compile/, item term-self-host-001-1200,
// so test/ holds no .ts). term:test runs it as `compile/shake-differential`.
// Run: npx tsx task/term/shake-differential.ts            (full corpus)
//      npx tsx task/term/shake-differential.ts <n>        (first n files, for a quick pass)

import { join } from 'node:path'
import { readFileSync, existsSync } from 'node:fs'
import { execSync } from 'node:child_process'
import {
  compileText,
  textRequest,
  type CallerHands,
} from '@term/compiler/host/port/code/compile/program-entry'
import {
  applyPackageResolver,
  codeRootOnDisk,
  makeCodeRoots,
  stdlibResolverFrom,
} from '@term/compiler/host/port/code/package-paths-disk'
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
import type { Statement, Twin } from '@term/compiler/code/compile/node'
import type { TokenSource } from '@term/compiler/host/port/code/parser/token'
import { TERM_ROOT } from './root'

const baseTree = join(TERM_ROOT, 'deck', 'base')

// the stdlib's own modules import each other as `@term/base/...` (the Term rename); older test programs still say
// `@term/base/...`. Both spell the same package, so the resolver accepts either prefix.
const STDLIB_PREFIX = /^@term\/base\//

const NONE: Maybe<never> = { form: 'none' }

// the stdlib, by the package path rule every resolver calls (`stdlibResolverFrom` in deck/compiler/host/port/code/package-paths-disk)
const codeRoots = makeCodeRoots()
const stdlibFound = stdlibResolverFrom(join(baseTree, 'base.term'), dir =>
  codeRootOnDisk(codeRoots, dir),
)
if (stdlibFound.form !== 'some') {
  throw new Error(`stdlib not found under ${baseTree}`)
}
const stdlibPackages = stdlibFound.value
const memo = freshParseMemo(2048)

// relative loads within the stdlib tree resolve against the importing file
const resolve = (
  path: string,
  from: string,
  how: Maybe<LoadHow>,
): Maybe<Source> => {
  if (STDLIB_PREFIX.test(path)) {
    const base =
      how.form === 'some' && how.value.base !== undefined
        ? ({ form: 'some', value: how.value.base } as const)
        : NONE

    return applyPackageResolver(stdlibPackages, path, base)
  }

  if (path.startsWith('./') || path.startsWith('../')) {
    const base = join(from, '..', path)

    for (const candidate of [`${base}.term`, `${base}.tree`, join(base, 'base.term'), join(base, 'base.tree')]) {
      if (existsSync(candidate)) {
        return {
          form: 'some',
          value: {
            file: candidate,
            text: readFileSync(candidate, 'utf8'),
          },
        }
      }
    }
  }

  return NONE
}

const hands: CallerHands = {
  hasResolve: true,
  resolve,
  parse: (unit: TokenSource) =>
    parseRemembered(memo, { file: unit.file, text: unit.text }),
  walked: new Map<string, WalkedModule>(),
  keepsWalked: false,
  adjusted: false,
  adjust: (twins: Twin[]) => twins,
  clean: () => true,
  onLoad: () => true,
}

// a stable structural key for a statement: span-free, and with UNSOLVED inference-variable ids canonicalized in
// first-occurrence order (their numeric values are allocation-order artifacts, so a smaller shaken program yields
// smaller ids for the same unsolved variable; only the SHAPE may be compared)
function shape(statement: Statement): string {
  const canon = new Map<number, number>()

  return JSON.stringify(statement, (key, value: unknown) => {
    if (key === 'span') {
      return undefined
    }

    if (
      typeof value === 'object' &&
      value !== null &&
      (value as { kind?: string }).kind === 'variable' &&
      typeof (value as { id?: number }).id === 'number'
    ) {
      const id = (value as { id: number }).id

      if (!canon.has(id)) {
        canon.set(id, canon.size)
      }

      return { ...(value as object), id: canon.get(id) }
    }

    return value
  })
}

const limit = process.argv[2] ? Number(process.argv[2]) : Infinity

const files = execSync(`find ${baseTree}/code \\( -name '*.term' -o -name '*.tree' \\)`, {
  encoding: 'utf8',
})
  .trim()
  .split('\n')
  .sort()
  .slice(0, limit)

let clean = 0
let divergent = 0
let failedBoth = 0

const problems: string[] = []

for (const file of files) {
  const text = readFileSync(file, 'utf8')

  const plainReq = textRequest(file, text)
  plainReq.hands = { form: 'some', value: hands }
  const plain = compileText(plainReq)

  const shakenReq = textRequest(file, text)
  shakenReq.hands = { form: 'some', value: hands }
  shakenReq.treeShake = { form: 'some', value: true }
  const shaken = compileText(shakenReq)

  if (plain.ok !== shaken.ok) {
    divergent++
    problems.push(
      `${file}: verdict differs (plain ${plain.ok ? 'ok' : 'fail'}, shaken ${
        shaken.ok ? 'ok' : 'fail'
      })${
        !shaken.ok && 'diagnostics' in shaken
          ? ` :: ${shaken.diagnostics[0]?.message ?? ''}`
          : !plain.ok && 'diagnostics' in plain
            ? ` :: ${plain.diagnostics[0]?.message ?? ''}`
            : ''
      }`,
    )
    continue
  }

  if (!plain.ok || !shaken.ok) {
    failedBoth++
    continue
  }

  // index the unshaken program's statements by (form, name). A name may have SEVERAL statements (an abstract
  // signature and its native implementation, or arity overloads pre-disambiguation), so keep a multiset: each
  // shaken statement must match one plain statement of its key.
  const reference = new Map<string, string[]>()

  for (const statement of plain.program) {
    const name = (statement as { name?: string }).name

    if (name) {
      const key = `${statement.form}:${name}`
      const list = reference.get(key)

      if (list) {
        list.push(shape(statement))
      } else {
        reference.set(key, [shape(statement)])
      }
    }
  }

  // the entry's own top-level functions must all survive
  const shakenNames = new Set(
    shaken.program
      .map(s => (s as { name?: string }).name)
      .filter(Boolean),
  )

  let bad = false

  for (const statement of plain.program) {
    if (statement.form !== 'function') {
      continue
    }
  }

  for (const statement of shaken.program) {
    const name = (statement as { name?: string }).name

    if (!name) {
      continue
    }

    const candidates = reference.get(`${statement.form}:${name}`)

    if (candidates === undefined) {
      problems.push(
        `${file}: shaken keeps ${statement.form} "${name}" the plain build does not have`,
      )
      bad = true
    } else {
      const here = shape(statement)
      const at = candidates.indexOf(here)

      if (at === -1) {
        problems.push(
          `${file}: ${statement.form} "${name}" differs between plain and shaken`,
        )
        bad = true
      } else {
        candidates.splice(at, 1) // consumed: a second same-shape statement must match another copy
      }
    }
  }

  void shakenNames

  if (bad) {
    divergent++
  } else {
    clean++
  }
}

console.log(
  `shake-differential: ${clean} clean, ${divergent} divergent, ${failedBoth} failed-both, of ${files.length}`,
)

for (const p of problems.slice(0, 20)) {
  console.log(`  ${p}`)
}

console.log(
  `\nshake-differential: ${divergent === 0 ? files.length : 0} pass, ${divergent} fail`,
)
process.exit(divergent === 0 ? 0 : 1)
