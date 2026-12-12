import assert from 'node:assert/strict'
import { caesarShift } from './reference.ts'

assert.equal(caesarShift('abc', 3), 'def')
assert.equal(caesarShift('xyz', 3), 'abc')
assert.equal(caesarShift('def', -3), 'abc')
assert.equal(caesarShift('Hello, world 42!', 13), 'Hryyb, jbeyq 42!')
console.log('PASS')
