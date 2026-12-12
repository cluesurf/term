import assert from 'node:assert/strict'
import { countCsvFields } from './reference.ts'

assert.equal(countCsvFields(''), 0)
assert.equal(countCsvFields('alpha,beta,gamma'), 3)
assert.equal(countCsvFields('"a,b",c,"d""e,f"'), 3)
assert.equal(countCsvFields(','), 2)
console.log('PASS')
