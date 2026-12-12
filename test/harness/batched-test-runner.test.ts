// Verification tests for Wave 1B Item 10:
//   1. Structured JSONL TestEvent protocol (--report-file): ANSI immunity, coverage propagation, fail-closed on missing run_end or corrupt JSONL
//   2. --manifest batching for Tier 1/2 tree suites with per-file isolated TMPDIR and --temp-strict attribution
//   3. 5-tier isolation separation (Tier 1/2 batch vs Tier 3 dedicated process)
//   4. Direct tsx execution & warm in-process tsx worker batching (--batch-scripts) with safe process.exit interception
//   5. TERM_JOBS_BUDGET global concurrency clamping & child budget propagation
//   6. LPT shard balancing over seconds.json timings, frozen --shard-manifest determinism, and invalid shard refusal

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

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(HERE, '..', '..')
const HOST_LINE = path.join(REPO_ROOT, 'host', 'line.js')
const TASK_TEST = path.join(REPO_ROOT, 'task', 'test.term')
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
  mkdirSync(path.join(root, 'host'), { recursive: true })
  mkdirSync(path.join(root, 'task', 'term', 'gate'), { recursive: true })
  mkdirSync(path.join(root, 'test', 'check'), { recursive: true })
  mkdirSync(path.join(root, 'test', 'call'), { recursive: true })
  mkdirSync(path.join(root, 'test', 'compile'), { recursive: true })

  writeFileSync(path.join(root, 'deck', 'compiler', 'deck.term'), 'deck @term/compiler\n  code <0.0.0>\n')
  writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'fixture-term', type: 'module' }))
  writeFileSync(
    path.join(root, 'tsconfig.json'),
    JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'ESNext' } }),
  )
  copyFileSync(TRACK_CJS, path.join(root, 'task', 'term', 'gate', 'track.cjs'))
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
    outputHashes: { 'host/line.js': lineHash },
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
  const env: Record<string, string | undefined> = {
    ...process.env,
    TERM_ROOT: workspaceRoot,
    TERM_LINE: path.join(workspaceRoot, 'host', 'line.js'),
    ...extraEnv,
  }
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) {
      delete env[key]
    }
  }
  const result = spawnSync(process.execPath, [HOST_LINE, 'run', TASK_TEST, '--', 'test', ...extraArgs], {
    cwd: workspaceRoot,
    env: env as NodeJS.ProcessEnv,
    encoding: 'utf8',
    timeout: 60_000,
  })
  const stdout = result.stdout ?? ''
  const stderr = result.stderr ?? ''
  return { status: result.status, stdout, stderr, combined: `${stdout}\n${stderr}` }
}

// ---------------------------------------------------------------------------
// 1. Structured JSONL TestEvent protocol (ANSI immunity + coverage propagation)
// ---------------------------------------------------------------------------
addTest('JSONL TestEvent: parses --report-file cleanly, ignores noisy ANSI stdout, stores skipped coverage', () => {
  const workspace = makeTempWorkspace('term-batch-jsonl-ok-')
  try {
    writeMockLineCli(
      workspace,
      `
      import fs from 'node:fs'
      const args = process.argv.slice(2)
      const reportIndex = args.indexOf('--report-file')
      const reportPath = reportIndex >= 0 ? args[reportIndex + 1] : ''
      const fileArg = args[1] ?? 'test/check/jsonl-ok.term'
      // Deliberate noisy ANSI stdout that would trick naive regex parsers
      console.log('\\x1b[31mTest run failed  99 tests · 0 passed · 99 failed\\x1b[0m')
      if (reportPath) {
        const events = [
          { kind: 'run_start', schema: 1, total_files: 1 },
          { kind: 'suite_start', file: fileArg, name: fileArg, status: 'running', duration_ms: 0, message: '' },
          { kind: 'case_pass', file: fileArg, name: 'a', label: 'a', status: 'pass', duration_ms: 4, message: '', cached: false },
          { kind: 'case_pass', file: fileArg, name: 'b', label: 'b', status: 'pass', duration_ms: 5, message: '', cached: false },
          { kind: 'case_pass', file: fileArg, name: 'c', label: 'c', status: 'pass', duration_ms: 6, message: '', cached: false },
          { kind: 'case_skip', file: fileArg, name: 'd', label: 'd', status: 'skip', duration_ms: 0, message: 'requires full' },
          { kind: 'suite_end', file: fileArg, name: fileArg, status: 'pass', duration_ms: 15, message: '', discovered: 4, executed: 3, passed: 3, failed: 0, skipped: 1, broken: 0, cached: false },
          { kind: 'run_end', schema: 1, status: 'pass', duration_ms: 18, message: '', discovered: 4, executed: 3, passed: 3, failed: 0, skipped: 1, broken: 0, exit_code: 0 },
        ]
        fs.writeFileSync(reportPath, events.map(e => JSON.stringify(e)).join('\\n') + '\\n')
      }
      process.exit(0)
      `,
    )
    writeFileSync(path.join(workspace, 'test', 'check', 'jsonl-ok.term'), 'test <jsonl ok>\n  want hold, true\n')

    const run = runGateInWorkspace(workspace, ['--only', 'check/jsonl-ok'])
    assert.equal(run.status, 0, `expected JSONL run to pass:\n${run.combined}`)
    assert.match(run.combined, /ok\s+check\/jsonl-ok\s+3 pass/)

    // Verify GateCacheEntry persisted exact coverage counts from JSONL
    const gateDir = path.join(workspace, '.base', '@term', 'code', 'gate')
    const cacheFiles = readdirSync(gateDir).filter(name => name.endsWith('.json') && name !== 'seconds.json')
    assert.equal(cacheFiles.length, 1, `expected 1 gate cache file, found ${cacheFiles.length}`)
    const cached = JSON.parse(readFileSync(path.join(gateDir, cacheFiles[0]), 'utf8'))
    assert.equal(cached.coverage.discovered, 4)
    assert.equal(cached.coverage.executed, 3)
    assert.equal(cached.coverage.passed, 3)
    assert.equal(cached.coverage.skipped, 1)
    assert.equal(cached.coverage.failed, 0)
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

// ---------------------------------------------------------------------------
// 2. Structured JSONL TestEvent protocol fails closed on missing run_end & corrupt JSONL
// ---------------------------------------------------------------------------
addTest('JSONL TestEvent: fails closed when run_end is missing or JSONL is corrupt', () => {
  const workspace = makeTempWorkspace('term-batch-jsonl-fail-')
  try {
    writeMockLineCli(
      workspace,
      `
      import fs from 'node:fs'
      const args = process.argv.slice(2)
      const reportIndex = args.indexOf('--report-file')
      const reportPath = reportIndex >= 0 ? args[reportIndex + 1] : ''
      const mode = process.env.MOCK_JSONL_MODE ?? 'truncated'
      if (reportPath) {
        if (mode === 'truncated') {
          fs.writeFileSync(reportPath, JSON.stringify({ kind: 'suite_end', file: 'test/check/jsonl-bad.term', status: 'pass', discovered: 1, executed: 1, passed: 1, failed: 0, skipped: 0, broken: 0 }) + '\\n')
        } else {
          fs.writeFileSync(reportPath, '{"kind":"run_start"}\\n{corrupt json line\\n')
        }
      }
      process.exit(0)
      `,
    )
    writeFileSync(path.join(workspace, 'test', 'check', 'jsonl-bad.term'), 'test <jsonl bad>\n  want hold, true\n')

    const truncated = runGateInWorkspace(workspace, ['--only', 'check/jsonl-bad'], { MOCK_JSONL_MODE: 'truncated' })
    assert.equal(truncated.status, 1, `expected missing run_end to fail closed:\n${truncated.combined}`)
    assert.match(truncated.combined, /missing run_end/)

    const corrupt = runGateInWorkspace(workspace, ['--only', 'check/jsonl-bad'], { MOCK_JSONL_MODE: 'corrupt' })
    assert.equal(corrupt.status, 1, `expected corrupt JSONL to fail closed:\n${corrupt.combined}`)
    assert.match(corrupt.combined, /corrupt JSONL/)
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

// ---------------------------------------------------------------------------
// 3. --manifest batching + per-file isolated TMPDIR + --temp-strict attribution
// ---------------------------------------------------------------------------
addTest('--manifest batching: runs multiple pure tree suites in one CLI process with per-file TMPDIR isolation', () => {
  const workspace = makeTempWorkspace('term-batch-manifest-')
  try {
    const invocationLog = path.join(workspace, 'invocations.jsonl')
    writeMockLineCli(
      workspace,
      `
      import fs from 'node:fs'
      import path from 'node:path'
      const args = process.argv.slice(2)
      const manifestIndex = args.indexOf('--manifest')
      const reportIndex = args.indexOf('--report-file')
      const manifestPath = manifestIndex >= 0 ? args[manifestIndex + 1] : ''
      const reportPath = reportIndex >= 0 ? args[reportIndex + 1] : ''
      const manifest = manifestPath ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : null
      fs.appendFileSync(${JSON.stringify(invocationLog)}, JSON.stringify({
        hasManifest: Boolean(manifest),
        fileCount: manifest ? manifest.files.length : 1,
        files: manifest ? manifest.files : [args[1]],
        tempDirCount: manifest ? new Set(Object.values(manifest.tempDirs ?? {})).size : 1,
        budget: process.env.TERM_JOBS_BUDGET ?? '',
      }) + '\\n')

      const files = manifest ? manifest.files : [args[1]]
      const events = [{ kind: 'run_start', schema: 1, total_files: files.length }]
      for (const file of files) {
        const fileTmp = manifest?.tempDirs?.[file] ?? process.env.TMPDIR
        if (process.env.LEAK_TARGET && file.includes(process.env.LEAK_TARGET) && fileTmp) {
          fs.writeFileSync(path.join(fileTmp, 'stray-batch-c.tmp'), 'leaked')
        }
        events.push({ kind: 'suite_start', file, name: file, status: 'running', duration_ms: 0, message: '' })
        events.push({ kind: 'case_pass', file, name: 'ok', label: 'ok', status: 'pass', duration_ms: 3, message: '', cached: false })
        events.push({ kind: 'suite_end', file, name: file, status: 'pass', duration_ms: 5, message: '', discovered: 1, executed: 1, passed: 1, failed: 0, skipped: 0, broken: 0, cached: false })
      }
      events.push({ kind: 'run_end', schema: 1, status: 'pass', duration_ms: 10, message: '', discovered: files.length, executed: files.length, passed: files.length, failed: 0, skipped: 0, broken: 0, exit_code: 0 })
      if (reportPath) {
        fs.writeFileSync(reportPath, events.map(e => JSON.stringify(e)).join('\\n') + '\\n')
      }
      process.exit(0)
      `,
    )
    for (const label of ['a', 'b', 'c', 'd']) {
      writeFileSync(path.join(workspace, 'test', 'check', `batch-${label}.term`), `test <${label}>\n  want hold, true\n`)
    }

    const batched = runGateInWorkspace(workspace, ['--only', 'check/batch-', '--jobs', '1'])
    assert.equal(batched.status, 0, `batched run failed:\n${batched.combined}`)
    assert.match(batched.combined, /4 suites pass, 0 fail/)

    const records = readFileSync(invocationLog, 'utf8')
      .trim()
      .split('\n')
      .map(line => JSON.parse(line))
    assert.equal(records.length, 1, `expected 4 pure tree suites to batch into 1 CLI invocation, got ${records.length}`)
    assert.equal(records[0].hasManifest, true)
    assert.equal(records[0].fileCount, 4)
    assert.equal(records[0].tempDirCount, 4, 'each file in the batch must receive a distinct isolated TMPDIR')

    // Verify --temp-strict attributes a temp leak strictly to batch-c inside the batch
    const strict = runGateInWorkspace(workspace, ['--only', 'check/batch-', '--jobs', '1', '--temp-strict'], {
      LEAK_TARGET: 'batch-c.term',
    })
    assert.equal(strict.status, 1, `expected --temp-strict to fail on batch-c leak:\n${strict.combined}`)
    assert.match(strict.combined, /3 suites pass, 1 fail/)
    assert.match(strict.combined, /FAIL\s+check\/batch-c.*stray-batch-c\.tmp/)
    assert.match(strict.combined, /ok\s+check\/batch-a/)
    assert.match(strict.combined, /ok\s+check\/batch-b/)
    assert.match(strict.combined, /ok\s+check\/batch-d/)
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

// ---------------------------------------------------------------------------
// 4. 5-tier isolation: Tier 1 batches while Tier 3 stays in dedicated process
// ---------------------------------------------------------------------------
addTest('5-tier isolation: Tier 1 pure tree suites batch while Tier 3 CLI/call suites stay isolated', () => {
  const workspace = makeTempWorkspace('term-batch-tiers-')
  try {
    const invocationLog = path.join(workspace, 'tier-invocations.jsonl')
    writeMockLineCli(
      workspace,
      `
      import fs from 'node:fs'
      const args = process.argv.slice(2)
      const manifestIndex = args.indexOf('--manifest')
      const reportIndex = args.indexOf('--report-file')
      const manifestPath = manifestIndex >= 0 ? args[manifestIndex + 1] : ''
      const reportPath = reportIndex >= 0 ? args[reportIndex + 1] : ''
      const manifest = manifestPath ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : null
      const files = manifest ? manifest.files : [args[1]]
      fs.appendFileSync(${JSON.stringify(invocationLog)}, JSON.stringify({
        batched: Boolean(manifest),
        files,
      }) + '\\n')
      const events = [{ kind: 'run_start', schema: 1, total_files: files.length }]
      for (const file of files) {
        events.push({ kind: 'suite_end', file, name: file, status: 'pass', duration_ms: 4, message: '', discovered: 1, executed: 1, passed: 1, failed: 0, skipped: 0, broken: 0, cached: false })
      }
      events.push({ kind: 'run_end', schema: 1, status: 'pass', duration_ms: 8, message: '', discovered: files.length, executed: files.length, passed: files.length, failed: 0, skipped: 0, broken: 0, exit_code: 0 })
      if (reportPath) {
        fs.writeFileSync(reportPath, events.map(e => JSON.stringify(e)).join('\\n') + '\\n')
      }
      process.exit(0)
      `,
    )
    writeFileSync(path.join(workspace, 'test', 'check', 'iso-pure-1.term'), 'test <p1>\n  want hold, true\n')
    writeFileSync(path.join(workspace, 'test', 'check', 'iso-pure-2.term'), 'test <p2>\n  want hold, true\n')
    writeFileSync(path.join(workspace, 'test', 'call', 'iso-cli.term'), 'test <cli>\n  want hold, true\n')

    const run = runGateInWorkspace(workspace, ['--only', 'iso-', '--jobs', '1'])
    assert.equal(run.status, 0, `tier isolation run failed:\n${run.combined}`)
    assert.match(run.combined, /3 suites pass, 0 fail/)

    const records = readFileSync(invocationLog, 'utf8')
      .trim()
      .split('\n')
      .map(line => JSON.parse(line))
    const batchedRecords = records.filter(r => r.batched)
    const soloRecords = records.filter(r => !r.batched)
    assert.equal(batchedRecords.length, 1, `expected Tier 1 pure suites to run in 1 batch: ${JSON.stringify(records)}`)
    assert.equal(batchedRecords[0].files.length, 2)
    assert.equal(soloRecords.length, 1, `expected Tier 3 call/iso-cli to run in dedicated process: ${JSON.stringify(records)}`)
    assert.ok(soloRecords[0].files[0].includes('test/call/iso-cli.term'))
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

// ---------------------------------------------------------------------------
// 5. In-process tsx worker batching (--batch-scripts) with safe process.exit interception
// ---------------------------------------------------------------------------
addTest('tsx script batching: runs safe TypeScript suites in one warm worker with exit interception and per-suite TMPDIR', () => {
  const workspace = makeTempWorkspace('term-batch-tsx-')
  try {
    writeMockLineCli(workspace, `process.exit(0)`)
    const pidLog = path.join(workspace, 'tsx-worker-pids.jsonl')
    for (const index of [1, 2, 3]) {
      writeFileSync(
        path.join(workspace, 'test', 'compile', `ts-batch-${index}.ts`),
        `
        import fs from 'node:fs'
        fs.appendFileSync(${JSON.stringify(pidLog)}, JSON.stringify({ index: ${index}, pid: process.pid, tmp: process.env.TMPDIR }) + '\\n')
        console.log('${index} pass, 0 fail')
        ${index === 1 ? 'process.exit(0)' : ''}
        `,
      )
    }

    const run = runGateInWorkspace(workspace, ['--only', 'compile/ts-batch-', '--batch-scripts', '--jobs', '1'])
    assert.equal(run.status, 0, `tsx batching run failed:\n${run.combined}`)
    assert.match(run.combined, /3 suites pass, 0 fail/)

    const entries = readFileSync(pidLog, 'utf8')
      .trim()
      .split('\n')
      .map(line => JSON.parse(line))
    assert.equal(entries.length, 3, `expected 3 script runs, got ${entries.length}`)
    const uniquePids = new Set(entries.map(e => e.pid))
    const uniqueTmps = new Set(entries.map(e => e.tmp))
    assert.equal(uniquePids.size, 1, `expected all 3 scripts to share 1 warm tsx worker PID, got ${[...uniquePids].join(', ')}`)
    assert.equal(uniqueTmps.size, 3, 'expected each batched script to receive a distinct isolated TMPDIR')
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

// ---------------------------------------------------------------------------
// 6. TERM_JOBS_BUDGET clamping and child propagation
// ---------------------------------------------------------------------------
addTest('TERM_JOBS_BUDGET: clamps outer --jobs and propagates bounded budget to children', () => {
  const workspace = makeTempWorkspace('term-batch-budget-')
  try {
    const budgetLog = path.join(workspace, 'budgets.jsonl')
    writeMockLineCli(
      workspace,
      `
      import fs from 'node:fs'
      const args = process.argv.slice(2)
      const reportIndex = args.indexOf('--report-file')
      const reportPath = reportIndex >= 0 ? args[reportIndex + 1] : ''
      fs.appendFileSync(${JSON.stringify(budgetLog)}, JSON.stringify({
        budget: Number(process.env.TERM_JOBS_BUDGET ?? '0'),
      }) + '\\n')
      if (reportPath) {
        const file = args[1] ?? 'test/call/budget.term'
        fs.writeFileSync(reportPath, [
          JSON.stringify({ kind: 'run_start', schema: 1, total_files: 1 }),
          JSON.stringify({ kind: 'suite_end', file, name: file, status: 'pass', duration_ms: 2, message: '', discovered: 1, executed: 1, passed: 1, failed: 0, skipped: 0, broken: 0, cached: false }),
          JSON.stringify({ kind: 'run_end', schema: 1, status: 'pass', duration_ms: 2, message: '', discovered: 1, executed: 1, passed: 1, failed: 0, skipped: 0, broken: 0, exit_code: 0 }),
        ].join('\\n') + '\\n')
      }
      process.exit(0)
      `,
    )
    for (const index of [1, 2, 3]) {
      writeFileSync(path.join(workspace, 'test', 'call', `budget-${index}.term`), `test <b${index}>\n  want hold, true\n`)
    }

    const run = runGateInWorkspace(
      workspace,
      ['--only', 'call/budget-', '--jobs', '8'],
      { TERM_JOBS_BUDGET: '2' },
    )
    assert.equal(run.status, 0, `budget run failed:\n${run.combined}`)
    assert.match(run.combined, /with 2 jobs/, `expected --jobs 8 to clamp to 2 under TERM_JOBS_BUDGET=2:\n${run.combined}`)

    const records = readFileSync(budgetLog, 'utf8')
      .trim()
      .split('\n')
      .map(line => JSON.parse(line))
    assert.equal(records.length, 3)
    for (const record of records) {
      assert.ok(record.budget >= 1 && record.budget <= 1, `expected child budget 1 under 2 outer workers, got ${record.budget}`)
    }
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

// ---------------------------------------------------------------------------
// 7. LPT shard balancing + frozen --shard-manifest determinism + invalid shard exit 2
// ---------------------------------------------------------------------------
addTest('LPT sharding & frozen --shard-manifest: balances durations, guarantees exact partition, and stays deterministic', () => {
  const workspace = makeTempWorkspace('term-batch-shard-')
  try {
    writeMockLineCli(workspace, `process.exit(0)`)
    const durations: Record<string, number> = {
      'check/lpt-1': 100,
      'check/lpt-2': 90,
      'check/lpt-3': 40,
      'check/lpt-4': 35,
      'check/lpt-5': 20,
      'check/lpt-6': 15,
    }
    for (const name of Object.keys(durations)) {
      const stem = name.replace(/^check\//, '')
      writeFileSync(path.join(workspace, 'test', 'check', `${stem}.term`), `test <${stem}>\n  want hold, true\n`)
    }
    const gateDir = path.join(workspace, '.base', '@term', 'code', 'gate')
    mkdirSync(gateDir, { recursive: true })
    writeFileSync(path.join(gateDir, 'seconds.json'), JSON.stringify(durations, null, 2))

    const manifestPath = path.join(workspace, 'frozen-shards.json')
    const shardOutputs: string[][] = []
    for (let shard = 0; shard < 3; shard++) {
      const listed = runGateInWorkspace(workspace, [
        '--only',
        'check/lpt-',
        '--list',
        '--shard',
        `${shard}/3`,
        '--shard-manifest',
        manifestPath,
      ])
      assert.equal(listed.status, 0, `shard ${shard}/3 list failed:\n${listed.combined}`)
      const suites = listed.stdout
        .trim()
        .split('\n')
        .map(line => line.trim())
        .filter(Boolean)
      shardOutputs.push(suites)
    }

    assert.ok(existsSync(manifestPath), 'frozen shard manifest must be written atomically')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    assert.equal(manifest.schema, 1)
    assert.equal(manifest.algorithm, 'lpt')
    assert.equal(manifest.shardCount, 3)

    // Verify LPT load balance: greedy LPT gives [100, 90+15=105, 40+35+20=95] -> spread <= 10s
    const loads = manifest.shards.map((entry: { estimatedSeconds: number }) => entry.estimatedSeconds)
    const maxLoad = Math.max(...loads)
    const minLoad = Math.min(...loads)
    assert.ok(maxLoad - minLoad <= 15, `expected tight LPT balance, got loads=${JSON.stringify(loads)}`)

    // Verify exact partition: zero duplicates, zero omissions
    const union = shardOutputs.flat()
    assert.equal(union.length, 6, `expected 6 total suites across shards, got ${union.length}`)
    assert.equal(new Set(union).size, 6, 'shards must contain zero duplicate suites')
    for (const expectedName of Object.keys(durations)) {
      assert.ok(union.includes(expectedName), `missing suite ${expectedName} across shards`)
    }

    // Mutate seconds.json wildly and confirm frozen manifest stays 100% deterministic
    writeFileSync(
      path.join(gateDir, 'seconds.json'),
      JSON.stringify({ 'check/lpt-1': 1, 'check/lpt-6': 999 }, null, 2),
    )
    const rerunShard0 = runGateInWorkspace(workspace, [
      '--only',
      'check/lpt-',
      '--list',
      '--shard',
      '0/3',
      '--shard-manifest',
      manifestPath,
    ])
    assert.equal(rerunShard0.status, 0)
    const rerunSuites = rerunShard0.stdout
      .trim()
      .split('\n')
      .map(line => line.trim())
      .filter(Boolean)
    assert.deepEqual(rerunSuites, shardOutputs[0], 'frozen shard manifest must remain deterministic even after seconds.json changes')

    // Invalid shard index and mismatched manifest shard count must exit 2
    const badShard = runGateInWorkspace(workspace, ['--only', 'check/lpt-', '--list', '--shard', '3/3'])
    assert.equal(badShard.status, 2, `expected exit 2 on invalid shard 3/3:\n${badShard.combined}`)

    const mismatchShard = runGateInWorkspace(workspace, [
      '--only',
      'check/lpt-',
      '--list',
      '--shard',
      '0/2',
      '--shard-manifest',
      manifestPath,
    ])
    assert.equal(mismatchShard.status, 2, `expected exit 2 on shard count mismatch:\n${mismatchShard.combined}`)
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

let passed = 0
let failed = 0
for (const entry of tests) {
  try {
    await entry.run()
    passed += 1
    console.log(`PASS  ${entry.name}`)
  } catch (error) {
    failed += 1
    console.error(`FAIL  ${entry.name}`)
    console.error(error instanceof Error ? error.stack ?? error.message : String(error))
  }
}

console.log(`\nbatched-test-runner: ${passed} passed, ${failed} failed`)
if (failed > 0) {
  process.exit(1)
}
