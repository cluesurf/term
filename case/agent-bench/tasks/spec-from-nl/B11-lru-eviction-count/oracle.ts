import assert from 'node:assert/strict'
import { countCacheMisses } from './reference.ts'

assert.equal(countCacheMisses(2, [1, 2, 1, 3, 2, 4]), 5)
assert.equal(countCacheMisses(3, [1, 2, 3, 1, 2, 3]), 3)
assert.equal(countCacheMisses(0, [1, 1, 1]), 3)
assert.equal(countCacheMisses(2, [1, 2, 1, 3, 1, 2]), 4)
console.log('PASS')
