import assert from 'node:assert/strict'
import { prefixSums } from './reference.ts'

assert.deepEqual(prefixSums([]), [])
assert.deepEqual(prefixSums([3, -1, 4, 2]), [3, 2, 6, 8])
console.log('PASS')
