import assert from 'node:assert/strict'
import { evaluatePostfix } from './reference.ts'

assert.deepEqual(evaluatePostfix(['2', '3', '+', '4', '*']), { kind: 'ok', value: 20 })
assert.deepEqual(
  evaluatePostfix(['10', '6', '9', '3', '+', '-11', '*', '/', '*', '17', '+', '5', '+']),
  { kind: 'ok', value: 22 },
)
assert.equal(evaluatePostfix(['4', '0', '/']).kind, 'failed')
assert.equal(evaluatePostfix(['1', '+']).kind, 'failed')
assert.equal(evaluatePostfix(['1', '2']).kind, 'failed')
console.log('PASS')
