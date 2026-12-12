// Negative regression tests for Wave 1A test-harness and differential soundness.
//
// Proves every P0 soundness invariant fails closed:
//   1. --full (CAD_FULL=1) and --temp-strict never reuse incompatible cached passes
//   2. --fresh sets both TERM_MEMO=off and TERM_NO_TEST_CACHE=1 and passes --no-cache
//   3. Failed esbuild dependency closure fails closed on repeated calls (never caches [])
//   4. Empty --only selection, missing packages, and invalid shards exit 2; deck/feed removed
//   5. Stale compiler artifacts and PATH fallback under TERM_VERIFY_STRICT=1 exit 3
//   6. Differential testing checks cold+warm, preserves >160 chars & duplicates, rejects matching crashes/failures
//   7. Read-before-write tracking refuses mutated inputs, /tmp checkouts track inputs, stderr toolchain versions hash

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { COMPILE_PACKAGES } from '../../task/term/gate/compile-packages'
import {
  captureOutcome,
  compareFourWayOutcomes,
  compareRollOutcomes,
  parseShardSpecification,
} from '../../task/term/gate/diff-soundness'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(HERE, '..', '..')
const HOST_LINE = path.join(REPO_ROOT, 'host', 'line.js')
const TASK_TEST = path.join(REPO_ROOT, 'task', 'test.term')
const TASK_RUN = path.join(REPO_ROOT, 'task', 'run.sh')
const TRACK_CJS = path.join(REPO_ROOT, 'task', 'term', 'gate', 'track.cjs')

type TestRecord = { name: string; run: () => void | Promise<void> }
const tests: TestRecord[] = []

function addTest(name: string, run: () => void | Promise<void>): void {
  tests.push({ name, run })
}

function sha256(content: Buffer | string): string {
  return createHash('sha256').update(content).digest('hex')
}

function makeTempWorkspace(prefix: string): string {
  const root = mkdtempSync(path.join(os.tmpdir(), prefix))
  mkdirSync(path.join(root, 'deck', 'compiler'), { recursive: true })
  mkdirSync(path.join(root, 'deck', 'sample', 'test'), { recursive: true })
  mkdirSync(path.join(root, 'host'), { recursive: true })
  mkdirSync(path.join(root, 'task', 'term', 'gate'), { recursive: true })
  mkdirSync(path.join(root, 'test', 'check'), { recursive: true })

  writeFileSync(path.join(root, 'deck', 'compiler', 'deck.term'), 'deck @term/compiler\n  code <0.0.0>\n')
  writeFileSync(path.join(root, 'deck', 'sample', 'deck.term'), 'deck @term/sample\n  code <0.0.0>\n')
  writeFileSync(path.join(root, 'deck', 'sample', 'test', 'basic.term'), 'test <sample>\n  want hold, true\n')
  writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'fixture-term', type: 'module' }))
  writeFileSync(path.join(root, 'tsconfig.json'), JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'ESNext' } }))
  copyFileSync(TRACK_CJS, path.join(root, 'task', 'term', 'gate', 'track.cjs'))
  copyFileSync(TASK_RUN, path.join(root, 'task', 'run.sh'))
  chmodSync(path.join(root, 'task', 'run.sh'), 0o755)

  // Symlink node_modules so esbuild resolves inside the temp workspace
  if (existsSync(path.join(REPO_ROOT, 'node_modules'))) {
    symlinkSync(path.join(REPO_ROOT, 'node_modules'), path.join(root, 'node_modules'))
  }

  return root
}

function writeMockLineCli(workspaceRoot: string, scriptBody: string): string {
  const linePath = path.join(workspaceRoot, 'host', 'line.js')
  writeFileSync(linePath, `#!/usr/bin/env node\n${scriptBody}\n`)
  chmodSync(linePath, 0o755)
  const lineHash = sha256(readFileSync(linePath))
  const manifest = {
    schema: 1,
    target: 'node-cli',
    stage0Id: 'fixturestage0000000000000000000000000000000000000000000000000000',
    portManifestHash: '',
    entryHashes: {},
    outputHashes: {
      'host/line.js': lineHash,
    },
    artifactHash: sha256(`fixture:${lineHash}`),
    builtAt: new Date().toISOString(),
    gitHead: 'fixture',
  }
  writeFileSync(path.join(workspaceRoot, 'host', 'artifact-manifest.json'), JSON.stringify(manifest, null, 2))
  return linePath
}

function runGateInWorkspace(
  workspaceRoot: string,
  extraArgs: string[],
  extraEnv: Record<string, string | undefined> = {},
): { status: number | null; stdout: string; stderr: string; combined: string } {
  const isolatedTempDir = path.join(workspaceRoot, 'tmp', 'gate-tmpdir')
  mkdirSync(isolatedTempDir, { recursive: true })
  const env: Record<string, string | undefined> = {
    ...process.env,
    TMPDIR: isolatedTempDir,
    TERM_ROOT: workspaceRoot,
    TERM_LINE: path.join(workspaceRoot, 'host', 'line.js'),
    ...extraEnv,
  }
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) {
      delete env[key]
    }
  }
  const result = spawnSync(
    process.execPath,
    [HOST_LINE, 'run', TASK_TEST, '--', 'test', ...extraArgs],
    {
      cwd: workspaceRoot,
      env: env as NodeJS.ProcessEnv,
      encoding: 'utf8',
      timeout: 60_000,
    },
  )
  const stdout = result.stdout ?? ''
  const stderr = result.stderr ?? ''
  return { status: result.status, stdout, stderr, combined: `${stdout}\n${stderr}` }
}

// ---------------------------------------------------------------------------
// Item 1: --full (CAD_FULL=1) and --temp-strict cache isolation
// ---------------------------------------------------------------------------
addTest('Item 1a: normal cached pass never satisfies --full or CAD_FULL=1', () => {
  const workspace = makeTempWorkspace('term-sound-full-')
  try {
    writeMockLineCli(
      workspace,
      `
      if (process.env.CAD_FULL === '1') {
        console.log('Test run failed  3 tests · 2 passed · 1 failed')
        process.exit(1)
      }
      console.log('Tests passed  3 tests · 2 passed · 1 skipped')
      process.exit(0)
      `,
    )
    writeFileSync(path.join(workspace, 'test', 'check', 'cad-sample.term'), 'test <cad>\n  want hold, true\n')

    const normal = runGateInWorkspace(workspace, ['--only', 'check/cad-sample'], { CAD_FULL: undefined })
    assert.equal(normal.status, 0, `expected normal run to pass:\n${normal.combined}`)
    assert.match(normal.combined, /ok\s+check\/cad-sample/)

    // Second normal run should hit cache
    const cachedNormal = runGateInWorkspace(workspace, ['--only', 'check/cad-sample'], { CAD_FULL: undefined })
    assert.equal(cachedNormal.status, 0, `expected cached normal run to pass:\n${cachedNormal.combined}`)
    assert.match(cachedNormal.combined, /cached, ran/)

    // --full MUST NOT reuse the normal cached pass and MUST fail
    const fullRun = runGateInWorkspace(workspace, ['--only', 'check/cad-sample', '--full'], { CAD_FULL: undefined })
    assert.equal(fullRun.status, 1, `expected --full run to fail instead of reusing cache:\n${fullRun.combined}`)
    assert.doesNotMatch(fullRun.combined, /cached, ran/)
    assert.match(fullRun.combined, /FAIL\s+check\/cad-sample/)

    // CAD_FULL=1 environment variable MUST also bypass normal cache and fail
    const envFullRun = runGateInWorkspace(workspace, ['--only', 'check/cad-sample'], { CAD_FULL: '1' })
    assert.equal(envFullRun.status, 1, `expected CAD_FULL=1 run to fail:\n${envFullRun.combined}`)
    assert.doesNotMatch(envFullRun.combined, /cached, ran/)
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

addTest('Item 1b: normal cached pass with stray temp file never satisfies --temp-strict', () => {
  const workspace = makeTempWorkspace('term-sound-temp-')
  try {
    writeMockLineCli(
      workspace,
      `
      import fs from 'node:fs'
      import path from 'node:path'
      fs.writeFileSync(path.join(process.env.TMPDIR, 'stray-leak.tmp'), 'leftover')
      console.log('Tests passed  1 test · 1 passed')
      process.exit(0)
      `,
    )
    writeFileSync(path.join(workspace, 'test', 'check', 'leaky.term'), 'test <leaky>\n  want hold, true\n')

    const normal = runGateInWorkspace(workspace, ['--only', 'check/leaky'])
    assert.equal(normal.status, 0, `expected normal run to pass with warning:\n${normal.combined}`)
    assert.match(normal.combined, /LEFT temporary folders/)

    const strict = runGateInWorkspace(workspace, ['--only', 'check/leaky', '--temp-strict'])
    assert.equal(strict.status, 1, `expected --temp-strict to bypass cache and fail:\n${strict.combined}`)
    assert.doesNotMatch(strict.combined, /cached, ran/)
    assert.match(strict.combined, /stray-leak\.tmp/)
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

// ---------------------------------------------------------------------------
// Item 2: End-to-end --fresh propagation (TERM_MEMO=off + TERM_NO_TEST_CACHE=1 + --no-cache)
// ---------------------------------------------------------------------------
addTest('Item 2: --fresh propagates TERM_MEMO=off, TERM_NO_TEST_CACHE=1, and --no-cache to tree and deck suites', () => {
  const workspace = makeTempWorkspace('term-sound-fresh-')
  try {
    const captureLog = path.join(workspace, 'captured-invocations.jsonl')
    writeMockLineCli(
      workspace,
      `
      import fs from 'node:fs'
      fs.appendFileSync(${JSON.stringify(captureLog)}, JSON.stringify({
        argv: process.argv.slice(2),
        TERM_MEMO: process.env.TERM_MEMO ?? '',
        TERM_NO_TEST_CACHE: process.env.TERM_NO_TEST_CACHE ?? '',
        cwd: process.cwd(),
      }) + '\\n')
      console.log('Tests passed  1 test · 1 passed')
      process.exit(0)
      `,
    )
    writeFileSync(path.join(workspace, 'test', 'check', 'pure-unit.term'), 'test <pure>\n  want hold, true\n')

    const freshDeck = runGateInWorkspace(workspace, ['--only', 'sample package tests', '--fresh'])
    assert.equal(freshDeck.status, 0, `deck --fresh failed:\n${freshDeck.combined}`)

    const freshTree = runGateInWorkspace(workspace, ['--only', 'check/pure-unit', '--fresh'])
    assert.equal(freshTree.status, 0, `tree --fresh failed:\n${freshTree.combined}`)

    const records = readFileSync(captureLog, 'utf8')
      .trim()
      .split('\n')
      .map(line => JSON.parse(line))
    assert.equal(records.length, 2, `expected 2 recorded invocations, got ${records.length}`)
    for (const record of records) {
      assert.equal(record.TERM_MEMO, 'off', `TERM_MEMO must be off: ${JSON.stringify(record)}`)
      assert.equal(record.TERM_NO_TEST_CACHE, '1', `TERM_NO_TEST_CACHE must be 1: ${JSON.stringify(record)}`)
      assert.ok(record.argv.includes('--no-cache'), `--no-cache must be passed: ${JSON.stringify(record)}`)
    }
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

// ---------------------------------------------------------------------------
// Item 3: Fail-closed esbuild dependency closure (never caches [])
// ---------------------------------------------------------------------------
addTest('Item 3: failed esbuild dependency closure fails closed on repeated suites', () => {
  const workspace = makeTempWorkspace('term-sound-closure-')
  try {
    writeMockLineCli(workspace, `console.log('Tests passed  1 test · 1 passed')`)
    // A broken JS file imported by two different scripts so esbuild fails twice on the same script/import
    const sharedBroken = path.join(workspace, 'test', 'check', 'broken-entry.ts')
    writeFileSync(
      sharedBroken,
      `
      // Deliberate static import that esbuild cannot resolve, guarded so runtime succeeds via dynamic catch
      if (false) {
        await import('./nonexistent-module-for-esbuild-closure-test-xyz')
      }
      console.log('1 pass, 0 fail')
      `,
    )
    // Make two .ts scripts that both statically import a broken path
    writeFileSync(
      path.join(workspace, 'test', 'check', 'closure-a.ts'),
      `import { missing } from './no-such-file-abc.ts'; console.log(missing)\n`,
    )
    // Actually test via a runner script that succeeds at runtime while holding an unresolvable esbuild entry
    const helper = path.join(workspace, 'test', 'check', 'unresolvable-helper.cjs')
    writeFileSync(
      helper,
      `
      if (process.env.NEVER_RUN === '1') {
        require('./definitely-missing-module-xyz-123')
      }
      module.exports = { ok: true }
      `,
    )
    // Remove closure-a so only our valid runtime / broken esbuild scripts run
    rmSync(path.join(workspace, 'test', 'check', 'closure-a.ts'))
    rmSync(sharedBroken)

    writeFileSync(
      path.join(workspace, 'test', 'check', 'closure-one.ts'),
      `import { createRequire } from 'node:module'\nconst req = createRequire(import.meta.url)\nreq('./unresolvable-helper.cjs')\nconsole.log('1 pass, 0 fail')\n`,
    )
    writeFileSync(
      path.join(workspace, 'test', 'check', 'closure-two.ts'),
      `import { createRequire } from 'node:module'\nconst req = createRequire(import.meta.url)\nreq('./unresolvable-helper.cjs')\nconsole.log('1 pass, 0 fail')\n`,
    )
    // Also force esbuild failure directly via a top-level conditional require in a single entry run twice
    writeFileSync(
      path.join(workspace, 'test', 'check', 'closure-fail-repeat.ts'),
      `import fs from 'node:fs'\nif (process.env.NEVER_SET_XYZ === '1') { require('./missing-dep-for-esbuild-xyz') }\nvoid fs\nconsole.log('1 pass, 0 fail')\n`,
    )

    const first = runGateInWorkspace(workspace, ['--only', 'check/closure-fail-repeat'])
    assert.equal(first.status, 0, `first closure test should pass at runtime:\n${first.combined}`)
    assert.match(first.combined, /not cached: esbuild cannot follow/)

    const second = runGateInWorkspace(workspace, ['--only', 'check/closure-fail-repeat'])
    assert.equal(second.status, 0, `second closure test should pass at runtime:\n${second.combined}`)
    assert.doesNotMatch(second.combined, /cached, ran/)
    assert.match(second.combined, /not cached: esbuild cannot follow/)

    const gateDir = path.join(workspace, '.base', '@term', 'code', 'gate')
    const cacheFiles = existsSync(gateDir)
      ? readdirSync(gateDir).filter(name => name.endsWith('.json') && name !== 'seconds.json')
      : []
    assert.equal(cacheFiles.length, 0, `expected zero cached verdict files, found: ${cacheFiles.join(', ')}`)
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

// ---------------------------------------------------------------------------
// Item 4: Non-empty selection, exit 2, and removal of dead deck/feed
// ---------------------------------------------------------------------------
addTest('Item 4: empty --only exits 2 with suggestions, --allow-empty exits 0, deck/feed removed', () => {
  assert.ok(!COMPILE_PACKAGES.includes('deck/feed'), 'COMPILE_PACKAGES must not include dead deck/feed')

  const emptyRun = spawnSync(
    'sh',
    [TASK_RUN, 'task/test.term', '--', 'test', '--only', 'nonexistent-suite-xyz-999'],
    { cwd: REPO_ROOT, encoding: 'utf8', timeout: 30_000 },
  )
  assert.equal(emptyRun.status, 2, `expected exit 2 on empty --only:\n${emptyRun.stdout}\n${emptyRun.stderr}`)
  assert.match(`${emptyRun.stdout}\n${emptyRun.stderr}`, /No suites matched "--only nonexistent-suite-xyz-999"/)
  assert.match(`${emptyRun.stdout}\n${emptyRun.stderr}`, /closest suites:/)

  const allowEmptyRun = spawnSync(
    'sh',
    [TASK_RUN, 'task/test.term', '--', 'test', '--only', 'nonexistent-suite-xyz-999', '--allow-empty'],
    { cwd: REPO_ROOT, encoding: 'utf8', timeout: 30_000 },
  )
  assert.equal(allowEmptyRun.status, 0, `expected exit 0 with --allow-empty:\n${allowEmptyRun.stdout}\n${allowEmptyRun.stderr}`)

  // Missing package in separate-diff.term and roll-fast.term must exit 2
  const missingSep = spawnSync(
    process.execPath,
    [HOST_LINE, 'run', path.join(REPO_ROOT, 'task', 'check', 'separate-diff.term'), '--', 'separate-diff', 'deck/does-not-exist-xyz'],
    { cwd: REPO_ROOT, env: { ...process.env, TERM_ROOT: REPO_ROOT }, encoding: 'utf8', timeout: 30_000 },
  )
  assert.equal(missingSep.status, 2, `expected separate-diff.term missing package exit 2:\n${missingSep.stdout}\n${missingSep.stderr}`)

  const badShardRoll = spawnSync(
    process.execPath,
    [HOST_LINE, 'run', path.join(REPO_ROOT, 'task', 'check', 'roll-fast.term'), '--', 'roll-fast', 'deck/data'],
    {
      cwd: REPO_ROOT,
      env: { ...process.env, TERM_ROOT: REPO_ROOT, ROLL_FAST_SHARD: '9/8' },
      encoding: 'utf8',
      timeout: 30_000,
    },
  )
  assert.equal(badShardRoll.status, 2, `expected roll-fast.term invalid shard 9/8 exit 2:\n${badShardRoll.stdout}\n${badShardRoll.stderr}`)
})

// ---------------------------------------------------------------------------
// Item 5: Compiler artifact freshness and PATH fallback refusal under TERM_VERIFY_STRICT=1
// ---------------------------------------------------------------------------
addTest('Item 5: stale artifact manifest and PATH fallback refuse with exit 3 under TERM_VERIFY_STRICT=1', () => {
  const workspace = makeTempWorkspace('term-sound-artifact-')
  try {
    // 5a: PATH fallback blocked under TERM_VERIFY_STRICT=1 even if a fake `term` is on PATH
    const fakeBin = path.join(workspace, 'fake-bin')
    mkdirSync(fakeBin, { recursive: true })
    const fakeTerm = path.join(fakeBin, 'term')
    writeFileSync(fakeTerm, '#!/bin/sh\necho "SHOULD NOT RUN PATH TERM"\nexit 0\n')
    chmodSync(fakeTerm, 0o755)

    const pathFallback = spawnSync(
      'sh',
      [path.join(workspace, 'task', 'run.sh'), 'task/test.term', '--', 'test'],
      {
        cwd: workspace,
        env: {
          ...process.env,
          PATH: `${fakeBin}:${process.env.PATH ?? ''}`,
          TERM_VERIFY_STRICT: '1',
        },
        encoding: 'utf8',
        timeout: 15_000,
      },
    )
    assert.equal(pathFallback.status, 3, `expected exit 3 blocking PATH fallback:\n${pathFallback.stdout}\n${pathFallback.stderr}`)
    assert.match(pathFallback.stderr, /TERM_VERIFY_STRICT=1 refuses PATH fallback/)

    // 5b: Tampered host/artifact-manifest.json exits 3 in task/run.sh AND task/test.term
    writeMockLineCli(workspace, `console.log('Tests passed  1 test · 1 passed')`)
    const manifestPath = path.join(workspace, 'host', 'artifact-manifest.json')
    const tampered = JSON.parse(readFileSync(manifestPath, 'utf8'))
    tampered.outputHashes['host/line.js'] = '0000000000000000000000000000000000000000000000000000000000000000'
    writeFileSync(manifestPath, JSON.stringify(tampered, null, 2))

    const staleRunSh = spawnSync(
      'sh',
      [path.join(workspace, 'task', 'run.sh'), 'task/test.term', '--', 'test'],
      {
        cwd: workspace,
        env: { ...process.env, TERM_VERIFY_STRICT: '1' },
        encoding: 'utf8',
        timeout: 15_000,
      },
    )
    assert.equal(staleRunSh.status, 3, `expected exit 3 on stale manifest in task/run.sh:\n${staleRunSh.stdout}\n${staleRunSh.stderr}`)
    assert.match(staleRunSh.stderr, /stale CLI bundle/)

    const staleGate = runGateInWorkspace(workspace, ['--only', 'sample package tests'], { TERM_VERIFY_STRICT: '1' })
    assert.equal(staleGate.status, 3, `expected exit 3 on stale manifest in task/test.term:\n${staleGate.combined}`)
    assert.match(staleGate.combined, /stale CLI bundle/)

    // 5c: Stale host/native/term falls back to fresh host/line.js unless TERM_REQUIRE_NATIVE=1
    writeMockLineCli(workspace, `console.log('FRESH_NODE_LINE_USED'); process.exit(0)`)
    mkdirSync(path.join(workspace, '.base', '@term', 'code'), { recursive: true })
    const portManifestPath = path.join(workspace, '.base', '@term', 'code', 'port-build.json')
    writeFileSync(portManifestPath, JSON.stringify({ schema: 3, stage0: 'fixture', fingerprint: 'abc' }))
    const portHash = sha256(readFileSync(portManifestPath))
    const nodeManifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    nodeManifest.portManifestHash = portHash
    writeFileSync(manifestPath, JSON.stringify(nodeManifest, null, 2))

    mkdirSync(path.join(workspace, 'host', 'native'), { recursive: true })
    const nativeBin = path.join(workspace, 'host', 'native', 'term')
    writeFileSync(nativeBin, '#!/bin/sh\necho "STALE_NATIVE_USED"\nexit 0\n')
    chmodSync(nativeBin, 0o755)
    writeFileSync(
      path.join(workspace, 'host', 'native', 'artifact-manifest.json'),
      JSON.stringify({
        schema: 1,
        target: 'native-rust',
        portManifestHash: 'stale00000000000000000000000000000000000000000000000000000000000',
        outputHashes: { 'host/native/term': sha256(readFileSync(nativeBin)) },
      }),
    )

    const fallbackRun = spawnSync(
      'sh',
      [path.join(workspace, 'task', 'run.sh'), 'task/test.term', '--', 'test'],
      {
        cwd: workspace,
        env: { ...process.env, TERM_VERIFY_STRICT: '1' },
        encoding: 'utf8',
        timeout: 15_000,
      },
    )
    assert.equal(fallbackRun.status, 0, `expected fallback to fresh host/line.js:\n${fallbackRun.stdout}\n${fallbackRun.stderr}`)
    assert.match(fallbackRun.stdout, /FRESH_NODE_LINE_USED/)
    assert.match(fallbackRun.stderr, /stale relative to/)

    const requireNativeRun = spawnSync(
      'sh',
      [path.join(workspace, 'task', 'run.sh'), 'task/test.term', '--', 'test'],
      {
        cwd: workspace,
        env: { ...process.env, TERM_VERIFY_STRICT: '1', TERM_REQUIRE_NATIVE: '1' },
        encoding: 'utf8',
        timeout: 15_000,
      },
    )
    assert.equal(requireNativeRun.status, 3, `expected TERM_REQUIRE_NATIVE=1 to exit 3 on stale native:\n${requireNativeRun.stdout}\n${requireNativeRun.stderr}`)
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

// ---------------------------------------------------------------------------
// Item 6: Differential testing soundness (warm divergence, >160 chars, duplicates, matching crash/failure)
// ---------------------------------------------------------------------------
addTest('Item 6: differential comparison catches warm divergence, char 161 diffs, duplicates, and matching crashes', () => {
  const prefix160 = 'x'.repeat(160)
  const okEmpty = captureOutcome('/repo', '/repo/a.term', () => ({ ok: true, warnings: [] }))
  const warnA = captureOutcome('/repo', '/repo/a.term', () => ({
    ok: true,
    warnings: [{ file: '/repo/a.term', message: `${prefix160}A`, name: 'warn-x', line: 10, column: 2 }],
  }))
  const warnB = captureOutcome('/repo', '/repo/a.term', () => ({
    ok: true,
    warnings: [{ file: '/repo/a.term', message: `${prefix160}B`, name: 'warn-x', line: 10, column: 2 }],
  }))

  // 161st character difference MUST be caught
  const diff161 = compareFourWayOutcomes(warnA, warnA, warnB, warnB)
  assert.equal(diff161.ok, false, 'difference at char 161 must fail comparison')

  // Warm divergence MUST be caught even when cold runs agree
  const warmDiverge = compareFourWayOutcomes(okEmpty, warnA, okEmpty, okEmpty)
  assert.equal(warmDiverge.ok, false, 'warm cache divergence must fail comparison')
  assert.ok(warmDiverge.reasons.some(r => r.includes('merged cold differed from merged warm')))

  // Duplicate diagnostic count mismatch MUST be caught (multiset, not Set)
  const oneDiag = captureOutcome('/repo', '/repo/a.term', () => ({
    ok: false,
    diagnostics: [{ file: '/repo/a.term', message: 'duplicate error', line: 5, column: 1 }],
  }))
  const twoDiag = captureOutcome('/repo', '/repo/a.term', () => ({
    ok: false,
    diagnostics: [
      { file: '/repo/a.term', message: 'duplicate error', line: 5, column: 1 },
      { file: '/repo/a.term', message: 'duplicate error', line: 5, column: 1 },
    ],
  }))
  const dupDiff = compareFourWayOutcomes(oneDiag, oneDiag, twoDiag, twoDiag)
  assert.equal(dupDiff.ok, false, 'duplicate diagnostic count difference must fail comparison')

  // Identical crashes MUST NEVER count as agreement
  const crashA = captureOutcome('/repo', '/repo/a.term', () => {
    throw new Error('identical compiler crash')
  })
  const crashB = captureOutcome('/repo', '/repo/a.term', () => {
    throw new Error('identical compiler crash')
  })
  const crashComp = compareFourWayOutcomes(crashA, crashA, crashB, crashB)
  assert.equal(crashComp.ok, false, 'matching crashes must fail')
  assert.equal(crashComp.crashed, true, 'matching crashes must set crashed=true')

  // roll-fast matching failures MUST NEVER count as agreement
  const bothFailed = compareRollOutcomes(
    { ok: false, error: 'same build error' },
    { ok: false, error: 'same build error' },
  )
  assert.equal(bothFailed.agreed, false, 'matching roll-fast build failures must not agree')

  const bothOk = compareRollOutcomes({ ok: true, value: { a: 1 } }, { ok: true, value: { a: 1 } })
  assert.equal(bothOk.agreed, true, 'identical successful rolls must agree')

  // Shard validation
  assert.equal(parseShardSpecification('0/4').ok, true)
  assert.equal(parseShardSpecification('9/8').ok, false)
  assert.equal(parseShardSpecification('-1/4').ok, false)
  assert.equal(parseShardSpecification('0/0').ok, false)
  assert.equal(parseShardSpecification('bad').ok, false)
})

// ---------------------------------------------------------------------------
// Item 7: Read-before-write tracking, /tmp checkout tracking, stderr toolchain version
// ---------------------------------------------------------------------------
addTest('Item 7a: /tmp checkout tracks workspace inputs and read-before-write mutation refuses caching', () => {
  const workspace = makeTempWorkspace('term-sound-track-')
  try {
    writeMockLineCli(workspace, `console.log('Tests passed  1 test · 1 passed')`)
    const dataFile = path.join(workspace, 'fixture-input.txt')
    writeFileSync(dataFile, 'version-1')

    // Pure read inside a /tmp workspace MUST be tracked and invalidate cache when modified
    writeFileSync(
      path.join(workspace, 'test', 'check', 'reads-input.ts'),
      `
      import { readFileSync } from 'node:fs'
      import path from 'node:path'
      const text = readFileSync(path.join(process.cwd(), 'fixture-input.txt'), 'utf8')
      if (!text.startsWith('version-')) process.exit(1)
      console.log('1 pass, 0 fail')
      `,
    )

    const first = runGateInWorkspace(workspace, ['--only', 'check/reads-input'])
    assert.equal(first.status, 0, `reads-input first run failed:\n${first.combined}`)
    assert.doesNotMatch(first.combined, /not cached/)

    const second = runGateInWorkspace(workspace, ['--only', 'check/reads-input'])
    assert.equal(second.status, 0)
    assert.match(second.combined, /cached, ran/, 'unchanged /tmp workspace input should hit cache')

    // Mutating the workspace input MUST invalidate cache
    writeFileSync(dataFile, 'version-2')
    const third = runGateInWorkspace(workspace, ['--only', 'check/reads-input'])
    assert.equal(third.status, 0)
    assert.doesNotMatch(third.combined, /cached, ran/, 'modified /tmp workspace input must bust cache')

    // Read-then-write mutation of a workspace file MUST refuse caching
    const mutableFile = path.join(workspace, 'mutable-fixture.txt')
    writeFileSync(mutableFile, 'initial')
    writeFileSync(
      path.join(workspace, 'test', 'check', 'read-then-write.ts'),
      `
      import { readFileSync, writeFileSync } from 'node:fs'
      import path from 'node:path'
      const target = path.join(process.cwd(), 'mutable-fixture.txt')
      const before = readFileSync(target, 'utf8')
      writeFileSync(target, before + '-mutated')
      console.log('1 pass, 0 fail')
      `,
    )
    const rtw = runGateInWorkspace(workspace, ['--only', 'check/read-then-write'])
    assert.equal(rtw.status, 0, `read-then-write run failed:\n${rtw.combined}`)
    assert.match(rtw.combined, /not cached:.*read then mutated/)
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

addTest('Item 7b: versionOf captures stderr for java -version and busts cache when version changes', () => {
  const workspace = makeTempWorkspace('term-sound-java-')
  try {
    writeMockLineCli(workspace, `console.log('Tests passed  1 test · 1 passed')`)
    const fakeBin = path.join(workspace, 'fake-java-bin')
    mkdirSync(fakeBin, { recursive: true })
    const fakeJava = path.join(fakeBin, 'java')
    const writeFakeJava = (versionLine: string) => {
      writeFileSync(fakeJava, `#!/bin/sh\necho ${JSON.stringify(versionLine)} >&2\nexit 0\n`)
      chmodSync(fakeJava, 0o755)
    }

    writeFakeJava('openjdk version "21.0.1"')
    writeFileSync(
      path.join(workspace, 'test', 'check', 'spawns-java.ts'),
      `
      import { spawnSync } from 'node:child_process'
      const ran = spawnSync('java', ['-version'], { encoding: 'utf8' })
      if (ran.status !== 0) process.exit(1)
      console.log('1 pass, 0 fail')
      `,
    )

    const pathWithFakeJava = `${fakeBin}:${process.env.PATH ?? ''}`
    const first = runGateInWorkspace(workspace, ['--only', 'check/spawns-java'], { PATH: pathWithFakeJava })
    assert.equal(first.status, 0, `spawns-java first run failed:\n${first.combined}`)
    assert.doesNotMatch(first.combined, /not cached/)

    // Verify stored toolchain hash is NOT sha1('')
    const emptySha1 = createHash('sha1').update('').digest('hex')
    const gateDir = path.join(workspace, '.base', '@term', 'code', 'gate')
    const verdictFiles = readdirSync(gateDir).filter(name => name.endsWith('.json') && name !== 'seconds.json')
    assert.equal(verdictFiles.length, 1, 'expected 1 cached verdict file for spawns-java')
    const stored = JSON.parse(readFileSync(path.join(gateDir, verdictFiles[0]!), 'utf8'))
    const javaHash = stored.recorded?.file?.['\0toolchain/java']
    assert.ok(typeof javaHash === 'string' && javaHash.length === 40, 'expected recorded java toolchain hash')
    assert.notEqual(javaHash, emptySha1, 'java stderr version must not hash as empty string')

    // Same fake java should hit cache
    const second = runGateInWorkspace(workspace, ['--only', 'check/spawns-java'], { PATH: pathWithFakeJava })
    assert.equal(second.status, 0)
    assert.match(second.combined, /cached, ran/)

    // Changing ONLY stderr output of `java -version` MUST invalidate cache
    writeFakeJava('openjdk version "21.0.2"')
    const third = runGateInWorkspace(workspace, ['--only', 'check/spawns-java'], { PATH: pathWithFakeJava })
    assert.equal(third.status, 0)
    assert.doesNotMatch(third.combined, /cached, ran/, 'changing java -version stderr output must bust cache')
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------
let passed = 0
let failed = 0

for (const item of tests) {
  try {
    await item.run()
    passed += 1
    console.log(`PASS  ${item.name}`)
  } catch (error) {
    failed += 1
    console.error(`FAIL  ${item.name}`)
    console.error(error instanceof Error ? error.stack ?? error.message : String(error))
  }
}

console.log(`\nharness/soundness: ${passed} pass, ${failed} fail`)
process.exit(failed === 0 ? 0 : 1)
