import assert from 'node:assert/strict'
import { areAnagrams } from './reference.ts'

assert.equal(areAnagrams('listen', 'silent'), true)
assert.equal(areAnagrams('aab', 'abb'), false)
assert.equal(areAnagrams('abc', 'ab'), false)
assert.equal(areAnagrams('', ''), true)
console.log('PASS')
