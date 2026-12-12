// Verification suite for release emit-only multi-crate workspace, isolated native-build
// export/scan/binary discovery, parameterized EC2 Cargo tuning, launch.mjs cache telemetry,
// and critical-path port-build DAG scheduling + W/L/M metrics.
//
// All temporary fixtures live strictly inside `<repo>/tmp/`.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  collectEffectiveCargoFlags,
  discoverBuiltBinary,
  exportRustWorkspace,
  makeEmitStageDir,
  scanEmittedRustWorkspace,
  verifyCargoLockFile,
  verifyHostLineFreshness,
} from '../../task/term/native-build'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(HERE, '..', '..')
const LAUNCH_SCRIPT = path.join(REPO_ROOT, 'task', 'launch.mjs')

function sha256(content: Buffer | string): string {
  return createHash('sha256').update(content).digest('hex')
}

async function withTempDirectory(
  prefix: string,
  callback: (directory: string) => void | Promise<void>,
): Promise<void> {
  const scratchRoot = path.join(REPO_ROOT, 'tmp')
  mkdirSync(scratchRoot, { recursive: true })
  const directory = realpathSync(mkdtempSync(path.join(scratchRoot, prefix)))
  try {
    await callback(directory)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}

async function loadStage0(): Promise<any> {
  const pin = JSON.parse(readFileSync(path.join(REPO_ROOT, 'task', 'stage0.json'), 'utf8'))
  const bundle = path.join(os.homedir(), '.base', '@term', 'code', 'stage0', pin.id, 'compile.mjs')
  assert.equal(existsSync(bundle), true, `stage0 bundle missing at ${bundle}`)
  return import(pathToFileURL(bundle).href)
}

async function compileTermFile(
  stage0: any,
  relativeFile: string,
  workspaceDir: string,
  extraCheckTokens: string[] = [],
): Promise<any> {
  const fullPath = path.join(REPO_ROOT, relativeFile)
  process.env.TERM_STDLIB = path.join(REPO_ROOT, 'deck', 'base')
  const result = stage0.compile(
    { file: fullPath, text: readFileSync(fullPath, 'utf8') },
    { resolve: stage0.projectResolver(REPO_ROOT), leanOf: stage0.projectLeanOf(REPO_ROOT) },
  )
  assert.equal(
    result.ok,
    true,
    `${relativeFile} failed stage0 compile: ${(result.diagnostics ?? []).slice(0, 3).map((d: any) => d.message).join('; ')}`,
  )
  for (const token of extraCheckTokens) {
    assert.equal(
      result.typescript.includes(token),
      false,
      `${relativeFile} emitted unsubstituted bind hole ${token}`,
    )
  }
  const given = new Set<string>()
  const prelude = stage0.nativePrelude(result.program, 'node', (shimPath: string) => {
    if (!existsSync(shimPath)) return undefined
    const st = statSync(shimPath)
    const key = `${st.dev}:${st.ino}`
    if (given.has(key)) return ''
    given.add(key)
    return readFileSync(shimPath, 'utf8')
  })
  const baseName = relativeFile.replace(/[^A-Za-z0-9_-]+/g, '_')
  const outFile = path.join(workspaceDir, `${baseName}.ts`)
  writeFileSync(outFile, `${prelude ? `${prelude}\n` : ''}${result.typescript}`)
  return import(pathToFileURL(outFile).href)
}

// ---- 1. port-build.term critical-path DAG scheduler & W/L/M telemetry ----

test('port-build.term critical-path queue schedules heavy/deep chains first, suppresses duplicates, and stays deterministic 1-worker vs N-worker', async () => {
  await withTempDirectory('term-dag-cp-', async workspace => {
    const stage0 = await loadStage0()
    process.env.TERM_TEST_REPORT = '1'
    delete process.env.TERM_TASK_PROGRAM
    try {
      const mod = await compileTermFile(stage0, 'task/port-build.term', workspace, [
        '{total}',
        '{deps}',
        '{weights}',
        '{on-ready}',
        '{telemetry}',
      ])

      // Graph:
      //   0 (light-root-A, w=10)
      //   1 (light-root-B, w=10)
      //   2 (heavy-chain-base, w=50) -> 3 (heavy-chain-mid, w=200) -> 4 (rust-emit.term, w=600000)
      //   5 (light-leaf depending on 0, w=20)
      const deps: number[][] = [
        [],
        [],
        [],
        [2, 2], // intentional duplicate dependency edge to test dedupe
        [3],
        [0],
      ]
      const weights = [10, 10, 50, 200, 600000, 20]
      const readyLog: number[] = []
      const queue = mod.makeUnifiedDagQueue(6, deps, weights, (idx: number) => readyLog.push(idx))

      // Critical weights:
      //   cp[4] = 600000
      //   cp[3] = 600200
      //   cp[2] = 600250
      //   cp[0] = 30 (0 -> 5)
      //   cp[5] = 20
      //   cp[1] = 10
      assert.equal(queue.criticalWeights[2], 600250)
      assert.equal(queue.criticalWeights[3], 600200)
      assert.equal(queue.criticalWeights[4], 600000)
      assert.equal(queue.criticalWeights[0], 30)
      assert.equal(queue.criticalWeights[1], 10)
      assert.deepEqual([...readyLog].sort((a, b) => a - b), [0, 1, 2])

      // 1-worker execution using nextReady() + finish()
      const singleWorkerOrder: number[] = []
      while (!queue.done()) {
        const next = queue.nextReady()
        assert.ok(next >= 0, 'queue stalled before done')
        singleWorkerOrder.push(next)
        queue.finish(next)
        // Duplicate finish must be a safe no-op
        queue.finish(next)
      }

      // Heavy critical chain (2 -> 3 -> 4) MUST run ahead of light roots (0, 1) and leaf (5)!
      assert.deepEqual(singleWorkerOrder, [2, 3, 4, 0, 5, 1])

      // topoOrder() MUST match 1-worker critical-path ordering identically
      const topo = queue.topoOrder()
      assert.deepEqual(topo, singleWorkerOrder)

      // Simulated 3-worker execution: verify every dependency finishes strictly before its dependent,
      // every node runs exactly once, and heavy node 2 starts in wave 0 immediately.
      const multiQueue = mod.makeUnifiedDagQueue(6, deps, weights)
      const finishedAt = new Map<number, number>()
      const startedAt = new Map<number, number>()
      const inFlight: Array<{ node: number; doneAt: number }> = []
      const durations = [10, 10, 50, 200, 600, 20]
      let clock = 0

      while (!multiQueue.done()) {
        while (inFlight.length < 3) {
          const next = multiQueue.nextReady()
          if (next < 0) break
          startedAt.set(next, clock)
          inFlight.push({ node: next, doneAt: clock + durations[next]! })
        }
        assert.ok(inFlight.length > 0, '3-worker simulation deadlocked')
        inFlight.sort((a, b) => a.doneAt - b.doneAt || a.node - b.node)
        const done = inFlight.shift()!
        clock = done.doneAt
        finishedAt.set(done.node, clock)
        multiQueue.finish(done.node)
      }

      assert.equal(finishedAt.size, 6)
      assert.equal(startedAt.get(2), 0, 'critical-path root 2 must start at t=0')
      for (let node = 0; node < deps.length; node++) {
        for (const dep of new Set(deps[node])) {
          assert.ok(
            finishedAt.get(dep)! <= startedAt.get(node)!,
            `dependency ${dep} finished at ${finishedAt.get(dep)} after dependent ${node} started at ${startedAt.get(node)}`,
          )
        }
      }

      // W/L/M telemetry summary calculation
      const names = [
        'deck/base/a.term',
        'deck/base/b.term',
        'deck/compiler/base.term',
        'deck/compiler/mid.term',
        'deck/compiler/rust-emit.term',
        'deck/cli/leaf.term',
      ]
      const fakeTelemetry = {
        events: names.map((name, index) => ({
          index,
          name,
          bytes: (index + 1) * 1000,
          readyMs: 0,
          startedMs: startedAt.get(index) ?? 0,
          finishedMs: finishedAt.get(index) ?? durations[index]!,
          durationMs: durations[index]!,
        })),
        wallMs: () => clock,
      }
      const summary = mod.summarizeDagTelemetry(names, queue.deps, fakeTelemetry, 3)
      // Total work W = 10 + 10 + 50 + 200 + 600 + 20 = 890
      assert.equal(summary.workMs, 890)
      // Critical path L = 50 + 200 + 600 = 850
      assert.equal(summary.criticalPathMs, 850)
      assert.equal(summary.makespanMs, clock)
      assert.deepEqual(summary.criticalChain, [
        'deck/compiler/base.term',
        'deck/compiler/mid.term',
        'deck/compiler/rust-emit.term',
      ])
      assert.match(summary.lines[0], /term port-build --timings: W=890ms L=850ms M=850ms/)

      const merged = mod.mergeManifestTimings({ 'old/entry.term': 12 }, names, fakeTelemetry)
      assert.equal(merged['deck/compiler/rust-emit.term'], 600)
      assert.equal(merged['old/entry.term'], 12)
    } finally {
      delete process.env.TERM_TEST_REPORT
    }
  })
})

// ---- 2. task/launch.mjs env invalidation, absent probes, miss reason, stage0.compile ms ----

test('launch.mjs invalidates on build-affecting env vars and absent probes, logging exact miss reason and stage0.compile ms', async () => {
  await withTempDirectory('term-launch-telemetry-', workspace => {
    const fakeHome = path.join(workspace, 'home')
    const taskDirectory = path.join(workspace, 'task')
    mkdirSync(taskDirectory, { recursive: true })
    mkdirSync(path.join(workspace, 'deck', 'base'), { recursive: true })

    if (existsSync(path.join(REPO_ROOT, 'node_modules'))) {
      symlinkSync(path.join(REPO_ROOT, 'node_modules'), path.join(workspace, 'node_modules'))
    }

    const compileLog = path.join(workspace, 'compile-count.log')
    const entryFile = path.join(taskDirectory, 'probe.term')
    const optionalFile = path.join(taskDirectory, 'optional.term')
    writeFileSync(entryFile, 'probe-v1\n')

    const mockStage0Source = [
      'import { appendFileSync, existsSync, readFileSync } from "node:fs"',
      `const LOG = ${JSON.stringify(compileLog)}`,
      `const OPTIONAL = ${JSON.stringify(optionalFile)}`,
      'export function projectResolver() {',
      '  return (spec) => {',
      '    if (spec === "./optional" && existsSync(OPTIONAL)) {',
      '      return { file: OPTIONAL, text: readFileSync(OPTIONAL, "utf8") }',
      '    }',
      '    return undefined',
      '  }',
      '}',
      'export function projectLeanOf() {',
      '  return () => undefined',
      '}',
      'export function compile(input, options) {',
      '  appendFileSync(LOG, "compile\\n")',
      '  const opt = options.resolve("./optional", input.file)',
      '  const tag = `${input.text.trim()}:${opt ? opt.text.trim() : "none"}:${process.env.TERM_BUILD_MODE ?? "std"}:${process.env.NODE_ENV ?? "unset"}`',
      '  return {',
      '    ok: true,',
      '    program: [],',
      '    typescript: `console.log(${JSON.stringify(tag)})\\n`,',
      '    diagnostics: [],',
      '  }',
      '}',
      'export function nativePrelude() { return "" }',
      '',
    ].join('\n')

    const stage0Id = sha256(mockStage0Source)
    const stage0Folder = path.join(fakeHome, '.base', '@term', 'code', 'stage0', stage0Id)
    mkdirSync(stage0Folder, { recursive: true })
    writeFileSync(path.join(stage0Folder, 'compile.mjs'), mockStage0Source)
    writeFileSync(path.join(taskDirectory, 'stage0.json'), JSON.stringify({ id: stage0Id }, null, 2))

    const runLaunch = (extraEnv: Record<string, string | undefined> = {}) => {
      const env: Record<string, string | undefined> = {
        ...process.env,
        HOME: fakeHome,
        TERM_LAUNCH_TRACE: '1',
        TERM_BUILD_MODE: undefined,
        NODE_ENV: undefined,
        ...extraEnv,
      }
      for (const [key, value] of Object.entries(env)) {
        if (value === undefined) delete env[key]
      }
      return spawnSync(process.execPath, [LAUNCH_SCRIPT, 'probe'], {
        cwd: workspace,
        env,
        encoding: 'utf8',
      })
    }

    const compileCount = () =>
      existsSync(compileLog)
        ? readFileSync(compileLog, 'utf8').trim().split('\n').filter(Boolean).length
        : 0

    // 1. Cold run: logs manifest missing + stage0.compile=<ms>ms
    const run1 = runLaunch()
    assert.equal(run1.status, 0, `run1 failed: ${run1.stderr}`)
    assert.equal(run1.stdout.trim(), 'probe-v1:none:std:unset')
    assert.match(run1.stderr, /launch: cache miss for probe .* reason=manifest missing stage0\.compile=\d+(\.\d+)?ms/)
    assert.equal(compileCount(), 1)

    const manifestPath = path.join(workspace, '.base', '@term', 'code', 'task', 'probe', 'manifest.json')
    const manifest1 = JSON.parse(readFileSync(manifestPath, 'utf8'))
    assert.equal(typeof manifest1.compileMs, 'number')
    assert.ok(manifest1.absentProbes.includes(optionalFile), 'missing ./optional.term probe must be recorded')

    // 2. Non-build terminal env change must still hit cache
    const run2 = runLaunch({ TERM_PROGRAM: 'AnotherTerminal' })
    assert.equal(run2.status, 0, `run2 failed: ${run2.stderr}`)
    assert.match(run2.stderr, /launch: cache hit for probe/)
    assert.equal(compileCount(), 1)

    // 3. Build-affecting TERM_* env var change invalidates cache with exact miss reason
    const run3 = runLaunch({ TERM_BUILD_MODE: 'fast' })
    assert.equal(run3.status, 0, `run3 failed: ${run3.stderr}`)
    assert.equal(run3.stdout.trim(), 'probe-v1:none:fast:unset')
    assert.match(run3.stderr, /reason=env TERM_BUILD_MODE changed stage0\.compile=\d+(\.\d+)?ms/)
    assert.equal(compileCount(), 2)

    // 4. NODE_ENV change invalidates cache with exact miss reason
    const run4 = runLaunch({ TERM_BUILD_MODE: 'fast', NODE_ENV: 'production' })
    assert.equal(run4.status, 0, `run4 failed: ${run4.stderr}`)
    assert.equal(run4.stdout.trim(), 'probe-v1:none:fast:production')
    assert.match(run4.stderr, /reason=env NODE_ENV changed stage0\.compile=\d+(\.\d+)?ms/)
    assert.equal(compileCount(), 3)

    // 5. Creating a previously absent probed module invalidates cache with exact miss reason
    writeFileSync(optionalFile, 'opt-v1\n')
    const run5 = runLaunch({ TERM_BUILD_MODE: 'fast', NODE_ENV: 'production' })
    assert.equal(run5.status, 0, `run5 failed: ${run5.stderr}`)
    assert.equal(run5.stdout.trim(), 'probe-v1:opt-v1:fast:production')
    assert.match(run5.stderr, /reason=absent probe now exists: .*optional\.term stage0\.compile=\d+(\.\d+)?ms/)
    assert.equal(compileCount(), 4)
  })
})

// ---- 3. native-build.ts workspace export, recursive .rs scan, freshness, custom CARGO_TARGET_DIR ----

test('native-build.ts isolates EMIT_STAGE, checks freshness, scans crates/**/*.rs for leaks, exports full workspace, and resolves custom CARGO_TARGET_DIR', async () => {
  await withTempDirectory('term-native-build-unit-', workspace => {
    // 3a. Isolated per-run EMIT_STAGE directories inside tmp/
    const stageBase = path.join(workspace, 'emit-stages')
    const stageA = makeEmitStageDir(stageBase)
    const stageB = makeEmitStageDir(stageBase)
    assert.notEqual(stageA, stageB)
    assert.equal(existsSync(stageA), true)
    assert.equal(existsSync(stageB), true)

    // 3b. host/artifact-manifest.json freshness verification
    const fakeRoot = path.join(workspace, 'repo')
    mkdirSync(path.join(fakeRoot, 'host'), { recursive: true })
    mkdirSync(path.join(fakeRoot, '.base', '@term', 'code'), { recursive: true })
    const lineFile = path.join(fakeRoot, 'host', 'line.js')
    const portManifest = path.join(fakeRoot, '.base', '@term', 'code', 'port-build.json')
    writeFileSync(lineFile, 'console.log("line-v1")\n')
    writeFileSync(portManifest, '{"schema":3}\n')
    const lineHash = sha256(readFileSync(lineFile))
    const portHash = sha256(readFileSync(portManifest))

    // Missing manifest: ok in non-strict, rejected in strict
    assert.equal(verifyHostLineFreshness(fakeRoot, { strict: false }).ok, true)
    assert.equal(verifyHostLineFreshness(fakeRoot, { strict: true }).ok, false)

    // Fresh manifest passes
    const manifestPath = path.join(fakeRoot, 'host', 'artifact-manifest.json')
    writeFileSync(
      manifestPath,
      JSON.stringify({
        schema: 1,
        target: 'node-cli',
        portManifestHash: portHash,
        outputHashes: { 'host/line.js': lineHash },
        artifactHash: 'abc123def456',
      }),
    )
    const fresh = verifyHostLineFreshness(fakeRoot, { strict: true })
    assert.equal(fresh.ok, true)
    assert.equal(fresh.artifactHash, 'abc123def456')

    // Stale host/line.js fails
    writeFileSync(lineFile, 'console.log("line-v2")\n')
    const staleLine = verifyHostLineFreshness(fakeRoot, { strict: false })
    assert.equal(staleLine.ok, false)
    assert.match(staleLine.reason ?? '', /host\/line\.js does not match/)

    // Restore line.js, mutate port-build.json -> stale port fails
    writeFileSync(lineFile, 'console.log("line-v1")\n')
    writeFileSync(portManifest, '{"schema":3,"changed":true}\n')
    const stalePort = verifyHostLineFreshness(fakeRoot, { strict: false })
    assert.equal(stalePort.ok, false)
    assert.match(stalePort.reason ?? '', /stale relative to \.base\/@term\/code\/port-build\.json/)

    // 3c. Full multi-crate workspace export + recursive .rs scan
    const staged = path.join(workspace, 'staged-cargo')
    mkdirSync(path.join(staged, 'src'), { recursive: true })
    mkdirSync(path.join(staged, 'term_runtime', 'src'), { recursive: true })
    mkdirSync(path.join(staged, 'crates', 'u_foo', 'src'), { recursive: true })
    mkdirSync(path.join(staged, 'crates', 'u_foo', 'target', 'debug'), { recursive: true })
    mkdirSync(path.join(staged, 'target', 'release'), { recursive: true })

    writeFileSync(
      path.join(staged, 'Cargo.toml'),
      '[workspace]\nmembers = ["term_runtime", "crates/u_foo"]\nresolver = "2"\n\n[package]\nname = "term"\nversion = "0.1.0"\nedition = "2021"\n',
    )
    writeFileSync(
      path.join(staged, 'Cargo.lock'),
      'version = 3\n\n[[package]]\nname = "term"\nversion = "0.1.0"\n',
    )
    writeFileSync(path.join(staged, 'rust-toolchain.toml'), '[toolchain]\nchannel = "1.88.0"\n')
    writeFileSync(
      path.join(staged, 'src', 'main.rs'),
      [
        'static CONSOLE_FORWARDED: Vec<String> = vec![];',
        'fn console_call(task_name: &str) {',
        '  if task_name == "build" { u_foo::run_build(); }',
        '}',
        'fn main() {}',
      ].join('\n'),
    )
    writeFileSync(path.join(staged, 'term_runtime', 'Cargo.toml'), '[package]\nname = "term_runtime"\nversion = "0.1.0"\nedition = "2021"\n')
    writeFileSync(path.join(staged, 'term_runtime', 'src', 'lib.rs'), 'pub fn rt_ok() -> bool { true }\n')
    writeFileSync(path.join(staged, 'crates', 'u_foo', 'Cargo.toml'), '[package]\nname = "u_foo"\nversion = "0.1.0"\nedition = "2021"\n')
    writeFileSync(path.join(staged, 'crates', 'u_foo', 'src', 'lib.rs'), 'pub fn run_build() {}\n')
    // Stray file inside target/ must be ignored by both export and scan
    writeFileSync(path.join(staged, 'crates', 'u_foo', 'target', 'debug', 'ignored.rs'), 'const LEAK: &str = "/Users/dev/secret";\n')

    const cleanScan = scanEmittedRustWorkspace(staged)
    assert.equal(cleanScan.forwardedFound, true)
    assert.equal(cleanScan.armsFound, true)
    assert.deepEqual(cleanScan.forwarded, [])
    assert.deepEqual(cleanScan.nativeTasks, ['build'])
    assert.deepEqual(cleanScan.pathLeaks, [])
    assert.deepEqual(cleanScan.rsFiles, ['crates/u_foo/src/lib.rs', 'src/main.rs', 'term_runtime/src/lib.rs'])

    const exportedDir = path.join(workspace, 'exported-workspace')
    const exported = exportRustWorkspace(staged, exportedDir)
    assert.deepEqual(exported.workspaceMembers, ['crates/u_foo', 'term_runtime'])
    assert.equal(existsSync(path.join(exportedDir, 'Cargo.toml')), true)
    assert.equal(existsSync(path.join(exportedDir, 'Cargo.lock')), true)
    assert.equal(existsSync(path.join(exportedDir, 'rust-toolchain.toml')), true)
    assert.equal(existsSync(path.join(exportedDir, 'src', 'main.rs')), true)
    assert.equal(existsSync(path.join(exportedDir, 'term_runtime', 'src', 'lib.rs')), true)
    assert.equal(existsSync(path.join(exportedDir, 'crates', 'u_foo', 'src', 'lib.rs')), true)
    assert.equal(existsSync(path.join(exportedDir, 'crates', 'u_foo', 'target')), false)
    assert.equal(verifyCargoLockFile(exportedDir).ok, true)

    // Inject BOTH a leaked forwarded route and a leaked host path inside crates/u_foo/src/lib.rs
    writeFileSync(
      path.join(exportedDir, 'crates', 'u_foo', 'src', 'lib.rs'),
      [
        'pub static MODULE_CONSOLE_FORWARDED: Vec<String> = vec!["term secret-route".to_string()];',
        'pub const BAD_PATH: &str = "/Users/alice/private/checkout/file.term";',
      ].join('\n'),
    )
    const dirtyScan = scanEmittedRustWorkspace(exportedDir)
    assert.deepEqual(dirtyScan.forwarded, ['term secret-route'])
    assert.equal(dirtyScan.forwardedLocations[0]?.file, 'crates/u_foo/src/lib.rs')
    assert.equal(dirtyScan.pathLeaks.length, 1)
    assert.equal(dirtyScan.pathLeaks[0]?.file, 'crates/u_foo/src/lib.rs')
    assert.match(dirtyScan.pathLeaks[0]?.match ?? '', /\/Users\/alice\//)

    // 3d. Custom CARGO_TARGET_DIR binary discovery (Unix + Windows + JSON artifact stdout)
    const customTargetDir = path.join(workspace, 'custom-cargo-target')
    const unixBin = path.join(customTargetDir, 'aarch64-apple-darwin', 'release', 'term')
    const winBin = path.join(customTargetDir, 'x86_64-pc-windows-msvc', 'release', 'term.exe')
    mkdirSync(path.dirname(unixBin), { recursive: true })
    mkdirSync(path.dirname(winBin), { recursive: true })
    writeFileSync(unixBin, 'binary-arm64')
    writeFileSync(winBin, 'binary-win64')

    const foundUnix = discoverBuiltBinary({
      crateDir: exportedDir,
      packageName: 'term',
      target: 'aarch64-apple-darwin',
      profileDir: 'release',
      cargoTargetDir: customTargetDir,
    })
    assert.equal(foundUnix, unixBin)

    const foundWin = discoverBuiltBinary({
      crateDir: exportedDir,
      packageName: 'term',
      target: 'x86_64-pc-windows-msvc',
      profileDir: 'release',
      cargoTargetDir: customTargetDir,
    })
    assert.equal(foundWin, winBin)

    const jsonBin = path.join(workspace, 'json-target', 'term')
    mkdirSync(path.dirname(jsonBin), { recursive: true })
    writeFileSync(jsonBin, 'binary-json')
    const foundFromJson = discoverBuiltBinary({
      crateDir: exportedDir,
      packageName: 'term',
      target: 'aarch64-apple-darwin',
      messageJsonStdout: `${JSON.stringify({
        reason: 'compiler-artifact',
        target: { name: 'term', kind: ['bin'] },
        executable: jsonBin,
      })}\n`,
    })
    assert.equal(foundFromJson, jsonBin)

    const flags = collectEffectiveCargoFlags(
      { CARGO_BUILD_JOBS: '8', CARGO_TARGET_DIR: customTargetDir, TERM_RUST_MULTI_CRATE: '1' },
      exportedDir,
    )
    assert.equal(flags.cargo_build_jobs, '8')
    assert.equal(flags.target_dir, customTargetDir)
    assert.equal(flags.multi_crate, true)
    assert.equal(flags.single_crate, false)
  })
})

// ---- 4. building.term multi-crate workspace unlocked in emit-only mode ----

test('building.term unlocks self-contained multi-crate workspace in emit-only mode and honors TERM_RUST_SINGLE_CRATE=1', async () => {
  await withTempDirectory('term-building-emit-only-', async workspace => {
    const stage0 = await loadStage0()
    const mod = await compileTermFile(stage0, 'deck/cli/code/work/native/building.term', workspace)

    const baseUnit = 'struct BaseVal { x: i64 }\nfn get_base() -> i64 { BaseVal { x: 42 }.x }\n'
    const leafUnit = 'fn run() -> i64 { get_base() + 1 }\n'
    const mainUnit = [
      '// __TERM_RUNTIME_START__',
      'pub struct TermRuntimeStub;',
      '// __TERM_RUNTIME_END__',
      'include!("u_base.rs");',
      'include!("u_leaf.rs");',
    ].join('\n')

    // canPlanMultiCrate skips redundant planning when shared body has non-runtime code
    const cleanUnits = {
      main: 'main.rs',
      files: [
        { name: 'main.rs', text: mainUnit },
        { name: 'u_base.rs', text: baseUnit },
        { name: 'u_leaf.rs', text: leafUnit },
      ],
    }
    assert.equal(mod.canPlanMultiCrate(cleanUnits, false), true)

    const dirtyUnits = {
      main: 'main.rs',
      files: [
        { name: 'main.rs', text: `${mainUnit}\nfn shared_helper() -> i64 { 1 }\n` },
        { name: 'u_base.rs', text: baseUnit },
        { name: 'u_leaf.rs', text: leafUnit },
      ],
    }
    assert.equal(mod.canPlanMultiCrate(dirtyUnits, false), false)
    assert.equal(mod.canPlanMultiCrate(dirtyUnits, true), true)

    // Live buildNativeTyped under TERM_CARGO_EMIT_ONLY=1 with dev profile must still keep
    // term_runtime local inside the emitted project directory!
    const prevEmitOnly = process.env.TERM_CARGO_EMIT_ONLY
    const prevSingle = process.env.TERM_RUST_SINGLE_CRATE
    try {
      process.env.TERM_CARGO_EMIT_ONLY = '1'
      delete process.env.TERM_RUST_SINGLE_CRATE

      const multiOut = path.join(workspace, 'multi-out')
      const resMulti = mod.buildNativeTyped({
        source: '',
        target: 'rust',
        folder: multiOut,
        name: 'sample',
        entry: 'run',
        profile: 'dev',
        targetDir: '',
        unitMain: 'main.rs',
        unitFiles: [
          ['main.rs', mainUnit],
          ['u_base.rs', baseUnit],
          ['u_leaf.rs', leafUnit],
        ],
      })
      assert.equal(resMulti.ok, true, `multi emit-only failed: ${resMulti.reason}`)
      const projMulti = path.join(multiOut, 'sample-cargo')
      const cargoTomlMulti = readFileSync(path.join(projMulti, 'Cargo.toml'), 'utf8')
      assert.match(cargoTomlMulti, /\[workspace\]/)
      assert.match(cargoTomlMulti, /"term_runtime"/)
      assert.match(cargoTomlMulti, /term_runtime = \{ path = "term_runtime" \}/)
      assert.equal(existsSync(path.join(projMulti, 'term_runtime', 'Cargo.toml')), true)
      assert.equal(existsSync(path.join(projMulti, 'crates')), true)

      // Escape hatch: TERM_RUST_SINGLE_CRATE=1 emits single crate without crates/
      process.env.TERM_RUST_SINGLE_CRATE = '1'
      const singleOut = path.join(workspace, 'single-out')
      const resSingle = mod.buildNativeTyped({
        source: '',
        target: 'rust',
        folder: singleOut,
        name: 'sample',
        entry: 'run',
        profile: 'release',
        targetDir: '',
        unitMain: 'main.rs',
        unitFiles: [
          ['main.rs', mainUnit],
          ['u_base.rs', baseUnit],
          ['u_leaf.rs', leafUnit],
        ],
      })
      assert.equal(resSingle.ok, true, `single emit-only failed: ${resSingle.reason}`)
      const projSingle = path.join(singleOut, 'sample-cargo')
      const cargoTomlSingle = readFileSync(path.join(projSingle, 'Cargo.toml'), 'utf8')
      assert.equal(cargoTomlSingle.includes('[workspace]'), false)
      assert.equal(existsSync(path.join(projSingle, 'crates')), false)
    } finally {
      if (prevEmitOnly === undefined) delete process.env.TERM_CARGO_EMIT_ONLY
      else process.env.TERM_CARGO_EMIT_ONLY = prevEmitOnly
      if (prevSingle === undefined) delete process.env.TERM_RUST_SINGLE_CRATE
      else process.env.TERM_RUST_SINGLE_CRATE = prevSingle
    }
  })
})

// ---- 5. release-linux.term and release-windows.term parameterized EC2 Cargo limits ----

test('release-linux.term and release-windows.term parameterize Cargo jobs/codegen-units/opt-level, enable --timings, and copy multi-crate workspaces', async () => {
  await withTempDirectory('term-ec2-tuning-', async workspace => {
    const stage0 = await loadStage0()
    const linuxMod = await compileTermFile(stage0, 'task/release-linux.term', workspace, [
      '{from}',
      '{into}',
    ])
    const winMod = await compileTermFile(stage0, 'task/release-windows.term', workspace, [
      '{from}',
      '{into}',
    ])

    const savedEnv = {
      jobs: process.env.TERM_EC2_CARGO_JOBS,
      cgu: process.env.TERM_EC2_CODEGEN_UNITS,
      opt: process.env.TERM_EC2_OPT_LEVEL,
      timings: process.env.TERM_EC2_CARGO_TIMINGS,
    }

    try {
      // 5a. Default auto-scaled values (no hardcoded CARGO_BUILD_JOBS=2 or CARGO_BUILD_JOBS=4)
      delete process.env.TERM_EC2_CARGO_JOBS
      delete process.env.TERM_EC2_CODEGEN_UNITS
      delete process.env.TERM_EC2_OPT_LEVEL
      delete process.env.TERM_EC2_CARGO_TIMINGS

      const linuxAuto = linuxMod.buildScript('term', linuxMod.resolveLinuxCargoTuning())
      assert.equal(linuxAuto.includes('CARGO_BUILD_JOBS=2'), false, 'Linux must not hardcode CARGO_BUILD_JOBS=2')
      assert.match(linuxAuto, /nproc/)
      assert.match(linuxAuto, /CARGO_BUILD_JOBS="\$cargo_jobs"/)
      assert.match(linuxAuto, /CARGO_PROFILE_RELEASE_CODEGEN_UNITS="\$cargo_cgu"/)
      assert.match(linuxAuto, /--timings/)

      const winAuto = winMod.buildCommand('term-release', winMod.resolveWindowsCargoTuning())
      assert.equal(winAuto.includes('CARGO_BUILD_JOBS=4&&'), false, 'Windows must not hardcode CARGO_BUILD_JOBS=4')
      assert.match(winAuto, /CARGO_BUILD_JOBS=%NUMBER_OF_PROCESSORS%/)
      assert.match(winAuto, /CARGO_PROFILE_RELEASE_CODEGEN_UNITS=%NUMBER_OF_PROCESSORS%/)
      assert.match(winAuto, /--timings/)

      // 5b. Explicit env overrides
      process.env.TERM_EC2_CARGO_JOBS = '12'
      process.env.TERM_EC2_CODEGEN_UNITS = '16'
      process.env.TERM_EC2_OPT_LEVEL = '3'
      process.env.TERM_EC2_CARGO_TIMINGS = '0'

      const linuxCustom = linuxMod.buildScript('term', linuxMod.resolveLinuxCargoTuning())
      assert.match(linuxCustom, /cargo_jobs="12"/)
      assert.match(linuxCustom, /cargo_cgu="16"/)
      assert.match(linuxCustom, /CARGO_PROFILE_RELEASE_OPT_LEVEL=3/)
      assert.equal(linuxCustom.includes('--timings'), false)

      const winCustom = winMod.buildCommand('term-release', winMod.resolveWindowsCargoTuning())
      assert.match(winCustom, /set "CARGO_BUILD_JOBS=12"/)
      assert.match(winCustom, /set "CARGO_PROFILE_RELEASE_CODEGEN_UNITS=16"/)
      assert.match(winCustom, /set "CARGO_PROFILE_RELEASE_OPT_LEVEL=3"/)
      assert.equal(winCustom.includes('--timings'), false)

      // 5c. Multi-crate workspace upload preparation skips root and nested target/ dirs
      const srcWs = path.join(workspace, 'ws-src')
      mkdirSync(path.join(srcWs, 'src'), { recursive: true })
      mkdirSync(path.join(srcWs, 'term_runtime', 'src'), { recursive: true })
      mkdirSync(path.join(srcWs, 'crates', 'u_mod', 'src'), { recursive: true })
      mkdirSync(path.join(srcWs, 'crates', 'u_mod', 'target'), { recursive: true })
      mkdirSync(path.join(srcWs, 'target'), { recursive: true })
      writeFileSync(path.join(srcWs, 'Cargo.toml'), '[workspace]\n')
      writeFileSync(path.join(srcWs, 'src', 'main.rs'), 'fn main() {}\n')
      writeFileSync(path.join(srcWs, 'term_runtime', 'src', 'lib.rs'), 'pub fn ok() {}\n')
      writeFileSync(path.join(srcWs, 'crates', 'u_mod', 'src', 'lib.rs'), 'pub fn m() {}\n')
      writeFileSync(path.join(srcWs, 'crates', 'u_mod', 'target', 'junk.bin'), 'junk')
      writeFileSync(path.join(srcWs, 'target', 'junk.bin'), 'junk')

      const linuxDst = path.join(workspace, 'ws-linux-dst')
      const winDst = path.join(workspace, 'ws-win-dst')
      linuxMod.prepareCrateUpload(srcWs, linuxDst)
      winMod.prepareCrateUpload(srcWs, winDst)

      for (const dst of [linuxDst, winDst]) {
        assert.equal(existsSync(path.join(dst, 'term_runtime', 'src', 'lib.rs')), true)
        assert.equal(existsSync(path.join(dst, 'crates', 'u_mod', 'src', 'lib.rs')), true)
        assert.equal(existsSync(path.join(dst, 'target')), false)
        assert.equal(existsSync(path.join(dst, 'crates', 'u_mod', 'target')), false)
      }
    } finally {
      if (savedEnv.jobs === undefined) delete process.env.TERM_EC2_CARGO_JOBS
      else process.env.TERM_EC2_CARGO_JOBS = savedEnv.jobs
      if (savedEnv.cgu === undefined) delete process.env.TERM_EC2_CODEGEN_UNITS
      else process.env.TERM_EC2_CODEGEN_UNITS = savedEnv.cgu
      if (savedEnv.opt === undefined) delete process.env.TERM_EC2_OPT_LEVEL
      else process.env.TERM_EC2_OPT_LEVEL = savedEnv.opt
      if (savedEnv.timings === undefined) delete process.env.TERM_EC2_CARGO_TIMINGS
      else process.env.TERM_EC2_CARGO_TIMINGS = savedEnv.timings
    }
  })
})
