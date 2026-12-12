import assert from 'node:assert/strict'
import { summarizeMergedIntervals } from './reference.ts'

assert.deepEqual(
  summarizeMergedIntervals([
    { start: 1, finish: 4 },
    { start: 3, finish: 6 },
    { start: 8, finish: 10 },
    { start: 10, finish: 12 },
  ]),
  { mergedCount: 2, coveredPoints: 11 },
)
assert.deepEqual(summarizeMergedIntervals([]), { mergedCount: 0, coveredPoints: 0 })
console.log('PASS')
