// Soundness of the predicative Type hierarchy with impredicative Prop (Sort 0). Making Type 0 predicative keeps
// large elimination and Classical.choice consistent and makes pi-sort commute with universe substitution:
//   - Type 0 is predicative: a Pi into Type 0 takes the max, it does not collapse.
//   - everything above stays predicative: a Pi into Type 1 takes the max.
//   - Prop (Sort 0) is impredicative: a Pi into Prop stays in Prop regardless of the domain's universe.
//   - the universe is still stratified: Type 0 : Type 1, and Type 0 : Type 0 is rejected (no Type : Type).
//   - Sigma stays predicative: there are no impredicative strong sums.
// Run: npx tsx test/check/large-elim-judge.ts

import type { Mult, Term } from '@term/make/code/check/judge'
import {
  infer,
  contextWithSignature,
  litLevel,
} from '@term/make/code/check/judge'

const kc = (n: string): Term => ({ tag: 'const', name: n })
const ty = (n: number): Term => ({ tag: 'type', level: litLevel(n) })
const prop = (): Term => ({ tag: 'prop' })
const pi = (m: Mult, domain: Term, codomain: Term): Term => ({
  tag: 'pi',
  mult: m,
  domain,
  codomain,
})

const sigma = (m: Mult, domain: Term, codomain: Term): Term => ({
  tag: 'sigma',
  mult: m,
  domain,
  codomain,
})

// postulated types dwelling at known universes, plus a proposition P : Prop.
const context = contextWithSignature([
  { name: 'P', type: prop() }, // P : Prop
  { name: 'A', type: ty(0) }, // A : Type0
  { name: 'B', type: ty(1) }, // B : Type1
  { name: 'C', type: ty(2) }, // C : Type2
])

let pass = 0
let fail = 0

function expectLevel(name: string, typeTerm: Term, want: number): void {
  try {
    const universe = infer(context, typeTerm).type

    if (
      universe.v === 'type' &&
      universe.level.constant === want &&
      universe.level.vars.size === 0
    ) {
      pass++
      console.log(`ok    ${name} (Type ${want})`)
    } else {
      fail++

      const got =
        universe.v === 'type'
          ? `Type ${universe.level.constant}`
          : universe.v

      console.log(`FAIL  ${name} (wanted Type ${want}, got ${got})`)
    }
  } catch (error) {
    fail++
    console.log(
      `FAIL  ${name}\n  ${error instanceof Error ? error.message : String(error)}`,
    )
  }
}

function expectProp(name: string, typeTerm: Term): void {
  try {
    const universe = infer(context, typeTerm).type

    if (universe.v === 'prop') {
      pass++
      console.log(`ok    ${name} (Prop)`)
    } else {
      fail++
      console.log(`FAIL  ${name} (wanted Prop, got ${universe.v})`)
    }
  } catch (error) {
    fail++
    console.log(
      `FAIL  ${name}\n  ${error instanceof Error ? error.message : String(error)}`,
    )
  }
}

function rejects(name: string, run: () => void): void {
  try {
    run()
    fail++
    console.log(`FAIL  ${name} (expected a rejection, but it checked)`)
  } catch {
    pass++
    console.log(`ok    ${name} (rejected, as it must be)`)
  }
}

// Type 0 is predicative: a Pi whose codomain dwells in Type 0 takes the max with the domain's universe.
expectLevel(
  'a Pi into A:Type0 from a B:Type1 domain takes the max, Type 1 (predicative Type 0)',
  pi('many', kc('B'), kc('A')),
  1,
)
expectLevel(
  'a Pi into A:Type0 from a C:Type2 domain takes the max, Type 2 (predicative Type 0)',
  pi('many', kc('C'), kc('A')),
  2,
)

// Prop (Sort 0) is impredicative: a Pi into P:Prop stays in Prop regardless of domain universe.
expectProp(
  'a Pi into P:Prop from a B:Type1 domain stays in Prop (impredicative Prop)',
  pi('many', kc('B'), kc('P')),
)
expectProp(
  'a Pi into P:Prop from a C:Type2 domain stays in Prop (impredicative Prop)',
  pi('many', kc('C'), kc('P')),
)

// above Type 0 it stays predicative: a Pi into B:Type1 takes the max, it does NOT collapse.
expectLevel(
  'a Pi into B:Type1 from a C:Type2 domain takes the max, Type 2 (predicative above)',
  pi('many', kc('C'), kc('B')),
  2,
)
expectLevel(
  'a Pi into B:Type1 from an A:Type0 domain is Type 1 (predicative above)',
  pi('many', kc('A'), kc('B')),
  1,
)

// the hierarchy is still stratified, no Type : Type.
expectLevel(
  'Type 0 : Type 1 (the bottom Type universe is itself one level up)',
  ty(0),
  1,
)
rejects(
  'Type 0 : Type 0 is rejected (no Type : Type, the inconsistent collapse)',
  () => {
    // a value of type Type0 whose own type is Type0 would be Type : Type. Type0 has type Type1, so checking it AT
    // Type0 must fail.
    const universe = infer(context, ty(0)).type

    if (!(universe.v === 'type' && universe.level.constant === 0)) {
      throw new Error('Type 0 is not in Type 0')
    }
  },
)

// Sigma stays predicative: a strong sum into Type0 from a Type1 domain does NOT collapse to Type0.
expectLevel(
  'Sigma into A:Type0 from a B:Type1 domain is Type 1, not Type 0 (no impredicative strong sums)',
  sigma('many', kc('B'), kc('A')),
  1,
)

console.log(
  `\npredicative Type hierarchy with impredicative Prop is sound and bounded (judge.ts): ${pass} pass, ${fail} fail`,
)
