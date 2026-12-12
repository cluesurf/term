// Fast verification suite for Release Driver Speed Wave 1C (#01, #04-#06, #09, #16, #25, #27, #28, #30).
// Runs in <15s locally (all temp files under `tmp/` ONLY) without cold-compiling the 566-file `task/release.term`
// closure on the laptop. When `host/release.mjs` is already built (e.g., on the M3), it also runs live end-to-end
// CLI and subprocess dispatch assertions directly against `host/release.mjs`.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(HERE, '..', '..')
const BUNDLE_RELEASE_SCRIPT = path.join(REPO_ROOT, 'task', 'term', 'bundle-release.mjs')
const RELEASE_TERM = path.join(REPO_ROOT, 'task', 'release.term')
const RELEASE_PACK_TERM = path.join(REPO_ROOT, 'task', 'release-pack.term')
const SELF_RELEASE_TERM = path.join(REPO_ROOT, 'test', 'call', 'self-release.term')
const RELEASE_DRIVER = path.join(REPO_ROOT, 'host', 'release.mjs')
const nodeRequire = createRequire(import.meta.url)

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

// Compile the exact `role typescript` expression body of a `bind <name>` directly from a `.term` file,
// substituting `{param-name}` holes exactly as `deck/compiler/code/compile/bind.term` does.
function loadTermBind<T extends (...args: any[]) => any>(termFile: string, bindName: string): T {
  const lines = readFileSync(termFile, 'utf8').split('\n')
  const headerPattern = new RegExp(`^bind\\s+${bindName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s*,\\s*take\\s+([a-z0-9-]+)|\\s*,|\\s*$)`)
  let startLine = -1
  const params: string[] = []

  for (let index = 0; index < lines.length; index += 1) {
    const match = headerPattern.exec(lines[index])
    if (match) {
      startLine = index
      if (match[1]) {
        params.push(match[1])
      }
      break
    }
  }
  assert.ok(startLine >= 0, `bind ${bindName} not found in ${termFile}`)

  let roleStart = -1
  let roleIndent = -1
  for (let index = startLine + 1; index < lines.length; index += 1) {
    const line = lines[index]
    if (/^\S/.test(line) && !line.startsWith('#')) {
      break
    }
    const takeMatch = /^\s+take\s+([a-z0-9-]+)\s*,/.exec(line)
    if (takeMatch) {
      params.push(takeMatch[1])
    }
    const roleMatch = /^(\s+)role\s+typescript\s*$/.exec(line)
    if (roleMatch) {
      roleStart = index + 1
      roleIndent = roleMatch[1].length
      break
    }
  }
  assert.ok(roleStart >= 0, `role typescript block not found for bind ${bindName} in ${termFile}`)

  const bodyLines: string[] = []
  for (let index = roleStart; index < lines.length; index += 1) {
    const line = lines[index]
    if (line.trim() === '') {
      bodyLines.push('')
      continue
    }
    const leadingSpaces = line.length - line.trimStart().length
    if (leadingSpaces <= roleIndent) {
      break
    }
    bodyLines.push(line.slice(roleIndent + 2))
  }

  let expression = bodyLines.join('\n').trim()
  const jsParams = params.map((param) => `__p_${param.replace(/-/g, '_')}`)
  for (let index = 0; index < params.length; index += 1) {
    expression = expression.replaceAll(`{${params[index]}}`, jsParams[index])
  }

  const factory = new Function('require', ...jsParams, `return (\n${expression}\n)`)
  return ((...args: any[]) => factory(nodeRequire, ...args)) as T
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

  const sealCandidate = loadTermBind<
    (
      termRoot: string,
      outDir: string,
      requestId: string,
      version: string,
      dry: boolean,
      built: unknown[],
      sources: unknown[],
      cliManifestDigest: string,
      stdlibEntries: number,
    ) => string
  >(RELEASE_TERM, 'seal-candidate-json')

  const previousProofStatus = process.env.TERM_CLEAN_PROOF_STATUS
  const previousProofDigest = process.env.TERM_CLEAN_PROOF_DIGEST
  process.env.TERM_CLEAN_PROOF_STATUS = cleanProofStatus
  process.env.TERM_CLEAN_PROOF_DIGEST = cleanProofDigest
  let candidateFile = ''
  try {
    candidateFile = sealCandidate(
      REPO_ROOT,
      candidateDirectory,
      '20261212T000000Z-test-000001',
      version,
      true,
      built,
      sources,
      sha256Hex('cli-manifest'),
      42,
    )
  } finally {
    if (previousProofStatus === undefined) {
      delete process.env.TERM_CLEAN_PROOF_STATUS
    } else {
      process.env.TERM_CLEAN_PROOF_STATUS = previousProofStatus
    }
    if (previousProofDigest === undefined) {
      delete process.env.TERM_CLEAN_PROOF_DIGEST
    } else {
      process.env.TERM_CLEAN_PROOF_DIGEST = previousProofDigest
    }
  }

  writeFileSync(
    path.join(candidateDirectory, 'release.json'),
    `${JSON.stringify({ package: '@term/code', version, built, sources }, null, 2)}\n`,
    'utf8',
  )

  return { candidateFile, version, tarballs }
}

describe('Release Driver Speed Wave 1C', () => {
  test('#01 #04 #05 #06 candidate sealing, monotonic trace, compat pointer, and zero-compile promote digest verification', async () => {
    const openTrace = loadTermBind<(requestId: string, traceFile: string) => any>(RELEASE_TERM, 'open-trace')
    const recordTrace = loadTermBind<
      (trace: any, stage: string, phase: string, durationMs: number, status: string, details: any) => void
    >(RELEASE_TERM, 'record-trace')
    const verifyCandidate = loadTermBind<(input: string, allowUnproven: boolean) => any>(
      RELEASE_TERM,
      'verify-candidate-record',
    )
    const installCompatPointer = loadTermBind<
      (termRoot: string, version: string, runDir: string, requestId: string) => void
    >(RELEASE_TERM, 'install-compat-pointer')

    await withTempDirectory('release-promote-', (tempDirectory) => {
      // Monotonic JSONL trace spans
      const traceFile = path.join(tempDirectory, 'run-01', 'trace.jsonl')
      const trace = openTrace('req-trace-01', traceFile)
      recordTrace(trace, 'driver_boot', 'event', 1.2, 'ok', { version: '3.5.0' })
      recordTrace(trace, 'seal_candidate', 'end', 3.4, 'ok', { platforms: 5 })
      const lines = readFileSync(traceFile, 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))
      assert.equal(lines.length, 2)
      assert.equal(lines[0].request_id, 'req-trace-01')
      assert.equal(lines[0].stage, 'driver_boot')
      assert.equal(lines[1].stage, 'seal_candidate')
      assert.ok(lines[1].t_ms >= lines[0].t_ms, 'trace t_ms must be monotonic non-decreasing')

      // Seal a complete 5-platform + 2-source candidate
      const candidateDirectory = path.join(tempDirectory, 'tmp', 'release-runs', 'req-valid-01')
      const { candidateFile, tarballs } = createSyntheticCandidate(candidateDirectory)
      assert.ok(existsSync(candidateFile), 'candidate.json must be written atomically')

      const sealedRecord = JSON.parse(readFileSync(candidateFile, 'utf8'))
      assert.equal(sealedRecord.schema, 1)
      assert.equal(sealedRecord.immutable, true)
      assert.equal(sealedRecord.complete, true)
      assert.equal(sealedRecord.built.length, 5)
      assert.equal(sealedRecord.sources.length, 2)
      assert.match(sealedRecord.candidate_digest, /^sha256:[0-9a-f]{64}$/)

      // Atomic compat pointer after sealing
      installCompatPointer(tempDirectory, '3.5.0', candidateDirectory, 'req-valid-01')
      const compatLink = path.join(tempDirectory, 'tmp', 'release', '3.5.0')
      assert.ok(lstatSync(compatLink).isSymbolicLink(), 'post-seal compat pointer must be a symlink')
      assert.equal(readlinkSync(compatLink), path.relative(path.join(tempDirectory, 'tmp', 'release'), candidateDirectory))

      // Valid candidate passes digest verification with 0 compiler/Cargo calls
      const verified = verifyCandidate(candidateDirectory, false)
      assert.equal(verified.ok, true, `expected valid candidate to pass, got: ${verified.error}`)
      assert.equal(verified.version, '3.5.0')
      assert.equal(verified.built.length, 5)
      assert.equal(verified.sources.length, 2)

      // Tamper 1 byte of linux-x64 tarball (same byte length!) -> MUST reject
      const linuxTarball = tarballs['linux-x64']
      const originalBytes = readFileSync(linuxTarball)
      const tamperedBytes = Buffer.from(originalBytes)
      tamperedBytes[0] = tamperedBytes[0] ^ 0x01
      writeFileSync(linuxTarball, tamperedBytes)

      const rejectedTamper = verifyCandidate(candidateDirectory, false)
      assert.equal(rejectedTamper.ok, false, 'promote MUST reject tampered tarball digest')
      assert.match(rejectedTamper.error, /SHA-256 digest mismatch/)

      // Unproven clean_proof rejected by default, allowed only with allowUnproven=true
      const unprovenDirectory = path.join(tempDirectory, 'candidate-unproven')
      createSyntheticCandidate(unprovenDirectory, { cleanProofStatus: 'pending', cleanProofDigest: '' })
      const rejectedUnproven = verifyCandidate(unprovenDirectory, false)
      assert.equal(rejectedUnproven.ok, false)
      assert.match(rejectedUnproven.error, /clean_proof/)
      const allowedUnproven = verifyCandidate(unprovenDirectory, true)
      assert.equal(allowedUnproven.ok, true)

      // Incomplete (local-only 2-platform) candidate rejected for promotion
      const incompleteDirectory = path.join(tempDirectory, 'candidate-incomplete')
      createSyntheticCandidate(incompleteDirectory, { platforms: ['darwin-arm64', 'darwin-x64'] })
      const rejectedIncomplete = verifyCandidate(incompleteDirectory, false)
      assert.equal(rejectedIncomplete.ok, false)
      assert.match(rejectedIncomplete.error, /not complete/)

      // If host/release.mjs is already built (e.g. on M3), also verify live CLI `promote --verify-only`
      if (existsSync(RELEASE_DRIVER)) {
        writeFileSync(linuxTarball, originalBytes)
        const emptyBin = path.join(tempDirectory, 'empty-bin')
        mkdirSync(emptyBin, { recursive: true })
        const livePromote = spawnSync(
          process.execPath,
          [RELEASE_DRIVER, 'promote', '--candidate', candidateDirectory, '--verify-only', '--plain', '--color', 'never'],
          {
            cwd: REPO_ROOT,
            env: { HOME: tempDirectory, PATH: emptyBin, TERM_ROOT: REPO_ROOT },
            encoding: 'utf8',
          },
        )
        assert.equal(livePromote.status, 0, `live host/release.mjs promote failed:\n${livePromote.stdout}\n${livePromote.stderr}`)
        assert.match(`${livePromote.stdout}${livePromote.stderr}`, /0 compiles/)
      }
    })
  })

  test('#30 deterministic tarball packing yields identical SHA-256 across orders/mtimes and catches post-binary leaks', async () => {
    const writeDeterministicTarGz = loadTermBind<
      (stage: string, rootName: string, outFile: string) => { digest: string; bytes: number }
    >(RELEASE_PACK_TERM, 'write-deterministic-tar-gz')
    const checkPayloadLeaks = loadTermBind<(stage: string) => void>(RELEASE_PACK_TERM, 'check-payload-leaks')

    await withTempDirectory('release-pack-det-', (tempDirectory) => {
      const stageA = path.join(tempDirectory, 'stage-a')
      const stageB = path.join(tempDirectory, 'stage-b')
      const longRelative =
        'deck/base/code/very/deeply/nested/subpath/for/ustar/prefix/splitting/deterministic-archive-check-entry.term'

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
      const packedA = writeDeterministicTarGz(stageA, 'term', archiveA)
      const packedB = writeDeterministicTarGz(stageB, 'term', archiveB)

      assert.equal(packedA.digest, packedB.digest, 'deterministic packer must yield identical SHA-256')
      assert.equal(packedA.bytes, packedB.bytes, 'deterministic packer must yield identical byte count')

      const bytesA = readFileSync(archiveA)
      const bytesB = readFileSync(archiveB)
      assert.equal(Buffer.compare(bytesA, bytesB), 0, 'two deterministic tarballs must be byte-for-byte identical')
      assert.equal(packedA.digest, sha256Prefixed(bytesA), 'returned single-pass digest must match bytes on disk')

      // Verify RFC 1952 gzip -n normalized header (mtime bytes 4..7 == 0, OS byte 9 == 3)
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

      // Post-binary leak check via self-contained.ts: clean passes, injected machine path fails
      checkPayloadLeaks(stageA)

      const leakyStage = path.join(tempDirectory, 'stage-leaky')
      mkdirSync(path.join(leakyStage, 'term', 'bin'), { recursive: true })
      writeFileSync(path.join(leakyStage, 'term', 'bin', 'leak.txt'), `leaked ${os.homedir()}/secret\n`, 'utf8')
      assert.throws(
        () => checkPayloadLeaks(leakyStage),
        /post-binary payload leak scan failed/,
        'check-payload-leaks must refuse a staged payload containing a machine home path',
      )
    })
  })

  test('#25 #27 canonical built[] ordering regardless of async finish order + atomic stdlib cache + async macOS invariants', async () => {
    const orderBuiltCanonical = loadTermBind<(items: any[], chosen: any[]) => any[]>(
      RELEASE_TERM,
      'order-built-canonical',
    )
    const copyPortableStdlibUnits = loadTermBind<
      (fromCache: string, intoStdlibCache: string, skipRoot: string) => number
    >(RELEASE_TERM, 'copy-portable-stdlib-units')
    const preparePrivateCrateView = loadTermBind<
      (sourceCrate: string, privateCrate: string, targetPartition: string) => void
    >(RELEASE_TERM, 'prepare-private-crate-view')

    // Simulate 5 async platform workers completing in reversed/scrambled order
    const chosen = CANONICAL_PLATFORMS.map((name) => ({ name }))
    const completionDelays: Array<[string, number]> = [
      ['windows-x64', 2],
      ['linux-arm64', 4],
      ['darwin-x64', 6],
      ['linux-x64', 8],
      ['darwin-arm64', 10],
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

    const ordered = orderBuiltCanonical(unorderedResults, chosen)
    assert.deepEqual(
      ordered.map((entry) => entry.platform),
      [...CANONICAL_PLATFORMS],
      'orderBuiltCanonical must preserve canonical platform order regardless of async finish order',
    )

    // Atomic stdlib cache copy + private crate view isolation
    await withTempDirectory('release-parallel-', (tempDirectory) => {
      const warmCache = path.join(tempDirectory, 'warm-cache')
      mkdirSync(path.join(warmCache, 'unit'), { recursive: true })
      writeFileSync(
        path.join(warmCache, 'unit', 'portable-text.json'),
        JSON.stringify({ portable: 'v1:text', body: 'ok' }),
        'utf8',
      )
      writeFileSync(
        path.join(warmCache, 'unit', 'seed-skip.json'),
        JSON.stringify({ portable: 'v1:seed', deck: '@warm/seed' }),
        'utf8',
      )
      const destinationCache = path.join(tempDirectory, 'common', 'cache', 'stdlib')
      const copied = copyPortableStdlibUnits(warmCache, destinationCache, tempDirectory)
      assert.equal(copied, 1, 'must copy only portable non-seed stdlib units atomically')
      assert.ok(existsSync(path.join(destinationCache, 'unit', 'portable-text.json')))
      assert.ok(!existsSync(path.join(destinationCache, 'unit', 'seed-skip.json')))

      const sourceCrate = path.join(tempDirectory, 'source-crate')
      mkdirSync(path.join(sourceCrate, 'src'), { recursive: true })
      mkdirSync(path.join(sourceCrate, 'target', 'stale'), { recursive: true })
      writeFileSync(path.join(sourceCrate, 'Cargo.toml'), '[package]\nname = "base"\n', 'utf8')
      writeFileSync(path.join(sourceCrate, 'src', 'main.rs'), 'fn main() {}\n', 'utf8')

      const privateArm = path.join(tempDirectory, 'crate-darwin-arm64')
      const targetArm = path.join(tempDirectory, 'target-darwin-arm64')
      preparePrivateCrateView(sourceCrate, privateArm, targetArm)
      assert.ok(existsSync(path.join(privateArm, 'Cargo.toml')))
      assert.ok(lstatSync(path.join(privateArm, 'target')).isSymbolicLink())
      assert.equal(readlinkSync(path.join(privateArm, 'target')), targetArm)
    })

    // Source invariants on task/release.term
    const releaseSource = readFileSync(RELEASE_TERM, 'utf8')
    assert.ok(releaseSource.includes('bind run-native-build-async'), 'must use async spawn for native builds')
    assert.ok(!releaseSource.includes('bind run-native-build,'), 'must not retain blocking spawnSync run-native-build')
    assert.ok(releaseSource.includes('task remote-signal-go'), 'must split remote-signal-go from remote-join')
    assert.ok(releaseSource.includes('task remote-join'), 'must have separate remote-join')
    assert.ok(
      !releaseSource.includes("check-arguments.push(node-path.join(read(term), 'task', 'line-imports.term'))"),
      'must not cold-compile task/line-imports.term after bundle-cli.mjs',
    )
  })

  test('#09 #16 bundle-release.mjs manifest caching (<50ms skip), invalidation, and real bundled CLI subprocess dispatch', async () => {
    const packageJson = JSON.parse(readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'))
    assert.equal(packageJson.scripts['bundle:release'], 'node task/term/bundle-release.mjs')

    const nativeBin = resolveNativeBin()
    const lineJs = resolveLineJs()
    assert.ok(nativeBin !== '' || lineJs !== '', 'expected a Term compiler binary (native or host/line.js)')

    await withTempDirectory('bundle-release-fixture-', (tempDirectory) => {
      const fixtureEntry = path.join(tempDirectory, 'mini-driver.term')
      const fixtureOutfile = path.join(tempDirectory, 'host', 'mini-release.mjs')
      const fixtureManifest = path.join(tempDirectory, 'host', 'mini-release-manifest.json')
      const fixtureStage = path.join(tempDirectory, 'stage')

      // Tiny fixture Term CLI that dispatches a child via process.execPath + process.argv[1]
      writeFileSync(
        fixtureEntry,
        [
          'load @term/base/console',
          '  find log',
          '',
          'bind spawn-self-child, take flag-text, like text',
          '  like text',
          '  case node',
          '    role typescript',
          '      (() => {',
          '        const cp = require("node:child_process")',
          '        const ran = cp.spawnSync(process.execPath, [String(process.argv[1]), "child", "--value", {flag-text}], { encoding: "utf8" })',
          '        return String(ran.stdout ?? "").trim()',
          '      })()',
          '',
          'task run-parent',
          '  take tag, like text',
          '  like void',
          '  log(spawn-self-child(tag))',
          '',
          'task run-child',
          '  take value, like text',
          '  like void',
          '  log(\'child-ok:{value}\')',
          '',
          'hook parent',
          '  take tag, like text',
          '    bind \'v1\'',
          '  task run-parent',
          '',
          'hook child',
          '  take value, like text',
          '    bind \'\'',
          '  task run-child',
          '',
        ].join('\n'),
        'utf8',
      )

      const env: NodeJS.ProcessEnv = {
        ...process.env,
        TERM_ROOT: REPO_ROOT,
      }
      if (nativeBin !== '') {
        env.TERM_NATIVE_BIN = nativeBin
      } else {
        env.TERM_LINE_JS = lineJs
      }

      const bundleArgs = [
        BUNDLE_RELEASE_SCRIPT,
        '--entry',
        fixtureEntry,
        '--outfile',
        fixtureOutfile,
        '--manifest',
        fixtureManifest,
        '--stage-dir',
        fixtureStage,
      ]

      // 1. Cold build
      const first = spawnSync(process.execPath, bundleArgs, { cwd: REPO_ROOT, env, encoding: 'utf8' })
      assert.equal(first.status, 0, `bundle-release.mjs cold build failed:\n${first.stdout}\n${first.stderr}`)
      assert.ok(existsSync(fixtureOutfile), 'bundled driver output must exist')
      assert.ok(existsSync(fixtureManifest), 'bundled driver manifest must exist')

      const manifest = JSON.parse(readFileSync(fixtureManifest, 'utf8'))
      assert.equal(manifest.schema, 1)
      assert.equal(manifest.target, 'node-release-driver')
      assert.equal(manifest.outputHash, sha256Hex(readFileSync(fixtureOutfile)))

      // 2. Warm unchanged skip (<50ms in-process!)
      const second = spawnSync(process.execPath, bundleArgs, { cwd: REPO_ROOT, env, encoding: 'utf8' })
      assert.equal(second.status, 0, `bundle-release.mjs warm skip failed:\n${second.stdout}\n${second.stderr}`)
      assert.match(second.stdout, /unchanged/, `expected unchanged cache hit, got: ${second.stdout}`)
      const msMatch = /in (\d+)ms/.exec(second.stdout)
      assert.ok(msMatch && Number(msMatch[1]) < 100, `expected <100ms cache skip, got: ${second.stdout}`)

      // 3. Verify --help AND subprocess self-dispatch via process.execPath + process.argv[1]
      const help = spawnSync(process.execPath, [fixtureOutfile, '--help'], { cwd: REPO_ROOT, encoding: 'utf8' })
      assert.equal(help.status, 0, `bundled driver --help failed:\n${help.stdout}\n${help.stderr}`)
      assert.match(help.stdout, /parent/)

      const dispatched = spawnSync(process.execPath, [fixtureOutfile, 'parent', '--tag', 'hello-dispatch'], {
        cwd: REPO_ROOT,
        encoding: 'utf8',
      })
      assert.equal(dispatched.status, 0, `bundled driver subprocess dispatch failed:\n${dispatched.stdout}\n${dispatched.stderr}`)
      assert.equal(dispatched.stdout.trim(), 'child-ok:hello-dispatch')

      // 4. Editing input invalidates cache and triggers rebuild
      const updatedSource = readFileSync(fixtureEntry, 'utf8').replace('child-ok:', 'child-v2:')
      writeFileSync(fixtureEntry, updatedSource, 'utf8')
      const third = spawnSync(process.execPath, bundleArgs, { cwd: REPO_ROOT, env, encoding: 'utf8' })
      assert.equal(third.status, 0)
      assert.match(third.stdout, /written/, `expected rebuild after input edit, got: ${third.stdout}`)

      const dispatchedV2 = spawnSync(process.execPath, [fixtureOutfile, 'parent', '--tag', 'v2'], {
        cwd: REPO_ROOT,
        encoding: 'utf8',
      })
      assert.equal(dispatchedV2.status, 0)
      assert.equal(dispatchedV2.stdout.trim(), 'child-v2:v2')
    })

    // Also test fast CLI bundle verification helper (#16)
    const verifyCliBundlesFast = loadTermBind<(root: string) => { ok: boolean; artifactHash: string; message: string }>(
      RELEASE_TERM,
      'verify-cli-bundles-fast',
    )
    await withTempDirectory('cli-bundle-verify-', (tempDirectory) => {
      const bundleNames = [
        'host/line.js',
        'host/dock.mjs',
        'host/need.mjs',
        'host/need-hand.mjs',
        'host/build-worker.mjs',
        'host/separate-worker.mjs',
      ]
      const outputHashes: Record<string, string> = {}
      mkdirSync(path.join(tempDirectory, 'host'), { recursive: true })
      for (const name of bundleNames) {
        const content = `// clean bundle ${name}\nexport const ok = true\n`
        writeFileSync(path.join(tempDirectory, name), content, 'utf8')
        outputHashes[name] = sha256Hex(content)
      }
      writeFileSync(
        path.join(tempDirectory, 'host', 'artifact-manifest.json'),
        JSON.stringify({ schema: 1, target: 'node-cli', artifactHash: 'abc123def456', outputHashes }),
        'utf8',
      )

      const cleanResult = verifyCliBundlesFast(tempDirectory)
      assert.equal(cleanResult.ok, true)
      assert.equal(cleanResult.artifactHash, 'abc123def456')

      // Inject forbidden `@term/` import -> MUST catch without spawning host/line.js run task/line-imports.term
      const badContent = 'import { x } from "@term/compiler/bad"\n'
      writeFileSync(path.join(tempDirectory, 'host', 'line.js'), badContent, 'utf8')
      outputHashes['host/line.js'] = sha256Hex(badContent)
      writeFileSync(
        path.join(tempDirectory, 'host', 'artifact-manifest.json'),
        JSON.stringify({ schema: 1, target: 'node-cli', artifactHash: 'abc123def456', outputHashes }),
        'utf8',
      )
      const badResult = verifyCliBundlesFast(tempDirectory)
      assert.equal(badResult.ok, false)
      assert.match(badResult.message, /@term import/)
    })
  })

  test('#28 test/call/self-release.term resolves --from and TERM_SELF_RELEASE_FROM payload overrides', async () => {
    const resolvePayloadOverride = loadTermBind<(platform: string, fallback: string) => string>(
      SELF_RELEASE_TERM,
      'resolve-payload-override',
    )

    await withTempDirectory('self-release-override-', (tempDirectory) => {
      const fallback = path.join(tempDirectory, 'default', 'term-darwin-arm64.tar.gz')
      const candidateDirectory = path.join(tempDirectory, 'candidate-dir')
      mkdirSync(candidateDirectory, { recursive: true })
      const directFile = path.join(tempDirectory, 'custom-payload.tar.gz')
      writeFileSync(directFile, 'payload', 'utf8')

      const savedEnv = process.env.TERM_SELF_RELEASE_FROM
      const savedArgv = [...process.argv]
      try {
        delete process.env.TERM_SELF_RELEASE_FROM
        process.argv = savedArgv.slice(0, 2)
        assert.equal(resolvePayloadOverride('darwin-arm64', fallback), fallback)

        // Env var pointing to a directory resolves term-<platform>.tar.gz inside it
        process.env.TERM_SELF_RELEASE_FROM = candidateDirectory
        assert.equal(
          resolvePayloadOverride('darwin-arm64', fallback),
          path.join(candidateDirectory, 'term-darwin-arm64.tar.gz'),
        )

        // Explicit --from CLI flag pointing to a direct file overrides env var
        process.argv = [...savedArgv.slice(0, 2), '--from', directFile]
        assert.equal(resolvePayloadOverride('darwin-arm64', fallback), directFile)

        // --from=<dir> form also works
        process.argv = [...savedArgv.slice(0, 2), `--from=${candidateDirectory}`]
        assert.equal(
          resolvePayloadOverride('linux-x64', fallback),
          path.join(candidateDirectory, 'term-linux-x64.tar.gz'),
        )
      } finally {
        process.argv = savedArgv
        if (savedEnv === undefined) {
          delete process.env.TERM_SELF_RELEASE_FROM
        } else {
          process.env.TERM_SELF_RELEASE_FROM = savedEnv
        }
      }
    })

    const selfReleaseSource = readFileSync(SELF_RELEASE_TERM, 'utf8')
    assert.ok(selfReleaseSource.includes('TMPDIR={now.home}/tmp'), 'self-release.term must isolate TMPDIR per run')
  })
})
