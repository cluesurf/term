import assert from 'node:assert/strict'
import { partitionParity } from './reference.ts'

assert.deepEqual(partitionParity([5, 2, -3, 0, 8, 1]), {
  evens: [2, 0, 8],
  odds: [5, -3, 1],
})
assert.deepEqual(partitionParity([]), { evens: [], odds: [] })
console.log('PASS')
