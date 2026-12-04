// The natural numbers with a primitive recursor on the DECIDED kernel (judge.ts), WITH arithmetic that computes.
// Under predicative Type 0, Nat lives in Type 0 with primitive recursor natRec : (0 P : Nat -> Type 0) -> P zero ->
// ((k : Nat) -> P k -> P (succ k)) -> (n : Nat) -> P n living in Type 1, matching how Term's elaborator registers
// inductive types. Addition and multiplication type-check and reduce definitionally. Run: npx tsx test/check/naturals-judge.ts

import type { Mult, Term } from '@term/make/code/check/judge'
import {
  contextWithSignature,
  check,
  evaluate,
  defineConstant,
  litLevel,
} from '@term/make/code/check/judge'

const v = (index: number): Term => ({ tag: 'var', index })
const kc = (name: string): Term => ({ tag: 'const', name })
const ty = (n: number): Term => ({ tag: 'type', level: litLevel(n) })
const pi = (m: Mult, domain: Term, codomain: Term): Term => ({
  tag: 'pi',
  mult: m,
  domain,
  codomain,
})

const lam = (body: Term): Term => ({ tag: 'lam', body })
const app = (fun: Term, arg: Term): Term => ({ tag: 'app', fun, arg })
const idt = (type: Term, left: Term, right: Term): Term => ({
  tag: 'id',
  type,
  left,
  right,
})

const refl = (type: Term, value: Term): Term => ({
  tag: 'refl',
  type,
  value,
})

const aps = (fun: Term, ...args: Term[]): Term =>
  args.reduce((f, a) => app(f, a), fun)

// natRec : (0 P : Nat -> Type0) -> P zero -> ((k:Nat) -> P k -> P (succ k)) -> (n : Nat) -> P n
const stepType = pi(
  'many',
  kc('Nat'), // k : Nat
  pi(
    'many',
    app(v(2), v(0)), // P k    (in [P,zc,k]: P=v2, k=v0)
    app(v(3), app(kc('succ'), v(1))), // P (succ k)   (in [P,zc,k,_]: P=v3, k=v1)
  ),
)

const natRecType = pi(
  0,
  pi('many', kc('Nat'), ty(0)), // P : Nat -> Type0
  pi(
    'many',
    app(v(0), kc('zero')), // P zero   (P=v0)
    pi(
      'many',
      stepType, // the step case
      pi('many', kc('Nat'), app(v(3), v(0))), // (n : Nat) -> P n   (in [P,zc,sc,n]: P=v3, n=v0)
    ),
  ),
)

// computing rules: zero = \P z s. z, succ = \n P z s. s n (n P z s), natRec = \P z s n. n P z s
const zeroTerm = lam(lam(lam(v(1))))
const succTerm = lam(
  lam(lam(lam(aps(v(0), v(3), aps(v(3), v(2), v(1), v(0)))))),
)
const natRecTerm = lam(lam(lam(lam(aps(v(0), v(3), v(2), v(1))))))

// plus = \ a. \ b. natRec (\_. Nat) b (\_. \ r. succ r) a
const plusTerm = lam(
  lam(
    aps(
      kc('natRec'),
      lam(kc('Nat')),
      v(0),
      lam(lam(app(kc('succ'), v(0)))),
      v(1),
    ),
  ),
)

// times = \ a. \ b. natRec (\_. Nat) zero (\_. \ r. plus b r) a
const timesTerm = lam(
  lam(
    aps(
      kc('natRec'),
      lam(kc('Nat')),
      kc('zero'),
      lam(lam(aps(kc('plus'), v(2), v(0)))),
      v(1),
    ),
  ),
)

const natToNat = pi('many', kc('Nat'), kc('Nat'))
const natToNatToNat = pi('many', kc('Nat'), natToNat)

const signature = [
  { name: 'Nat', type: ty(0) },
  { name: 'zero', type: kc('Nat') },
  { name: 'succ', type: natToNat },
  { name: 'natRec', type: natRecType },
  { name: 'plus', type: natToNatToNat },
  { name: 'times', type: natToNatToNat },
]

const context = contextWithSignature(signature)

defineConstant('zero', evaluate([], zeroTerm))
defineConstant('succ', evaluate([], succTerm))
defineConstant('natRec', evaluate([], natRecTerm))
defineConstant('plus', evaluate([], plusTerm))
defineConstant('times', evaluate([], timesTerm))

// numerals, for the computation checks
const one = app(kc('succ'), kc('zero'))
const two = app(kc('succ'), one)
const three = app(kc('succ'), two)
const four = app(kc('succ'), three)

let pass = 0
let fail = 0

function ok(name: string, run: () => void): void {
  try {
    run()
    pass++
    console.log(`ok    ${name}`)
  } catch (error) {
    fail++
    console.log(
      `FAIL  ${name}\n  ${error instanceof Error ? error.message : String(error)}`,
    )
  }
}

// a definitional-equality check: the named term reduces to the expected value, witnessed by refl.
function computes(
  name: string,
  type: Term,
  lhs: Term,
  rhs: Term,
): void {
  ok(name, () => {
    check(context, refl(type, rhs), evaluate([], idt(type, lhs, rhs)))
  })
}

ok('natRec type lives in Type 1 (predicative Type 0)', () => {
  check(context, natRecType, evaluate([], ty(1)))
})
ok('zero : Nat', () => {
  check(context, kc('zero'), evaluate([], kc('Nat')))
})
ok('succ : Nat -> Nat', () => {
  check(context, kc('succ'), evaluate([], natToNat))
})
ok('one = succ zero : Nat', () => {
  check(context, one, evaluate([], kc('Nat')))
})

// addition: it type-checks via primitive natRec in predicative Type 0 and reduces.
ok(
  'plus : Nat -> Nat -> Nat type-checks (primitive recursor, returns Nat)',
  () => {
    check(context, plusTerm, evaluate([], natToNatToNat))
  },
)
computes(
  'plus zero one = one',
  kc('Nat'),
  aps(kc('plus'), kc('zero'), one),
  one,
)
computes(
  'plus one one = two',
  kc('Nat'),
  aps(kc('plus'), one, one),
  two,
)
computes(
  'plus two one = three',
  kc('Nat'),
  aps(kc('plus'), two, one),
  three,
)

// multiplication, defined in terms of plus: also type-checks and reduces.
ok('times : Nat -> Nat -> Nat type-checks', () => {
  check(context, timesTerm, evaluate([], natToNatToNat))
})
computes(
  'times two two = four',
  kc('Nat'),
  aps(kc('times'), two, two),
  four,
)

console.log(
  `\nnaturals with arithmetic (decided kernel judge.ts): ${pass} pass, ${fail} fail`,
)
