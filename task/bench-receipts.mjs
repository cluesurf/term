#!/usr/bin/env node
// Reproducible cross-target benchmark receipt runner for mark/.
//
// Zero external dependencies (Node.js built-ins only). Discovers
// benchmarks under mark/, compiles requested targets through the
// Fate compiler, verifies exact check-size output and SHA-256
// stdout parity across targets, runs interleaved ABAB rounds with
// warmup discard, records monotonic nanosecond wall times and peak
// resident set size, scans for local path or hostname leaks, and
// emits a deterministic `fate.benchmark-receipt.v1` JSON receipt
// plus a Markdown summary table.

import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { cpus, totalmem } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const RECEIPT_SCHEMA = 'fate.benchmark-receipt.v1'
const SUPPORTED_TARGETS = ['node', 'rust', 'swift', 'kotlin']
const DEFAULT_TARGETS = ['node', 'rust']
const DEFAULT_ITERATIONS = 5
const DEFAULT_WARMUP = 1

const SCRIPT_PATH = fileURLToPath(import.meta.url)
const REPOSITORY_ROOT = resolve(dirname(SCRIPT_PATH), '..')
const MARK_DIRECTORY = join(REPOSITORY_ROOT, 'mark')
const SCRATCH_BUILD_DIRECTORY = join(REPOSITORY_ROOT, 'tmp', 'bench-receipts')

function printUsage() {
  const usageLines = [
    'Usage: node task/bench-receipts.mjs [options]',
    '',
    'Options:',
    '  --suite <name>                Run one suite (repeatable or comma-separated)',
    '  --targets <list>              Comma-separated targets (default: node,rust, supported: node,rust,swift,kotlin)',
    '  --iterations <count>          Measured interleaved rounds per suite (default: 5)',
    '  --warmup <count>              Untimed warmup iterations per target (default: 1)',
    '  --size <count>                Override workload size for all selected suites',
    '  --output <path>               Write deterministic JSON receipt to this file path',
    '  --markdown-output <path>      Write Markdown summary table to this file path',
    '  --fate-binary <path>          Explicit path to Fate binary or host/line.js (alias: --fate-bin)',
    '  --verify-checksums [path]     Enforce output SHA-256 parity (or verify a saved receipt JSON offline)',
    '  --dry-run                     Discover suites and print schedule without compiling or executing',
    '  --json                        Print JSON receipt directly to stdout',
    '  --help                        Show this usage text',
  ]
  process.stdout.write(`${usageLines.join('\n')}\n`)
}

function parsePositiveInteger(rawValue, flagName, allowZero) {
  if (!/^\d+$/.test(rawValue)) {
    throw new Error(`Invalid integer for ${flagName}: ${rawValue}`)
  }
  const parsed = Number.parseInt(rawValue, 10)
  const minimumAllowed = allowZero ? 0 : 1
  if (!Number.isSafeInteger(parsed) || parsed < minimumAllowed) {
    throw new Error(`${flagName} must be at least ${minimumAllowed}: ${rawValue}`)
  }
  return parsed
}

function parseArguments(rawArguments) {
  const configuration = {
    suites: [],
    targets: [...DEFAULT_TARGETS],
    iterations: DEFAULT_ITERATIONS,
    warmup: DEFAULT_WARMUP,
    sizeOverride: null,
    outputPath: null,
    markdownOutputPath: null,
    fateBinaryPath: null,
    verifyChecksums: true,
    verifyReceiptPath: null,
    dryRun: false,
    jsonOutput: false,
    help: false,
  }

  let index = 0
  while (index < rawArguments.length) {
    const token = rawArguments[index]

    if (token === '--help' || token === '-h') {
      configuration.help = true
      index += 1
      continue
    }

    if (token === '--dry-run') {
      configuration.dryRun = true
      index += 1
      continue
    }

    if (token === '--json') {
      configuration.jsonOutput = true
      index += 1
      continue
    }

    if (token === '--suite') {
      const nextValue = rawArguments[index + 1]
      if (!nextValue || nextValue.startsWith('--')) {
        throw new Error('Missing value for --suite')
      }
      for (const entry of nextValue.split(',')) {
        const trimmed = entry.trim()
        if (trimmed.length > 0) {
          configuration.suites.push(trimmed)
        }
      }
      index += 2
      continue
    }

    if (token === '--targets') {
      const nextValue = rawArguments[index + 1]
      if (!nextValue || nextValue.startsWith('--')) {
        throw new Error('Missing value for --targets')
      }
      const parsedTargets = nextValue
        .split(',')
        .map((item) => item.trim().toLowerCase())
        .filter((item) => item.length > 0)
      if (parsedTargets.length === 0) {
        throw new Error('--targets must specify at least one target')
      }
      const uniqueTargets = []
      for (const targetName of parsedTargets) {
        if (!SUPPORTED_TARGETS.includes(targetName)) {
          throw new Error(
            `Unsupported target "${targetName}". Supported targets: ${SUPPORTED_TARGETS.join(', ')}`,
          )
        }
        if (!uniqueTargets.includes(targetName)) {
          uniqueTargets.push(targetName)
        }
      }
      configuration.targets = uniqueTargets
      index += 2
      continue
    }

    if (token === '--iterations') {
      const nextValue = rawArguments[index + 1]
      if (!nextValue) {
        throw new Error('Missing value for --iterations')
      }
      configuration.iterations = parsePositiveInteger(nextValue, '--iterations', false)
      index += 2
      continue
    }

    if (token === '--warmup') {
      const nextValue = rawArguments[index + 1]
      if (!nextValue) {
        throw new Error('Missing value for --warmup')
      }
      configuration.warmup = parsePositiveInteger(nextValue, '--warmup', true)
      index += 2
      continue
    }

    if (token === '--size') {
      const nextValue = rawArguments[index + 1]
      if (!nextValue) {
        throw new Error('Missing value for --size')
      }
      configuration.sizeOverride = parsePositiveInteger(nextValue, '--size', false)
      index += 2
      continue
    }

    if (token === '--output') {
      const nextValue = rawArguments[index + 1]
      if (!nextValue || nextValue.startsWith('--')) {
        throw new Error('Missing value for --output')
      }
      configuration.outputPath = nextValue
      index += 2
      continue
    }

    if (token === '--markdown-output') {
      const nextValue = rawArguments[index + 1]
      if (!nextValue || nextValue.startsWith('--')) {
        throw new Error('Missing value for --markdown-output')
      }
      configuration.markdownOutputPath = nextValue
      index += 2
      continue
    }

    if (token === '--fate-binary' || token === '--fate-bin') {
      const nextValue = rawArguments[index + 1]
      if (!nextValue || nextValue.startsWith('--')) {
        throw new Error(`Missing value for ${token}`)
      }
      configuration.fateBinaryPath = nextValue
      index += 2
      continue
    }

    if (token === '--verify-checksums') {
      configuration.verifyChecksums = true
      const candidatePath = rawArguments[index + 1]
      if (candidatePath && !candidatePath.startsWith('--')) {
        configuration.verifyReceiptPath = candidatePath
        index += 2
      } else {
        index += 1
      }
      continue
    }

    throw new Error(`Unknown option: ${token}`)
  }

  return configuration
}

function decodeFateSingleQuotedString(encoded) {
  let output = ''
  let index = 0
  while (index < encoded.length) {
    const character = encoded[index]
    if (character === '\\' && index + 1 < encoded.length) {
      const escaped = encoded[index + 1]
      if (escaped === 't') {
        output += '\t'
      } else if (escaped === 'n') {
        output += '\n'
      } else if (escaped === 'r') {
        output += '\r'
      } else {
        output += escaped
      }
      index += 2
      continue
    }
    output += character
    index += 1
  }
  return output
}

function normalizeWhitespace(text) {
  return text.trim().split(/\s+/).join(' ')
}

function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function parseBenchSpecification(suiteDirectory, suiteName) {
  const specificationPath = join(suiteDirectory, 'bench.fate')
  const rawText = readFileSync(specificationPath, 'utf8')
  const fields = {}

  for (const rawLine of rawText.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (line.length === 0 || line.startsWith('#')) {
      continue
    }
    const match = /^host\s+([a-zA-Z0-9_-]+),\s*(.+)$/.exec(line)
    if (!match) {
      continue
    }
    const fieldName = match[1]
    const rawValue = match[2].trim()
    if (rawValue.startsWith("'") && rawValue.endsWith("'") && rawValue.length >= 2) {
      fields[fieldName] = decodeFateSingleQuotedString(rawValue.slice(1, -1))
    } else if (/^-?\d+(?:\.\d+)?$/.test(rawValue)) {
      fields[fieldName] = Number(rawValue)
    } else {
      fields[fieldName] = rawValue
    }
  }

  let sourceFileName = null
  for (const candidate of ['fate.fate', 'term.fate']) {
    if (existsSync(join(suiteDirectory, candidate))) {
      sourceFileName = candidate
      break
    }
  }
  if (!sourceFileName) {
    throw new Error(`Missing Fate source file in mark/${suiteName}`)
  }

  const requiredFields = ['program', 'entry', 'check', 'expect', 'size']
  for (const fieldName of requiredFields) {
    if (fields[fieldName] === undefined) {
      throw new Error(`Missing field "${fieldName}" in mark/${suiteName}/bench.fate`)
    }
  }

  return {
    suite: suiteName,
    program: String(fields.program),
    entry: String(fields.entry),
    checkSize: Number(fields.check),
    expectedCheckOutput: normalizeWhitespace(String(fields.expect)),
    defaultTimedSize: Number(fields.size),
    defaultRuns: fields.runs !== undefined ? Number(fields.runs) : DEFAULT_ITERATIONS,
    sourceRelativePath: `mark/${suiteName}/${sourceFileName}`,
    specificationRelativePath: `mark/${suiteName}/bench.fate`,
    sourceAbsolutePath: join(suiteDirectory, sourceFileName),
  }
}

function discoverSuites(selectedSuites) {
  if (!existsSync(MARK_DIRECTORY)) {
    throw new Error('Missing mark/ directory at repository root')
  }

  const directoryEntries = readdirSync(MARK_DIRECTORY).sort()
  const discovered = []

  for (const entryName of directoryEntries) {
    const fullPath = join(MARK_DIRECTORY, entryName)
    if (!statSync(fullPath).isDirectory()) {
      continue
    }
    const specificationPath = join(fullPath, 'bench.fate')
    if (!existsSync(specificationPath)) {
      continue
    }
    discovered.push(parseBenchSpecification(fullPath, entryName))
  }

  if (selectedSuites.length === 0) {
    return discovered
  }

  const byName = new Map(discovered.map((suite) => [suite.suite, suite]))
  const filtered = []
  for (const requested of selectedSuites) {
    const found = byName.get(requested)
    if (!found) {
      const availableNames = discovered.map((item) => item.suite).join(', ')
      throw new Error(`Unknown suite "${requested}". Available suites: ${availableNames}`)
    }
    filtered.push(found)
  }
  return filtered
}

function buildInterleavedSchedule(targets, iterations) {
  const schedule = []
  for (let roundIndex = 0; roundIndex < iterations; roundIndex += 1) {
    const rotated = []
    for (let offset = 0; offset < targets.length; offset += 1) {
      rotated.push(targets[(roundIndex + offset) % targets.length])
    }
    schedule.push(rotated)
  }
  return schedule
}

function runCommandQuiet(executable, argumentsList, workingDirectory) {
  const result = spawnSync(executable, argumentsList, {
    cwd: workingDirectory ?? REPOSITORY_ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 128 * 1024 * 1024,
  })
  return {
    ok: result.status === 0 && !result.error,
    status: result.status,
    stdout: typeof result.stdout === 'string' ? result.stdout : '',
    stderr: typeof result.stderr === 'string' ? result.stderr : '',
    errorMessage: result.error ? String(result.error.message) : '',
  }
}

function resolveFateInvocation(explicitBinaryPath) {
  if (explicitBinaryPath) {
    const resolvedExplicit = resolve(process.cwd(), explicitBinaryPath)
    if (!existsSync(resolvedExplicit)) {
      return {
        available: false,
        command: null,
        prefixArguments: [],
        label: 'unavailable',
      }
    }
    if (resolvedExplicit.endsWith('.js') || resolvedExplicit.endsWith('.mjs')) {
      return {
        available: true,
        command: process.execPath,
        prefixArguments: [resolvedExplicit],
        label: 'node script',
      }
    }
    return {
      available: true,
      command: resolvedExplicit,
      prefixArguments: [],
      label: 'fate',
    }
  }

  const candidates = []
  if (process.env.FATE_BINARY && process.env.FATE_BINARY.trim().length > 0) {
    candidates.push(resolve(process.cwd(), process.env.FATE_BINARY.trim()))
  }
  candidates.push(join(REPOSITORY_ROOT, 'host', 'native', 'fate'))
  candidates.push(join(REPOSITORY_ROOT, 'host', 'native', 'fate.exe'))
  candidates.push(join(REPOSITORY_ROOT, 'host', 'line.js'))

  for (const candidatePath of candidates) {
    if (!existsSync(candidatePath)) {
      continue
    }
    if (candidatePath.endsWith('.js') || candidatePath.endsWith('.mjs')) {
      return {
        available: true,
        command: process.execPath,
        prefixArguments: [candidatePath],
        label: 'node host/line.js',
      }
    }
    return {
      available: true,
      command: candidatePath,
      prefixArguments: [],
      label: 'fate',
    }
  }

  const probe = runCommandQuiet('fate', ['--version'])
  if (probe.ok) {
    return {
      available: true,
      command: 'fate',
      prefixArguments: [],
      label: 'fate',
    }
  }

  return {
    available: false,
    command: null,
    prefixArguments: [],
    label: 'unavailable',
  }
}

function queryFirstLine(executable, argumentsList) {
  const result = runCommandQuiet(executable, argumentsList)
  if (!result.ok) {
    return 'unavailable'
  }
  const combined = `${result.stdout}\n${result.stderr}`.trim()
  const firstLine = combined.split(/\r?\n/).find((line) => line.trim().length > 0)
  return firstLine ? firstLine.trim() : 'unavailable'
}

function collectGitMetadata() {
  const commitProbe = runCommandQuiet('git', ['-C', REPOSITORY_ROOT, 'rev-parse', 'HEAD'])
  const statusProbe = runCommandQuiet('git', ['-C', REPOSITORY_ROOT, 'status', '--porcelain'])
  return {
    commit: commitProbe.ok ? commitProbe.stdout.trim() : 'unknown',
    dirty: statusProbe.ok ? statusProbe.stdout.trim().length > 0 : null,
  }
}

function collectHardwareMetadata() {
  const cpuList = cpus()
  const cpuModel =
    cpuList.length > 0 && typeof cpuList[0].model === 'string'
      ? cpuList[0].model.trim()
      : 'unknown'
  return {
    operating_system: process.platform,
    architecture: process.arch,
    cpu_model: cpuModel,
    logical_cores: cpuList.length,
    total_memory_bytes: totalmem(),
  }
}

function collectToolchainMetadata(fateInvocation, targets) {
  let fateVersion = 'unavailable'
  if (fateInvocation.available) {
    fateVersion = queryFirstLine(fateInvocation.command, [
      ...fateInvocation.prefixArguments,
      '--version',
    ])
  }

  const metadata = {
    fate_version: fateVersion,
    node_version: process.version,
    rustc_version: queryFirstLine('rustc', ['--version']),
  }

  if (targets.includes('swift')) {
    metadata.swiftc_version = queryFirstLine('swiftc', ['--version'])
  }
  if (targets.includes('kotlin')) {
    metadata.kotlinc_version = queryFirstLine('kotlinc', ['-version'])
  }

  return metadata
}

function toCamelCase(kebabName) {
  return kebabName.replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase())
}

function toSnakeCase(kebabName) {
  return kebabName.replace(/-/g, '_')
}

function hoistKotlinImports(sourceText) {
  const importLines = []
  const bodyLines = []
  for (const line of sourceText.split('\n')) {
    if (line.startsWith('import ')) {
      if (!importLines.includes(line)) {
        importLines.push(line)
      }
    } else {
      bodyLines.push(line)
    }
  }
  if (importLines.length === 0) {
    return sourceText
  }
  return `${importLines.join('\n')}\n\n${bodyLines.join('\n')}`
}

function defaultCompilerFlagsForTarget(targetName) {
  if (targetName === 'node') {
    return ['fate build --emit node', 'node --experimental-strip-types']
  }
  if (targetName === 'rust') {
    return [
      'fate build --emit rust --monolith',
      'rustc --edition 2021 -A warnings -C opt-level=3 -C codegen-units=1 -C panic=unwind',
    ]
  }
  if (targetName === 'swift') {
    return [
      'fate build --emit swift',
      'swiftc -O -wmo -enforce-exclusivity=unchecked',
    ]
  }
  return [
    'fate build --emit kotlin',
    'kotlinc -nowarn -jvm-target 21 -Xno-param-assertions -Xno-call-assertions -Xno-receiver-assertions -include-runtime',
  ]
}

function compileTargetForSuite(fateInvocation, suiteSpecification, targetName) {
  const buildDirectory = join(SCRATCH_BUILD_DIRECTORY, suiteSpecification.suite, targetName)
  mkdirSync(buildDirectory, { recursive: true })

  const startNanoseconds = process.hrtime.bigint()
  const camelEntry = toCamelCase(suiteSpecification.entry)
  const snakeEntry = toSnakeCase(suiteSpecification.entry)

  const emitArguments = [
    ...fateInvocation.prefixArguments,
    'build',
    '--emit',
    targetName,
  ]
  if (targetName === 'rust') {
    emitArguments.push('--monolith')
  }
  emitArguments.push(suiteSpecification.sourceAbsolutePath)

  const emitResult = runCommandQuiet(fateInvocation.command, emitArguments, REPOSITORY_ROOT)
  if (!emitResult.ok) {
    const failureDetail = (emitResult.stderr || emitResult.stdout || emitResult.errorMessage).trim()
    return {
      ok: false,
      compileMilliseconds: Number(process.hrtime.bigint() - startNanoseconds) / 1e6,
      compilerFlags: defaultCompilerFlagsForTarget(targetName),
      failureReason: `fate emit failed: ${failureDetail.slice(0, 400)}`,
    }
  }

  const emittedSource = emitResult.stdout

  if (targetName === 'node') {
    const harnessPath = join(buildDirectory, 'program.mts')
    const harnessSource = `${emittedSource}\nconsole.log(${camelEntry}(Number(process.argv[2])))\n`
    writeFileSync(harnessPath, harnessSource, 'utf8')
    const esbuildBinary = join(REPOSITORY_ROOT, 'node_modules', '.bin', 'esbuild')
    if (existsSync(esbuildBinary)) {
      const bundlePath = join(buildDirectory, 'program.mjs')
      const bundleResult = runCommandQuiet(
        esbuildBinary,
        [
          harnessPath,
          '--bundle',
          '--minify',
          '--platform=node',
          '--target=node20',
          '--format=esm',
          `--outfile=${bundlePath}`,
        ],
        REPOSITORY_ROOT,
      )
      if (!bundleResult.ok) {
        return {
          ok: false,
          compileMilliseconds: Number(process.hrtime.bigint() - startNanoseconds) / 1e6,
          compilerFlags: [
            'fate build --emit node',
            'esbuild --bundle --minify --platform=node --target=node20 --format=esm',
          ],
          failureReason: `esbuild failed: ${(bundleResult.stderr || bundleResult.stdout).trim().slice(0, 400)}`,
        }
      }
      return {
        ok: true,
        compileMilliseconds: Number(process.hrtime.bigint() - startNanoseconds) / 1e6,
        compilerFlags: [
          'fate build --emit node',
          'esbuild --bundle --minify --platform=node --target=node20 --format=esm',
        ],
        runCommand: process.execPath,
        runArguments: [bundlePath],
      }
    }

    return {
      ok: true,
      compileMilliseconds: Number(process.hrtime.bigint() - startNanoseconds) / 1e6,
      compilerFlags: defaultCompilerFlagsForTarget('node'),
      runCommand: process.execPath,
      runArguments: ['--experimental-strip-types', harnessPath],
    }
  }

  if (targetName === 'rust') {
    const sourcePath = join(buildDirectory, 'program.rs')
    const binaryPath = join(
      buildDirectory,
      process.platform === 'win32' ? 'program.exe' : 'program',
    )
    const returnsResult = new RegExp(
      `fn\\s+${snakeEntry}\\([^)]*\\)\\s*->\\s*std::result::Result<`,
    ).test(emittedSource)
    const callExpression = returnsResult
      ? `match ${snakeEntry}(input_size) { Ok(value) => value, Err(error) => panic!("{}", error.note) }`
      : `${snakeEntry}(input_size)`
    const wrappedSource = `${emittedSource}\nfn main() {\n    let input_size: i64 = std::env::args().nth(1).expect("missing size").parse().expect("invalid size");\n    println!("{}", ${callExpression});\n}\n`
    writeFileSync(sourcePath, wrappedSource, 'utf8')

    const rustResult = runCommandQuiet(
      'rustc',
      [
        '--edition',
        '2021',
        '-A',
        'warnings',
        '-C',
        'opt-level=3',
        '-C',
        'codegen-units=1',
        '-C',
        'panic=unwind',
        sourcePath,
        '-o',
        binaryPath,
      ],
      REPOSITORY_ROOT,
    )
    if (!rustResult.ok) {
      return {
        ok: false,
        compileMilliseconds: Number(process.hrtime.bigint() - startNanoseconds) / 1e6,
        compilerFlags: defaultCompilerFlagsForTarget('rust'),
        failureReason: `rustc failed: ${(rustResult.stderr || rustResult.stdout || rustResult.errorMessage).trim().slice(0, 400)}`,
      }
    }

    return {
      ok: true,
      compileMilliseconds: Number(process.hrtime.bigint() - startNanoseconds) / 1e6,
      compilerFlags: defaultCompilerFlagsForTarget('rust'),
      runCommand: binaryPath,
      runArguments: [],
    }
  }

  if (targetName === 'swift') {
    const sourcePath = join(buildDirectory, 'program.swift')
    const binaryPath = join(buildDirectory, 'program')
    const throwsError = new RegExp(`func\\s+${camelEntry}\\([^)]*\\)[^{]*throws`).test(
      emittedSource,
    )
    const attemptPrefix = throwsError ? 'try! ' : ''
    const wrappedSource = `${emittedSource}\nprint(${attemptPrefix}${camelEntry}(Int(CommandLine.arguments[1])!))\n`
    writeFileSync(sourcePath, wrappedSource, 'utf8')

    const swiftResult = runCommandQuiet(
      'swiftc',
      ['-O', '-wmo', '-enforce-exclusivity=unchecked', '-o', binaryPath, sourcePath],
      REPOSITORY_ROOT,
    )
    if (!swiftResult.ok) {
      return {
        ok: false,
        compileMilliseconds: Number(process.hrtime.bigint() - startNanoseconds) / 1e6,
        compilerFlags: defaultCompilerFlagsForTarget('swift'),
        failureReason: `swiftc failed: ${(swiftResult.stderr || swiftResult.stdout || swiftResult.errorMessage).trim().slice(0, 400)}`,
      }
    }

    return {
      ok: true,
      compileMilliseconds: Number(process.hrtime.bigint() - startNanoseconds) / 1e6,
      compilerFlags: defaultCompilerFlagsForTarget('swift'),
      runCommand: binaryPath,
      runArguments: [],
    }
  }

  const sourcePath = join(buildDirectory, 'program.kt')
  const archivePath = join(buildDirectory, 'program.jar')
  const wrappedSource = hoistKotlinImports(
    `${emittedSource}\nfun main(arguments: Array<String>) { println(${camelEntry}(arguments[0].toLong())) }\n`,
  )
  writeFileSync(sourcePath, wrappedSource, 'utf8')

  const kotlinResult = runCommandQuiet(
    'kotlinc',
    [
      sourcePath,
      '-nowarn',
      '-jvm-target',
      '21',
      '-Xno-param-assertions',
      '-Xno-call-assertions',
      '-Xno-receiver-assertions',
      '-include-runtime',
      '-d',
      archivePath,
    ],
    REPOSITORY_ROOT,
  )
  if (!kotlinResult.ok) {
    return {
      ok: false,
      compileMilliseconds: Number(process.hrtime.bigint() - startNanoseconds) / 1e6,
      compilerFlags: defaultCompilerFlagsForTarget('kotlin'),
      failureReason: `kotlinc failed: ${(kotlinResult.stderr || kotlinResult.stdout || kotlinResult.errorMessage).trim().slice(0, 400)}`,
    }
  }

  return {
    ok: true,
    compileMilliseconds: Number(process.hrtime.bigint() - startNanoseconds) / 1e6,
    compilerFlags: defaultCompilerFlagsForTarget('kotlin'),
    runCommand: 'java',
    runArguments: ['-jar', archivePath],
  }
}

function executeTimedSample(compiledTarget, workloadSize) {
  const fullArguments = [...compiledTarget.runArguments, String(workloadSize)]
  const startNanoseconds = process.hrtime.bigint()
  const execution = spawnSync(compiledTarget.runCommand, fullArguments, {
    cwd: REPOSITORY_ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 128 * 1024 * 1024,
  })
  const elapsedNanoseconds = Number(process.hrtime.bigint() - startNanoseconds)

  if (execution.status !== 0 || execution.error) {
    const detail = (
      execution.stderr ||
      execution.stdout ||
      (execution.error ? execution.error.message : `exit ${execution.status}`)
    ).trim()
    throw new Error(`Execution failed (${detail.slice(0, 300)})`)
  }

  const normalizedOutput = normalizeWhitespace(execution.stdout)
  return {
    elapsedNanoseconds,
    normalizedOutput,
    stdoutSha256: sha256Text(normalizedOutput),
  }
}

function probePeakResidentSetBytes(compiledTarget, workloadSize) {
  if (!existsSync('/usr/bin/time')) {
    return null
  }
  const timeFlag = process.platform === 'darwin' ? '-l' : '-v'
  const probe = spawnSync(
    '/usr/bin/time',
    [timeFlag, compiledTarget.runCommand, ...compiledTarget.runArguments, String(workloadSize)],
    {
      cwd: REPOSITORY_ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 128 * 1024 * 1024,
    },
  )
  if (probe.status !== 0 || probe.error) {
    return null
  }
  const stderrText = typeof probe.stderr === 'string' ? probe.stderr : ''
  if (process.platform === 'darwin') {
    const darwinMatch = /(\d+)\s+maximum resident set size/i.exec(stderrText)
    return darwinMatch ? Number.parseInt(darwinMatch[1], 10) : null
  }
  const linuxMatch = /Maximum resident set size \(kbytes\):\s*(\d+)/i.exec(stderrText)
  return linuxMatch ? Number.parseInt(linuxMatch[1], 10) * 1024 : null
}

function roundNumber(value, decimals) {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

function summarizeNanoseconds(samplesNanoseconds) {
  if (samplesNanoseconds.length === 0) {
    return {
      minimum_milliseconds: null,
      median_milliseconds: null,
      percentile_95_milliseconds: null,
      maximum_milliseconds: null,
      mean_milliseconds: null,
    }
  }
  const sorted = [...samplesNanoseconds].sort((left, right) => left - right)
  const count = sorted.length
  const middle = Math.floor(count / 2)
  const medianNanoseconds =
    count % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
  const percentile95Index = Math.min(count - 1, Math.ceil(count * 0.95) - 1)
  const totalNanoseconds = sorted.reduce((accumulator, value) => accumulator + value, 0)

  return {
    minimum_milliseconds: roundNumber(sorted[0] / 1e6, 3),
    median_milliseconds: roundNumber(medianNanoseconds / 1e6, 3),
    percentile_95_milliseconds: roundNumber(sorted[percentile95Index] / 1e6, 3),
    maximum_milliseconds: roundNumber(sorted[count - 1] / 1e6, 3),
    mean_milliseconds: roundNumber(totalNanoseconds / count / 1e6, 3),
  }
}

function scanPrivacyLeaks(serializedText) {
  const lowered = serializedText.toLowerCase()
  const forwardSlash = '/'
  const backSlash = '\\'
  const rules = [
    {
      token: `${forwardSlash}users${forwardSlash}`,
      reason: 'detected macOS user home path',
    },
    {
      token: `${forwardSlash}home${forwardSlash}`,
      reason: 'detected Linux user home path',
    },
    {
      token: `:${backSlash}users${backSlash}`,
      reason: 'detected Windows user home path',
    },
    {
      token: '.local',
      reason: 'detected local mDNS hostname',
    },
    {
      token: `macbook${'-'}pro`,
      reason: 'detected local laptop hostname',
    },
    {
      token: `mac${'-'}mini`,
      reason: 'detected local build-host hostname',
    },
    {
      token: `.worktree${forwardSlash}`,
      reason: 'detected local git worktree path',
    },
  ]

  const violations = []
  for (const rule of rules) {
    if (lowered.includes(rule.token)) {
      violations.push(rule.reason)
    }
  }
  return violations
}

function canonicalizeReceiptPayload(receiptWithoutDigest) {
  return JSON.stringify(receiptWithoutDigest)
}

function attachReceiptDigest(receiptWithoutDigest) {
  const receiptSha256 = sha256Text(canonicalizeReceiptPayload(receiptWithoutDigest))
  return {
    ...receiptWithoutDigest,
    receipt_sha256: receiptSha256,
  }
}

function verifySavedReceiptFile(receiptPath) {
  const resolvedPath = resolve(process.cwd(), receiptPath)
  if (!existsSync(resolvedPath)) {
    throw new Error(`Receipt file not found: ${receiptPath}`)
  }

  const rawText = readFileSync(resolvedPath, 'utf8')
  const privacyViolations = scanPrivacyLeaks(rawText)
  const parsed = JSON.parse(rawText)
  const errors = []

  if (privacyViolations.length > 0) {
    for (const violation of privacyViolations) {
      errors.push(`privacy: ${violation}`)
    }
  }

  if (parsed.schema !== RECEIPT_SCHEMA) {
    errors.push(`schema mismatch: expected ${RECEIPT_SCHEMA}, found ${String(parsed.schema)}`)
  }

  const storedDigest = parsed.receipt_sha256
  const payloadCopy = { ...parsed }
  delete payloadCopy.receipt_sha256
  const expectedDigest = sha256Text(canonicalizeReceiptPayload(payloadCopy))
  if (typeof storedDigest !== 'string' || storedDigest !== expectedDigest) {
    errors.push(
      `receipt_sha256 mismatch: stored=${String(storedDigest)} expected=${expectedDigest}`,
    )
  }

  if (!Array.isArray(parsed.suites) || parsed.suites.length === 0) {
    errors.push('suites list must be a non-empty array')
  } else {
    for (const suiteEntry of parsed.suites) {
      if (parsed.mode === 'measured') {
        if (suiteEntry.expected_check_passed !== true) {
          errors.push(`suite ${suiteEntry.suite}: expected_check_passed is not true`)
        }
        if (suiteEntry.checksum_match !== true) {
          errors.push(`suite ${suiteEntry.suite}: checksum_match is not true`)
        }
        const targetMap = suiteEntry.targets ?? {}
        const targetNames = Object.keys(targetMap)
        let referenceTimedHash = null
        for (const targetName of targetNames) {
          const targetData = targetMap[targetName]
          if (targetData.status !== 'passed') {
            errors.push(`suite ${suiteEntry.suite} target ${targetName}: status=${targetData.status}`)
            continue
          }
          if (typeof targetData.timed_stdout_sha256 !== 'string' || targetData.timed_stdout_sha256.length !== 64) {
            errors.push(`suite ${suiteEntry.suite} target ${targetName}: missing timed_stdout_sha256`)
            continue
          }
          if (referenceTimedHash === null) {
            referenceTimedHash = targetData.timed_stdout_sha256
          } else if (targetData.timed_stdout_sha256 !== referenceTimedHash) {
            errors.push(
              `suite ${suiteEntry.suite} target ${targetName}: timed_stdout_sha256 diverges from reference target`,
            )
          }
        }
      }
    }
  }

  if (errors.length > 0) {
    process.stderr.write(`Receipt verification FAILED (${errors.length} errors):\n`)
    for (const message of errors) {
      process.stderr.write(`  - ${message}\n`)
    }
    process.exit(1)
  }

  process.stdout.write(
    `Receipt verification PASSED: ${parsed.suites.length} suites, mode=${parsed.mode}, receipt_sha256=${storedDigest.slice(0, 12)}\n`,
  )
}

function formatMillisecondsCell(value) {
  return typeof value === 'number' ? value.toFixed(3) : 'planned'
}

function formatMegabytesCell(bytes) {
  if (typeof bytes !== 'number') {
    return 'n/a'
  }
  return (bytes / (1024 * 1024)).toFixed(1)
}

function renderMarkdownTable(receipt) {
  const lines = [
    '| Suite | Target | Status | Size | Median (ms) | p95 (ms) | Minimum (ms) | Maximum (ms) | Peak RSS (MiB) | Stdout SHA-256 |',
    '| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
  ]

  for (const suiteEntry of receipt.suites) {
    for (const targetName of receipt.configuration.targets) {
      const targetRecord = suiteEntry.targets[targetName]
      const shortHash = targetRecord.timed_stdout_sha256
        ? `\`${targetRecord.timed_stdout_sha256.slice(0, 12)}\``
        : 'planned'
      lines.push(
        `| \`${suiteEntry.suite}\` | \`${targetName}\` | ${targetRecord.status} | ${suiteEntry.timed_size} | ${formatMillisecondsCell(targetRecord.median_milliseconds)} | ${formatMillisecondsCell(targetRecord.percentile_95_milliseconds)} | ${formatMillisecondsCell(targetRecord.minimum_milliseconds)} | ${formatMillisecondsCell(targetRecord.maximum_milliseconds)} | ${formatMegabytesCell(targetRecord.peak_rss_bytes)} | ${shortHash} |`,
      )
    }
  }

  return `${lines.join('\n')}\n`
}

function runSuiteDryRun(suiteSpecification, configuration) {
  const timedSize = configuration.sizeOverride ?? suiteSpecification.defaultTimedSize
  const roundOrder = buildInterleavedSchedule(configuration.targets, configuration.iterations)
  const targetEntries = {}

  for (const targetName of configuration.targets) {
    targetEntries[targetName] = {
      status: 'planned',
      compiler_flags: defaultCompilerFlagsForTarget(targetName),
      compile_milliseconds: null,
      check_stdout_sha256: null,
      timed_stdout_sha256: null,
      samples_nanoseconds: [],
      minimum_milliseconds: null,
      median_milliseconds: null,
      percentile_95_milliseconds: null,
      maximum_milliseconds: null,
      mean_milliseconds: null,
      peak_rss_bytes: null,
    }
  }

  return {
    suite: suiteSpecification.suite,
    entry: suiteSpecification.entry,
    source_path: suiteSpecification.sourceRelativePath,
    specification_path: suiteSpecification.specificationRelativePath,
    check_size: suiteSpecification.checkSize,
    expected_check_output: suiteSpecification.expectedCheckOutput,
    timed_size: timedSize,
    round_order: roundOrder,
    checksum_match: null,
    expected_check_passed: null,
    targets: targetEntries,
  }
}

function runSuiteMeasured(fateInvocation, suiteSpecification, configuration) {
  const timedSize = configuration.sizeOverride ?? suiteSpecification.defaultTimedSize
  const roundOrder = buildInterleavedSchedule(configuration.targets, configuration.iterations)
  const compiledTargets = new Map()
  const targetEntries = {}
  let expectedCheckPassed = true
  let hadFailure = false

  for (const targetName of configuration.targets) {
    const compiled = compileTargetForSuite(fateInvocation, suiteSpecification, targetName)
    if (!compiled.ok) {
      hadFailure = true
      expectedCheckPassed = false
      targetEntries[targetName] = {
        status: 'failed',
        failure_reason: compiled.failureReason,
        compiler_flags: compiled.compilerFlags,
        compile_milliseconds: roundNumber(compiled.compileMilliseconds, 3),
        check_stdout_sha256: null,
        timed_stdout_sha256: null,
        samples_nanoseconds: [],
        minimum_milliseconds: null,
        median_milliseconds: null,
        percentile_95_milliseconds: null,
        maximum_milliseconds: null,
        mean_milliseconds: null,
        peak_rss_bytes: null,
      }
      continue
    }

    compiledTargets.set(targetName, compiled)
    targetEntries[targetName] = {
      status: 'passed',
      compiler_flags: compiled.compilerFlags,
      compile_milliseconds: roundNumber(compiled.compileMilliseconds, 3),
      check_stdout_sha256: null,
      timed_stdout_sha256: null,
      samples_nanoseconds: [],
      minimum_milliseconds: null,
      median_milliseconds: null,
      percentile_95_milliseconds: null,
      maximum_milliseconds: null,
      mean_milliseconds: null,
      peak_rss_bytes: null,
    }
  }

  for (const [targetName, compiled] of compiledTargets.entries()) {
    try {
      const checkSample = executeTimedSample(compiled, suiteSpecification.checkSize)
      targetEntries[targetName].check_stdout_sha256 = checkSample.stdoutSha256
      if (checkSample.normalizedOutput !== suiteSpecification.expectedCheckOutput) {
        expectedCheckPassed = false
        hadFailure = true
        targetEntries[targetName].status = 'failed'
        targetEntries[targetName].failure_reason =
          `check output mismatch: got "${checkSample.normalizedOutput.slice(0, 120)}", expected "${suiteSpecification.expectedCheckOutput.slice(0, 120)}"`
        compiledTargets.delete(targetName)
      }
    } catch (error) {
      expectedCheckPassed = false
      hadFailure = true
      targetEntries[targetName].status = 'failed'
      targetEntries[targetName].failure_reason = String(error.message)
      compiledTargets.delete(targetName)
    }
  }

  const activeTargets = [...compiledTargets.keys()]
  if (activeTargets.length > 0) {
    const warmupSchedule = buildInterleavedSchedule(activeTargets, configuration.warmup)
    for (const roundTargets of warmupSchedule) {
      for (const targetName of roundTargets) {
        const compiled = compiledTargets.get(targetName)
        executeTimedSample(compiled, timedSize)
      }
    }

    for (const targetName of activeTargets) {
      const compiled = compiledTargets.get(targetName)
      targetEntries[targetName].peak_rss_bytes = probePeakResidentSetBytes(compiled, timedSize)
    }

    for (const roundTargets of roundOrder) {
      for (const targetName of roundTargets) {
        const compiled = compiledTargets.get(targetName)
        if (!compiled) {
          continue
        }
        const sample = executeTimedSample(compiled, timedSize)
        const record = targetEntries[targetName]
        record.samples_nanoseconds.push(sample.elapsedNanoseconds)
        if (record.timed_stdout_sha256 === null) {
          record.timed_stdout_sha256 = sample.stdoutSha256
        } else if (record.timed_stdout_sha256 !== sample.stdoutSha256) {
          hadFailure = true
          record.status = 'failed'
          record.failure_reason = 'nondeterministic stdout SHA-256 across measured iterations'
        }
      }
    }
  }

  let checksumMatch = !hadFailure
  let referenceTimedHash = null
  for (const targetName of configuration.targets) {
    const record = targetEntries[targetName]
    const statistics = summarizeNanoseconds(record.samples_nanoseconds)
    Object.assign(record, statistics)
    if (record.status !== 'passed') {
      checksumMatch = false
      continue
    }
    if (referenceTimedHash === null) {
      referenceTimedHash = record.timed_stdout_sha256
    } else if (record.timed_stdout_sha256 !== referenceTimedHash) {
      checksumMatch = false
      record.status = 'failed'
      record.failure_reason = 'timed stdout SHA-256 diverged from reference target'
    }
  }

  return {
    suite: suiteSpecification.suite,
    entry: suiteSpecification.entry,
    source_path: suiteSpecification.sourceRelativePath,
    specification_path: suiteSpecification.specificationRelativePath,
    check_size: suiteSpecification.checkSize,
    expected_check_output: suiteSpecification.expectedCheckOutput,
    timed_size: timedSize,
    round_order: roundOrder,
    checksum_match: checksumMatch,
    expected_check_passed: expectedCheckPassed,
    targets: targetEntries,
  }
}

function main() {
  const configuration = parseArguments(process.argv.slice(2))
  if (configuration.help) {
    printUsage()
    return
  }

  if (configuration.verifyReceiptPath) {
    verifySavedReceiptFile(configuration.verifyReceiptPath)
    return
  }

  const suites = discoverSuites(configuration.suites)
  const fateInvocation = resolveFateInvocation(configuration.fateBinaryPath)

  if (!configuration.dryRun && !fateInvocation.available) {
    throw new Error(
      'No Fate executable found. Build with pnpm make:native (or pnpm make:cli) or pass --fate-binary <path>.',
    )
  }

  const gitMetadata = collectGitMetadata()
  const hardwareMetadata = collectHardwareMetadata()
  const toolchainMetadata = collectToolchainMetadata(fateInvocation, configuration.targets)

  const suiteResults = []
  let allSuitesPassed = true

  for (const suiteSpecification of suites) {
    if (configuration.dryRun) {
      suiteResults.push(runSuiteDryRun(suiteSpecification, configuration))
    } else {
      const measuredResult = runSuiteMeasured(fateInvocation, suiteSpecification, configuration)
      suiteResults.push(measuredResult)
      if (!measuredResult.expected_check_passed || !measuredResult.checksum_match) {
        allSuitesPassed = false
      }
    }
  }

  const receipt = attachReceiptDigest({
    schema: RECEIPT_SCHEMA,
    generated_at: new Date().toISOString(),
    mode: configuration.dryRun ? 'dry_run' : 'measured',
    git: gitMetadata,
    toolchain: toolchainMetadata,
    hardware: hardwareMetadata,
    configuration: {
      targets: configuration.targets,
      iterations: configuration.iterations,
      warmup: configuration.warmup,
      interleaving: 'balanced_abab',
      verify_checksums: configuration.verifyChecksums,
      size_override: configuration.sizeOverride,
    },
    suites: suiteResults,
  })

  const serializedJson = `${JSON.stringify(receipt, null, 2)}\n`
  const markdownTable = renderMarkdownTable(receipt)

  const privacyViolations = [
    ...scanPrivacyLeaks(serializedJson),
    ...scanPrivacyLeaks(markdownTable),
  ]
  if (privacyViolations.length > 0) {
    throw new Error(
      `Refusing to emit receipt with local privacy leaks: ${privacyViolations.join(', ')}`,
    )
  }

  if (configuration.outputPath) {
    const resolvedOutputPath = resolve(process.cwd(), configuration.outputPath)
    mkdirSync(dirname(resolvedOutputPath), { recursive: true })
    writeFileSync(resolvedOutputPath, serializedJson, 'utf8')
  }

  if (configuration.markdownOutputPath) {
    const resolvedMarkdownPath = resolve(process.cwd(), configuration.markdownOutputPath)
    mkdirSync(dirname(resolvedMarkdownPath), { recursive: true })
    writeFileSync(resolvedMarkdownPath, markdownTable, 'utf8')
  }

  if (configuration.jsonOutput) {
    process.stdout.write(serializedJson)
  } else {
    process.stdout.write(
      `Schema: ${receipt.schema} (${receipt.mode})\n` +
        `Git HEAD: ${receipt.git.commit.slice(0, 12)} (dirty=${String(receipt.git.dirty)})\n` +
        `Hardware: ${receipt.hardware.operating_system}/${receipt.hardware.architecture} (${receipt.hardware.cpu_model}, ${receipt.hardware.logical_cores} logical cores)\n` +
        `Toolchain: fate=${receipt.toolchain.fate_version}, node=${receipt.toolchain.node_version}, rustc=${receipt.toolchain.rustc_version}\n` +
        `Schedule: ${receipt.suites.length} suites, targets=${receipt.configuration.targets.join(',')}, warmup=${receipt.configuration.warmup}, iterations=${receipt.configuration.iterations} (${receipt.configuration.interleaving})\n` +
        `Receipt SHA-256: ${receipt.receipt_sha256}\n\n` +
        markdownTable,
    )
  }

  if (!configuration.dryRun && configuration.verifyChecksums && !allSuitesPassed) {
    process.stderr.write('One or more benchmark suites failed verification or checksum parity.\n')
    process.exit(1)
  }
}

try {
  main()
} catch (error) {
  process.stderr.write(`bench-receipts error: ${error instanceof Error ? error.message : String(error)}\n`)
  process.exit(1)
}
