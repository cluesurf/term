import assert from 'node:assert/strict'
import { compareVersion } from './reference.ts'

const base = { major: 3, minor: 5, patch: 0 }
const patchUp = { major: 3, minor: 5, patch: 2 }
const minorUp = { major: 3, minor: 6, patch: 0 }
const majorUp = { major: 4, minor: 0, patch: 0 }

assert.equal(compareVersion(base, base), 0)
assert.equal(compareVersion(base, patchUp), -1)
assert.equal(compareVersion(minorUp, patchUp), 1)
assert.equal(compareVersion(majorUp, minorUp), 1)
console.log('PASS')
