// Phase 2D: Kernel-explicit coercions (`mask cast` / `mask call` / `mask have`),
// convoy-free dependent `sift` in `elaborating-terms.tree`, well-founded `down <measure>` recursion
// (`deck/base/code/proof/well-founded.tree` + `termination.tree`), and guarded codata (`mark flow` +
// guarded productivity + 1-step `cofix` unfolding in `judging.tree`).
// Run: npx tsx test/check/ergonomics-phase2d.ts

import { compile } from '@term/make/code/compile/compile'
import { terminatingFunctions } from '@term/make/code/check/totality'
import { transformSync } from 'esbuild'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

let pass = 0
let fail = 0

function ok(name: string, cond: boolean, detail = ''): void {
  if (cond) {
    pass++
    console.log(`ok    ${name}`)
  } else {
    fail++
    console.log(`FAIL  ${name}  ${detail}`)
  }
}

function checkCompiles(source: string): { ok: boolean; diagnostics: string[]; typescript: string; program?: unknown } {
  const res = compile({ file: 'p2d.tree', text: source })
  const diagnostics = (res.diagnostics ?? []).map(
    (d: { name?: string; message?: string }) => `${d.name ?? ''}: ${d.message ?? ''}`,
  )
  return { ok: res.ok, diagnostics, typescript: res.typescript ?? '', program: res.ok ? res.program : undefined }
}

async function runJs(dir: string, name: string, tsCode: string): Promise<Record<string, (...args: unknown[]) => unknown>> {
  const js = transformSync(tsCode, { loader: 'ts', format: 'esm' }).code
  const file = join(dir, `${name}.mjs`)
  writeFileSync(file, js)
  return (await import(pathToFileURL(file).href)) as Record<string, (...args: unknown[]) => unknown>
}

async function main(): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'term-p2d-'))
  try {
    // ---- 1. Kernel-explicit coercions (`mask cast`, `mask call`, `mask have`) ----
    const coeOk = checkCompiles(`mask cast
  head a
  head b
    mark out
  task cast
    take self, like a
    like b

mask call
  head f
  head a
    mark out
  head b
    mark out
  task apply
    take self, like f
    take input, like a
    like b

form celsius
  link deg, like number

form kelvin
  link deg, like number

suit celsius
  wear cast
    task cast
      take self, like celsius
      like kelvin
      back
        make kelvin
          bind deg, add(self/deg, 273)

form linear-fn
  link slope, like number
  link bias, like number

suit linear-fn
  wear call
    task apply
      take self, like linear-fn
      take x, like number
      like number
      back add(multiply(self/slope, x), self/bias)

task read-kelvin
  take k, like kelvin
  like number
  back k/deg

task demo-coercions
  like number
  save c
    make celsius
      bind deg, 20
  save k, like kelvin
    read c
  save k2, read-kelvin(c)
  save f
    make linear-fn
      bind slope, 2
      bind bias, 5
  save y, f(10)
  back add(add(k/deg, k2), y)
`)
    ok('kernel-explicit `mask cast` and `mask call` coercions compile and typecheck', coeOk.ok, coeOk.diagnostics.join(' | '))
    if (coeOk.ok) {
      const mod = await runJs(dir, 'coe', coeOk.typescript)
      const val = mod.demoCoercions()
      ok('coercions execute explicitly on Node: 293 + 293 + 25 === 611', val === 611, String(val))
    }

    const coeBad = checkCompiles(`form celsius
  link deg, like number

form kelvin
  link deg, like number

task need-kelvin
  take k, like kelvin
  like number
  back k/deg

task bad-no-cast
  like number
  save c
    make celsius
      bind deg, 20
  back need-kelvin(c)
`)
    ok('missing `mask cast` coercion is refused', !coeBad.ok)

    // ---- 2. Convoy-free dependent `sift` (no manual convoy lambda needed!) ----
    const depSift = checkCompiles(`form equal
  mark hold
  head a
  head x, like a
  head y, like a
  case refl
    link c, like a
    head
      read c
    head
      read c

rule subst-no-convoy
  head a
  take p
    like task
      take x, like a
      like type
  take x, like a
  take y, like a
  take eq
    like equal a
      head
        read x
      head
        read y
  take px
    like p
      head
        read x
  like p
    head
      read y
  back sift eq
    case refl
      link c
      back px

rule sym-no-convoy
  head a
  take x, like a
  take y, like a
  take eq
    like equal a
      head
        read x
      head
        read y
  like equal a
    head
      read y
    head
      read x
  back sift eq
    case refl
      link c
      back
        make equal/refl
          bind c, read c
`)
    ok('convoy-free dependent `sift` proves substitution and symmetry without manual convoy lambdas', depSift.ok, depSift.diagnostics.join(' | '))

    // ---- 3. Well-founded `down <measure>` recursion + `well-founded.tree` stdlib ----
    const wfStdlibPath = new URL('../../deck/base/code/proof/well-founded.tree', import.meta.url).pathname
    const wfStdlib = checkCompiles(readFileSync(wfStdlibPath, 'utf8'))
    ok('`deck/base/code/proof/well-founded.tree` (`below`, `accessible`, `zero-is-accessible`, `below-accessible`) compiles and kernel-checks', wfStdlib.ok, wfStdlib.diagnostics.join(' | '))

    const gcdOk = checkCompiles(`task gcd
  take a, like number
  take b, like number
  like number
  have is-minimum(a, 0)
  have is-minimum(b, 0)
  down b
  fork test, is-equal(b, 0)
    hold
      back a
  back gcd(b, modulo(a, b))

task test-gcd
  like number
  back gcd(48, 18)
`)
    ok('`gcd` with `down b` compiles cleanly', gcdOk.ok, gcdOk.diagnostics.join(' | '))
    if (gcdOk.ok && gcdOk.program) {
      const terms = terminatingFunctions(gcdOk.program as never)
      ok('`termination.tree` credits `gcd` via well-founded `down b`', terms.has('gcd'), [...terms].join(','))
      const mod = await runJs(dir, 'gcd', gcdOk.typescript)
      const val = mod.testGcd()
      ok('`gcd(48, 18)` executes to 6 on Node', val === 6, String(val))
    }

    const badDown = checkCompiles(`task bad-loop
  take a, like number
  take b, like number
  like number
  have is-minimum(b, 0)
  down b
  fork test, is-equal(b, 0)
    hold
      back a
  back bad-loop(a, add(b, 1))
`)
    if (badDown.ok && badDown.program) {
      const terms = terminatingFunctions(badDown.program as never)
      ok('non-decreasing `down b` (`b + 1`) is NOT credited as terminating', !terms.has('bad-loop'), [...terms].join(','))
    } else {
      ok('non-decreasing `down b` (`b + 1`) is refused by contracts/termination', true)
    }

    // ---- 4. Guarded codata (`mark flow`) + 1-step `cofix` unfolding + negative controls ----
    const codataOk = checkCompiles(`form stream
  mark flow
  link head, like number
  link tail, like stream

task ones
  like stream
  back
    make stream
      bind head, 1
      bind tail, ones()

rule ones-head-is-one
  show hold
    call is-equal
      read ones()/head
      1
  calm hold

rule ones-second-is-one
  show hold
    call is-equal
      read ones()/tail/head
      1
  calm hold

rule ones-unfold-eta
  show hold
    call is-equal
      call ones
      make stream
        bind head, 1
        bind tail, call ones
  calm hold
`)
    ok('guarded codata `mark flow` (`ones`) passes productivity and reduces observations (`head`, `tail/head`, eta) in `judging.tree` without infinite unfolding', codataOk.ok, codataOk.diagnostics.join(' | '))
    if (codataOk.ok && codataOk.program) {
      const terms = terminatingFunctions(codataOk.program as never)
      ok('guarded productive `ones` is credited by `termination.tree`', terms.has('ones'), [...terms].join(','))
    }

    // Negative control A: unguarded corecursion (`bad-ones` calls `bad-ones()` without constructor guard)
    const unguardedCodata = checkCompiles(`form stream
  mark flow
  link head, like number
  link tail, like stream

task bad-ones
  like stream
  back bad-ones()
`)
    if (unguardedCodata.ok && unguardedCodata.program) {
      const terms = terminatingFunctions(unguardedCodata.program as never)
      ok('unguarded corecursion (`back bad-ones()`) is NOT credited as productive', !terms.has('bad-ones'), [...terms].join(','))
    } else {
      ok('unguarded corecursion (`back bad-ones()`) is refused', true)
    }

    // Negative control B: structural recursion on codata (`spin(s/tail)`) must NOT be credited as terminating!
    const badStreamRec = checkCompiles(`form stream
  mark flow
  link head, like number
  link tail, like stream

task spin-stream
  take s, like stream
  like number
  back spin-stream(s/tail)
`)
    if (badStreamRec.ok && badStreamRec.program) {
      const terms = terminatingFunctions(badStreamRec.program as never)
      ok('structural recursion on codata (`spin-stream(s/tail)`) is NOT credited as terminating (`by-value = false`)', !terms.has('spin-stream'), [...terms].join(','))
    } else {
      ok('structural recursion on codata (`spin-stream(s/tail)`) is refused', true)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }

  console.log(`\n${pass} passed, ${fail} failed`)
  if (fail > 0) process.exit(1)
}

main()
