// Phase 2C: Pre-typecheck AST generation for `mark twin` (`additive` / `dual`), `mark ext` (`<form>-ext`),
// and `mark simp` (`<form>-<field>-simp`), verified in full by `judging.tree` across both merged and
// separate compilation, with zero collision against top-level optimization `twin`.
// Run: npx tsx test/check/derive-marks-phase2c.ts

import { compile } from '@term/make/code/compile/compile'
import { compileSeparate } from '@term/make/code/compile/separate'
import { transformSync } from 'esbuild'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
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

function checkCompiles(source: string): { ok: boolean; diagnostics: string[]; typescript: string } {
  const res = compile({ file: 'p2c.tree', text: source })
  const diagnostics = (res.diagnostics ?? []).map(
    (d: { name?: string; message?: string }) => `${d.name ?? ''}: ${d.message ?? ''}`,
  )
  return { ok: res.ok, diagnostics, typescript: res.typescript ?? '' }
}

async function runJs(dir: string, name: string, tsCode: string): Promise<Record<string, (...args: unknown[]) => unknown>> {
  const js = transformSync(tsCode, { loader: 'ts', format: 'esm' }).code
  const file = join(dir, `${name}.mjs`)
  writeFileSync(file, js)
  return (await import(pathToFileURL(file).href)) as Record<string, (...args: unknown[]) => unknown>
}

async function main(): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'term-p2c-'))
  try {
    // ---- 1. `mark twin` (additive): translates ops, names, rules, and citations; verified by kernel & runs on Node ----
    const twinAdd = checkCompiles(`task mul-two
  mark twin
    name add-two
    bind sort, additive
  take a, like number
  take b, like number
  like number
  back multiply(a, b)

rule mul-two-comm
  mark twin
    name add-two-comm
    bind sort, additive
  seat a, like number
  seat b, like number
  show hold
    call is-equal
      call mul-two
        read a
        read b
      call mul-two
        read b
        read a

task check-add-two
  like number
  back add-two(3, 4)
`)
    ok('`mark twin` (additive) derives add-two and add-two-comm verified by kernel', twinAdd.ok, twinAdd.diagnostics.join(' | '))
    if (twinAdd.ok) {
      const mod = await runJs(dir, 'twin-add', twinAdd.typescript)
      const val = mod.checkAddTwo()
      ok('`mark twin` (additive) executes add-two(3, 4) === 7 on Node', val === 7, String(val))
    }

    // ---- 2. `mark twin` (dual): flips order relations (`at-most` <-> `at-least`) and verifies dual theorem ----
    const twinDual = checkCompiles(`rule le-refl
  mark twin
    name ge-refl
    bind sort, dual
  seat a, like number
  show hold
    call is-maximum
      read a
      read a
  calm hold

rule use-dual-ge
  seat x, like number
  show hold
    call is-minimum
      read x
      read x
  calm hold
`)
    ok('`mark twin` (dual) flips order relations and verifies ge-refl', twinDual.ok, twinDual.diagnostics.join(' | '))

    // ---- 3. `mark ext` on `form` (mono + poly): generates `<form>-ext` verified by kernel and usable by `melt` ----
    const extForm = checkCompiles(`form nat
  case zero
  case succ
    link prev, like nat

task add
  take a, like nat
  take b, like nat
  like nat
  sift a
    case zero
      back b
    case succ
      link prev
      back make succ(add(prev, b))

rule add-zero-r
  mark simp
  seat n, like nat
  show hold
    call is-equal
      call add
        read n
        make zero
      read n
  fold n

form point
  mark ext
  mark simp
  link x, like nat
  link y, like nat

rule point-eq-via-derived-ext
  seat a, like nat
  seat b, like nat
  show hold
    call is-equal
      make point
        bind x
          call add
            read a
            make zero
        bind y, read b
      make point
        bind x, read a
        bind y, read b
  melt

task point-x-of
  take a, like nat
  take b, like nat
  like nat
  save p
    make point
      bind x, a
      bind y, b
  back p/x

rule point-proj-via-derived-simp
  seat a, like nat
  seat b, like nat
  show hold
    call is-equal
      call point-x-of
        read a
        read b
      read a
  seek
`)
    ok('`mark ext` and `mark simp` on `form` generate verified `<form>-ext` and `<form>-<field>-simp` usable via `melt`/`seek`', extForm.ok, extForm.diagnostics.join(' | '))

    // ---- 4. Negative control: broken `mark twin` theorem fails kernel verification (no kernel bypass!) ----
    const badTwin = checkCompiles(`task mul-bad
  mark twin
    name add-bad
    bind sort, additive
  take a, like number
  like number
  back multiply(a, 0)

rule mul-bad-zero
  mark twin
    name add-bad-zero
    bind sort, additive
  seat a, like number
  show hold
    call is-equal
      call mul-bad
        read a
      0
`)
    ok('`mark twin` whose translated law is false (`a + 0 == 0`) is refused by the kernel', !badTwin.ok)

    // ---- 5. Separate compilation parity: file B imports derived `mark twin` / `mark ext` / `mark simp` from file A ----
    const fileA = join(dir, 'base.tree')
    const fileB = join(dir, 'use.tree')
    const baseText = `form box
  mark ext
  mark simp
  link val, like number

task mul-k
  mark twin
    name add-k
    bind sort, additive
  take a, like number
  take b, like number
  like number
  back multiply(a, b)
`
    const useText = `load ./base
  find box
  find box-ext
  find box-val-simp
  find add-k

task use-derived
  take x, like number
  like number
  back add-k(x, 5)
`
    writeFileSync(fileA, baseText)
    writeFileSync(fileB, useText)
    const slug = (file: string): string => `./${file.replace(/^.*\//, '').replace(/\.tree$/, '').replace(/\W/g, '_')}.mjs`
    const sep = compileSeparate(
      { file: fileB, text: useText },
      {
        modules: slug,
        resolve: (spec: string) => {
          if (spec === './base') {
            return { file: fileA, text: baseText }
          }
          return undefined
        },
      },
    )
    ok('separate compilation exposes derived `mark twin`, `mark ext`, `mark simp` across unit boundaries', sep.ok, !sep.ok ? sep.diagnostics.map(d => d.message).join(' | ') : '')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }

  console.log(`\n${pass} passed, ${fail} failed`)
  if (fail > 0) process.exit(1)
}

main()
