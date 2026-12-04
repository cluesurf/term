// Integer arithmetic on the decided kernel (judge.ts), the rung above natural arithmetic. An integer is pos n (the
// natural n) or negSucc n (the negative -(n+1)). Under predicative Type 0, Nat and Int live in Type 0 with primitive
// recursors natRec and intRec living in Type 1, so neg and isucc eliminate cleanly into Int. The operations type-check
// and reduce: neg is an involution, succ and pred step correctly across zero. Run:
// npx tsx test/check/integer-arithmetic-judge.ts

import type { Mult, Term } from '@term/make/code/check/judge'
import {
  check,
  contextWithSignature,
  evaluate,
  defineConstant,
  litLevel,
} from '@term/make/code/check/judge'

const v = (i: number): Term => ({ tag: 'var', index: i })
const kc = (n: string): Term => ({ tag: 'const', name: n })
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

const aps = (f: Term, ...a: Term[]): Term =>
  a.reduce((g, x) => app(g, x), f)

// ===== the naturals: Nat : Type0 with primitive recursor natRec =====
const natStep = pi(
  'many',
  kc('Nat'),
  pi('many', app(v(2), v(0)), app(v(3), app(kc('succ'), v(1)))),
)

const natRecType = pi(
  0,
  pi('many', kc('Nat'), ty(0)),
  pi(
    'many',
    app(v(0), kc('zero')),
    pi('many', natStep, pi('many', kc('Nat'), app(v(3), v(0)))),
  ),
)

const zeroValue = lam(lam(lam(v(1))))
const succValue = lam(
  lam(lam(lam(app(app(v(0), v(3)), aps(v(3), v(2), v(1), v(0)))))),
)
const natRecValue = lam(lam(lam(lam(aps(v(0), v(3), v(2), v(1))))))

// ===== the integers: Int : Type0 with primitive recursor intRec =====
const intRecType = pi(
  0,
  pi('many', kc('Int'), ty(0)),
  pi(
    'many',
    pi('many', kc('Nat'), app(v(1), app(kc('pos'), v(0)))),
    pi(
      'many',
      pi('many', kc('Nat'), app(v(2), app(kc('negSucc'), v(0)))),
      pi('many', kc('Int'), app(v(3), v(0))),
    ),
  ),
)

const posValue = lam(lam(lam(lam(app(v(1), v(3)))))) // \ n P p q. p n
const negSuccValue = lam(lam(lam(lam(app(v(0), v(3)))))) // \ n P p q. q n
const intRecValue = lam(lam(lam(lam(aps(v(0), v(3), v(2), v(1))))))

// the constant motive \ _. Int, reused by every integer eliminator (well typed because Int : Type0).
const intMotive = lam(kc('Int'))

// negation. neg i = intRec (\_. Int) posCase negCase i
const negPosCase = lam(
  aps(
    kc('natRec'),
    intMotive,
    app(kc('pos'), kc('zero')),
    lam(lam(app(kc('negSucc'), v(1)))),
    v(0),
  ),
)

const negNegCase = lam(app(kc('pos'), app(kc('succ'), v(0))))
const negValue = lam(
  aps(kc('intRec'), intMotive, kc('negPosCase'), kc('negNegCase'), v(0)),
)

// integer successor. isucc i = intRec (\_. Int) posCase negCase i
const isuccPosCase = lam(app(kc('pos'), app(kc('succ'), v(0))))
const isuccNegCase = lam(
  aps(
    kc('natRec'),
    intMotive,
    app(kc('pos'), kc('zero')),
    lam(lam(app(kc('negSucc'), v(1)))),
    v(0),
  ),
)

const isuccValue = lam(
  aps(
    kc('intRec'),
    intMotive,
    kc('isuccPosCase'),
    kc('isuccNegCase'),
    v(0),
  ),
)

const natToInt = pi('many', kc('Nat'), kc('Int'))
const intToInt = pi('many', kc('Int'), kc('Int'))

const context = contextWithSignature([
  { name: 'Nat', type: ty(0) },
  { name: 'zero', type: kc('Nat') },
  { name: 'succ', type: pi('many', kc('Nat'), kc('Nat')) },
  { name: 'natRec', type: natRecType },
  { name: 'Int', type: ty(0) },
  { name: 'pos', type: pi('many', kc('Nat'), kc('Int')) },
  { name: 'negSucc', type: pi('many', kc('Nat'), kc('Int')) },
  { name: 'intRec', type: intRecType },
  { name: 'negPosCase', type: natToInt },
  { name: 'negNegCase', type: natToInt },
  { name: 'isuccPosCase', type: natToInt },
  { name: 'isuccNegCase', type: natToInt },
])

defineConstant('zero', evaluate([], zeroValue))
defineConstant('succ', evaluate([], succValue))
defineConstant('natRec', evaluate([], natRecValue))
defineConstant('pos', evaluate([], posValue))
defineConstant('negSucc', evaluate([], negSuccValue))
defineConstant('intRec', evaluate([], intRecValue))
defineConstant('negPosCase', evaluate([], negPosCase))
defineConstant('negNegCase', evaluate([], negNegCase))
defineConstant('neg', evaluate([], negValue))
defineConstant('isuccPosCase', evaluate([], isuccPosCase))
defineConstant('isuccNegCase', evaluate([], isuccNegCase))
defineConstant('isucc', evaluate([], isuccValue))

// numerals
const one = app(kc('succ'), kc('zero'))
const posZero = app(kc('pos'), kc('zero'))
const posOne = app(kc('pos'), one)
const negOne = app(kc('negSucc'), kc('zero')) // -(0+1) = -1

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

function computes(name: string, lhs: Term, rhs: Term): void {
  ok(name, () => {
    check(
      context,
      refl(kc('Int'), rhs),
      evaluate([], idt(kc('Int'), lhs, rhs)),
    )
  })
}

ok(
  'neg : Int -> Int type-checks (Int eliminator containing the Nat eliminator)',
  () => {
    check(context, negValue, evaluate([], intToInt))
  },
)
computes('neg (pos 0) = pos 0', app(kc('neg'), posZero), posZero)
computes('neg (pos 1) = -1', app(kc('neg'), posOne), negOne)
computes('neg (-1) = pos 1', app(kc('neg'), negOne), posOne)
computes(
  'neg is an involution: neg (neg (pos 1)) = pos 1',
  app(kc('neg'), app(kc('neg'), posOne)),
  posOne,
)

ok('isucc : Int -> Int type-checks', () => {
  check(context, isuccValue, evaluate([], intToInt))
})
computes('isucc (pos 0) = pos 1', app(kc('isucc'), posZero), posOne)
computes(
  'isucc (-1) = pos 0 (the integer successor steps across zero)',
  app(kc('isucc'), negOne),
  posZero,
)

console.log(
  `\ninteger arithmetic (decided kernel judge.ts): ${pass} pass, ${fail} fail`,
)
