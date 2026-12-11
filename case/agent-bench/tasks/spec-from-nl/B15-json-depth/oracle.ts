import assert from 'node:assert/strict'
import { maximumNestingDepth } from './reference.ts'

assert.equal(maximumNestingDepth('42'), 0)
assert.equal(maximumNestingDepth('{}'), 1)
assert.equal(maximumNestingDepth('{"a":[1,{"b":"[[{{"}]}'), 3)
assert.equal(maximumNestingDepth('{"x":"escaped \\"[[["}'), 1)
console.log('PASS')
