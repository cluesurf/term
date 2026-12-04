// A task whose body is one `back` carries that statement to the units that load it (its stub's shape,
// compile/stubbing.tree carried-statement). The names a closure in that statement binds (a walk item, a save, a
// parameter) are locals of the closure, as they are where the task's own unit reads it. check/disambiguate.tree kept
// the carried shape out of the stub's locals (skipped-keys, decision 103) and walked it with none, so a dependent unit
// read such a local as a reference to the program's tasks of that name: with two other files each defining a task
// `field`, port-build --units refused deck/call/code/line/base.tree ('"field" is defined in 2 files
// (call/code/runtime-frame.tree, work/output/printer.tree) and code/compile/ts-emit.tree imports it from none of them',
// ts-emit.tree all-arm-fields), while the same console made whole built (item term-self-host-001-2104).
// Run: npx tsx test/compile/stub-shape-local.ts

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { compile } from '@term/make/code/compile/compile'
import { compileSeparate } from '@term/make/code/compile/separate'
import { CompileCache } from '@term/make/code/compile/cache'
import { projectResolver } from '@term/call/code/make'

let pass = 0
let fail = 0

function ok(name: string, cond: boolean, info = ''): void {
  if (cond) {
    pass++
    console.log(`ok    ${name}`)
  } else {
    fail++
    console.log(`FAIL  ${name}  ${info}`)
  }
}

// a public task `field` in its own file, beside the task the entry finds from it
function defines(answer: string): string {
  return `task field\n  take x, like text\n  like text\n  back <${answer} {x}>\n\ntask other-${answer}\n  like text\n  back field(<${answer}>)\n`
}

// the ts-emit shape: a task whose whole body is one `back` of a closure, whose walk item (and a save) is `field`
const shaped = `form row\n  link name, like text\n\ntask names-of\n  take rows, like list, like row\n  like task\n    like text\n\n  back\n    task\n      like text\n      save last, <>\n      walk rows\n        take field\n        save seen, field/name\n        save last, seen\n      back last\n\ntask rows-of\n  like list, like row\n  save out, make list\n  back out\n`

// the same shape whose closure takes `field` as its parameter
const taking = `load ./c\n  find row\n\ntask name-reader\n  like task\n    take field, like row\n    like text\n\n  back\n    task\n      take field, like row\n      like text\n      back field/name\n`

const entry = `load ./a\n  find other-a\n\nload ./b\n  find other-b\n\nload ./c\n  find names-of\n  find rows-of\n  find row\n\nload ./d\n  find name-reader\n\ntask run\n  like task\n    like text\n  back names-of(rows-of())\n\ntask read-name\n  like task\n    take field, like row\n    like text\n  back name-reader()\n`

const files: Record<string, string> = {
  'a.tree': defines('a'),
  'b.tree': defines('b'),
  'c.tree': shaped,
  'd.tree': taking,
  'base.tree': entry,
}

const root = mkdtempSync(join(tmpdir(), 'stub-shape-local-'))
mkdirSync(join(root, 'code'), { recursive: true })
writeFileSync(join(root, 'deck.tree'), `deck @probe/shape\n  mark <0.0.1>\n`)

for (const [name, text] of Object.entries(files)) {
  writeFileSync(join(root, 'code', name), text)
}

const main = join(root, 'code', 'base.tree')
const said = (result: { ok: boolean; diagnostics?: { name: string; message: string }[] }): string =>
  result.ok ? '' : (result.diagnostics ?? []).map(d => `${d.name}: ${d.message}`).join(' | ')

{
  // the control: the program made whole has no stub, so the closure's locals are read where they are written
  const whole = compile({ file: main, text: entry }, { resolve: projectResolver(root) })
  ok('made whole, the program builds', whole.ok, said(whole))
}

{
  const separate = compileSeparate(
    { file: main, text: entry },
    { resolve: projectResolver(root), cache: new CompileCache(), modules: f => `./${f}` },
  )
  ok('made as units, the program builds', separate.ok, said(separate))
  ok(
    'and no unit reads the carried walk item as the task two files define',
    !(!separate.ok && separate.diagnostics.some(d => d.name === 'duplicate-definition')),
    said(separate),
  )
  if (separate.ok) {
    const code = [...separate.modules].map(([, emit]) => emit.code).join('\n')
    ok('no carried shape names a split `field` task', !/field__in0_\d\(/.test(code.replace(/function field__in0_\d[^]*?\n}/g, '')), '')
  }
}

console.log(`\nstub-shape-local: ${pass} pass, ${fail} fail`)
process.exit(fail > 0 ? 1 : 0)
