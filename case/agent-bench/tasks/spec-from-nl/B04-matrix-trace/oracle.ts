import assert from 'node:assert/strict'
import { matrixTrace } from './reference.ts'

assert.equal(
  matrixTrace([
    [1, 2, 3],
    [4, 5, 6],
    [7, 8, 9],
  ]),
  15,
)
assert.equal(matrixTrace([]), 0)
assert.equal(matrixTrace([[42]]), 42)
console.log('PASS')
