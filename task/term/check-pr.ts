// Fast 1-2 minute PR verification gate for Term.
//
// Computes changed files vs `origin/make` (or `--base <ref>`, fallback `make`)
// plus working-tree changes, classifies impacted scopes, and runs only the
// minimal sufficient high-signal gates:
//   1. `term check --strict` on every changed `.term` file outside test fixtures
//   2. `pnpm run term:self-contained` (ignoring `.git` worktree pointer line in worktrees)
//   3. When `deck/compiler/` or `deck/cli/` changed:
//      - warm `pnpm run make:line`
//      - `pnpm run term:cache-scope`
//      - fast dev-profile Rust check (`--emit-only` + `cargo check`, never `--release` LTO)
//        when `--native` is passed or `rust-*.term` / `deck/cli/` changed
//   4. Targeted test execution for changed `test/**/*.term` files and mapped source suites
//
// Usage:
//   node --experimental-strip-types --disable-warning=ExperimentalWarning task/term/check-pr.ts
//   pnpm run check:pr -- --dry-run
//   pnpm run check:pr -- --base make --native

import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'

import { TERM_ROOT } from './root.ts'

type ScopeName =
  | 'compiler'
  | 'cli'
  | 'stdlib'
  | 'interface'
  | 'web'
  | 'grammar'
  | 'packaging'
  | 'runner'
  | 'tests'
  | 'docs'

type CliOptions = {
  dryRun: boolean
  native: boolean
  baseRef: string | undefined
  help: boolean
}

type RunnerSpec = {
  command: string
  prefixArgs: string[]
  display: string
}

type PlanStep = {
  id: string
  label: string
  command: string
  args: string[]
  kind: 'standard' | 'self-contained'
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    dryRun: false,
    native: false,
    baseRef: undefined,
    help: false,
  }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--') continue
    if (arg === '--dry-run') {
      options.dryRun = true
    } else if (arg === '--native') {
      options.native = true
    } else if (arg === '--help' || arg === '-h') {
      options.help = true
    } else if (arg === '--base') {
      const value = argv[i + 1]
      if (!value || value.startsWith('-')) {
        console.error('check:pr: --base requires a git ref argument')
        process.exit(2)
      }
      options.baseRef = value
      i++
    } else if (arg.startsWith('--base=')) {
      const value = arg.slice('--base='.length)
      if (!value) {
        console.error('check:pr: --base= requires a non-empty git ref')
        process.exit(2)
      }
      options.baseRef = value
    } else {
      console.error(`check:pr: unrecognized argument "${arg}" (pass --help for usage)`)
      process.exit(2)
    }
  }
  return options
}

function printHelp(): void {
  console.log(
    [
      'Usage: pnpm run check:pr [-- --dry-run] [-- --base <ref>] [-- --native]',
      '',
      'Options:',
      '  --dry-run      Print the exact gate plan without executing commands',
      '  --base <ref>   Compare changes against <ref> (default: origin/make -> make -> HEAD)',
      '  --native       Force fast dev-profile Rust check (--emit-only + cargo check)',
      '  -h, --help     Show this help message',
    ].join('\n'),
  )
}

function gitOutput(args: string[]): { ok: boolean; stdout: string } {
  const result = spawnSync('git', ['-C', TERM_ROOT, ...args], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  })
  return {
    ok: result.status === 0,
    stdout: result.stdout ?? '',
  }
}

function resolveBaseRef(requested: string | undefined): string {
  if (requested) return requested
  for (const candidate of ['origin/make', 'make', 'HEAD']) {
    if (gitOutput(['rev-parse', '--verify', '--quiet', candidate]).ok) {
      return candidate
    }
  }
  return 'HEAD'
}

function unquoteGitPath(raw: string): string {
  const trimmed = raw.trim()
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed
      .slice(1, -1)
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\')
  }
  return trimmed
}

function normalizePath(pathText: string): string {
  return pathText.replace(/\\/g, '/').replace(/^\.\//, '')
}

function collectChangedFiles(baseRef: string): string[] {
  const found = new Set<string>()
  const addLines = (text: string): void => {
    for (const rawLine of text.split(/\r?\n/)) {
      const line = normalizePath(unquoteGitPath(rawLine))
      if (line) found.add(line)
    }
  }

  const tripleDot = gitOutput(['diff', '--name-only', `${baseRef}...HEAD`])
  if (tripleDot.ok) {
    addLines(tripleDot.stdout)
  } else {
    const direct = gitOutput(['diff', '--name-only', baseRef])
    if (direct.ok) addLines(direct.stdout)
  }

  const unstaged = gitOutput(['diff', '--name-only'])
  if (unstaged.ok) addLines(unstaged.stdout)

  const staged = gitOutput(['diff', '--cached', '--name-only'])
  if (staged.ok) addLines(staged.stdout)

  const porcelain = gitOutput(['status', '--porcelain', '-uall'])
  if (porcelain.ok) {
    for (const rawLine of porcelain.stdout.split(/\r?\n/)) {
      if (rawLine.length < 4) continue
      const payload = rawLine.slice(3)
      const arrow = payload.indexOf(' -> ')
      const file = arrow >= 0 ? payload.slice(arrow + 4) : payload
      const normalized = normalizePath(unquoteGitPath(file))
      if (normalized) found.add(normalized)
    }
  }

  return [...found].sort()
}

function classifyScopes(files: string[]): ScopeName[] {
  const scopes = new Set<ScopeName>()
  for (const file of files) {
    if (file.startsWith('deck/compiler/')) {
      scopes.add('compiler')
    } else if (file.startsWith('deck/cli/')) {
      scopes.add('cli')
    } else if (
      file.startsWith('deck/package/') ||
      file === 'task/release.term' ||
      file === 'task/distro.term' ||
      file === 'task/term/release-user.ts' ||
      file.startsWith('task/term/bundle-')
    ) {
      scopes.add('packaging')
    } else if (
      file === 'task/test.term' ||
      file === 'task/run.sh' ||
      file === 'task/term/check-pr.ts' ||
      file.startsWith('task/check/')
    ) {
      scopes.add('runner')
    } else if (
      file.startsWith('deck/base/') ||
      file.startsWith('deck/data/') ||
      file.startsWith('deck/platform/') ||
      file.startsWith('deck/test/') ||
      file.startsWith('deck/native/') ||
      file.startsWith('deck/audit/') ||
      file.startsWith('deck/benchmark/')
    ) {
      scopes.add('stdlib')
    } else if (file.startsWith('deck/interface/')) {
      scopes.add('interface')
    } else if (file.startsWith('deck/application/')) {
      scopes.add('web')
    } else if (
      file.startsWith('deck/grammar/') ||
      file.startsWith('deck/tree-sitter/') ||
      file === 'deck/language-server/text/tree.json'
    ) {
      scopes.add('grammar')
    } else if (file.startsWith('deck/language-server/')) {
      scopes.add('cli')
    } else if (file.startsWith('test/')) {
      scopes.add('tests')
    } else if (
      file.endsWith('.md') ||
      file.startsWith('note/') ||
      file.startsWith('docs/') ||
      file.startsWith('doc/')
    ) {
      scopes.add('docs')
    }
  }
  const order: ScopeName[] = [
    'compiler',
    'cli',
    'stdlib',
    'interface',
    'web',
    'grammar',
    'packaging',
    'runner',
    'tests',
    'docs',
  ]
  return order.filter(scope => scopes.has(scope))
}

function isSupportRunnableTest(file: string): boolean {
  if (file === 'test/support/support.term' || file === 'test/support/compiling-fields.term') {
    return true
  }
  if (file === 'test/support/device/device-check.term') {
    return true
  }
  return /^test\/support\/[^/]+-check\.term$/.test(file)
}

function isTestFixturePath(file: string): boolean {
  if (!file.startsWith('test/')) return false
  if (isSupportRunnableTest(file)) return false
  if (file.startsWith('test/fixture/')) return true
  if (file.startsWith('test/parser/file/')) return true
  if (file.startsWith('test/server/fixture/')) return true
  if (file.startsWith('test/support/')) return true
  if (file.startsWith('test/assurance/library/')) return true
  if (file.startsWith('test/assurance/notes/')) return true
  if (file.startsWith('test/assurance/twin/')) return true
  const segments = file.split('/')
  return segments.some(
    seg => seg === 'fixture' || seg === 'fixtures' || seg.endsWith('-fixture'),
  )
}

function listTermFilesIn(relDir: string): string[] {
  const absDir = join(TERM_ROOT, relDir)
  if (!existsSync(absDir)) return []
  const out: string[] = []
  for (const entry of readdirSync(absDir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith('.term')) {
      out.push(normalizePath(join(relDir, entry.name)))
    }
  }
  return out.sort()
}

function matchingTermFilesByStem(relDir: string, stem: string): string[] {
  const all = listTermFilesIn(relDir)
  if (all.length === 0) return []
  const exact = all.filter(file => basename(file, '.term') === stem)
  if (exact.length > 0) return exact
  return all.filter(file => {
    const base = basename(file, '.term')
    return base.includes(stem) || (base.length >= 4 && stem.includes(base))
  })
}

function collectTargetedTests(changedFiles: string[]): string[] {
  const tests = new Set<string>()
  const addExisting = (relPath: string): void => {
    const normalized = normalizePath(relPath)
    if (existsSync(join(TERM_ROOT, normalized))) {
      tests.add(normalized)
    }
  }

  let hasCodeOrRunnerChange = false

  for (const file of changedFiles) {
    const isDocsOnlyFile =
      file.endsWith('.md') || file.startsWith('note/') || file.startsWith('docs/') || file.startsWith('doc/')
    if (!isDocsOnlyFile) {
      hasCodeOrRunnerChange = true
    }

    if (file.startsWith('test/') && file.endsWith('.term') && !isTestFixturePath(file)) {
      addExisting(file)
    }

    if (file.startsWith('deck/interface/')) {
      for (const candidate of listTermFilesIn('test/interface')) {
        addExisting(candidate)
      }
    }

    if (file.startsWith('deck/application/')) {
      for (const candidate of listTermFilesIn('test/site')) {
        if (candidate !== 'test/site/blog-db.term' && candidate !== 'test/site/blog-loop.term') {
          addExisting(candidate)
        }
      }
    }

    if (file.startsWith('deck/native/')) {
      for (const candidate of listTermFilesIn('test/native')) {
        addExisting(candidate)
      }
    }

    if (file.startsWith('deck/compiler/code/check/') && file.endsWith('.term')) {
      const stem = basename(file, '.term')
      for (const candidate of matchingTermFilesByStem('test/check', stem)) {
        addExisting(candidate)
      }
    }

    if (file.startsWith('deck/compiler/code/compile/') && file.endsWith('.term')) {
      const stem = basename(file, '.term')
      addExisting('test/emit/format.term')
      addExisting('test/emit/idiomatic.term')
      if (stem.startsWith('rust-')) {
        addExisting('test/compile/rust-parity-and-runtime.term')
        addExisting('test/runtime/rust-exception-leak.term')
      } else if (stem.startsWith('swift-') || stem.startsWith('kotlin-')) {
        addExisting('test/emit/mobile-native.term')
        addExisting('test/runtime/runtime-soundness-parity.term')
      } else if (stem.startsWith('typescript-') || stem.startsWith('js-') || stem.startsWith('node-')) {
        addExisting('test/emit/sourcemap.term')
        addExisting('test/runtime/runtime-soundness-parity.term')
      } else if (stem.startsWith('expo-')) {
        addExisting('test/emit/expo.term')
      } else if (stem.startsWith('shader-') || stem.startsWith('wgsl-') || stem.startsWith('glsl-')) {
        addExisting('test/emit/shader-dual.term')
      } else {
        // shared emitter or lowering change: run cross-backend emit & soundness parity
        addExisting('test/runtime/runtime-soundness-parity.term')
      }
      for (const candidate of matchingTermFilesByStem('test/compile', stem)) {
        addExisting(candidate)
      }
    }

    if (file.startsWith('deck/compiler/code/parser/')) {
      addExisting('test/parser/text-syntax.term')
      addExisting('test/parser/grammar-scope.term')
      addExisting('test/parser/mill-and-parser-hardening.term')
    }

    if (file.startsWith('deck/cli/code/work/need/')) {
      addExisting('test/call/legacy-need-upgrade.term')
      addExisting('test/call/need-resolve.term')
      addExisting('test/call/need-share.term')
    } else if (file.startsWith('deck/cli/code/')) {
      addExisting('test/call/cli-verbs.term')
    }

    if (
      file.startsWith('deck/package/') ||
      file === 'task/release.term' ||
      file === 'task/distro.term' ||
      file === 'task/term/release-user.ts' ||
      file.startsWith('task/term/bundle-')
    ) {
      addExisting('test/package/zsh-glob.term')
      addExisting('test/call/need-resolve.term')
    }

    if (file.startsWith('deck/grammar/')) {
      for (const candidate of listTermFilesIn('test/grammar')) {
        addExisting(candidate)
      }
    }

    if (file.startsWith('deck/language-server/')) {
      addExisting('test/server/lsp-text-syntax.term')
      addExisting('test/server/lsp-term-extension.term')
    }

    if (file.startsWith('deck/base/code/') && file.endsWith('.term')) {
      const stem = basename(file, '.term')
      addExisting('test/runtime/runtime-soundness-parity.term')
      addExisting('test/base/runtime-hardening.term')
      for (const candidate of matchingTermFilesByStem('test/stdlib', stem)) {
        addExisting(candidate)
      }
    }

    if (file.startsWith('deck/platform/code/')) {
      addExisting('test/runtime/runtime-soundness-parity.term')
      addExisting('test/native/fail-closed.term')
    }

    if (
      file === 'task/test.term' ||
      file === 'task/run.sh' ||
      file === 'task/term/check-pr.ts' ||
      file.startsWith('task/check/')
    ) {
      addExisting('test/integration/edit-cycle.term')
    }
  }

  // Guaranteed non-empty baseline: any non-docs change runs the black-box dependency edit-cycle test
  if (hasCodeOrRunnerChange) {
    addExisting('test/integration/edit-cycle.term')
  }

  return [...tests].sort()
}

function resolveTermRunner(preferHostLine: boolean): RunnerSpec {
  const hostLine = join(TERM_ROOT, 'host', 'line.js')
  const hostNative = join(
    TERM_ROOT,
    'host',
    'native',
    process.platform === 'win32' ? 'term.exe' : 'term',
  )
  if (preferHostLine || existsSync(hostLine)) {
    return {
      command: process.execPath,
      prefixArgs: [hostLine],
      display: 'node host/line.js',
    }
  }
  if (existsSync(hostNative)) {
    return {
      command: hostNative,
      prefixArgs: [],
      display: 'host/native/term',
    }
  }
  return {
    command: 'term',
    prefixArgs: [],
    display: 'term',
  }
}

function isGitWorktree(): boolean {
  const dotGit = join(TERM_ROOT, '.git')
  if (!existsSync(dotGit)) return false
  try {
    return statSync(dotGit).isFile()
  } catch {
    return false
  }
}

function isWorktreeOnlySelfContainedFailure(combinedOutput: string): boolean {
  if (!isGitWorktree()) return false
  const lines = combinedOutput
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line.length > 0)
  const summary = lines.find(line => line.startsWith('term self-contained: tree '))
  if (!summary || !summary.includes('parent-name rises 0')) return false

  let sawDotGitLeak = false
  for (const line of lines) {
    if (line.startsWith('term self-contained:')) continue
    if (line.startsWith('> ') || line.startsWith('ELIFECYCLE')) continue
    if (/^\.git(?::\d+)?:/.test(line)) {
      sawDotGitLeak = true
      continue
    }
    if (/^[^:]+(?::\d+)?: (?:machine|absolute|home|climb|symlink|parent-name):/.test(line)) {
      return false
    }
  }
  return sawDotGitLeak
}

function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(2)}s`
}

function formatCommand(command: string, args: string[]): string {
  const shortCmd = command === process.execPath ? 'node' : command
  const shortArgs = args.map(arg =>
    arg.startsWith(`${TERM_ROOT}/`) ? arg.slice(TERM_ROOT.length + 1) : arg,
  )
  return [shortCmd, ...shortArgs].join(' ')
}

function buildPlan(
  changedFiles: string[],
  options: CliOptions,
): {
  steps: PlanStep[]
  strictFiles: string[]
  targetedTests: string[]
  needsLineBuild: boolean
  needsRustCheck: boolean
} {
  const existingChanged = changedFiles.filter(file => existsSync(join(TERM_ROOT, file)))
  const strictFiles = existingChanged.filter(
    file => file.endsWith('.term') && !isTestFixturePath(file),
  )
  const needsLineBuild = changedFiles.some(
    file => file.startsWith('deck/compiler/') || file.startsWith('deck/cli/') || file.startsWith('deck/package/'),
  )
  const needsRustCheck =
    options.native ||
    changedFiles.some(
      file =>
        file.startsWith('deck/cli/') ||
        file.startsWith('deck/base/code/native/rust/') ||
        /^deck\/compiler\/code\/compile\/rust-[^/]+\.term$/.test(file),
    )
  const needsCatalogCheck = changedFiles.some(
    file =>
      file === 'task/test.term' ||
      file === 'task/check/test-catalog.term' ||
      file.startsWith('test/'),
  )
  const targetedTests = collectTargetedTests(changedFiles)

  const steps: PlanStep[] = []
  const hostLineExists = existsSync(join(TERM_ROOT, 'host', 'line.js'))
  const preBuildRunner = resolveTermRunner(false)
  const postBuildRunner = resolveTermRunner(needsLineBuild)
  const buildBeforeStrict = needsLineBuild && !hostLineExists

  if (buildBeforeStrict) {
    steps.push({
      id: 'make-line',
      label: 'pnpm run make:line (warm port-build --units)',
      command: 'pnpm',
      args: ['run', 'make:line'],
      kind: 'standard',
    })
  }

  const strictRunner = buildBeforeStrict ? postBuildRunner : preBuildRunner
  for (const file of strictFiles) {
    steps.push({
      id: `strict:${file}`,
      label: `check --strict ${file}`,
      command: strictRunner.command,
      args: [...strictRunner.prefixArgs, 'check', '--strict', file],
      kind: 'standard',
    })
  }

  steps.push({
    id: 'self-contained',
    label: 'pnpm run term:self-contained',
    command: 'pnpm',
    args: ['run', 'term:self-contained'],
    kind: 'self-contained',
  })

  if (needsCatalogCheck && existsSync(join(TERM_ROOT, 'task/check/test-catalog.term'))) {
    steps.push({
      id: 'test-catalog',
      label: 'validate test catalog (task/check/test-catalog.term)',
      command: 'sh',
      args: ['task/run.sh', 'task/check/test-catalog.term', '--', 'test-catalog'],
      kind: 'standard',
    })
  }

  if (needsLineBuild) {
    if (!buildBeforeStrict) {
      steps.push({
        id: 'make-line',
        label: 'pnpm run make:line (warm port-build --units)',
        command: 'pnpm',
        args: ['run', 'make:line'],
        kind: 'standard',
      })
    }
    steps.push({
      id: 'cache-scope',
      label: 'pnpm run term:cache-scope',
      command: 'pnpm',
      args: ['run', 'term:cache-scope'],
      kind: 'standard',
    })
  }

  if (needsRustCheck) {
    const crateDir = 'tmp/check-pr-native-crate'
    steps.push({
      id: 'rust-emit',
      label: `emit native Rust crate (${crateDir})`,
      command: 'sh',
      args: ['task/run.sh', 'task/native.term', '--', 'native', '--emit-only', '--out', crateDir],
      kind: 'standard',
    })
    steps.push({
      id: 'rust-cargo-check',
      label: `cargo check --manifest-path ${crateDir}/Cargo.toml (dev profile, no LTO)`,
      command: 'cargo',
      args: ['check', '--manifest-path', `${crateDir}/Cargo.toml`],
      kind: 'standard',
    })
  }

  for (const testFile of targetedTests) {
    steps.push({
      id: `test:${testFile}`,
      label: `test ${testFile}`,
      command: postBuildRunner.command,
      args: [...postBuildRunner.prefixArgs, 'test', testFile],
      kind: 'standard',
    })
  }

  return {
    steps,
    strictFiles,
    targetedTests,
    needsLineBuild,
    needsRustCheck,
  }
}

function runStep(step: PlanStep, env: NodeJS.ProcessEnv): { ok: boolean; note?: string; elapsedMs: number } {
  const started = Date.now()
  if (step.kind === 'self-contained') {
    const result = spawnSync(step.command, step.args, {
      cwd: TERM_ROOT,
      env,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
    })
    const elapsedMs = Date.now() - started
    const combined = `${result.stdout ?? ''}\n${result.stderr ?? ''}`
    if (result.status === 0) {
      if (result.stdout) process.stdout.write(result.stdout)
      return { ok: true, elapsedMs }
    }
    if (isWorktreeOnlySelfContainedFailure(combined)) {
      return {
        ok: true,
        note: 'ignored .git worktree pointer line',
        elapsedMs,
      }
    }
    if (result.stdout) process.stdout.write(result.stdout)
    if (result.stderr) process.stderr.write(result.stderr)
    return { ok: false, elapsedMs }
  }

  const result = spawnSync(step.command, step.args, {
    cwd: TERM_ROOT,
    env,
    stdio: 'inherit',
  })
  const elapsedMs = Date.now() - started
  return { ok: result.status === 0, elapsedMs }
}

function main(): void {
  const started = Date.now()
  const options = parseArgs(process.argv.slice(2))
  if (options.help) {
    printHelp()
    return
  }

  const baseRef = resolveBaseRef(options.baseRef)
  const changedFiles = collectChangedFiles(baseRef)
  const scopes = classifyScopes(changedFiles)
  const plan = buildPlan(changedFiles, options)

  const scopeText = scopes.length > 0 ? scopes.join(', ') : 'none'
  console.log(`check:pr: base=${baseRef} changed=${changedFiles.length} scopes=[${scopeText}]`)
  console.log(
    `check:pr: strict=${plan.strictFiles.length} make:line=${plan.needsLineBuild ? 'yes' : 'no'} rust-check=${plan.needsRustCheck ? 'yes' : 'no'} tests=${plan.targetedTests.length}`,
  )

  if (options.dryRun) {
    console.log('check:pr: dry-run plan:')
    plan.steps.forEach((step, index) => {
      console.log(`  ${index + 1}. ${step.label}`)
      console.log(`     $ ${formatCommand(step.command, step.args)}`)
    })
    console.log(`check:pr: DRY RUN complete (${plan.steps.length} steps planned) in ${formatSeconds(Date.now() - started)}`)
    return
  }

  const childEnv: NodeJS.ProcessEnv = {
    ...process.env,
    TERM_ROOT,
    TERM_STDLIB: join(TERM_ROOT, 'deck', 'base'),
  }

  let passed = 0
  for (let i = 0; i < plan.steps.length; i++) {
    const step = plan.steps[i]
    // After make:line finishes, ensure subsequent steps use freshly built host/line.js if present
    const resolvedStep: PlanStep =
      step.id.startsWith('test:') && existsSync(join(TERM_ROOT, 'host', 'line.js'))
        ? {
            ...step,
            command: process.execPath,
            args: [join(TERM_ROOT, 'host', 'line.js'), 'test', step.id.slice('test:'.length)],
          }
        : step

    console.log(`\n[${i + 1}/${plan.steps.length}] ${resolvedStep.label}`)
    const outcome = runStep(resolvedStep, childEnv)
    if (!outcome.ok) {
      console.error(
        `check:pr: FAIL at step ${i + 1}/${plan.steps.length} (${resolvedStep.label}) after ${formatSeconds(outcome.elapsedMs)} | total ${formatSeconds(Date.now() - started)}`,
      )
      process.exit(1)
    }
    const suffix = outcome.note ? ` (${outcome.note})` : ''
    console.log(`  ok (${formatSeconds(outcome.elapsedMs)})${suffix}`)
    passed++
  }

  console.log(
    `\ncheck:pr: PASS (${passed}/${plan.steps.length} steps) in ${formatSeconds(Date.now() - started)}`,
  )
}

main()
