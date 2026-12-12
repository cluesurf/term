// Verification suite for Release Driver Speed Wave 1C (#01, #04-#06, #09, #16, #25, #27, #28, #30):
//   1. Precompiled release driver (`task/term/bundle-release.mjs` -> `host/release.mjs` + `host/release-manifest.json`),
//      fast unchanged cache skip, and CLI / subprocess dispatch (`release`, `promote`, `push`, `linux`, `windows`).
//   2. Immutable sealed `candidate.json` + zero-compile `promote` digest verification (rejects tampered tarball,
//      rejects missing/pending `clean_proof`, rejects incomplete platform set, passes valid candidate with 0 compiler/Cargo calls,
//      records monotonic JSONL trace).
//   3. Deterministic tarball reproducibility (`task/release-pack.term`: identical SHA-256 across different creation orders
//      and mtimes, preserved executable bits on unpack via `tar -xzf`, post-binary home/leak scan refusal).
//   4. Canonical `built[]` platform ordering regardless of async completion order + non-blocking async macOS & remote split
//      + single atomic `warm-stdlib-cache` producer.
//   5. Isolated `test/call/self-release.term` `--from` / `TERM_SELF_RELEASE_FROM` payload override + isolated `TMPDIR`.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { describe, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(HERE, '..', '..')
const BUNDLE_RELEASE_SCRIPT = path.join(REPO_ROOT, 'task', 'term', 'bundle-release.mjs')
const RELEASE_DRIVER = path.join(REPO_ROOT, 'host', 'release.mjs')
const RELEASE_MANIFEST = path.join(REPO_ROOT, 'host', 'release-manifest.json')
const STAGE_APP = path.join(REPO_ROOT, '.base', '@term', 'code', 'release-driver-stage', 'app.mjs')

const CANONICAL_PLATFORMS = [
  'darwin-arm64',
  'darwin-x64',
  'linux-x64',
  'linux-arm64',
  'windows-x64',
] as const

function sha256Hex(content: Buffer | string): string {
  return createHash('sha256').update(content).digest('hex')
}

function sha256Prefixed(content: Buffer | string): string {
  return `sha256:${sha256Hex(content)}`
}

function resolveNativeBin(): string {
  const localNative = path.join(REPO_ROOT, 'host', 'native', process.platform === 'win32' ? 'term.exe' : 'term')
  if (existsSync(localNative)) {
    return localNative
  }
  const siblingNative = path.resolve(
    REPO_ROOT,
    '..',
    '..',
    'term',
    'host',
    'native',
    process.platform === 'win32' ? 'term.exe' : 'term',
  )
  if (existsSync(siblingNative)) {
    return siblingNative
  }
  return ''
}

function resolveLineJs(): string {
  const localLine = path.join(REPO_ROOT, 'host', 'line.js')
  if (existsSync(localLine)) {
    return localLine
  }
  const siblingLine = path.resolve(REPO_ROOT, '..', '..', 'term', 'host', 'line.js')
  if (existsSync(siblingLine)) {
    return siblingLine
  }
  const explicit = (process.env.TERM_LINE_JS ?? '').trim()
  if (explicit !== '' && existsSync(explicit)) {
    return explicit
  }
  return ''
}

function withTempDirectory(prefix: string, callback: (directory: string) => void | Promise<void>): Promise<void> {
  const scratchRoot = path.join(REPO_ROOT, 'tmp')
  mkdirSync(scratchRoot, { recursive: true })
  const directory = realpathSync(mkdtempSync(path.join(scratchRoot, prefix)))
  return Promise.resolve()
    .then(() => callback(directory))
    .finally(() => {
      rmSync(directory, { recursive: true, force: true })
    })
}

function ensureBundledDriver(): { elapsedMs: number; stdout: string } {
  const nativeBin = resolveNativeBin()
  const lineJs = resolveLineJs()
  const environment: NodeJS.ProcessEnv = {
    ...process.env,
    TERM_ROOT: REPO_ROOT,
  }
  if (nativeBin !== '') {
    environment.TERM_NATIVE_BIN = nativeBin
  } else if (lineJs !== '' && !existsSync(path.join(REPO_ROOT, 'host', 'line.js'))) {
    environment.TERM_LINE_JS = lineJs
  }
  const started = performance.now()
  const ran = spawnSync(process.execPath, [BUNDLE_RELEASE_SCRIPT], {
    cwd: REPO_ROOT,
    env: environment,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  const elapsedMs = performance.now() - started
  assert.equal(
    ran.status,
    0,
    `bundle-release.mjs failed (exit ${ran.status}):\n${ran.stdout ?? ''}\n${ran.stderr ?? ''}`,
  )
  return { elapsedMs, stdout: ran.stdout ?? '' }
}

function createSyntheticCandidate(
  candidateDirectory: string,
  options?: {
    version?: string
    cleanProofStatus?: string
    cleanProofDigest?: string
    platforms?: readonly string[]
  },
): {
  candidateFile: string
  version: string
  tarballs: Record<string, string>
} {
  const version = options?.version ?? '3.5.0'
  const platforms = options?.platforms ?? CANONICAL_PLATFORMS
  const cleanProofStatus = options?.cleanProofStatus ?? 'passed'
  const cleanProofDigest = options?.cleanProofDigest ?? sha256Prefixed('clean-proof-evidence-v1')

  mkdirSync(candidateDirectory, { recursive: true })
  const tarballs: Record<string, string> = {}
  const built = platforms.map((platformName) => {
    const fileName = `term-${platformName}.tar.gz`
    const filePath = path.join(candidateDirectory, fileName)
    const payloadBytes = Buffer.from(`synthetic-release-tarball:${version}:${platformName}\n`, 'utf8')
    writeFileSync(filePath, payloadBytes)
    tarballs[platformName] = filePath
    return {
      platform: platformName,
      file: filePath,
      relative_file: fileName,
      digest: sha256Prefixed(payloadBytes),
      bytes: payloadBytes.length,
    }
  })

  const sources = [`term-source-rust-${version}.tar.gz`, `term-source-ts-${version}.tar.gz`].map((name) => {
    const filePath = path.join(candidateDirectory, name)
    const payloadBytes = Buffer.from(`synthetic-source-tarball:${name}\n`, 'utf8')
    writeFileSync(filePath, payloadBytes)
    return {
      name,
      file: filePath,
      relative_file: name,
      digest: sha256Prefixed(payloadBytes),
      bytes: payloadBytes.length,
    }
  })

  const commitSha = '0123456789abcdef0123456789abcdef01234567'
  const complete =
    platforms.length === CANONICAL_PLATFORMS.length &&
    CANONICAL_PLATFORMS.every((name, index) => platforms[index] === name)

  const sealInput = {
    schema: 1,
    package: '@term/code',
    version,
    commit_sha: commitSha,
    built: built.map((entry) => ({
      platform: entry.platform,
      relative_file: entry.relative_file,
      digest: entry.digest,
      bytes: entry.bytes,
    })),
    sources: sources.map((entry) => ({
      name: entry.name,
      relative_file: entry.relative_file,
      digest: entry.digest,
      bytes: entry.bytes,
    })),
  }

  const candidateDigest = sha256Prefixed(JSON.stringify(sealInput))
  const candidateRecord = {
    schema: 1,
    immutable: true,
    request_id: '20261212T000000Z-test-000001',
    package: '@term/code',
    version,
    commit_sha: commitSha,
    dirty: false,
    created_at: '2026-12-12T00:00:00.000Z',
    dry: true,
    complete,
    driver: {
      program_file: RELEASE_DRIVER,
      node_version: process.version,
    },
    cli_manifest_digest: sha256Hex('cli-manifest'),
    stdlib_cache_entries: 42,
    built,
    sources,
    checks: {
      payload_gate: 'pass',
      smoke: 'pass',
      forwarded_routes: 0,
      release_user: 'pass',
      self_release: 'pass',
    },
    clean_proof: {
      status: cleanProofStatus,
      digest: cleanProofDigest,
    },
    candidate_digest: candidateDigest,
  }

  const candidateFile = path.join(candidateDirectory, 'candidate.json')
  writeFileSync(candidateFile, `${JSON.stringify(candidateRecord, null, 2)}\n`, 'utf8')
  writeFileSync(
    path.join(candidateDirectory, 'release.json'),
    `${JSON.stringify({ package: '@term/code', version, built, sources }, null, 2)}\n`,
    'utf8',
  )

  return { candidateFile, version, tarballs }
}

describe('Release Driver Speed Wave 1C', () => {
  test('#09 bundle-release.mjs builds host/release.mjs, caches hits cleanly, and dispatches all subcommands', () => {
    ensureBundledDriver()

    assert.ok(existsSync(RELEASE_DRIVER), 'host/release.mjs must exist after bundle:release')
    assert.ok(existsSync(RELEASE_MANIFEST), 'host/release-manifest.json must exist after bundle:release')

    const manifest = JSON.parse(readFileSync(RELEASE_MANIFEST, 'utf8'))
    assert.equal(manifest.schema, 1)
    assert.equal(manifest.target, 'node-release-driver')
    assert.equal(manifest.entry, 'task/release.term')
    assert.equal(manifest.outfile, 'host/release.mjs')
    assert.ok(manifest.inputCount > 50, `expected >50 tracked inputs, got ${manifest.inputCount}`)
    assert.equal(manifest.outputHash, sha256Hex(readFileSync(RELEASE_DRIVER)))

    // Second run must skip unchanged cleanly
    const secondRun = ensureBundledDriver()
    assert.match(secondRun.stdout, /unchanged/, `expected unchanged cache hit, got: ${secondRun.stdout}`)
    const matchMs = /in (\d+)ms/.exec(secondRun.stdout)
    assert.ok(matchMs, `expected elapsed ms in output: ${secondRun.stdout}`)
    const inProcessMs = Number(matchMs[1])
    assert.ok(inProcessMs < 250, `expected fast unchanged skip (<250ms), got ${inProcessMs}ms`)

    // Verify all 5 CLI hooks dispatch cleanly via `node host/release.mjs`
    for (const commandArgs of [
      ['--help'],
      ['release', '--help'],
      ['promote', '--help'],
      ['push', '--help'],
      ['linux', '--help'],
      ['windows', '--help'],
    ]) {
      const help = spawnSync(process.execPath, [RELEASE_DRIVER, ...commandArgs], {
        cwd: REPO_ROOT,
        encoding: 'utf8',
      })
      assert.equal(
        help.status,
        0,
        `node host/release.mjs ${commandArgs.join(' ')} exited ${help.status}:\n${help.stdout}\n${help.stderr}`,
      )
    }

    // Verify subprocess JSON protocol for linux, windows, and push under host/release.mjs
    const badLinux = spawnSync(process.execPath, [RELEASE_DRIVER, 'linux', '--platform', 'invalid-os'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    })
    assert.equal(badLinux.status, 1)
    const linuxJson = JSON.parse(badLinux.stdout.trim().split('\n').pop() ?? '{}')
    assert.equal(linuxJson.form, 'failed')
    assert.match(String(linuxJson.message), /linux-x64 or linux-arm64/)

    const badWindows = spawnSync(process.execPath, [RELEASE_DRIVER, 'windows', '--stage', '', '--out', ''], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    })
    assert.equal(badWindows.status, 1)
    const windowsJson = JSON.parse(badWindows.stdout.trim().split('\n').pop() ?? '{}')
    assert.equal(windowsJson.form, 'failed')

    const badPush = spawnSync(
      process.execPath,
      [RELEASE_DRIVER, 'push', '--release', '3.5.0', '--candidate-dir', path.join(REPO_ROOT, 'tmp', 'no-such-candidate')],
      {
        cwd: REPO_ROOT,
        encoding: 'utf8',
      },
    )
    assert.equal(badPush.status, 1)
    const pushJson = JSON.parse(badPush.stdout.trim().split('\n').pop() ?? '{}')
    assert.equal(pushJson.form, 'failed')
  })

  test('#01 #04 #05 #06 promote verifies sealed candidate digests with 0 compiler/Cargo calls and rejects tampering', async () => {
    ensureBundledDriver()

    await withTempDirectory('release-promote-', (tempDirectory) => {
      const candidateDirectory = path.join(tempDirectory, 'candidate-valid')
      const { tarballs } = createSyntheticCandidate(candidateDirectory)

      // Strip PATH so neither cargo nor rustc nor host/line.js is reachable on PATH
      const emptyPathBin = path.join(tempDirectory, 'empty-bin')
      mkdirSync(emptyPathBin, { recursive: true })
      const strippedEnv: NodeJS.ProcessEnv = {
        HOME: tempDirectory,
        PATH: emptyPathBin,
        TERM_ROOT: REPO_ROOT,
        TERM_RELEASE_REQUEST_ID: 'promote-test-req-01',
      }

      const verified = spawnSync(
        process.execPath,
        [RELEASE_DRIVER, 'promote', '--candidate', candidateDirectory, '--verify-only', '--plain', '--color', 'never'],
        {
          cwd: REPO_ROOT,
          env: strippedEnv,
          encoding: 'utf8',
        },
      )
      const combinedValid = `${verified.stdout ?? ''}${verified.stderr ?? ''}`
      assert.equal(verified.status, 0, `valid promote --verify-only failed:\n${combinedValid}`)
      assert.match(combinedValid, /0 compiles/)
      assert.match(combinedValid, /Candidate verified, nothing published/)

      // Verify monotonic JSONL trace was written
      const tracePath = path.join(candidateDirectory, 'promote-trace.jsonl')
      assert.ok(existsSync(tracePath), 'promote-trace.jsonl must be written')
      const traceLines = readFileSync(tracePath, 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))
      assert.ok(traceLines.length >= 1)
      assert.equal(traceLines[0].schema, 1)
      assert.equal(traceLines[0].request_id, 'promote-test-req-01')
      assert.equal(traceLines[0].stage, 'promote_verify')
      assert.ok(typeof traceLines[0].t_ms === 'number' && traceLines[0].t_ms >= 0)

      // Tamper 1 byte of linux-x64 tarball (same byte length!) -> MUST reject
      const linuxTarball = tarballs['linux-x64']
      const originalBytes = readFileSync(linuxTarball)
      const tamperedBytes = Buffer.from(originalBytes)
      tamperedBytes[0] = tamperedBytes[0] ^ 0x01
      writeFileSync(linuxTarball, tamperedBytes)

      const rejectedTamper = spawnSync(
        process.execPath,
        [RELEASE_DRIVER, 'promote', '--candidate', candidateDirectory, '--verify-only', '--plain', '--color', 'never'],
        {
          cwd: REPO_ROOT,
          env: strippedEnv,
          encoding: 'utf8',
        },
      )
      const tamperOutput = `${rejectedTamper.stdout ?? ''}${rejectedTamper.stderr ?? ''}`
      assert.notEqual(rejectedTamper.status, 0, 'promote MUST reject a tampered tarball digest')
      assert.match(tamperOutput, /SHA-256 digest mismatch/)

      // Restore valid bytes and test unproven clean_proof rejection + --allow-unproven override
      const unprovenDirectory = path.join(tempDirectory, 'candidate-unproven')
      createSyntheticCandidate(unprovenDirectory, { cleanProofStatus: 'pending', cleanProofDigest: '' })

      const rejectedUnproven = spawnSync(
        process.execPath,
        [RELEASE_DRIVER, 'promote', '--candidate', unprovenDirectory, '--verify-only', '--plain', '--color', 'never'],
        {
          cwd: REPO_ROOT,
          env: strippedEnv,
          encoding: 'utf8',
        },
      )
      assert.notEqual(rejectedUnproven.status, 0, 'promote MUST reject pending clean_proof by default')
      assert.match(`${rejectedUnproven.stdout ?? ''}${rejectedUnproven.stderr ?? ''}`, /clean_proof/)

      const allowedUnproven = spawnSync(
        process.execPath,
        [
          RELEASE_DRIVER,
          'promote',
          '--candidate',
          unprovenDirectory,
          '--verify-only',
          '--allow-unproven',
          '--plain',
          '--color',
          'never',
        ],
        {
          cwd: REPO_ROOT,
          env: strippedEnv,
          encoding: 'utf8',
        },
      )
      assert.equal(allowedUnproven.status, 0, 'promote --allow-unproven --verify-only must succeed')

      // Incomplete platform set -> MUST reject
      const incompleteDirectory = path.join(tempDirectory, 'candidate-incomplete')
      createSyntheticCandidate(incompleteDirectory, {
        platforms: ['darwin-arm64', 'darwin-x64'],
      })
      const rejectedIncomplete = spawnSync(
        process.execPath,
        [RELEASE_DRIVER, 'promote', '--candidate', incompleteDirectory, '--verify-only', '--plain', '--color', 'never'],
        {
          cwd: REPO_ROOT,
          env: strippedEnv,
          encoding: 'utf8',
        },
      )
      assert.notEqual(rejectedIncomplete.status, 0, 'promote MUST reject local-only / incomplete candidate')
    })
  })

  test('#30 deterministic tarball packing yields identical SHA-256 across orders/mtimes and catches post-binary leaks', async () => {
    ensureBundledDriver()
    assert.ok(existsSync(STAGE_APP), `expected compiled release app at ${STAGE_APP}`)

    const app = await import(pathToFileURL(STAGE_APP).href)
    assert.equal(typeof app.packPayload, 'function', 'compiled release app must export packPayload')

    await withTempDirectory('release-pack-det-', (tempDirectory) => {
      const stageA = path.join(tempDirectory, 'stage-a')
      const stageB = path.join(tempDirectory, 'stage-b')
      const longRelative =
        'deck/base/code/very/deeply/nested/subpath/for/ustar/prefix/splitting/deterministic-archive-check-entry.term'

      // Populate stageA in forward order with mtime T1
      const filesForward: Array<[string, string, number]> = [
        ['bin/term', '#!/bin/sh\necho 3.5.0\n', 0o755],
        ['package.json', '{"name":"@cluesurf/term","version":"3.5.0"}\n', 0o644],
        ['host/dock.mjs', 'export const ok = true\n', 0o644],
        [longRelative, 'task ok\n  like number\n  back 1\n', 0o644],
      ]

      const timeA = new Date('2024-01-15T10:00:00Z')
      for (const [relativeFile, content, mode] of filesForward) {
        const destination = path.join(stageA, 'term', relativeFile)
        mkdirSync(path.dirname(destination), { recursive: true })
        writeFileSync(destination, content, 'utf8')
        chmodSync(destination, mode)
        utimesSync(destination, timeA, timeA)
      }

      // Populate stageB in REVERSED order with different mtime T2
      const timeB = new Date('2026-11-20T18:30:00Z')
      for (const [relativeFile, content, mode] of [...filesForward].reverse()) {
        const destination = path.join(stageB, 'term', relativeFile)
        mkdirSync(path.dirname(destination), { recursive: true })
        writeFileSync(destination, content, 'utf8')
        chmodSync(destination, mode)
        utimesSync(destination, timeB, timeB)
      }

      const archiveA = path.join(tempDirectory, 'a.tar.gz')
      const archiveB = path.join(tempDirectory, 'b.tar.gz')
      const packedA = app.packPayload(stageA, archiveA)
      const packedB = app.packPayload(stageB, archiveB)

      assert.equal(packedA.digest, packedB.digest, 'deterministic packPayload must yield identical SHA-256')
      assert.equal(packedA.bytes, packedB.bytes, 'deterministic packPayload must yield identical byte count')
      const bytesA = readFileSync(archiveA)
      const bytesB = readFileSync(archiveB)
      assert.equal(Buffer.compare(bytesA, bytesB), 0, 'two deterministic tarballs must be byte-for-byte identical')
      assert.equal(packedA.digest, sha256Prefixed(bytesA), 'returned single-pass digest must match tarball bytes')

      // Verify gzip -n normalized header (mtime bytes 4..7 == 0, OS byte 9 == 3)
      assert.equal(bytesA[4], 0)
      assert.equal(bytesA[5], 0)
      assert.equal(bytesA[6], 0)
      assert.equal(bytesA[7], 0)
      assert.equal(bytesA[9], 3)

      // Unpack with system `tar -xzf` and verify files + executable bit preserved
      const unpackedDirectory = path.join(tempDirectory, 'unpacked')
      mkdirSync(unpackedDirectory, { recursive: true })
      const untar = spawnSync('tar', ['-xzf', archiveA, '-C', unpackedDirectory], { encoding: 'utf8' })
      assert.equal(untar.status, 0, `system tar failed to unpack deterministic archive:\n${untar.stderr}`)

      const unpackedBin = path.join(unpackedDirectory, 'term', 'bin', 'term')
      assert.ok(existsSync(unpackedBin), 'unpacked bin/term must exist')
      assert.equal(statSync(unpackedBin).mode & 0o111, 0o111, 'bin/term must preserve 0o755 executable bits')
      assert.ok(existsSync(path.join(unpackedDirectory, 'term', longRelative)), 'long nested path must unpack cleanly')
      assert.ok(existsSync(path.join(unpackedDirectory, 'term', 'hash.term')) || existsSync(path.join(unpackedDirectory, 'term', 'hash.tree')))

      // Post-binary leak check: inject host home path into a file after staging -> MUST refuse
      const leakyStage = path.join(tempDirectory, 'stage-leaky')
      mkdirSync(path.join(leakyStage, 'term', 'bin'), { recursive: true })
      writeFileSync(path.join(leakyStage, 'term', 'bin', 'term'), `leaked path ${os.homedir()}/secret\n`, 'utf8')
      chmodSync(path.join(leakyStage, 'term', 'bin', 'term'), 0o755)

      assert.throws(
        () => app.packPayload(leakyStage, path.join(tempDirectory, 'leaky.tar.gz')),
        /never published|leak/i,
        'packPayload must refuse a staged payload containing a machine home path',
      )
    })
  })

  test('#25 #27 canonical built[] ordering regardless of async finish order + async macOS & atomic stdlib invariants', async () => {
    ensureBundledDriver()
    const app = await import(pathToFileURL(STAGE_APP).href)

    // Simulate 5 platforms finishing in scrambled / reversed async order
    const chosen = CANONICAL_PLATFORMS.map((name) => ({ name }))
    const completionDelays: Array<[string, number]> = [
      ['windows-x64', 5],
      ['linux-arm64', 10],
      ['darwin-x64', 15],
      ['linux-x64', 20],
      ['darwin-arm64', 25],
    ]
    const unorderedResults: Array<{ platform: string; file: string; digest: string; bytes: number }> = []
    await Promise.all(
      completionDelays.map(async ([platform, delayMs]) => {
        await new Promise((resolvePromise) => setTimeout(resolvePromise, delayMs))
        unorderedResults.push({
          platform,
          file: `/tmp/term-${platform}.tar.gz`,
          digest: sha256Prefixed(platform),
          bytes: 100 + delayMs,
        })
      }),
    )

    assert.equal(unorderedResults[0].platform, 'windows-x64')
    assert.equal(unorderedResults[4].platform, 'darwin-arm64')

    const ordered = app.orderBuiltCanonical(unorderedResults, chosen)
    assert.deepEqual(
      ordered.map((entry: { platform: string }) => entry.platform),
      [...CANONICAL_PLATFORMS],
      'orderBuiltCanonical must preserve canonical platform order regardless of async completion order',
    )

    // Verify source-level invariants in task/release.term
    const releaseSource = readFileSync(path.join(REPO_ROOT, 'task', 'release.term'), 'utf8')
    assert.ok(releaseSource.includes('bind run-native-build-async'), 'must use async spawn for native builds')
    assert.ok(!releaseSource.includes('bind run-native-build,'), 'must not retain blocking spawnSync run-native-build')
    assert.ok(releaseSource.includes('task remote-signal-go'), 'must split remote-signal-go from remote-join')
    assert.ok(releaseSource.includes('task remote-join'), 'must have separate remote-join')
    assert.ok(releaseSource.includes('fs.renameSync(stageDirectory, destinationDirectory)'), 'must atomically rename stdlib cache')
    assert.ok(!releaseSource.includes("check-arguments.push(node-path.join(read(term), 'task', 'line-imports.term'))"), 'must not cold-compile task/line-imports.term after bundle-cli.mjs')
  })

  test('#28 test/call/self-release.term supports --from and TERM_SELF_RELEASE_FROM overrides with isolated TMPDIR', () => {
    const selfReleaseSource = readFileSync(path.join(REPO_ROOT, 'test', 'call', 'self-release.term'), 'utf8')
    assert.ok(selfReleaseSource.includes('TERM_SELF_RELEASE_FROM'), 'self-release.term must read TERM_SELF_RELEASE_FROM')
    assert.ok(selfReleaseSource.includes('"--from"'), 'self-release.term must support --from CLI flag')
    assert.ok(selfReleaseSource.includes('TMPDIR={now.home}/tmp'), 'self-release.term must isolate TMPDIR per run')
  })
})
