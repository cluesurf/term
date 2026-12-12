import assert from 'node:assert/strict'
import { romanToNumber } from './reference.ts'

assert.equal(romanToNumber(''), 0)
assert.equal(romanToNumber('III'), 3)
assert.equal(romanToNumber('IV'), 4)
assert.equal(romanToNumber('LVIII'), 58)
assert.equal(romanToNumber('MCMXCIV'), 1994)
assert.equal(romanToNumber('MMXXVI'), 2026)
console.log('PASS')
