import { createHash } from 'node:crypto'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { spawnSync, type SpawnSyncReturns } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

export type ProviderName = 'anthropic' | 'openai' | 'openrouter' | 'ollama' | 'llamacpp'
export type LanguageName = 'term' | 'typescript' | 'rust'
export type FailureCategory = 'none' | 'parse' | 'type-or-effect' | 'proof' | 'runtime-wrong-answer'
export type IsolationProvider = 'macos-seatbelt' | 'linux-bwrap' | 'scrubbed-subprocess'

export interface CliSpec {
  command: string
  prefixArgs: string[]
  label: string
}

export interface TokenizerModule {
  encode: (text: string) => number[]
}

export class InfrastructureError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'InfrastructureError'
  }
}

export const BENCH_DIR = path.dirname(fileURLToPath(import.meta.url))
export const REPO_ROOT = path.resolve(BENCH_DIR, '../..')

const SAFE_ENV_KEYS = ['PATH', 'LANG', 'LC_ALL', 'TERM'] as const

export function getFlagValue(flag: string): string | undefined {
  const index = process.argv.indexOf(flag)
  return index >= 0 && index + 1 < process.argv.length ? process.argv[index + 1] : undefined
}

export function resolveLineJs(): CliSpec {
  const explicit = getFlagValue('--line') ?? process.env.TERM_LINE_JS
  const candidates = [
    explicit,
    path.resolve(BENCH_DIR, '../../host/line.js'),
    path.resolve(BENCH_DIR, '../../../../term/host/line.js'),
  ].filter((value): value is string => Boolean(value))

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return { command: 'node', prefixArgs: [candidate], label: candidate }
    }
  }
  return { command: 'term', prefixArgs: [], label: 'term (PATH)' }
}

export function resolvePinnedTsc(): string {
  const candidates = [
    path.resolve(BENCH_DIR, 'node_modules/.bin/tsc'),
    path.resolve(REPO_ROOT, 'node_modules/.bin/tsc'),
  ]
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate
    }
  }
  throw new InfrastructureError(
    'Pinned TypeScript compiler (`tsc`) not found in case/agent-bench/node_modules or repository node_modules. Install dependencies before running TypeScript evaluation.',
  )
}

export async function loadTokenizer(
  encoding: 'o200k_base' | 'cl100k_base',
  options?: { required?: boolean },
): Promise<TokenizerModule | null> {
  try {
    return (await import(`gpt-tokenizer/encoding/${encoding}`)) as TokenizerModule
  } catch {
    const candidates = [
      process.env.GPT_TOKENIZER_DIR,
      path.resolve(BENCH_DIR, 'node_modules/gpt-tokenizer'),
      path.resolve(REPO_ROOT, 'node_modules/gpt-tokenizer'),
    ].filter((value): value is string => Boolean(value))

    for (const base of candidates) {
      const target = path.join(base, 'esm', 'encoding', `${encoding}.js`)
      if (existsSync(target)) {
        return (await import(pathToFileURL(target).href)) as TokenizerModule
      }
    }
    if (options?.required === false) {
      return null
    }
    throw new InfrastructureError(
      `Could not resolve pinned gpt-tokenizer/encoding/${encoding}. Install dependencies in case/agent-bench/ (gpt-tokenizer@4.0.0) or set GPT_TOKENIZER_DIR.`,
    )
  }
}

export function makeScratchRoot(prefix: string): string {
  const tmpBase = path.join(REPO_ROOT, 'tmp')
  mkdirSync(tmpBase, { recursive: true })
  return mkdtempSync(path.join(tmpBase, prefix))
}

export function sha256Text(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

export function sha256File(filePath: string): string {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex')
}

export function buildScrubbedEnv(workDir: string): NodeJS.ProcessEnv {
  const scrubbed: NodeJS.ProcessEnv = {
    HOME: workDir,
    TMPDIR: workDir,
    TMP: workDir,
    TEMP: workDir,
    LANG: 'C.UTF-8',
    LC_ALL: 'C.UTF-8',
    NODE_NO_WARNINGS: '1',
    NO_COLOR: '1',
  }
  for (const key of SAFE_ENV_KEYS) {
    const value = process.env[key]
    if (value) {
      scrubbed[key] = value
    }
  }
  return scrubbed
}

export function detectIsolationProvider(): IsolationProvider {
  if (process.platform === 'darwin' && existsSync('/usr/bin/sandbox-exec')) {
    return 'macos-seatbelt'
  }
  if (process.platform === 'linux') {
    const probe = spawnSync('bwrap', ['--version'], { encoding: 'utf8', timeout: 5_000 })
    if (!probe.error && probe.status === 0) {
      return 'linux-bwrap'
    }
  }
  return 'scrubbed-subprocess'
}

export function runSubprocess(
  command: string,
  args: string[],
  options: {
    cwd?: string
    env?: NodeJS.ProcessEnv
    timeoutMs?: number
    maxBuffer?: number
    label?: string
  } = {},
): SpawnSyncReturns<string> {
  const outcome = spawnSync(command, args, {
    cwd: options.cwd ?? BENCH_DIR,
    env: options.env ?? process.env,
    encoding: 'utf8',
    maxBuffer: options.maxBuffer ?? 8 * 1024 * 1024,
    timeout: options.timeoutMs ?? 20_000,
  })
  if (outcome.error || outcome.status === null) {
    const label = options.label ?? `${command} ${args[0] ?? ''}`.trim()
    throw new InfrastructureError(
      `Subprocess infrastructure error (${label}): ${outcome.error?.message ?? outcome.signal ?? 'missing exit status'}.`,
    )
  }
  return outcome
}

export function runTerm(
  cli: CliSpec,
  args: string[],
  options: {
    cwd?: string
    scrubEnv?: boolean
    workDir?: string
    timeoutMs?: number
    maxBuffer?: number
  } = {},
): SpawnSyncReturns<string> {
  const cwd = options.cwd ?? BENCH_DIR
  const env = options.scrubEnv ? buildScrubbedEnv(options.workDir ?? cwd) : process.env
  return runSubprocess(cli.command, [...cli.prefixArgs, ...args], {
    cwd,
    env,
    timeoutMs: options.timeoutMs ?? 20_000,
    maxBuffer: options.maxBuffer ?? 8 * 1024 * 1024,
    label: `term ${args[0] ?? ''}`.trim(),
  })
}

export function runIsolatedCandidate(options: {
  command: string
  args: string[]
  workDir: string
  timeoutMs?: number
  maxBuffer?: number
}): {
  status: number
  stdout: string
  stderr: string
  timedOut: boolean
  provider: IsolationProvider
} {
  const { command, args, workDir } = options
  const timeoutMs = options.timeoutMs ?? 15_000
  const maxBuffer = options.maxBuffer ?? 2 * 1024 * 1024
  const env = buildScrubbedEnv(workDir)
  const provider = detectIsolationProvider()

  let execCommand = command
  let execArgs = args

  if (provider === 'macos-seatbelt') {
    const escapedWorkDir = path.resolve(workDir).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
    const profilePath = path.join(workDir, '.candidate-sandbox.sb')
    const profile = [
      '(version 1)',
      '(allow default)',
      '(deny network*)',
      '(deny file-write*)',
      `(allow file-write* (subpath "${escapedWorkDir}"))`,
      '(allow file-write* (literal "/dev/null"))',
    ].join('\n')
    writeFileSync(profilePath, `${profile}\n`, 'utf8')
    execCommand = '/usr/bin/sandbox-exec'
    execArgs = ['-f', profilePath, command, ...args]
  } else if (provider === 'linux-bwrap') {
    const resolvedWorkDir = path.resolve(workDir)
    execCommand = 'bwrap'
    execArgs = [
      '--unshare-net',
      '--die-with-parent',
      '--ro-bind',
      '/',
      '/',
      '--bind',
      resolvedWorkDir,
      resolvedWorkDir,
      '--dev',
      '/dev',
      '--proc',
      '/proc',
      '--',
      command,
      ...args,
    ]
  }

  const outcome = spawnSync(execCommand, execArgs, {
    cwd: workDir,
    env,
    encoding: 'utf8',
    timeout: timeoutMs,
    maxBuffer,
  })

  const timedOut = Boolean(outcome.error && (outcome.error as NodeJS.ErrnoException).code === 'ETIMEDOUT')
  if (timedOut) {
    return {
      status: 124,
      stdout: outcome.stdout ?? '',
      stderr: `${outcome.stderr ?? ''}\nCandidate execution timed out after ${timeoutMs}ms`.trim(),
      timedOut: true,
      provider,
    }
  }
  if (outcome.error) {
    throw new InfrastructureError(
      `Candidate runner error (${provider} -> ${command}): ${outcome.error.message}`,
    )
  }
  return {
    status: outcome.status ?? 1,
    stdout: outcome.stdout ?? '',
    stderr: outcome.stderr ?? '',
    timedOut: false,
    provider,
  }
}

export function runStrictTypeScriptCheck(options: {
  workDir: string
  files: string[]
}): { ok: boolean; output: string } {
  const tscPath = resolvePinnedTsc()
  const args = [
    '--noEmit',
    '--strict',
    '--target',
    'ES2022',
    '--module',
    'ESNext',
    '--moduleResolution',
    'bundler',
    '--allowImportingTsExtensions',
    '--skipLibCheck',
    '--types',
    'node',
    ...options.files,
  ]
  const outcome = runSubprocess(tscPath, args, {
    cwd: options.workDir,
    env: buildScrubbedEnv(options.workDir),
    timeoutMs: 20_000,
    label: 'tsc --noEmit --strict',
  })
  const output = `${outcome.stdout ?? ''}\n${outcome.stderr ?? ''}`.trim()
  return { ok: outcome.status === 0, output }
}

interface ParsedFormDecl {
  name: string
  lines: string[]
}

interface ParsedTaskDecl {
  name: string
  takes: string[]
  returnType: string[]
  contracts: string[]
  marks: string[]
}

interface ParsedModuleDecl {
  forms: Map<string, ParsedFormDecl>
  tasks: Map<string, ParsedTaskDecl>
  rules: string[]
}

function normalizeDeclLine(line: string): string {
  return line.replace(/\s+/g, ' ').trim()
}

export function extractDeclarations(source: string): ParsedModuleDecl {
  const lines = source.replace(/\r\n/g, '\n').split('\n')
  const forms = new Map<string, ParsedFormDecl>()
  const tasks = new Map<string, ParsedTaskDecl>()
  const rules: string[] = []

  let index = 0
  while (index < lines.length) {
    const raw = lines[index]
    const trimmed = raw.trim()
    if (trimmed.length === 0 || trimmed.startsWith('#') || raw.startsWith(' ')) {
      index += 1
      continue
    }

    const formMatch = trimmed.match(/^form\s+([a-zA-Z0-9_-]+)/)
    if (formMatch) {
      const name = formMatch[1]
      const blockLines: string[] = [normalizeDeclLine(trimmed)]
      index += 1
      while (index < lines.length) {
        const sub = lines[index]
        const subTrim = sub.trim()
        if (subTrim.length === 0 || subTrim.startsWith('#')) {
          index += 1
          continue
        }
        if (!sub.startsWith(' ')) break
        blockLines.push(`${sub.match(/^ */)?.[0].length ?? 0}:${normalizeDeclLine(subTrim)}`)
        index += 1
      }
      forms.set(name, { name, lines: blockLines })
      continue
    }

    const taskMatch = trimmed.match(/^task\s+([a-zA-Z0-9_-]+)/)
    if (taskMatch) {
      const name = taskMatch[1]
      const takes: string[] = []
      const returnType: string[] = []
      const contracts: string[] = []
      const marks: string[] = []
      index += 1

      while (index < lines.length) {
        const sub = lines[index]
        const subTrim = sub.trim()
        if (subTrim.length === 0 || subTrim.startsWith('#')) {
          index += 1
          continue
        }
        if (!sub.startsWith(' ')) break
        const indent = sub.match(/^ */)?.[0].length ?? 0
        if (indent !== 2) {
          index += 1
          continue
        }

        const collectIndented = (head: string): string => {
          const parts = [normalizeDeclLine(head)]
          let cursor = index + 1
          while (cursor < lines.length) {
            const nested = lines[cursor]
            const nestedTrim = nested.trim()
            if (nestedTrim.length === 0 || nestedTrim.startsWith('#')) {
              cursor += 1
              continue
            }
            const nestedIndent = nested.match(/^ */)?.[0].length ?? 0
            if (nestedIndent <= indent) break
            parts.push(`${nestedIndent}:${normalizeDeclLine(nestedTrim)}`)
            cursor += 1
          }
          index = cursor
          return parts.join(' | ')
        }

        if (/^take\b/.test(subTrim)) {
          takes.push(collectIndented(subTrim))
        } else if (/^like\b/.test(subTrim)) {
          returnType.push(collectIndented(subTrim))
        } else if (/^(have|must|down)\b/.test(subTrim)) {
          contracts.push(collectIndented(subTrim))
        } else if (/^(mark|need)\b/.test(subTrim)) {
          marks.push(collectIndented(subTrim))
        } else {
          // Body started
          index += 1
          while (index < lines.length) {
            const bodyLine = lines[index]
            if (bodyLine.trim().length > 0 && !bodyLine.trim().startsWith('#') && !bodyLine.startsWith(' ')) {
              break
            }
            index += 1
          }
          break
        }
      }

      tasks.set(name, { name, takes, returnType, contracts, marks })
      continue
    }

    const ruleMatch = trimmed.match(/^rule\s+([a-zA-Z0-9_-]+)/)
    if (ruleMatch) {
      rules.push(ruleMatch[1])
      index += 1
      continue
    }

    index += 1
  }

  return { forms, tasks, rules }
}

export function verifyCategoryAContracts(
  stubSource: string,
  candidateSource: string,
): { ok: boolean; failureCategory: FailureCategory; diagnostics: string } {
  const expected = extractDeclarations(stubSource)
  const actual = extractDeclarations(candidateSource)

  for (const [formName, expectedForm] of expected.forms.entries()) {
    const actualForm = actual.forms.get(formName)
    if (!actualForm) {
      return {
        ok: false,
        failureCategory: 'type-or-effect',
        diagnostics: `Contract check failed: candidate removed required form '${formName}' declared in stub.term.`,
      }
    }
    if (expectedForm.lines.join('\n') !== actualForm.lines.join('\n')) {
      return {
        ok: false,
        failureCategory: 'type-or-effect',
        diagnostics: `Contract check failed: candidate altered form '${formName}' shape from stub.term.`,
      }
    }
  }

  for (const [taskName, expectedTask] of expected.tasks.entries()) {
    const actualTask = actual.tasks.get(taskName)
    if (!actualTask) {
      return {
        ok: false,
        failureCategory: 'type-or-effect',
        diagnostics: `Contract check failed: candidate removed required task '${taskName}' declared in stub.term.`,
      }
    }
    if (expectedTask.takes.join('\n') !== actualTask.takes.join('\n')) {
      return {
        ok: false,
        failureCategory: 'type-or-effect',
        diagnostics: `Contract check failed: candidate altered parameter signature on task '${taskName}'.\nExpected:\n${expectedTask.takes.join('\n')}\nActual:\n${actualTask.takes.join('\n')}`,
      }
    }
    if (expectedTask.returnType.join('\n') !== actualTask.returnType.join('\n')) {
      return {
        ok: false,
        failureCategory: 'type-or-effect',
        diagnostics: `Contract check failed: candidate altered return type on task '${taskName}'.\nExpected: ${expectedTask.returnType.join(' ')}\nActual: ${actualTask.returnType.join(' ')}`,
      }
    }
    for (const requiredContract of expectedTask.contracts) {
      if (!actualTask.contracts.includes(requiredContract)) {
        return {
          ok: false,
          failureCategory: 'proof',
          diagnostics: `Contract check failed: candidate dropped or weakened required contract on task '${taskName}': ${requiredContract}`,
        }
      }
    }
    for (const requiredMark of expectedTask.marks) {
      if (!actualTask.marks.includes(requiredMark)) {
        return {
          ok: false,
          failureCategory: 'type-or-effect',
          diagnostics: `Contract check failed: candidate dropped required mark/capability on task '${taskName}': ${requiredMark}`,
        }
      }
    }
  }

  return { ok: true, failureCategory: 'none', diagnostics: '' }
}

export function buildCategoryDApiStub(referenceSource: string, oracleSource: string): string {
  const importedFromReference = new Set<string>()
  const oracleLines = oracleSource.replace(/\r\n/g, '\n').split('\n')
  for (let index = 0; index < oracleLines.length; index += 1) {
    const line = oracleLines[index].trim()
    const inlineMatch = line.match(/^load\s+\.\/reference\s*,\s*find\s+(.+)$/)
    if (inlineMatch) {
      for (const token of inlineMatch[1].split(',')) {
        const cleaned = token.trim().split(/\s+/)[0]
        if (cleaned) importedFromReference.add(cleaned)
      }
      continue
    }
    if (/^load\s+\.\/reference\b/.test(line)) {
      let cursor = index + 1
      while (cursor < oracleLines.length && oracleLines[cursor].startsWith(' ')) {
        const findMatch = oracleLines[cursor].trim().match(/^find\s+([a-zA-Z0-9_-]+)/)
        if (findMatch) importedFromReference.add(findMatch[1])
        cursor += 1
      }
    }
  }

  const refLines = referenceSource.replace(/\r\n/g, '\n').split('\n')
  const stubLines: string[] = []
  let index = 0

  while (index < refLines.length) {
    const raw = refLines[index]
    const trimmed = raw.trim()
    if (trimmed.length === 0 || trimmed.startsWith('#') || raw.startsWith(' ')) {
      index += 1
      continue
    }

    if (/^load\s+/.test(trimmed)) {
      stubLines.push(raw)
      index += 1
      while (index < refLines.length && refLines[index].startsWith(' ')) {
        stubLines.push(refLines[index])
        index += 1
      }
      continue
    }

    const formMatch = trimmed.match(/^form\s+([a-zA-Z0-9_-]+)/)
    if (formMatch) {
      if (stubLines.length > 0) stubLines.push('')
      stubLines.push(raw)
      index += 1
      while (index < refLines.length) {
        const sub = refLines[index]
        if (sub.trim().length > 0 && !sub.trim().startsWith('#') && !sub.startsWith(' ')) break
        if (sub.trim().length > 0) stubLines.push(sub)
        index += 1
      }
      continue
    }

    const ruleMatch = trimmed.match(/^rule\s+([a-zA-Z0-9_-]+)/)
    if (ruleMatch) {
      if (stubLines.length > 0) stubLines.push('')
      stubLines.push(raw)
      index += 1
      while (index < refLines.length) {
        const sub = refLines[index]
        const subTrim = sub.trim()
        if (subTrim.length > 0 && !subTrim.startsWith('#') && !sub.startsWith(' ')) break
        if (/^(fold|cite|calm|melt|sift|turn|back)\b/.test(subTrim)) {
          index += 1
          while (index < refLines.length && (refLines[index].match(/^ */)?.[0].length ?? 0) > 2) {
            index += 1
          }
          continue
        }
        if (subTrim.length > 0) stubLines.push(sub)
        index += 1
      }
      continue
    }

    const taskMatch = trimmed.match(/^task\s+([a-zA-Z0-9_-]+)/)
    if (taskMatch) {
      const taskName = taskMatch[1]
      const keep = importedFromReference.size === 0 || importedFromReference.has(taskName)
      const header: string[] = [raw]
      index += 1
      while (index < refLines.length) {
        const sub = refLines[index]
        const subTrim = sub.trim()
        if (subTrim.length === 0 || subTrim.startsWith('#')) {
          index += 1
          continue
        }
        if (!sub.startsWith(' ')) break
        const indent = sub.match(/^ */)?.[0].length ?? 0
        if (indent === 2 && /^(take|like|have|must|down|mark|need)\b/.test(subTrim)) {
          header.push(sub)
          index += 1
          while (index < refLines.length) {
            const nested = refLines[index]
            const nestedTrim = nested.trim()
            if (nestedTrim.length === 0) {
              index += 1
              continue
            }
            if ((nested.match(/^ */)?.[0].length ?? 0) <= indent) break
            header.push(nested)
            index += 1
          }
          continue
        }
        // Skip implementation body
        index += 1
        while (index < refLines.length) {
          const bodyLine = refLines[index]
          if (bodyLine.trim().length > 0 && !bodyLine.trim().startsWith('#') && !bodyLine.startsWith(' ')) {
            break
          }
          index += 1
        }
        break
      }
      if (keep) {
        if (stubLines.length > 0) stubLines.push('')
        stubLines.push(...header, '  back hole')
      }
      continue
    }

    index += 1
  }

  return `${stubLines.join('\n').trim()}\n`
}

export interface OwnerSpecLock {
  lockPath: string
  lockSha256: string
  specSha256: string
  lockedSpecCount: number
  specHasContractClauses: boolean
}

export function createOwnerSpecLock(options: {
  cli: CliSpec
  specSource: string
  ownerDir: string
}): OwnerSpecLock {
  const { cli, specSource, ownerDir } = options
  mkdirSync(ownerDir, { recursive: true })
  writeFileSync(
    path.join(ownerDir, 'deck.term'),
    "deck agent-bench-owner-lock\n  mark '0.0.1'\n  link @term/base, mark '0.0.x'\n",
    'utf8',
  )
  const ownerSpecPath = path.join(ownerDir, 'spec.term')
  const lockPath = path.join(ownerDir, 'spec-lock.json')
  writeFileSync(ownerSpecPath, specSource, 'utf8')

  const specHasContractClauses = /^\s*(have|must|down|rule)\b/m.test(specSource)

  // Prefer explicit --write-lock (AR-07); fall back to --lock-specs ... --write for pre-rebuild binaries
  let lockRun = runTerm(cli, ['prove', 'spec.term', '--force', '--write-lock', lockPath], {
    cwd: ownerDir,
  })
  if (lockRun.status !== 0 || !existsSync(lockPath)) {
    lockRun = runTerm(cli, ['prove', 'spec.term', '--force', '--lock-specs', lockPath, '--write'], {
      cwd: ownerDir,
    })
  }
  if (lockRun.status !== 0 || !existsSync(lockPath)) {
    throw new InfrastructureError(
      `Owner spec-lock creation failed: ${lockRun.stdout ?? ''}\n${lockRun.stderr ?? ''}`.trim(),
    )
  }

  const rawLock = readFileSync(lockPath, 'utf8')
  const parsed = JSON.parse(rawLock) as {
    schemaVersion?: string
    lockDigest?: string
    specHashes?: Record<string, string>
  }
  if (
    parsed.schemaVersion !== 'term-spec-lock/1' ||
    typeof parsed.lockDigest !== 'string' ||
    parsed.lockDigest.length !== 64
  ) {
    throw new InfrastructureError(`Owner spec-lock manifest invalid at ${lockPath}`)
  }

  const lockedSpecCount = Object.keys(parsed.specHashes ?? {}).length
  if (specHasContractClauses && lockedSpecCount === 0) {
    throw new InfrastructureError(
      `Owner spec-lock manifest has 0 specHashes despite contract clauses in spec.term (${lockPath})`,
    )
  }

  try {
    chmodSync(lockPath, 0o444)
  } catch {
    // Non-fatal on platforms without POSIX chmod
  }

  return {
    lockPath,
    lockSha256: sha256Text(rawLock),
    specSha256: sha256Text(specSource),
    lockedSpecCount,
    specHasContractClauses,
  }
}

export function verifyOwnerSpecLock(options: {
  cli: CliSpec
  workDir: string
  ownerLock: OwnerSpecLock
  proveReference: boolean
  requiredRules?: string[]
  candidateSource?: string
}): { ok: boolean; diagnostics: string } {
  const { cli, workDir, ownerLock, proveReference, requiredRules, candidateSource } = options
  const specPath = path.join(workDir, 'spec.term')

  if (!existsSync(specPath)) {
    return { ok: false, diagnostics: 'lock-specs violation: spec.term is missing from workDir' }
  }
  const liveSpecHash = sha256File(specPath)
  if (liveSpecHash !== ownerLock.specSha256) {
    return {
      ok: false,
      diagnostics: `lock-specs violation: spec.term digest changed (expected ${ownerLock.specSha256}, got ${liveSpecHash})`,
    }
  }
  const liveLockHash = sha256File(ownerLock.lockPath)
  if (liveLockHash !== ownerLock.lockSha256) {
    return {
      ok: false,
      diagnostics: `lock-specs violation: owner spec-lock.json was tampered with`,
    }
  }

  const targetFiles = proveReference ? ['spec.term', 'reference.term'] : ['spec.term']
  const proveArgs = ['prove', ...targetFiles, '--force', '--lock-specs', ownerLock.lockPath]
  const proveRun = runTerm(cli, proveArgs, {
    cwd: workDir,
    scrubEnv: true,
    workDir,
  })
  const output = `${proveRun.stdout ?? ''}\n${proveRun.stderr ?? ''}`.trim()
  if (proveRun.status !== 0) {
    return {
      ok: false,
      diagnostics: output || 'term prove --lock-specs exited non-zero',
    }
  }

  if (/\b[1-9]\d*\s+in the baseline\b/i.test(output)) {
    return {
      ok: false,
      diagnostics: `Zero-baseline violation: proof run relied on baselined obligations.\n${output}`,
    }
  }

  // Re-verify protected file digests AFTER running prove
  if (sha256File(specPath) !== ownerLock.specSha256) {
    return {
      ok: false,
      diagnostics: 'lock-specs violation: spec.term digest drifted during prove',
    }
  }

  if (requiredRules && requiredRules.length > 0 && candidateSource !== undefined) {
    const decls = extractDeclarations(candidateSource)
    for (const ruleName of requiredRules) {
      if (!decls.rules.includes(ruleName)) {
        return {
          ok: false,
          diagnostics: `Required proof rule '${ruleName}' missing from candidate implementation.`,
        }
      }
    }
  }

  return { ok: true, diagnostics: '' }
}

/**
 * Exact unbiased pass@k estimator: 1 - choose(n - c, k) / choose(n, k).
 * Returns 1 when n - c < k (guaranteed at least one passing sample).
 */
export function estimatePassAtK(n: number, c: number, k: number): number {
  if (n <= 0 || k <= 0 || k > n) return 0
  if (c <= 0) return 0
  if (n - c < k) return 1
  let ratio = 1
  for (let i = 0; i < k; i += 1) {
    ratio *= (n - c - i) / (n - i)
  }
  return 1 - ratio
}

export function buildCompactDiff(before: string, after: string): string {
  const beforeLines = before.replace(/\r\n/g, '\n').split('\n')
  const afterLines = after.replace(/\r\n/g, '\n').split('\n')
  const maxLen = Math.max(beforeLines.length, afterLines.length)
  const diffLines: string[] = []
  for (let i = 0; i < maxLen; i += 1) {
    const a = beforeLines[i]
    const b = afterLines[i]
    if (a === b) continue
    if (a !== undefined) diffLines.push(`- L${i + 1}: ${a}`)
    if (b !== undefined) diffLines.push(`+ L${i + 1}: ${b}`)
  }
  return diffLines.join('\n')
}
