// `pnpm term:collection-writes`: every value-semantics warning (self-hosting-0026, D1, check/lost-writes.ts) in the
// stdlib and the toolchain's own .tree, each with its place, and the count. Read from `compile()` directly, because
// `term make` folds problems past its cap and its warning count undercounts. The three warnings refuse once this
// prints none.
//
// Run from the repository root: pnpm term:collection-writes

import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { compileText, textRequest } from '@term/compiler/host/port/code/compile/program-entry'
import { makeProjectResolver } from '@term/cli/host/port/code/work/build/project-resolving'
import { leanOf as roleLeanOf, makeRoleReader } from '@term/cli/host/port/code/work/build/role-reading'
import { projectHands } from '@term/cli/host/port/code/work/build/project-compiling'
import { declaresDraft } from '@term/cli/host/port/code/draft-mark'
import { TERM_ROOT } from './root'

const TERM = TERM_ROOT
const ROOTS: [string, string][] = [
  ['compiler', 'code'],
  ['package', 'code'],
  ['language-server', 'code'],
  ['audit', 'code'],
  ['test', 'code'],
  ['cli', 'code'],
  ['base', 'code'],
]
const SKIP = new Set(['node_modules', 'host', '.base', 'tmp', 'link', 'target', '.build'])

function trees(dir: string, out: string[]): void {
  if (!existsSync(dir) || existsSync(join(dir, 'draft.term')) || existsSync(join(dir, 'draft.tree'))) {
    return
  }

  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name)

    if (SKIP.has(name) || name.endsWith('-cache') || lstatSync(full).isSymbolicLink()) {
      continue
    }

    if (lstatSync(full).isDirectory()) {
      trees(full, out)
    } else if ((name.endsWith('.term') || name.endsWith('.tree')) && name !== 'draft.term' && name !== 'draft.tree') {
      out.push(full)
    }
  }
}

let files = 0
let refused = 0
const found: string[] = []

for (const [deck, sub] of ROOTS) {
  const root = join(TERM, 'deck', deck)
  const list: string[] = []
  trees(join(root, sub), list)
  const resolver = makeProjectResolver(root)
  const reader = makeRoleReader(root)

  for (const file of list) {
    const text = readFileSync(file, 'utf8')

    if (declaresDraft(text)) {
      continue
    }

    files++
    const request = textRequest(file, text)
    request.hands = { form: 'some', value: projectHands(resolver) }
    request.leanOf = path => roleLeanOf(reader, path)
    const result = compileText(request)

    if (!result.ok) {
      refused++
      continue
    }

    for (const d of result.warnings) {
      if (/under value semantics \(D1\)/.test(d.message)) {
        found.push(`${relative(TERM, d.file ?? file)}:${d.span.start.line}  ${d.message.split(':')[0]}`)
      }
    }
  }
}

for (const line of [...new Set(found)].sort()) {
  console.log(line)
}

console.log(`\n${files} files, ${refused} refused by the build, ${new Set(found).size} lost collection writes`)
