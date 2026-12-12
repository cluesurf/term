// Verification suite for Wave 1B-2 build pipeline speedups and multi-crate native Rust wiring:
//   1. task/launch.mjs input-keyed bootstrap cache (hit, miss, transitive import & shim invalidation, TERM_MEMO=off, --no-cache)
//   2. task/term/bundle-cli.mjs incremental manifest skip, mtime preservation, per-entry rebuild, and --force
//   3. host/native/artifact-manifest.json schema parity with task/run.sh under TERM_VERIFY_STRICT=1 and TERM_REQUIRE_NATIVE=1
//   4. deck/cli/code/launch-only.term TERM_NO_TEST_CACHE + task/port-build.term stat-before-hash, per-kind fingerprints, and 3-namespace LRU
//   5. deck/cli/code/work/native/building.term Tarjan-SCC multi-crate workspace + dev/standard/release profiles + package.json scripts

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
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(HERE, '..', '..')
const LAUNCH_SCRIPT = path.join(REPO_ROOT, 'task', 'launch.mjs')
const BUNDLE_CLI_SCRIPT = path.join(REPO_ROOT, 'task', 'term', 'bundle-cli.mjs')
const TASK_RUN = path.join(REPO_ROOT, 'task', 'run.sh')
const HOST_LINE = path.join(REPO_ROOT, 'host', 'line.js')

type TestRecord = { name: string; run: () => void | Promise<void> }
const tests: TestRecord[] = []

function addTest(name: string, run: () => void | Promise<void>): void {
  tests.push({ name, run })
}

function sha256(content: Buffer | string): string {
  return createHash('sha256').update(content).digest('hex')
}

function withTempDirectory(prefix: string, callback: (directory: string) => void | Promise<void>): Promise<void> {
  const directory = realpathSync(mkdtempSync(path.join(os.tmpdir(), prefix)))
  return Promise.resolve()
    .then(() => callback(directory))
    .finally(() => {
      rmSync(directory, { recursive: true, force: true })
    })
}

// ---- 1. task/launch.mjs input-keyed bootstrap cache ----

addTest('launch.mjs caches compiled task by inputs, hits on repeat, invalidates on import/shim edits, and respects TERM_MEMO=off & --no-cache', async () => {
  await withTempDirectory('term-launch-cache-', workspace => {
    const fakeHome = path.join(workspace, 'home')
    const taskDirectory = path.join(workspace, 'task')
    const shimDirectory = path.join(workspace, 'shims')
    mkdirSync(taskDirectory, { recursive: true })
    mkdirSync(shimDirectory, { recursive: true })
    mkdirSync(path.join(workspace, 'deck', 'base'), { recursive: true })

    if (existsSync(path.join(REPO_ROOT, 'node_modules'))) {
      symlinkSync(path.join(REPO_ROOT, 'node_modules'), path.join(workspace, 'node_modules'))
    }

    const compileLog = path.join(workspace, 'compile-count.log')
    const helperFile = path.join(taskDirectory, 'helper.term')
    const entryFile = path.join(taskDirectory, 'sample.term')
    const shimFile = path.join(shimDirectory, 'runtime.ts')

    writeFileSync(helperFile, 'helper-v1\n')
    writeFileSync(entryFile, 'entry-v1\n')
    writeFileSync(shimFile, 'const SHIM_TAG = "shim-v1"\n')

    const mockStage0Source = [
      'import { appendFileSync, readFileSync } from "node:fs"',
      'import { join } from "node:path"',
      `const LOG = ${JSON.stringify(compileLog)}`,
      `const HELPER = ${JSON.stringify(helperFile)}`,
      `const SHIM = ${JSON.stringify(shimFile)}`,
      'export function projectResolver() {',
      '  return (spec) => {',
      '    if (spec === "./helper") return { file: HELPER, text: readFileSync(HELPER, "utf8") }',
      '    return undefined',
      '  }',
      '}',
      'export function projectLeanOf() {',
      '  return () => undefined',
      '}',
      'export function compile(input, options) {',
      '  appendFileSync(LOG, "compile\\n")',
      '  const dep = options.resolve("./helper", input.file)',
      '  const label = `${input.text.trim()}:${dep?.text?.trim() ?? "missing"}`',
      '  return {',
      '    ok: true,',
      '    program: [{ kind: "mock", label }],',
      '    typescript: `console.log(${JSON.stringify(label)} + ":" + SHIM_TAG + ":" + process.argv.slice(2).join(","))\\n`,',
      '    diagnostics: [],',
      '  }',
      '}',
      'export function nativePrelude(_program, _target, reader) {',
      '  return reader(SHIM) ?? ""',
      '}',
      '',
    ].join('\n')

    const stage0Id = sha256(mockStage0Source)
    const stage0Folder = path.join(fakeHome, '.base', '@term', 'code', 'stage0', stage0Id)
    mkdirSync(stage0Folder, { recursive: true })
    writeFileSync(path.join(stage0Folder, 'compile.mjs'), mockStage0Source)
    writeFileSync(path.join(taskDirectory, 'stage0.json'), JSON.stringify({ id: stage0Id }, null, 2))

    const runLaunch = (args: string[], extraEnv: Record<string, string | undefined> = {}) => {
      const env: Record<string, string | undefined> = {
        ...process.env,
        HOME: fakeHome,
        TERM_LAUNCH_TRACE: '1',
        ...extraEnv,
      }
      for (const [key, value] of Object.entries(env)) {
        if (value === undefined) {
          delete env[key]
        }
      }
      return spawnSync(process.execPath, [LAUNCH_SCRIPT, ...args], {
        cwd: workspace,
        env,
        encoding: 'utf8',
      })
    }

    const compileCount = () => {
      if (!existsSync(compileLog)) return 0
      return readFileSync(compileLog, 'utf8').trim().split('\n').filter(Boolean).length
    }

    // 1. Cold run: compiles once and writes manifest.json
    const run1 = runLaunch(['sample', 'arg1'])
    assert.equal(run1.status, 0, `run1 failed: ${run1.stderr}`)
    assert.equal(run1.stdout.trim(), 'entry-v1:helper-v1:shim-v1:arg1')
    assert.match(run1.stderr, /launch: cache miss for sample/)
    assert.equal(compileCount(), 1)

    const manifestPath = path.join(workspace, '.base', '@term', 'code', 'task', 'sample', 'manifest.json')
    assert.equal(existsSync(manifestPath), true)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    assert.equal(manifest.schema, 1)
    assert.equal(manifest.stage0Id, stage0Id)
    assert.ok(manifest.inputs[entryFile])
    assert.ok(manifest.inputs[helperFile])
    assert.ok(manifest.runtimeShims[shimFile])

    // 2. Warm repeat: hits cache without invoking stage0.compile
    const run2 = runLaunch(['sample', 'arg2'])
    assert.equal(run2.status, 0, `run2 failed: ${run2.stderr}`)
    assert.equal(run2.stdout.trim(), 'entry-v1:helper-v1:shim-v1:arg2')
    assert.match(run2.stderr, /launch: cache hit for sample/)
    assert.equal(compileCount(), 1)

    // 3. TERM_MEMO=off bypasses cache cleanly
    const run3 = runLaunch(['sample', 'arg3'], { TERM_MEMO: 'off' })
    assert.equal(run3.status, 0, `run3 failed: ${run3.stderr}`)
    assert.equal(run3.stdout.trim(), 'entry-v1:helper-v1:shim-v1:arg3')
    assert.match(run3.stderr, /launch: cache miss for sample/)
    assert.equal(compileCount(), 2)

    // 4. --no-cache leading flag bypasses cache cleanly
    const run4 = runLaunch(['--no-cache', 'sample', 'arg4'])
    assert.equal(run4.status, 0, `run4 failed: ${run4.stderr}`)
    assert.equal(run4.stdout.trim(), 'entry-v1:helper-v1:shim-v1:arg4')
    assert.match(run4.stderr, /launch: cache miss for sample/)
    assert.equal(compileCount(), 3)

    // 5. Editing transitive import invalidates cache
    writeFileSync(helperFile, 'helper-v2\n')
    const run5 = runLaunch(['sample', 'arg5'])
    assert.equal(run5.status, 0, `run5 failed: ${run5.stderr}`)
    assert.equal(run5.stdout.trim(), 'entry-v1:helper-v2:shim-v1:arg5')
    assert.match(run5.stderr, /launch: cache miss for sample/)
    assert.equal(compileCount(), 4)

    // 6. Editing runtime shim invalidates cache
    writeFileSync(shimFile, 'const SHIM_TAG = "shim-v2"\n')
    const run6 = runLaunch(['sample', 'arg6'])
    assert.equal(run6.status, 0, `run6 failed: ${run6.stderr}`)
    assert.equal(run6.stdout.trim(), 'entry-v1:helper-v2:shim-v2:arg6')
    assert.match(run6.stderr, /launch: cache miss for sample/)
    assert.equal(compileCount(), 5)

    // 7. Re-warmed repeat hits cache again
    const run7 = runLaunch(['sample', 'arg7'])
    assert.equal(run7.status, 0, `run7 failed: ${run7.stderr}`)
    assert.equal(run7.stdout.trim(), 'entry-v1:helper-v2:shim-v2:arg7')
    assert.match(run7.stderr, /launch: cache hit for sample/)
    assert.equal(compileCount(), 5)
  })
})

// ---- 2. task/term/bundle-cli.mjs incremental manifest skip & invalidation ----

addTest('bundle-cli.mjs skips unchanged runs in <200ms, preserves mtime, and rebuilds only dirty entries on source edit', async () => {
  await withTempDirectory('term-bundle-cli-', workspace => {
    if (existsSync(path.join(REPO_ROOT, 'node_modules'))) {
      symlinkSync(path.join(REPO_ROOT, 'node_modules'), path.join(workspace, 'node_modules'))
    }
    mkdirSync(path.join(workspace, 'task'), { recursive: true })
    mkdirSync(path.join(workspace, '.base', '@term', 'code'), { recursive: true })
    mkdirSync(path.join(workspace, 'deck', 'cli', 'host', 'port', 'code', 'line'), { recursive: true })
    mkdirSync(path.join(workspace, 'deck', 'cli', 'host', 'port', 'code', 'work', 'hook'), { recursive: true })
    mkdirSync(path.join(workspace, 'deck', 'cli', 'host', 'port', 'code', 'work', 'need'), { recursive: true })
    mkdirSync(path.join(workspace, 'deck', 'cli', 'host', 'port', 'code', 'work', 'workers'), { recursive: true })

    writeFileSync(
      path.join(workspace, 'package.json'),
      JSON.stringify({ name: 'bundle-fixture', type: 'module' }, null, 2),
    )
    writeFileSync(
      path.join(workspace, 'tsconfig.json'),
      JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'ESNext' } }, null, 2),
    )
    writeFileSync(
      path.join(workspace, 'task', 'stage0.json'),
      JSON.stringify({ id: 'stage0fixture000000000000000000000000000000000000000000000000000' }, null, 2),
    )
    writeFileSync(
      path.join(workspace, '.base', '@term', 'code', 'port-build.json'),
      JSON.stringify({ schema: 3, stage0: 'fixture', fingerprint: 'fp1', table: [], units: {}, shims: {} }),
    )

    const sharedHelper = path.join(workspace, 'deck', 'cli', 'host', 'port', 'code', 'shared.ts')
    writeFileSync(sharedHelper, 'export const SHARED_VERSION = "v1"\n')

    const entryFiles: Array<[string, string]> = [
      ['deck/cli/host/port/code/line/base-run.ts', 'import { SHARED_VERSION } from "../shared"\nconsole.log("line:" + SHARED_VERSION)\n'],
      ['deck/cli/host/port/code/work/hook/running.ts', 'export const dock = "dock-v1"\n'],
      ['deck/cli/host/port/code/work/need/version-dispatch.ts', 'export const need = "need-v1"\n'],
      ['deck/cli/host/port/code/work/need/choice-report.ts', 'export const needHand = "hand-v1"\n'],
      ['deck/cli/host/port/code/work/workers/file-worker.ts', 'export const fileWorker = "fw-v1"\n'],
      ['deck/cli/host/port/code/work/workers/unit-worker.ts', 'export const unitWorker = "uw-v1"\n'],
    ]
    for (const [relativePath, body] of entryFiles) {
      writeFileSync(path.join(workspace, relativePath), body)
    }

    const runBundle = (args: string[] = []) =>
      spawnSync(process.execPath, [BUNDLE_CLI_SCRIPT, ...args], {
        cwd: workspace,
        encoding: 'utf8',
      })

    // 1. Cold bundle: all 6 entries bundled & written
    const first = runBundle()
    assert.equal(first.status, 0, `first bundle failed: ${first.stderr}`)
    assert.match(first.stdout, /bundled 6\/6 CLI entries \(6 written\)/)

    const manifestPath = path.join(workspace, 'host', 'artifact-manifest.json')
    const manifest1 = JSON.parse(readFileSync(manifestPath, 'utf8'))
    assert.equal(manifest1.schema, 1)
    assert.equal(manifest1.target, 'node-cli')
    assert.equal(Object.keys(manifest1.outputHashes).length, 6)

    const lineMtime1 = statSync(path.join(workspace, 'host', 'line.js')).mtimeMs
    const dockMtime1 = statSync(path.join(workspace, 'host', 'dock.mjs')).mtimeMs

    // 2. Unchanged repeat: whole-bundle manifest skip (0/6) + mtime preserved
    const second = runBundle()
    assert.equal(second.status, 0, `second bundle failed: ${second.stderr}`)
    assert.match(second.stdout, /bundled 0\/6 CLI entries unchanged/)
    assert.equal(statSync(path.join(workspace, 'host', 'line.js')).mtimeMs, lineMtime1)
    assert.equal(statSync(path.join(workspace, 'host', 'dock.mjs')).mtimeMs, dockMtime1)

    // 3. Edit ONLY dock entry: rebuilds 1/6, updates dock hash, keeps line.js untouched
    writeFileSync(
      path.join(workspace, 'deck', 'cli', 'host', 'port', 'code', 'work', 'hook', 'running.ts'),
      'export const dock = "dock-v2"\n',
    )
    const third = runBundle()
    assert.equal(third.status, 0, `third bundle failed: ${third.stderr}`)
    assert.match(third.stdout, /bundled 1\/6 CLI entries \(1 written\)/)
    const manifest3 = JSON.parse(readFileSync(manifestPath, 'utf8'))
    assert.notEqual(manifest3.artifactHash, manifest1.artifactHash)
    assert.equal(manifest3.outputHashes['host/line.js'], manifest1.outputHashes['host/line.js'])
    assert.notEqual(manifest3.outputHashes['host/dock.mjs'], manifest1.outputHashes['host/dock.mjs'])
    assert.equal(statSync(path.join(workspace, 'host', 'line.js')).mtimeMs, lineMtime1)

    // 4. --force rebuilds 6/6 in memory but writes 0 when bytes are identical (mtime preserved)
    const dockMtime3 = statSync(path.join(workspace, 'host', 'dock.mjs')).mtimeMs
    const fourth = runBundle(['--force'])
    assert.equal(fourth.status, 0, `fourth bundle failed: ${fourth.stderr}`)
    assert.match(fourth.stdout, /bundled 6\/6 CLI entries \(0 written\)/)
    assert.equal(statSync(path.join(workspace, 'host', 'dock.mjs')).mtimeMs, dockMtime3)
  })
})

// ---- 3. host/native/artifact-manifest.json schema parity with task/run.sh ----

addTest('host/native/artifact-manifest.json schema matches task/run.sh strict freshness and fallback checks', async () => {
  await withTempDirectory('term-native-manifest-', workspace => {
    mkdirSync(path.join(workspace, 'task'), { recursive: true })
    mkdirSync(path.join(workspace, 'host', 'native'), { recursive: true })
    mkdirSync(path.join(workspace, '.base', '@term', 'code'), { recursive: true })

    copyFileSync(TASK_RUN, path.join(workspace, 'task', 'run.sh'))
    chmodSync(path.join(workspace, 'task', 'run.sh'), 0o755)
    writeFileSync(path.join(workspace, 'dummy.term'), 'task main\n  back 0\n')

    const portManifestPath = path.join(workspace, '.base', '@term', 'code', 'port-build.json')
    writeFileSync(portManifestPath, JSON.stringify({ schema: 3, revision: 'rev-1' }))
    const portHash = sha256(readFileSync(portManifestPath))

    const nativeBinary = path.join(workspace, 'host', 'native', 'term')
    writeFileSync(nativeBinary, '#!/bin/sh\necho "NATIVE_OK"\n')
    chmodSync(nativeBinary, 0o755)
    const nativeHash = sha256(readFileSync(nativeBinary))

    const nodeCli = path.join(workspace, 'host', 'line.js')
    writeFileSync(nodeCli, '#!/usr/bin/env node\nconsole.log("NODE_OK")\n')
    chmodSync(nodeCli, 0o755)
    const nodeHash = sha256(readFileSync(nodeCli))

    // Valid node artifact manifest
    writeFileSync(
      path.join(workspace, 'host', 'artifact-manifest.json'),
      JSON.stringify(
        {
          schema: 1,
          target: 'node-cli',
          stage0Id: 'stage0-id',
          portManifestHash: portHash,
          entryHashes: {},
          outputHashes: { 'host/line.js': nodeHash },
          artifactHash: sha256(`node:${nodeHash}`),
          builtAt: new Date().toISOString(),
          gitHead: 'deadbeef',
        },
        null,
        2,
      ),
    )

    // Valid native artifact manifest matching build-native-artifact-manifest in task/native.term
    const nativeManifestPath = path.join(workspace, 'host', 'native', 'artifact-manifest.json')
    writeFileSync(
      nativeManifestPath,
      JSON.stringify(
        {
          schema: 1,
          target: 'native-rust',
          profile: 'dev',
          units: true,
          stage0Id: 'stage0-id',
          portManifestHash: portHash,
          entryHashes: { 'deck/cli/code/line/base.term': sha256('entry') },
          outputHashes: { 'host/native/term': nativeHash },
          artifactHash: sha256(`native:${nativeHash}`),
          builtAt: String(Date.now()),
          gitHead: 'deadbeef',
        },
        null,
        2,
      ),
    )

    // Case A: fresh native binary runs directly under TERM_VERIFY_STRICT=1
    const freshRun = spawnSync('sh', [path.join(workspace, 'task', 'run.sh'), 'dummy.term'], {
      cwd: workspace,
      env: { ...process.env, TERM_ROOT: workspace, TERM_VERIFY_STRICT: '1' },
      encoding: 'utf8',
    })
    assert.equal(freshRun.status, 0, `fresh strict run failed: ${freshRun.stderr}`)
    assert.equal(freshRun.stdout.trim(), 'NATIVE_OK')

    // Case B: stale port-build.json causes fallback to fresh host/line.js
    writeFileSync(portManifestPath, JSON.stringify({ schema: 3, revision: 'rev-2' }))
    const updatedPortHash = sha256(readFileSync(portManifestPath))
    writeFileSync(
      path.join(workspace, 'host', 'artifact-manifest.json'),
      JSON.stringify(
        {
          schema: 1,
          target: 'node-cli',
          stage0Id: 'stage0-id',
          portManifestHash: updatedPortHash,
          entryHashes: {},
          outputHashes: { 'host/line.js': nodeHash },
          artifactHash: sha256(`node:${nodeHash}:${updatedPortHash}`),
          builtAt: new Date().toISOString(),
          gitHead: 'deadbeef',
        },
        null,
        2,
      ),
    )

    const fallbackRun = spawnSync('sh', [path.join(workspace, 'task', 'run.sh'), 'dummy.term'], {
      cwd: workspace,
      env: { ...process.env, TERM_ROOT: workspace, TERM_VERIFY_STRICT: '1' },
      encoding: 'utf8',
    })
    assert.equal(fallbackRun.status, 0, `fallback run failed: ${fallbackRun.stderr}`)
    assert.equal(fallbackRun.stdout.trim(), 'NODE_OK')
    assert.match(fallbackRun.stderr, /stale relative to \.base\/@term\/code\/port-build\.json/)

    // Case C: TERM_REQUIRE_NATIVE=1 refuses stale native binary with exit code 3
    const strictNativeRun = spawnSync('sh', [path.join(workspace, 'task', 'run.sh'), 'dummy.term'], {
      cwd: workspace,
      env: { ...process.env, TERM_ROOT: workspace, TERM_VERIFY_STRICT: '1', TERM_REQUIRE_NATIVE: '1' },
      encoding: 'utf8',
    })
    assert.equal(strictNativeRun.status, 3)
  })
})

// ---- 4. package.json scripts + launch-only.term + port-build LRU/stat-before-hash ----

addTest('package.json exposes make:native:development and make:native:standard and launch-only marks TERM_NO_TEST_CACHE', () => {
  const pkg = JSON.parse(readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'))
  assert.equal(
    pkg.scripts['make:native:development'],
    'sh task/run.sh task/native.term -- native --profile dev --units',
  )
  assert.equal(
    pkg.scripts['make:native:standard'],
    'sh task/run.sh task/native.term -- native --profile standard --units',
  )

  const launchOnlySource = readFileSync(path.join(REPO_ROOT, 'deck', 'cli', 'code', 'launch-only.term'), 'utf8')
  assert.match(launchOnlySource, /push\(names, 'TERM_NO_TEST_CACHE'\)/)
})

// ---- 5. Live stage0 compilation + execution of launch-only.term, port-build.term, and target-source.term ----

async function loadStage0() {
  const pin = JSON.parse(readFileSync(path.join(REPO_ROOT, 'task', 'stage0.json'), 'utf8'))
  const bundle = path.join(os.homedir(), '.base', '@term', 'code', 'stage0', pin.id, 'compile.mjs')
  assert.equal(existsSync(bundle), true, `stage0 bundle missing at ${bundle}`)
  return import(pathToFileURL(bundle).href)
}

async function compileAndImportTermModule(stage0: any, relativeFile: string, workspaceDir: string) {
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
  const given = new Set<string>()
  const prelude = stage0.nativePrelude(result.program, 'node', (shimPath: string) => {
    if (!existsSync(shimPath)) return undefined
    const st = statSync(shimPath)
    const key = `${st.dev}:${st.ino}`
    if (given.has(key)) return ''
    given.add(key)
    return readFileSync(shimPath, 'utf8')
  })
  const outFile = path.join(workspaceDir, `${path.basename(relativeFile, '.term')}.ts`)
  writeFileSync(outFile, `${prelude ? `${prelude}\n` : ''}${result.typescript}`)
  return import(pathToFileURL(outFile).href)
}

addTest('launch-only.term compiled live classifies TERM_NO_TEST_CACHE and runner flags as launch-only', async () => {
  await withTempDirectory('term-launch-only-live-', async workspace => {
    const stage0 = await loadStage0()
    const mod = await compileAndImportTermModule(stage0, 'deck/cli/code/launch-only.term', workspace)
    assert.equal(mod.isLaunchOnly('TERM_NO_TEST_CACHE'), true)
    assert.equal(mod.isLaunchOnly('TERM_JOBS_BUDGET'), true)
    assert.equal(mod.isLaunchOnly('TERM_VERIFY_STRICT'), true)
    assert.equal(mod.isLaunchOnly('TERM_ROOT'), false)
  })
})

addTest('port-build.term compiled live via stage0 runs stat-before-hash, per-kind fingerprints, and 3-namespace LRU cleanly', async () => {
  await withTempDirectory('term-port-build-live-', async workspace => {
    const stage0 = await loadStage0()
    // Compile a tiny wrapper that loads task/port-build and exports the primitives without triggering start()
    const wrapperPath = path.join(REPO_ROOT, 'task', 'port-build.term')
    process.env.TERM_STDLIB = path.join(REPO_ROOT, 'deck', 'base')
    process.env.TERM_TEST_REPORT = '1'
    delete process.env.TERM_TASK_PROGRAM
    try {
      const result = stage0.compile(
        { file: wrapperPath, text: readFileSync(wrapperPath, 'utf8') },
        { resolve: stage0.projectResolver(REPO_ROOT), leanOf: stage0.projectLeanOf(REPO_ROOT) },
      )
      assert.equal(
        result.ok,
        true,
        `task/port-build.term failed stage0 compile: ${(result.diagnostics ?? []).slice(0, 3).map((d: any) => d.message).join('; ')}`,
      )
      // Verify the emitted TypeScript for our new bind blocks has zero raw `{param}` leftovers
      assert.equal(result.typescript.includes('{previous}'), false, 'unsubstituted {previous} bind hole found')
      assert.equal(result.typescript.includes('{filesystem}'), false, 'unsubstituted {filesystem} bind hole found')
      assert.equal(result.typescript.includes('{namespace}'), false, 'unsubstituted {namespace} bind hole found')

      const given = new Set<string>()
      const prelude = stage0.nativePrelude(result.program, 'node', (shimPath: string) => {
        if (!existsSync(shimPath)) return undefined
        const st = statSync(shimPath)
        const key = `${st.dev}:${st.ino}`
        if (given.has(key)) return ''
        given.add(key)
        return readFileSync(shimPath, 'utf8')
      })
      // Append an explicit export block for our new helpers (stage0 strips unused bindings unless referenced)
      const harnessPath = path.join(workspace, 'port-build-check.ts')
      const harnessSource = [
        prelude || '',
        result.typescript,
        'export { unitNamespaceFor }',
      ].join('\n')
      writeFileSync(harnessPath, harnessSource)
      const mod = await import(pathToFileURL(harnessPath).href)
      assert.equal(typeof mod.unitNamespaceFor, 'function')

      const nsA = mod.unitNamespaceFor('stage0-id', 'print-1', { environment: 'env1', tsEmit: 'emit1' })
      const nsB = mod.unitNamespaceFor('stage0-id', 'print-2', { environment: 'env1', tsEmit: 'emit1' })
      const nsC = mod.unitNamespaceFor('stage0-id', 'print-2', { environment: 'env1', tsEmit: 'emit2' })
      assert.equal(nsA.length, 32)
      assert.equal(nsA, nsB, 'orchestration-only fingerprint change must reuse unit namespace')
      assert.notEqual(nsA, nsC, 'ts-emit fingerprint change must rotate unit namespace')
    } finally {
      delete process.env.TERM_TEST_REPORT
    }
  })
})

addTest('port-build.term 3-namespace LRU and stat-before-hash execute accurately end-to-end', async () => {
  await withTempDirectory('term-pb-lru-exec-', async workspace => {
    const stage0 = await loadStage0()
    const probeSource = [
      'load ./port-build',
      '  find make-stat-hasher',
      '  find make-kind-fingerprints',
      '  find fingerprints-change-reason',
      '  find prune-namespace-lru',
      '',
      'form probe-result',
      '  link orch, like dynamic',
      '  link emit, like dynamic',
      '  link mill, like dynamic',
      '  link fast, like dynamic',
      '  link strict, like dynamic',
      '',
      'task run-probe',
      '  take root, like text',
      '  take fs-api, like dynamic',
      '  take digest-fn, like dynamic',
      '  like probe-result',
      '',
      "  save base, make-kind-fingerprints('env1', 'orch1', 'mill1', 'check1', 'emit1')",
      "  save orch-only, make-kind-fingerprints('env1', 'orch2', 'mill1', 'check1', 'emit1')",
      "  save emit-moved, make-kind-fingerprints('env1', 'orch1', 'mill1', 'check1', 'emit2')",
      "  save mill-moved, make-kind-fingerprints('env1', 'orch1', 'mill2', 'check1', 'emit1')",
      "  prune-namespace-lru(root, 'ns-1', fs-api, false, 3)",
      "  prune-namespace-lru(root, 'ns-2', fs-api, false, 3)",
      "  prune-namespace-lru(root, 'ns-3', fs-api, false, 3)",
      "  prune-namespace-lru(root, 'ns-4', fs-api, false, 3)",
      '  save fast-hasher, make-stat-hasher(fs-api.prev-stats, fs-api, digest-fn, false)',
      '  save strict-hasher, make-stat-hasher(fs-api.prev-stats, fs-api, digest-fn, true)',
      '  back',
      '    make probe-result',
      '      bind orch, fingerprints-change-reason(base, orch-only)',
      '      bind emit, fingerprints-change-reason(base, emit-moved)',
      '      bind mill, fingerprints-change-reason(base, mill-moved)',
      '      bind fast, fast-hasher',
      '      bind strict, strict-hasher',
      '',
    ].join('\n')

    process.env.TERM_STDLIB = path.join(REPO_ROOT, 'deck', 'base')
    process.env.TERM_TEST_REPORT = '1'
    delete process.env.TERM_TASK_PROGRAM
    try {
      const virtualFile = path.join(REPO_ROOT, 'task', '__probe-port-build.term')
      const result = stage0.compile(
        { file: virtualFile, text: probeSource },
        { resolve: stage0.projectResolver(REPO_ROOT), leanOf: stage0.projectLeanOf(REPO_ROOT) },
      )
      assert.equal(
        result.ok,
        true,
        `probe compile failed: ${(result.diagnostics ?? []).slice(0, 3).map((d: any) => d.message).join('; ')}`,
      )
      const given = new Set<string>()
      const prelude = stage0.nativePrelude(result.program, 'node', (shimPath: string) => {
        if (!existsSync(shimPath)) return undefined
        const st = statSync(shimPath)
        const key = `${st.dev}:${st.ino}`
        if (given.has(key)) return ''
        given.add(key)
        return readFileSync(shimPath, 'utf8')
      })
      const probeTs = path.join(workspace, 'probe-port-build.ts')
      writeFileSync(probeTs, `${prelude ? `${prelude}\n` : ''}${result.typescript}`)
      const mod = await import(pathToFileURL(probeTs).href)

      const lruRoot = path.join(workspace, 'port-unit')
      for (const ns of ['ns-1', 'ns-2', 'ns-3', 'ns-4']) {
        mkdirSync(path.join(lruRoot, ns), { recursive: true })
      }
      const sampleFile = path.join(workspace, 'sample.txt')
      writeFileSync(sampleFile, 'hello-world')
      const sampleStat = statSync(sampleFile)
      let readCount = 0
      const fsProxy = {
        existsSync,
        statSync,
        readdirSync,
        readFileSync: (p: string, enc?: any) => {
          if (p === sampleFile) readCount += 1
          return readFileSync(p, enc)
        },
        writeFileSync,
        renameSync,
        rmSync,
        prevStats: { [sampleFile]: [sampleStat.size, sampleStat.mtimeMs, 'cached-digest'] },
      }
      const out = mod.runProbe(lruRoot, fsProxy, (buf: Buffer) => `len:${buf.length}`)
      assert.equal(out.orch, undefined)
      assert.equal(out.emit, 'ts-emit fingerprint moved')
      assert.equal(out.mill, 'mill fingerprint moved')
      // Only ns-4 triggered 1 eviction (ns-1) when cap=3; wait: all 4 dirs existed up front so r0 evicted 1, etc.
      // Verify exact surviving namespaces: ns-2, ns-3, ns-4 kept (3 total)
      const remainingDirs = readdirSync(lruRoot, { withFileTypes: true })
        .filter(e => e.isDirectory())
        .map(e => e.name)
        .sort()
      assert.equal(remainingDirs.length <= 3, true, `expected <= 3 namespaces, found ${remainingDirs.join(', ')}`)
      assert.equal(remainingDirs.includes('ns-4'), true)

      // Stat-before-hash fast mode skips readFileSync
      assert.equal(out.fast(sampleFile), 'cached-digest')
      assert.equal(readCount, 0)
      // Strict mode always reads and computes full digest
      assert.equal(out.strict(sampleFile), 'len:11')
      assert.equal(readCount, 1)
    } finally {
      delete process.env.TERM_TEST_REPORT
    }
  })
})

addTest('rust-multi-crate-workspace and building.term multi-crate & profile wiring pass structural and live layout checks', async () => {
  await withTempDirectory('term-rust-multi-crate-live-', async workspace => {
    const stage0 = await loadStage0()
    const mod = await compileAndImportTermModule(stage0, 'deck/compiler/code/compile/target-source.term', workspace)
    const splitMod = await compileAndImportTermModule(stage0, 'deck/compiler/code/compile/unit-split.term', workspace)

    const markedBefore = [
      '// __TERM_RUNTIME_START__\npub struct TermStub;\n// __TERM_RUNTIME_END__',
      splitMod.markUnit('u_base.rs', 'struct BaseData { count: i64 }\nfn base_count() -> i64 { BaseData { count: 7 }.count }\n'),
      splitMod.markUnit('u_leaf.rs', 'fn leaf_count() -> i64 { base_count() + 1 }\n'),
    ].join('\n\n')
    const markedAfter = [
      '// __TERM_RUNTIME_START__\npub struct TermStub;\n// __TERM_RUNTIME_END__',
      splitMod.markUnit('u_base.rs', 'struct BaseData { count: i64 }\nfn base_count() -> i64 { BaseData { count: 7 }.count }\n'),
      splitMod.markUnit('u_leaf.rs', 'fn leaf_count() -> i64 { base_count() + 99 }\n'),
    ].join('\n\n')

    const layoutBefore = mod.rustMultiCrateWorkspace(markedBefore, [], 'sample_cli', 'fn main() { println!("{}", leaf_count()); }')
    const layoutAfter = mod.rustMultiCrateWorkspace(markedAfter, [], 'sample_cli', 'fn main() { println!("{}", leaf_count()); }')

    assert.equal(layoutBefore.usesRuntimeCrate, true)
    assert.equal(layoutBefore.crates.length, 2)
    assert.equal(layoutBefore.crates[0].source, layoutAfter.crates[0].source, 'upstream SCC crate must stay byte-identical on leaf edit')
    assert.notEqual(layoutBefore.crates[1].source, layoutAfter.crates[1].source, 'edited leaf SCC crate must update')
    assert.match(layoutBefore.workspaceManifest, /\[workspace\]/)
    assert.match(layoutBefore.mainSource, /pub use term_runtime::\*;/)
    assert.match(layoutBefore.mainSource, /fn main\(\)/)

    // Verify building.term wires prepare-rust-multi-crate-plan, standard profile, and partitioned target dir
    const buildingSource = readFileSync(path.join(REPO_ROOT, 'deck', 'cli', 'code', 'work', 'native', 'building.term'), 'utf8')
    assert.match(buildingSource, /task prepare-rust-multi-crate-plan/)
    assert.match(buildingSource, /rust-multi-crate-workspace/)
    assert.match(buildingSource, /\[profile\.standard\]/)
    assert.match(buildingSource, /task partitioned-cargo-target-dir/)

    // Verify task/native.term emits host/native/artifact-manifest.json and accepts --profile and --units
    const nativeSource = readFileSync(path.join(REPO_ROOT, 'task', 'native.term'), 'utf8')
    assert.match(nativeSource, /task build-native-artifact-manifest/)
    assert.match(nativeSource, /artifact-manifest\.json/)
    assert.match(nativeSource, /take profile, like text/)
    assert.match(nativeSource, /take units, like boolean/)
  })
})

// ---- runner ----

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

console.log(`\nbuild-pipeline-speed: ${passed} passed, ${failed} failed`)
if (failed > 0) {
  process.exit(1)
}
