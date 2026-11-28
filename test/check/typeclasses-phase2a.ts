// Phase 2A: Law-carrying dependent masks, multi-parent inheritance & diamond sharing, `fall` defaults,
// multiple `need` bounds per `head`, `mark out`/`semi-out`/`hold`/`priority`, parameterized conditional `suit`s,
// definitional structure eta in `judging.tree`, and tabled cycle-checked instance synthesis.
// Run: npx tsx test/check/typeclasses-phase2a.ts

import { compile } from '@term/make/code/compile/compile'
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
  const res = compile({ file: 'p2a.tree', text: source })
  const diagnostics = (res.diagnostics ?? []).map(
    (d: { name?: string; message?: string }) => `${d.name ?? ''}: ${d.message ?? ''}`,
  )
  return { ok: res.ok, diagnostics, typescript: res.typescript ?? '' }
}

async function runJs(dir: string, name: string, tsCode: string): Promise<Record<string, () => unknown>> {
  const js = transformSync(tsCode, { loader: 'ts', format: 'esm' }).code
  const file = join(dir, `${name}.mjs`)
  writeFileSync(file, js)
  return (await import(pathToFileURL(file).href)) as Record<string, () => unknown>
}

async function main(): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'term-p2a-'))
  try {
    // ---- 1. Definitional structure eta in judging.tree (works inside refl / claims, including polymorphic structs) ----
    const etaClaim = checkCompiles(`form equal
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

form pair
  head a
  head b
  link left, like a
  link right, like b

rule poly-pair-eta
  head a
  head b
  take p
    like pair
      like a
      like b
  like equal
    like pair
      like a
      like b
    head
      read p
    head
      make pair
        bind left, read p/left
        bind right, read p/right

task poly-pair-eta
  take p
  send back
    make equal/refl
      bind c, read p
`)
    ok('definitional structure eta in judging.tree proves polymorphic pair eta by refl', etaClaim.ok, etaClaim.diagnostics.join(' | '))

    const etaBad = checkCompiles(`form bit
  case off
  case on

form equal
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

form bpair
  link left, like bit
  link right, like bit

rule bad-eta
  take p, like bpair
  like equal bpair
    head
      read p
    head
      make bpair
        bind left, read p/right
        bind right, read p/left

task bad-eta
  take p
  send back
    make equal/refl
      bind c, read p
`)
    ok('definitional structure eta refuses swapped fields', !etaBad.ok)

    // ---- 2. Law-carrying mask with rule fields, wear law proof verified, missing/false law refused ----
    const lawOk = checkCompiles(`mask involutive
  head a
  task flip
    take self
    like number
  rule flip-idemp
    seat x, like number
    show hold
      call is-equal
        read x
        read x
    calm hold

form tag
  link n, like number
  wear involutive
    task flip
      take self
      like number
      send back
        read self/n
    rule flip-idemp
      seat x, like number
      show hold
        call is-equal
          read x
          read x
      calm hold
`)
    ok('law-carrying mask + wear discharging law rule compiles', lawOk.ok, lawOk.diagnostics.join(' | '))

    const lawMissing = checkCompiles(`mask involutive
  head a
  task flip
    take self
    like number
  rule flip-idemp
    seat x, like number
    show hold
      call is-equal
        read x
        read x
    calm hold

form tag
  link n, like number
  wear involutive
    task flip
      take self
      like number
      send back
        read self/n
`)
    ok('wear missing a required mask law rule is refused', !lawMissing.ok)

    const lawFalse = checkCompiles(`mask involutive
  head a
  task flip
    take self
    like number
  rule flip-idemp
    seat x, like number
    show hold
      call is-equal
        read x
        read x
    calm hold

form tag
  link n, like number
  wear involutive
    task flip
      take self
      like number
      send back
        read self/n
    rule flip-idemp
      seat x, like number
      show hold
        call is-equal
          read x
          call add
            read x
            code 1
      calm hold
`)
    ok('wear with a false law proof is refused', !lawFalse.ok)

    // ---- 3. Multi-parent like inheritance, diamond sharing, superclass entailment & Node execution ----
    const diamond = checkCompiles(`mask has-base
  task base-val
    take self
    like number

mask left-alg
  like has-base
  task left-op
    take self
    like number

mask right-alg
  like has-base
  task right-op
    take self
    like number

mask full-alg
  like left-alg
  like right-alg
  task combo-op
    take self
    like number

form slot-box
  link v, like number
  wear full-alg
    task base-val
      take self
      like number
      send back
        read self/v
    task left-op
      take self
      like number
      send back
        call add
          read self/v
          code 10
    task right-op
      take self
      like number
      send back
        call add
          read self/v
          code 20
    task combo-op
      take self
      like number
      send back
        call add
          read self/v
          code 30

task read-base
  head a, need has-base
  take x, like a
  like number
  send back
    call base-val
      read x

task read-full
  head a, need full-alg
  take x, like a
  like number
  send back
    call add
      call read-base
        read x
      call combo-op
        read x

task run
  like number
  send back
    call read-full
      make slot-box
        bind v
          code 5
`)
    ok('diamond multi-parent mask + superclass entailment compiles', diamond.ok, diamond.diagnostics.join(' | '))
    if (diamond.ok) {
      const m = await runJs(dir, 'diamond', diamond.typescript)
      ok('diamond superclass forwarding executes cleanly on Node (5 + 35 = 40)', m.run() === 40, `got ${m.run()}`)
    }

    const cycleMask = checkCompiles(`mask cyc-a
  like cyc-b
  task fa
    take self
    like number

mask cyc-b
  like cyc-a
  task fb
    take self
    like number
`)
    ok('circular mask parent inheritance is refused', !cycleMask.ok)

    // ---- 4. Multiple need bounds per head (compiles + runs on Node) ----
    const multiBound = checkCompiles(`mask sizer
  task measure
    take self
    like number

mask namer
  task weight
    take self
    like number

form item
  link s, like number
  link w, like number
  wear sizer
    task measure
      take self
      like number
      send back
        read self/s
  wear namer
    task weight
      take self
      like number
      send back
        read self/w

task total-score
  head t
    need sizer
    need namer
  take x, like t
  like number
  send back
    call add
      call measure
        read x
      call weight
        read x

task run
  like number
  send back
    call total-score
      make item
        bind s
          code 12
        bind w
          code 30
`)
    ok('multiple need bounds on one head compiles', multiBound.ok, multiBound.diagnostics.join(' | '))
    if (multiBound.ok) {
      const m = await runJs(dir, 'multi', multiBound.typescript)
      ok('multiple need bounds dispatch both dictionaries on Node (12 + 30 = 42)', m.run() === 42, `got ${m.run()}`)
    }

    const multiBoundMissing = checkCompiles(`mask sizer
  task measure
    take self
    like number

mask namer
  task weight
    take self
    like number

form only-sized
  link s, like number
  wear sizer
    task measure
      take self
      like number
      send back
        read self/s

task total-score
  head t
    need sizer
    need namer
  take x, like t
  like number
  send back
    call add
      call measure
        read x
      call weight
        read x

task run
  like number
  send back
    call total-score
      make only-sized
        bind s
          code 12
`)
    ok('multiple need bounds refuses type missing second mask', !multiBoundMissing.ok)

    // ---- 5. Explicit fall default method inside mask (and inherited via parent mask) ----
    const fallDefault = checkCompiles(`mask metric
  task measure
    take self
    like number
  task double-measure
    take self
    like number
    fall
      send back
        call add
          call measure
            read self
          call measure
            read self

form box
  link n, like number
  wear metric
    task measure
      take self
      like number
      send back
        read self/n

task run
  like number
  send back
    call double-measure
      make box
        bind n
          code 11
`)
    ok('explicit fall default method inside mask compiles', fallDefault.ok, fallDefault.diagnostics.join(' | '))
    if (fallDefault.ok) {
      const m = await runJs(dir, 'fall', fallDefault.typescript)
      ok('explicit fall default method executes on Node (11 + 11 = 22)', m.run() === 22, `got ${m.run()}`)
    }

    // ---- 6. Parameterized conditional suit instances + nested recursive resolution ----
    const condSuit = checkCompiles(`mask sizer
  task measure
    take self
    like number

form box
  link n, like number
  wear sizer
    task measure
      take self
      like number
      send back
        read self/n

form pair
  head a
  head b
  link left, like a
  link right, like b

suit pair
  head a, need sizer
  head b, need sizer
  wear sizer
    task measure
      take self
      like number
      send back
        call add
          call measure
            read self/left
          call measure
            read self/right

task needs-sizer
  head t, need sizer
  take x, like t
  like number
  send back
    code 1

task check-nested
  like number
  save p
    make pair
      bind left
        make box
          bind n
            code 3
      bind right
        make pair
          bind left
            make box
              bind n
                code 4
          bind right
            make box
              bind n
                code 5
  send back
    call needs-sizer
      read p
`)
    ok('parameterized conditional suit resolves nested pair(box, pair(box, box))', condSuit.ok, condSuit.diagnostics.join(' | '))

    const condSuitBad = checkCompiles(`mask sizer
  task measure
    take self
    like number

form box
  link n, like number
  wear sizer
    task measure
      take self
      like number
      send back
        read self/n

form plain
  link k, like number

form pair
  head a
  head b
  link left, like a
  link right, like b

suit pair
  head a, need sizer
  head b, need sizer
  wear sizer
    task measure
      take self
      like number
      send back
        code 0

task needs-sizer
  head t, need sizer
  take x, like t
  like number
  send back
    code 1

task check-bad
  like number
  save p
    make pair
      bind left
        make box
          bind n
            code 3
      bind right
        make plain
          bind k
            code 4
  send back
    call needs-sizer
      read p
`)
    ok('parameterized conditional suit refuses unsatisfied premise pair(box, plain)', !condSuitBad.ok)

    // ---- 7. mark hold (Prop mixin), mark out (outParam), mark semi-out, mark priority ----
    const marksOk = checkCompiles(`mask is-cancel
  mark hold
  head a
  rule cancel-law
    seat x, like number
    show hold
      call is-equal
        read x
        read x
    calm hold

mask has-scalar
  head m
  head r
    mark out
  head s
    mark semi-out
  task dim
    take self
    like number

form vec
  link n, like number

suit vec
  mark priority
    bind priority, 200
  wear has-scalar
    like number
    like number
    task dim
      take self
      like number
      send back
        read self/n

task use-scalar
  head m
    need has-scalar
      like number
      like number
  take x, like m
  like number
  send back
    code 1

task run
  like number
  send back
    call use-scalar
      make vec
        bind n
          code 3
`)
    ok('mark hold, mark out, mark semi-out, and mark priority compile cleanly', marksOk.ok, marksOk.diagnostics.join(' | '))

    // ---- 7b. Direct unit check of tabled instance-search priority ordering & outParam solving ----
    const searchMod = await import('@term/make/code/check/instance-search')
    const { parse } = await import('@term/make/code/parser/tree')
    const { mill } = await import('@term/make/code/compile/mill')
    const prioText = `mask show-it
  head m
  head out-t
    mark out

form box
  link n, like number

suit box
  mark priority
    bind priority, 50
  wear show-it
    like text

suit box
  mark priority
    bind priority, 250
  wear show-it
    like number
`
    const prioParsed = parse({ file: 'prio.tree', text: prioText })
    const prioMilled = mill(prioParsed.tree, 'prio.tree')
    ok('priority + outParam program mills cleanly', prioMilled.ok)
    if (prioMilled.ok) {
      const table = searchMod.buildSearchTable(prioMilled.program)
      const sol = searchMod.resolveInstance(
        table,
        {
          mask: 'show-it',
          args: [
            { kind: 'named', name: 'box', args: [] },
            { kind: 'variable', id: 99 },
          ],
        },
        [],
      )
      ok('higher priority (250 > 50) wins and solves mark out parameter to number',
        sol.form === 'some' &&
          sol.value.form === 'apply-dict' &&
          sol.value.priority === 250 &&
          sol.value.solvedArgs[1]?.kind === 'number',
        JSON.stringify(sol),
      )
    }

    // ---- 8. Cycle detection in tabled instance synthesis ----
    const cycleSearch = checkCompiles(`mask loopy
  task ping
    take self
    like number

form wrap
  head a
  link inner, like a

suit wrap
  head a, need loopy
  wear loopy
    task ping
      take self
      like number
      send back
        code 0

form seed
  link k, like number

task call-loopy
  head t, need loopy
  take x, like t
  like number
  send back
    code 1

task run
  like number
  send back
    call call-loopy
      make wrap
        bind inner
          make seed
            bind k
              code 1
`)
    ok('tabled instance synthesis terminates cleanly on ungrounded recursive suit', !cycleSearch.ok)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }

  console.log(`\ntypeclasses-phase2a: ${pass} pass, ${fail} fail`)
  if (fail > 0) process.exit(1)
}

main()
