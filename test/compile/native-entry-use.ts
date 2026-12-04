// term:native-entry's second pass comments out the `use` lines no crate holds, and keeps every other (item 2144). A
// bind's trait load (`to-nfc` on rust loads `use unicode_normalization::UnicodeNormalization;`) is rooted at a crate
// the manifest holds: commented out with the docks, idna's two `.nfc()` calls read as emitter defects (E0599) though
// the emit was right. Run: node "$TSX" test/compile/native-entry-use.ts

import { commentUnlinkable, crateRoots, unlinkableUse } from '../../task/term/native-use'

const failures: string[] = []
const expect = (what: string, got: unknown, want: unknown): void => {
  if (JSON.stringify(got) !== JSON.stringify(want)) failures.push(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`)
}

// the manifest lines cratesNamed hands back, as deck/base/code/native/rust/Cargo.toml writes them
const roots = crateRoots([
  'regex = "1"',
  'md5 = { package = "md-5", version = "0.10" }',
  'unicode-normalization = "0.1"',
  'serde_json = { version = "1", features = ["preserve_order", "float_roundtrip"] }',
])
expect('roots', [...roots].sort(), ['md5', 'regex', 'serde_json', 'unicode_normalization'])

// a bind's trait load and a std path link
expect('trait load', unlinkableUse('use unicode_normalization::UnicodeNormalization;', roots), undefined)
expect('aliased crate', unlinkableUse('use md5::Digest as _;', roots), undefined)
expect('std', unlinkableUse('use std::io::Write;', roots), undefined)
// the docks do not
expect('node dock', unlinkableUse('use node::fs;', roots), 'node::fs')
expect('package dock', unlinkableUse('use @term::make::code::resolve;', roots), '@term::make::code::resolve')
expect('npm dock', unlinkableUse('use hono::streaming;', roots), 'hono::streaming')
expect('global dock', unlinkableUse('use global::process;', roots), 'global::process')
// a crate the manifest does not hold stays unlinkable
expect('crate not held', unlinkableUse('use sha2::Digest;', roots), 'sha2::Digest')
// no use at all
expect('plain line', unlinkableUse('fn main() {}', roots), undefined)

// the pass-2 source: the trait load kept, so `label.nfc()` resolves
const source = ['use node::fs;', 'use unicode_normalization::UnicodeNormalization;', 'fn n(label: String) -> String { String::from_iter(label.nfc()) }'].join('\n')
expect('pass 2', commentUnlinkable(source, roots).split('\n'), [
  '// use node::fs;',
  'use unicode_normalization::UnicodeNormalization;',
  'fn n(label: String) -> String { String::from_iter(label.nfc()) }',
])

if (failures.length) {
  for (const line of failures) console.log(`FAIL ${line}`)
  process.exit(1)
}
console.log('native-entry-use: 11 of 11 pass')
