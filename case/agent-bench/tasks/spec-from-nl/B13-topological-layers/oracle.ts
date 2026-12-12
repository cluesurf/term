import assert from 'node:assert/strict'
import { isAcyclicGraph } from './reference.ts'

assert.equal(
  isAcyclicGraph(4, [
    { source: 0, target: 1 },
    { source: 0, target: 2 },
    { source: 1, target: 3 },
    { source: 2, target: 3 },
  ]),
  true,
)
assert.equal(
  isAcyclicGraph(3, [
    { source: 0, target: 1 },
    { source: 1, target: 2 },
    { source: 2, target: 0 },
  ]),
  false,
)
assert.equal(isAcyclicGraph(1, [{ source: 0, target: 0 }]), false)
assert.equal(isAcyclicGraph(0, []), true)
console.log('PASS')
