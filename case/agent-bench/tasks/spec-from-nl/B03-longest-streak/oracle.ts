import assert from 'node:assert/strict'
import { longestRisingStreak } from './reference.ts'

assert.equal(longestRisingStreak([]), 0)
assert.equal(longestRisingStreak([9]), 1)
assert.equal(longestRisingStreak([1, 3, 5, 4, 7]), 3)
assert.equal(longestRisingStreak([2, 2, 2, 2]), 1)
assert.equal(longestRisingStreak([5, 1, 2, 3, 4, 2]), 4)
console.log('PASS')
