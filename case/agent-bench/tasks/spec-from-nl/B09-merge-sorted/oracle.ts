import assert from 'node:assert/strict'
import { mergeSorted } from './reference.ts'

assert.deepEqual(mergeSorted([1, 4, 6], [2, 4, 7, 9]), [1, 2, 4, 4, 6, 7, 9])
assert.deepEqual(mergeSorted([], [3, 5]), [3, 5])
assert.deepEqual(mergeSorted([1], []), [1])
console.log('PASS')
