import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

type TargetName = 'term-node' | 'term-rust' | 'native-ts' | 'native-rs'

interface BenchmarkSpec {
  slug: string
  description: string
  defaultSize: number
  quickSize: number
}

interface RunnerOptions {
  quick: boolean
  noWrite: boolean
  only: string[] | null
  warmup: number
  runs: number
  outDirectory: string
  buildDirectory: string
}

interface BuiltTarget {
  target: TargetName
  command: string
  arguments: string[]
  buildCommand: string
  compileMs: number
}

interface TargetStats {
  target: TargetName
  checksum: string
  medianMs: number
  p95Ms: number
  iqrMs: number
  minMs: number
  maxMs: number
  compileMs: number
  samplesMs: number[]
}

interface BenchmarkResult {
  slug: string
  description: string
  size: number
  checksum: string
  checksumMatch: boolean
  targets: Record<TargetName, TargetStats>
  ratios: {
    termRustOverNativeRust: number
    termNodeOverNativeTs: number
    termRustOverTermNode: number
  }
}

interface ReportDocument {
  schemaVersion: number
  mode: 'quick' | 'full'
  generatedAt: string
  warmupRuns: number
  measuredRuns: number
  host: {
    platform: string
    arch: string
    cpuModel: string
    cpuCount: number
    nodeVersion: string
    rustcVersion: string
  }
  rustFlags: string[]
  allChecksumsMatch: boolean
  benchmarks: BenchmarkResult[]
}

const BENCHMARKS: BenchmarkSpec[] = [
  {
    slug: 'json-text-parse',
    description: 'Structured JSON document build, recursive-descent parse, and field aggregation',
    defaultSize: 1500,
    quickSize: 400,
  },
  {
    slug: 'byte-codecs',
    description: '64 KiB hex, base64, and UTF-8 round-trip encoding/decoding with byte-builder and join-bytes',
    defaultSize: 40,
    quickSize: 4,
  },
  {
    slug: 'sorting',
    description: 'Deterministic integer sort and stable multi-field record sort-by with heavy key collisions',
    defaultSize: 25000,
    quickSize: 2000,
  },
  {
    slug: 'hash-churn',
    description: 'Hash map insert, lookup, update, delete, and value-iteration churn',
    defaultSize: 40000,
    quickSize: 4000,
  },
  {
    slug: 'pipeline-fusion',
    description: 'Pure numeric map -> filter -> reduce collection pipelines over lists',
    defaultSize: 500000,
    quickSize: 20000,
  },
  {
    slug: 'channel-throughput',
    description: 'Concurrent producer/consumer message passing through unbounded and bounded channels',
    defaultSize: 20000,
    quickSize: 2000,
  },
  {
    slug: 'unicode-scan',
    description: 'Multilingual Unicode scalar counting, sequential scanning, slicing, case, and search',
    defaultSize: 800,
    quickSize: 80,
  },
]

const RUNTIME_DIRECTORY = path.dirname(fileURLToPath(import.meta.url))
const REPOSITORY_ROOT = path.resolve(RUNTIME_DIRECTORY, '..', '..', '..')
const CLI_ENTRY = path.join(REPOSITORY_ROOT, 'host', 'line.js')
const ESBUILD_BINARY = path.join(REPOSITORY_ROOT, 'node_modules', '.bin', 'esbuild')

function parseOptions(argv: string[]): RunnerOptions {
  let quick = false
  let noWrite = false
  let only: string[] | null = null
  let warmupOverride: number | null = null
  let runsOverride: number | null = null
  let outDirectory = path.join(RUNTIME_DIRECTORY, 'results')
  let buildDirectory = path.join(RUNTIME_DIRECTORY, '.build')

  for (let index = 0; index < argv.length; index++) {
    const token = argv[index]
    if (token === '--quick') {
      quick = true
    } else if (token === '--no-write') {
      noWrite = true
    } else if (token === '--only') {
      const raw = argv[++index] ?? ''
      only = raw
        .split(',')
        .map((entry) => entry.trim())
        .filter((entry) => entry.length > 0)
    } else if (token === '--warmup') {
      warmupOverride = Number(argv[++index])
    } else if (token === '--runs') {
      runsOverride = Number(argv[++index])
    } else if (token === '--out') {
      outDirectory = path.resolve(argv[++index] ?? outDirectory)
    } else if (token === '--build-dir') {
      buildDirectory = path.resolve(argv[++index] ?? buildDirectory)
    } else if (token === '--help' || token === '-h') {
      printUsage()
      process.exit(0)
    } else {
      throw new Error(`Unknown option: ${token}`)
    }
  }

  const warmup = warmupOverride ?? (quick ? 1 : 3)
  const runs = runsOverride ?? (quick ? 3 : 11)

  if (!Number.isInteger(warmup) || warmup < 0) {
    throw new Error(`Invalid --warmup value: ${warmup}`)
  }
  if (!Number.isInteger(runs) || runs < 1) {
    throw new Error(`Invalid --runs value: ${runs}`)
  }

  return {
    quick,
    noWrite,
    only,
    warmup,
    runs,
    outDirectory,
    buildDirectory,
  }
}

function printUsage(): void {
  const lines = [
    'Usage: node --import node_modules/tsx/dist/loader.mjs deck/benchmark/case/runtime/run.ts [options]',
    '',
    'Options:',
    '  --quick               Small input sizes, 1 warmup, 3 measured runs, rustc -O (fast smoke)',
    '  --only <slugs>        Comma-separated benchmark slugs to run',
    '  --warmup <n>          Number of warmup iterations per target',
    '  --runs <n>            Number of measured iterations per target',
    '  --out <dir>           Output directory for latest.json and latest.md',
    '  --build-dir <dir>     Directory for compiled intermediate artifacts',
    '  --no-write            Print summary without writing report files',
  ]
  console.log(lines.join('\n'))
}

function runCommand(command: string, commandArguments: string[]): { stdout: string; durationMs: number } {
  const started = process.hrtime.bigint()
  const stdout = execFileSync(command, commandArguments, {
    cwd: REPOSITORY_ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  const elapsed = process.hrtime.bigint() - started
  return {
    stdout,
    durationMs: Number(elapsed) / 1_000_000,
  }
}

function getToolVersion(command: string, commandArguments: string[]): string {
  try {
    const stdout = execFileSync(command, commandArguments, {
      cwd: REPOSITORY_ROOT,
      encoding: 'utf8',
    })
    return stdout.trim().split('\n')[0] ?? 'unknown'
  } catch {
    return 'unavailable'
  }
}

function rustFlagsFor(quick: boolean): string[] {
  if (quick) {
    return ['--edition', '2021', '-O', '-C', 'panic=unwind', '-A', 'warnings']
  }
  return [
    '--edition',
    '2021',
    '-C',
    'opt-level=3',
    '-C',
    'lto=fat',
    '-C',
    'codegen-units=1',
    '-C',
    'panic=unwind',
    '-C',
    'strip=symbols',
    '-A',
    'warnings',
  ]
}

function detectRustRunSignature(source: string): { isAsync: boolean; isResult: boolean } {
  const match = /(?:pub\s+)?(async\s+)?fn\s+run\s*\([^{]*\{/.exec(source)
  if (!match) {
    throw new Error('Could not find `fn run(` in emitted Rust source')
  }
  const header = match[0]
  return {
    isAsync: Boolean(match[1]),
    isResult: header.includes('Result<'),
  }
}

function appendNodeMain(source: string): string {
  return [
    source,
    '',
    'const __runtimeBenchSize = Number(process.argv[2] ?? 0)',
    'Promise.resolve(run(__runtimeBenchSize)).then((result) => {',
    '  console.log(result)',
    '})',
    '',
  ].join('\n')
}

function appendRustMain(source: string): string {
  const { isAsync, isResult } = detectRustRunSignature(source)
  const callExpression = isAsync ? '__term_block_on(run(size))' : 'run(size)'
  const unwrapSuffix = isResult ? '.unwrap()' : ''

  return [
    source,
    '',
    'fn main() {',
    '    let size: i64 = std::env::args()',
    '        .nth(1)',
    '        .expect("size")',
    '        .parse()',
    '        .expect("size");',
    `    let output = ${callExpression}${unwrapSuffix};`,
    '    println!("{}", output);',
    '}',
    '',
  ].join('\n')
}

function bundleNodeTarget(
  target: TargetName,
  sourcePath: string,
  outputPath: string,
  priorMs: number,
): BuiltTarget {
  const esbuildArguments = [
    sourcePath,
    '--bundle',
    '--platform=node',
    '--format=esm',
    '--target=node20',
    '--minify',
    `--outfile=${outputPath}`,
    '--log-level=error',
  ]
  const built = runCommand(ESBUILD_BINARY, esbuildArguments)
  return {
    target,
    command: process.execPath,
    arguments: [outputPath],
    buildCommand: `esbuild ${esbuildArguments.join(' ')}`,
    compileMs: priorMs + built.durationMs,
  }
}

function compileRustTarget(
  target: TargetName,
  sourcePath: string,
  outputPath: string,
  flags: string[],
  priorMs: number,
): BuiltTarget {
  const rustArguments = [...flags, sourcePath, '-o', outputPath]
  const built = runCommand('rustc', rustArguments)
  return {
    target,
    command: outputPath,
    arguments: [],
    buildCommand: `rustc ${rustArguments.join(' ')}`,
    compileMs: priorMs + built.durationMs,
  }
}

function buildAllTargets(spec: BenchmarkSpec, options: RunnerOptions, rustFlags: string[]): BuiltTarget[] {
  const sourceDirectory = path.join(RUNTIME_DIRECTORY, spec.slug)
  const targetBuildDirectory = path.join(options.buildDirectory, spec.slug)
  mkdirSync(targetBuildDirectory, { recursive: true })

  const termSource = path.join(sourceDirectory, 'term.term')
  const nativeTsSource = path.join(sourceDirectory, 'same.ts')
  const nativeRsSource = path.join(sourceDirectory, 'same.rs')

  // 1. Term -> Node
  const emittedNodeSource = path.join(targetBuildDirectory, 'term-node.ts')
  const emitNode = runCommand(process.execPath, [
    CLI_ENTRY,
    'build',
    '--emit',
    'node',
    termSource,
    '--output',
    emittedNodeSource,
  ])
  const nodeBody = readFileSync(emittedNodeSource, 'utf8')
  writeFileSync(emittedNodeSource, appendNodeMain(nodeBody), 'utf8')
  const termNode = bundleNodeTarget(
    'term-node',
    emittedNodeSource,
    path.join(targetBuildDirectory, 'term-node.mjs'),
    emitNode.durationMs,
  )

  // 2. Term -> Rust
  const emittedRustSource = path.join(targetBuildDirectory, 'term-rust.rs')
  const emitRust = runCommand(process.execPath, [
    CLI_ENTRY,
    'build',
    '--emit',
    'rust',
    termSource,
    '--output',
    emittedRustSource,
  ])
  const rustBody = readFileSync(emittedRustSource, 'utf8')
  writeFileSync(emittedRustSource, appendRustMain(rustBody), 'utf8')
  const termRust = compileRustTarget(
    'term-rust',
    emittedRustSource,
    path.join(targetBuildDirectory, 'term-rust'),
    rustFlags,
    emitRust.durationMs,
  )

  // 3. Native TypeScript (Node)
  const nativeTs = bundleNodeTarget(
    'native-ts',
    nativeTsSource,
    path.join(targetBuildDirectory, 'native-ts.mjs'),
    0,
  )

  // 4. Native Rust
  const nativeRs = compileRustTarget(
    'native-rs',
    nativeRsSource,
    path.join(targetBuildDirectory, 'native-rs'),
    rustFlags,
    0,
  )

  return [termNode, termRust, nativeTs, nativeRs]
}

function percentile(sorted: number[], ratio: number): number {
  if (sorted.length === 0) {
    return 0
  }
  if (sorted.length === 1) {
    return sorted[0]
  }
  const position = (sorted.length - 1) * ratio
  const lower = Math.floor(position)
  const upper = Math.ceil(position)
  if (lower === upper) {
    return sorted[lower]
  }
  const weight = position - lower
  return sorted[lower] * (1 - weight) + sorted[upper] * weight
}

function roundMs(value: number): number {
  return Math.round(value * 1000) / 1000
}

function roundRatio(value: number): number {
  return Math.round(value * 1000) / 1000
}

function measureTarget(built: BuiltTarget, size: number, warmup: number, runs: number): TargetStats {
  const runArguments = [...built.arguments, String(size)]
  let expectedChecksum: string | null = null

  for (let iteration = 0; iteration < warmup; iteration++) {
    const outcome = runCommand(built.command, runArguments)
    const output = outcome.stdout.trim()
    if (output.length === 0) {
      throw new Error(`${built.target} produced empty stdout during warmup`)
    }
    if (expectedChecksum === null) {
      expectedChecksum = output
    } else if (output !== expectedChecksum) {
      throw new Error(
        `${built.target} non-deterministic output during warmup: expected "${expectedChecksum}", got "${output}"`,
      )
    }
  }

  const samplesMs: number[] = []
  for (let iteration = 0; iteration < runs; iteration++) {
    const outcome = runCommand(built.command, runArguments)
    const output = outcome.stdout.trim()
    if (output.length === 0) {
      throw new Error(`${built.target} produced empty stdout during measured run ${iteration + 1}`)
    }
    if (expectedChecksum === null) {
      expectedChecksum = output
    } else if (output !== expectedChecksum) {
      throw new Error(
        `${built.target} non-deterministic output on run ${iteration + 1}: expected "${expectedChecksum}", got "${output}"`,
      )
    }
    samplesMs.push(roundMs(outcome.durationMs))
  }

  const sorted = samplesMs.slice().sort((left, right) => left - right)
  const medianMs = roundMs(percentile(sorted, 0.5))
  const p95Ms = roundMs(percentile(sorted, 0.95))
  const q1 = percentile(sorted, 0.25)
  const q3 = percentile(sorted, 0.75)
  const iqrMs = roundMs(q3 - q1)

  return {
    target: built.target,
    checksum: expectedChecksum ?? '',
    medianMs,
    p95Ms,
    iqrMs,
    minMs: sorted[0] ?? 0,
    maxMs: sorted[sorted.length - 1] ?? 0,
    compileMs: roundMs(built.compileMs),
    samplesMs,
  }
}

function formatMs(value: number): string {
  return `${value.toFixed(2)} ms`
}

function formatRatio(value: number): string {
  return `${value.toFixed(2)}x`
}

function renderMarkdownReport(report: ReportDocument): string {
  const lines: string[] = [
    '# Term Cross-Backend Runtime Benchmark Report',
    '',
    `- Mode: \`${report.mode}\` (warmup=${report.warmupRuns}, runs=${report.measuredRuns})`,
    `- Generated: \`${report.generatedAt}\``,
    `- Host: \`${report.host.platform}/${report.host.arch}\` (${report.host.cpuCount} cores, ${report.host.cpuModel})`,
    `- Toolchains: \`node ${report.host.nodeVersion}\`, \`${report.host.rustcVersion}\``,
    `- Rust flags: \`rustc ${report.rustFlags.join(' ')}\``,
    `- Checksum parity across all 4 targets: **${report.allChecksumsMatch ? 'PASS' : 'FAIL'}**`,
    '',
    '| Benchmark | Size | Term Rust (med / p95 / IQR) | Native Rust (med / p95 / IQR) | Term Node (med / p95 / IQR) | Native TS (med / p95 / IQR) | Term RS / Native RS | Term Node / Native TS | Parity |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |',
  ]

  for (const entry of report.benchmarks) {
    const tr = entry.targets['term-rust']
    const nr = entry.targets['native-rs']
    const tn = entry.targets['term-node']
    const nt = entry.targets['native-ts']

    lines.push(
      `| \`${entry.slug}\` | ${entry.size} | ${formatMs(tr.medianMs)} / ${formatMs(tr.p95Ms)} / ${formatMs(tr.iqrMs)} | ${formatMs(nr.medianMs)} / ${formatMs(nr.p95Ms)} / ${formatMs(nr.iqrMs)} | ${formatMs(tn.medianMs)} / ${formatMs(tn.p95Ms)} / ${formatMs(tn.iqrMs)} | ${formatMs(nt.medianMs)} / ${formatMs(nt.p95Ms)} / ${formatMs(nt.iqrMs)} | ${formatRatio(entry.ratios.termRustOverNativeRust)} | ${formatRatio(entry.ratios.termNodeOverNativeTs)} | ${entry.checksumMatch ? 'MATCH' : 'MISMATCH'} |`,
    )
  }

  lines.push('', '## Deterministic Checksums', '')
  lines.push('| Benchmark | Size | Verified Checksum |')
  lines.push('| --- | ---: | --- |')
  for (const entry of report.benchmarks) {
    lines.push(`| \`${entry.slug}\` | ${entry.size} | \`${entry.checksum}\` |`)
  }

  lines.push('')
  return lines.join('\n')
}

function main(): void {
  const options = parseOptions(process.argv.slice(2))
  const selected = options.only
    ? BENCHMARKS.filter((entry) => options.only!.includes(entry.slug))
    : BENCHMARKS

  if (selected.length === 0) {
    throw new Error(`No benchmarks matched --only ${options.only?.join(',') ?? ''}`)
  }

  const rustFlags = rustFlagsFor(options.quick)
  const results: BenchmarkResult[] = []
  let allChecksumsMatch = true

  for (const spec of selected) {
    const size = options.quick ? spec.quickSize : spec.defaultSize
    process.stdout.write(`Building ${spec.slug} (size=${size})... `)
    const builtTargets = buildAllTargets(spec, options, rustFlags)
    process.stdout.write('measuring... ')

    const statsRecord = {} as Record<TargetName, TargetStats>
    for (const built of builtTargets) {
      statsRecord[built.target] = measureTarget(built, size, options.warmup, options.runs)
    }

    const checksums = Object.values(statsRecord).map((entry) => entry.checksum)
    const canonicalChecksum = checksums[0] ?? ''
    const checksumMatch = checksums.every((value) => value === canonicalChecksum && value.length > 0)

    if (!checksumMatch) {
      allChecksumsMatch = false
      const detail = Object.values(statsRecord)
        .map((entry) => `${entry.target}=${entry.checksum}`)
        .join(', ')
      console.log(`CHECKSUM MISMATCH (${detail})`)
    } else {
      console.log(
        `OK checksum=${canonicalChecksum} | Term RS ${formatMs(statsRecord['term-rust'].medianMs)} vs Native RS ${formatMs(statsRecord['native-rs'].medianMs)} | Term Node ${formatMs(statsRecord['term-node'].medianMs)} vs Native TS ${formatMs(statsRecord['native-ts'].medianMs)}`,
      )
    }

    const tr = statsRecord['term-rust'].medianMs
    const nr = statsRecord['native-rs'].medianMs
    const tn = statsRecord['term-node'].medianMs
    const nt = statsRecord['native-ts'].medianMs

    results.push({
      slug: spec.slug,
      description: spec.description,
      size,
      checksum: canonicalChecksum,
      checksumMatch,
      targets: statsRecord,
      ratios: {
        termRustOverNativeRust: nr > 0 ? roundRatio(tr / nr) : 0,
        termNodeOverNativeTs: nt > 0 ? roundRatio(tn / nt) : 0,
        termRustOverTermNode: tn > 0 ? roundRatio(tr / tn) : 0,
      },
    })
  }

  const cpus = os.cpus()
  const report: ReportDocument = {
    schemaVersion: 1,
    mode: options.quick ? 'quick' : 'full',
    generatedAt: new Date().toISOString(),
    warmupRuns: options.warmup,
    measuredRuns: options.runs,
    host: {
      platform: process.platform,
      arch: process.arch,
      cpuModel: cpus[0]?.model ?? 'unknown',
      cpuCount: cpus.length,
      nodeVersion: process.version,
      rustcVersion: getToolVersion('rustc', ['--version']),
    },
    rustFlags,
    allChecksumsMatch,
    benchmarks: results,
  }

  const markdown = renderMarkdownReport(report)
  console.log('')
  console.log(markdown)

  if (!options.noWrite) {
    mkdirSync(options.outDirectory, { recursive: true })
    const jsonPath = path.join(options.outDirectory, 'latest.json')
    const markdownPath = path.join(options.outDirectory, 'latest.md')
    writeFileSync(jsonPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
    writeFileSync(markdownPath, markdown, 'utf8')
    console.log(`Wrote ${jsonPath}`)
    console.log(`Wrote ${markdownPath}`)
  }

  if (!allChecksumsMatch) {
    process.exit(1)
  }
}

main()
