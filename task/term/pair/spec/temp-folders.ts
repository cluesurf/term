// A pair whose every case makes temporary folders, the input of the `temp pair` gate (task/term/temp-pair-check.ts,
// item term-self-host-001-2108). Both sides lay a case out in a fresh os.tmpdir() folder, as a pair over files does
// (the need-version pair that left 17,680 of them, term-cli-in-term-0177), and answer what they read back. Neither
// side removes its folder: the run's scratch folder holds them all and goes when the run ends, which is the thing the
// gate checks. The answers agree, so the run's verdict is PASS and its exit 0.
//
//   node --import tsx task/term/pair.ts temp-folders [--sample N]

import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { PairSpec } from '../../pair'

type Input = { at: number; depth: number }

// a case's folder, `depth` folders deep, holding one file that names the case
function laid(side: string, input: Input): string {
  const root = mkdtempSync(join(tmpdir(), `pair-${side}-`))
  let folder = root
  for (let level = 0; level < input.depth; level++) folder = join(folder, `level-${level}`)
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, 'case.txt'), `case ${input.at}`)
  return readFileSync(join(folder, 'case.txt'), 'utf8')
}

// enough cases that a run of the whole set is still going when the gate interrupts it
const CASES = 120_000

export const pair: PairSpec<Input, string> = {
  name: 'temp-folders',
  original: input => laid('original', input),
  port: input => laid('port', input),
  *inputs() {
    for (let at = 0; at < CASES; at++) yield { at, depth: at % 4 }
  },
  hard: {
    nested: input => input.depth > 0,
  },
}
