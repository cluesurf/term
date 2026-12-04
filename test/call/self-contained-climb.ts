// The self-contained gate reads its allow list for a climb (a run of `../` that resolves outside the root) as it does
// for an absolute, home or volume path: a climb token on the list is no leak, and one not on it still is. The match is
// the allow list's own: the whole token, or the token going on at a separator, never a bare prefix. The list's two
// climb lines are the made-up dependency names deck/deck/test/hostile-name.test.tree shows are refused.
// Run: npx tsx test/call/self-contained-climb.ts

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ALLOW_FILE, readAllow, scanFile, type Allow } from '../../task/term/self-contained'
import { TERM_ROOT } from '../../task/term/root'

let pass = 0
let fail = 0

function ok(name: string, cond: boolean, info: unknown = ''): void {
  if (cond) {
    pass++
    console.log(`ok    ${name}`)
  } else {
    fail++
    console.log(`FAIL  ${name}  ${typeof info === 'string' ? info : JSON.stringify(info)}`)
  }
}

// built, never written out, so this file holds no climb of its own
const up = '../'.repeat(5)
const listed = `${up}escape-0145`
const fixtureAllow: Allow[] = [{ pattern: listed, reason: 'a made-up name in this test' }]

// a fake root with a file three folders down, so five `../` climb out of it
const root = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'self-contained-climb-'))

function climbs(lines: string[], allow: Allow[]): number[] {
  const relative = 'a/b/c/names.tree'
  mkdirSync(join(root, 'a/b/c'), { recursive: true })
  writeFileSync(join(root, relative), lines.join('\n') + '\n')
  return scanFile({ root, file: join(root, relative), relative, allow }).filter(l => l.kind === 'climb').map(l => l.line)
}

try {
  // ---- a fixture tree ----
  ok('a climb on the allow list is no leak', climbs([`name <${listed}>`], fixtureAllow).length === 0, climbs([`name <${listed}>`], fixtureAllow))
  ok('the same climb with no allow list is a leak', climbs([`name <${listed}>`], []).join() === '1')
  ok('a climb in quotes on the list is no leak', climbs([`refused: "${listed}", linked by x`], fixtureAllow).length === 0)
  ok('a listed climb that goes on at a slash is no leak', climbs([`at ${listed}/deck.tree`], fixtureAllow).length === 0)
  ok('a climb not on the list is still a leak', climbs([`name <${up}escape-other>`], fixtureAllow).join() === '1')
  ok('a climb the listed one is a bare prefix of is still a leak', climbs([`name <${listed}-more>`], fixtureAllow).join() === '1')
  ok('a shorter climb the listed one goes on past is still a leak', climbs([`name <${up}escape>`], fixtureAllow).join() === '1')
  ok(
    'a listed climb beside an unlisted one on a line: the line is a leak',
    climbs([`from <${listed}> to <${up}escape-other>`], fixtureAllow).join() === '1',
  )
  ok(
    'only the unlisted line of three is a leak',
    climbs([`one <${listed}>`, `two <${up}elsewhere>`, `three "${listed}"`], fixtureAllow).join() === '2',
    climbs([`one <${listed}>`, `two <${up}elsewhere>`, `three "${listed}"`], fixtureAllow),
  )
  ok('a climb that stays inside the root is no leak', climbs([`name <../../sibling>`], []).length === 0)

  // ---- the real allow list over the real test file ----
  const allow = readAllow(join(TERM_ROOT, 'task', 'term', ALLOW_FILE))
  for (const name of ['escape-0145', 'escape-oci-0145']) {
    ok(`the allow list holds ${up}${name}`, allow.some(a => a.pattern === `${up}${name}` && a.reason.length > 0))
  }
  const relative = 'deck/deck/test/hostile-name.test.tree'
  const file = join(TERM_ROOT, relative)
  const bare = scanFile({ root: TERM_ROOT, file, relative, allow: [] }).filter(l => l.kind === 'climb')
  ok('hostile-name.test.tree climbs out of the root on 8 lines when nothing is allowed', bare.length === 8, bare.map(l => l.line))
  const real = scanFile({ root: TERM_ROOT, file, relative, allow }).filter(l => l.kind === 'climb')
  ok('hostile-name.test.tree has no climb leak under the allow list', real.length === 0, real.map(l => `${l.line}: ${l.text}`))
  const listFile = join('task', 'term', ALLOW_FILE)
  const own = scanFile({ root: TERM_ROOT, file: join(TERM_ROOT, listFile), relative: listFile, allow }).filter(l => l.kind === 'climb')
  ok('the allow list itself has no climb leak', own.length === 0, own.map(l => l.line))
} finally {
  rmSync(root, { recursive: true, force: true })
}

console.log(`\ncall/self-contained-climb: ${pass} pass, ${fail} fail`)
process.exit(fail > 0 ? 1 : 0)
