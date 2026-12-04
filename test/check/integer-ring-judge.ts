// The integer ring completed on the decided kernel (judge.ts): multiplication (all four sign cases) and the
// decidable order, both computing. Multiplication is a fold of natural multiplication with sign bookkeeping; the
// order leb (a <= b) is a decision returning Bool. Under predicative Type 0, Nat, Int, and Bool live in Type 0 with
// primitive recursors natRec and intRec living in Type 1, so function-returning motives (Nat -> Bool, Int -> Bool,
// Int -> Int) live in Type 0 predicatively. Run:
// npx tsx test/check/integer-ring-judge.ts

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

// ===== naturals: zero, succ, natRec, plus, times =====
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

const plusValue = lam(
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

// times a b = natRec (\_. Nat) zero (\ _ r. plus b r) a
const timesValue = lam(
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

// ===== integers: pos, negSucc, intRec =====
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

const posValue = lam(lam(lam(lam(app(v(1), v(3))))))
const negSuccValue = lam(lam(lam(lam(app(v(0), v(3))))))
const intRecValue = lam(lam(lam(lam(aps(v(0), v(3), v(2), v(1))))))

const intMotive = lam(kc('Int'))
const boolMotive = lam(kc('Bool'))
const natToInt = pi('many', kc('Nat'), kc('Int'))
const intToInt = pi('many', kc('Int'), kc('Int'))
const natToBool = pi('many', kc('Nat'), kc('Bool'))
const intToBool = pi('many', kc('Int'), kc('Bool'))
const natToNatToNat = pi(
  'many',
  kc('Nat'),
  pi('many', kc('Nat'), kc('Nat')),
)

// ===== negation (for the mixed-sign multiplication cases) =====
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

// ===== multiplication =====
const mulPos = lam(
  lam(
    aps(
      kc('intRec'),
      intMotive,
      lam(app(kc('pos'), aps(kc('times'), v(2), v(0)))),
      lam(
        app(
          kc('neg'),
          app(kc('pos'), aps(kc('times'), v(2), app(kc('succ'), v(0)))),
        ),
      ),
      v(0),
    ),
  ),
)

const mulNeg = lam(
  lam(
    aps(
      kc('intRec'),
      intMotive,
      lam(
        app(
          kc('neg'),
          app(kc('pos'), aps(kc('times'), app(kc('succ'), v(2)), v(0))),
        ),
      ),
      lam(
        app(
          kc('pos'),
          aps(
            kc('times'),
            app(kc('succ'), v(2)),
            app(kc('succ'), v(0)),
          ),
        ),
      ),
      v(0),
    ),
  ),
)

const multValue = lam(
  aps(kc('intRec'), lam(intToInt), kc('mulPos'), kc('mulNeg'), v(0)),
)

// ===== the order: lebNat (m <= n) then lebInt (a <= b), both returning Bool =====
const lebNatBase = lam(kc('true'))
const lebNatStep = lam(
  lam(
    lam(
      aps(
        kc('natRec'),
        boolMotive,
        kc('false'),
        lam(lam(app(v(3), v(1)))),
        v(0),
      ),
    ),
  ),
)

const lebNatValue = lam(
  aps(
    kc('natRec'),
    lam(natToBool),
    kc('lebNatBase'),
    kc('lebNatStep'),
    v(0),
  ),
)

const lebIntPos = lam(
  lam(
    aps(
      kc('intRec'),
      boolMotive,
      lam(aps(kc('lebNat'), v(2), v(0))),
      lam(kc('false')),
      v(0),
    ),
  ),
)

const lebIntNeg = lam(
  lam(
    aps(
      kc('intRec'),
      boolMotive,
      lam(kc('true')),
      lam(aps(kc('lebNat'), v(0), v(2))),
      v(0),
    ),
  ),
)

const lebIntValue = lam(
  aps(
    kc('intRec'),
    lam(intToBool),
    kc('lebIntPos'),
    kc('lebIntNeg'),
    v(0),
  ),
)

const context = contextWithSignature([
  { name: 'Nat', type: ty(0) },
  { name: 'zero', type: kc('Nat') },
  { name: 'succ', type: pi('many', kc('Nat'), kc('Nat')) },
  { name: 'natRec', type: natRecType },
  { name: 'plus', type: natToNatToNat },
  { name: 'times', type: natToNatToNat },
  { name: 'Int', type: ty(0) },
  { name: 'pos', type: pi('many', kc('Nat'), kc('Int')) },
  { name: 'negSucc', type: pi('many', kc('Nat'), kc('Int')) },
  { name: 'intRec', type: intRecType },
  { name: 'Bool', type: ty(0) },
  { name: 'true', type: kc('Bool') },
  { name: 'false', type: kc('Bool') },
  { name: 'negPosCase', type: natToInt },
  { name: 'negNegCase', type: natToInt },
  { name: 'neg', type: intToInt },
  { name: 'mulPos', type: pi('many', kc('Nat'), intToInt) },
  { name: 'mulNeg', type: pi('many', kc('Nat'), intToInt) },
  { name: 'lebNatBase', type: natToBool },
  {
    name: 'lebNatStep',
    type: pi('many', kc('Nat'), pi('many', natToBool, natToBool)),
  },
  { name: 'lebNat', type: pi('many', kc('Nat'), natToBool) },
  { name: 'lebIntPos', type: pi('many', kc('Nat'), intToBool) },
  { name: 'lebIntNeg', type: pi('many', kc('Nat'), intToBool) },
])

const def = (n: string, t: Term): void =>
  defineConstant(n, evaluate([], t))

def('zero', zeroValue)
def('succ', succValue)
def('natRec', natRecValue)
def('plus', plusValue)
def('times', timesValue)
def('pos', posValue)
def('negSucc', negSuccValue)
def('intRec', intRecValue)
def('negPosCase', negPosCase)
def('negNegCase', negNegCase)
def('neg', negValue)
def('mulPos', mulPos)
def('mulNeg', mulNeg)
def('mult', multValue)
def('lebNatBase', lebNatBase)
def('lebNatStep', lebNatStep)
def('lebNat', lebNatValue)
def('lebIntPos', lebIntPos)
def('lebIntNeg', lebIntNeg)
def('lebInt', lebIntValue)

const nat = (k: number): Term =>
  k === 0 ? kc('zero') : app(kc('succ'), nat(k - 1))

const posN = (k: number): Term => app(kc('pos'), nat(k))
const negN = (k: number): Term => app(kc('negSucc'), nat(k - 1)) // -(k)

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

function computesInt(name: string, lhs: Term, rhs: Term): void {
  ok(name, () => {
    check(
      context,
      refl(kc('Int'), rhs),
      evaluate([], idt(kc('Int'), lhs, rhs)),
    )
  })
}

function order(name: string, lhs: Term, rhs: Term): void {
  ok(name, () => {
    check(
      context,
      refl(kc('Bool'), rhs),
      evaluate([], idt(kc('Bool'), lhs, rhs)),
    )
  })
}

// multiplication, all four sign cases plus the absorbing zero and unit.
ok('mult : Int -> Int -> Int type-checks', () => {
  check(context, multValue, evaluate([], pi('many', kc('Int'), intToInt)))
})
computesInt(
  'mult (pos 2) (pos 3) = pos 6',
  aps(kc('mult'), posN(2), posN(3)),
  posN(6),
)
computesInt(
  'mult (-2) (pos 3) = -6',
  aps(kc('mult'), negN(2), posN(3)),
  negN(6),
)
computesInt(
  'mult (pos 2) (-3) = -6',
  aps(kc('mult'), posN(2), negN(3)),
  negN(6),
)
computesInt(
  'mult (-2) (-3) = pos 6',
  aps(kc('mult'), negN(2), negN(3)),
  posN(6),
)
computesInt(
  'mult (pos 0) (pos 5) = pos 0',
  aps(kc('mult'), posN(0), posN(5)),
  posN(0),
)
computesInt(
  'mult (pos 1) (pos 5) = pos 5',
  aps(kc('mult'), posN(1), posN(5)),
  posN(5),
)

// the decidable order, the arrow's one-way order as a computation over the integers.
ok('lebInt : Int -> Int -> Bool type-checks', () => {
  check(
    context,
    lebIntValue,
    evaluate([], pi('many', kc('Int'), intToBool)),
  )
})
order('2 <= 5 is true', aps(kc('lebInt'), posN(2), posN(5)), kc('true'))
order(
  '5 <= 2 is false (one-way)',
  aps(kc('lebInt'), posN(5), posN(2)),
  kc('false'),
)
order(
  '-3 <= -1 is true',
  aps(kc('lebInt'), negN(3), negN(1)),
  kc('true'),
)
order(
  '-1 <= -3 is false',
  aps(kc('lebInt'), negN(1), negN(3)),
  kc('false'),
)
order(
  '-1 <= pos 2 is true (negatives below non-negatives)',
  aps(kc('lebInt'), negN(1), posN(2)),
  kc('true'),
)
order(
  'pos 2 <= -1 is false',
  aps(kc('lebInt'), posN(2), negN(1)),
  kc('false'),
)
order(
  'pos 0 <= pos 0 is true (reflexive at a point)',
  aps(kc('lebInt'), posN(0), posN(0)),
  kc('true'),
)

console.log(
  `\ninteger ring with order (decided kernel judge.ts): ${pass} pass, ${fail} fail`,
)
