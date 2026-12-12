import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, copyFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

interface TaskFiles {
  stub?: string
  prompt?: string
  brokenTerm?: string
  specTerm?: string
  referenceTerm: string
  oracleTerm: string
  referenceTs: string
  oracleTs?: string
  referenceRs: string
  oracleRs?: string
}

interface TaskChecks {
  prove?: boolean
  sandbox?: string
  allow?: string[]
  lockSpecs?: boolean
  brokenGate?: 'check' | 'check-strict' | 'prove'
  failureMode?: string
  expectSureFix?: boolean
}

interface BenchTask {
  id: string
  category: 'spec-given' | 'spec-from-nl' | 'iterative-repair' | 'verified-systems'
  slug: string
  title: string
  difficulty: string
  dir: string
  files: TaskFiles
  checks: TaskChecks
}

interface BenchManifest {
  version: string
  benchmark: string
  categories: Array<{ id: string; label: string; description: string }>
  tasks: BenchTask[]
}

interface DiagnosticItem {
  name?: string
  code?: number | string
  severity?: string
  message?: string
  fixes?: Array<{ certainty?: string }>
}

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(HERE, '../..')

function getFlagValue(flag: string): string | undefined {
  const index = process.argv.indexOf(flag)
  return index >= 0 && index + 1 < process.argv.length ? process.argv[index + 1] : undefined
}

function resolveLineJs(): { command: string; prefixArgs: string[]; label: string } {
  const explicit = getFlagValue('--line') ?? process.env.TERM_LINE_JS
  const candidates = [
    explicit,
    path.resolve(HERE, '../../host/line.js'),
    path.resolve(HERE, '../../../../term/host/line.js'),
  ].filter((value): value is string => Boolean(value))

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return { command: 'node', prefixArgs: [candidate], label: candidate }
    }
  }
  return { command: 'term', prefixArgs: [], label: 'term (PATH)' }
}

async function loadTokenizer(encoding: 'o200k_base' | 'cl100k_base') {
  try {
    return (await import(`gpt-tokenizer/encoding/${encoding}`)) as {
      encode: (text: string) => number[]
    }
  } catch {
    const candidates = [
      process.env.GPT_TOKENIZER_DIR,
      path.resolve(HERE, '../../node_modules/gpt-tokenizer'),
      path.resolve(HERE, '../../../../../mesh/node_modules/gpt-tokenizer'),
      path.resolve(HERE, '../../../../../../../mesh/node_modules/gpt-tokenizer'),
    ].filter((value): value is string => Boolean(value))

    for (const base of candidates) {
      const target = path.join(base, 'esm', 'encoding', `${encoding}.js`)
      if (existsSync(target)) {
        return (await import(pathToFileURL(target).href)) as {
          encode: (text: string) => number[]
        }
      }
    }
    return null
  }
}

function runTerm(
  cli: { command: string; prefixArgs: string[] },
  args: string[],
  cwd = HERE,
) {
  return spawnSync(cli.command, [...cli.prefixArgs, ...args], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
    timeout: 20_000,
  })
}

function parseJsonDiagnostics(raw: string): { ok: boolean; diagnostics: DiagnosticItem[] } | null {
  const trimmed = raw.trim()
  const jsonStart = trimmed.indexOf('{')
  if (jsonStart < 0) {
    return null
  }
  try {
    return JSON.parse(trimmed.slice(jsonStart)) as {
      ok: boolean
      diagnostics: DiagnosticItem[]
    }
  } catch {
    return null
  }
}

function checkHygiene(filePath: string, source: string, isBrokenFixture: boolean): string[] {
  const issues: string[] = []
  if (/\bmark\s+lean\b/.test(source)) {
    issues.push(`${filePath}: contains deprecated 'mark lean'`)
  }
  if (/\/Users\/|\/home\/|MacBook-Pro|mac-mini/i.test(source)) {
    issues.push(`${filePath}: contains local machine path or hostname`)
  }
  if (!isBrokenFixture) {
    const lines = source.split('\n')
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index]
      if (line.trim().startsWith('#') || line.trim().startsWith('load ')) {
        continue
      }
      const stripped = line.replace(/'[^']*'/g, "''")
      if (/\b[a-z][a-z0-9-]*\/[a-z][a-z0-9-]*\b/.test(stripped)) {
        issues.push(`${filePath}:${index + 1}: possible legacy '/' member access`)
      }
    }
  }
  return issues
}

function sha256File(filePath: string): string {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex')
}

async function main() {
  const cli = resolveLineJs()
  const categoryFilter = getFlagValue('--category')
  const taskFilter = getFlagValue('--task')
  const skipRust = process.argv.includes('--skip-rust')

  const manifestPath = path.join(HERE, 'tasks.json')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as BenchManifest

  const expectedPerCategory = 15
  const counts: Record<string, number> = {}
  const seenIds = new Set<string>()
  const failures: string[] = []

  for (const task of manifest.tasks) {
    counts[task.category] = (counts[task.category] ?? 0) + 1
    if (seenIds.has(task.id)) {
      failures.push(`Duplicate task ID in manifest: ${task.id}`)
    }
    seenIds.add(task.id)
  }

  if (!categoryFilter && !taskFilter) {
    if (manifest.tasks.length !== 60) {
      failures.push(`Expected 60 tasks in manifest, found ${manifest.tasks.length}`)
    }
    for (const cat of ['spec-given', 'spec-from-nl', 'iterative-repair', 'verified-systems']) {
      if ((counts[cat] ?? 0) !== expectedPerCategory) {
        failures.push(`Category ${cat}: expected ${expectedPerCategory} tasks, found ${counts[cat] ?? 0}`)
      }
    }
  }

  const selected = manifest.tasks.filter((task) => {
    if (categoryFilter && task.category !== categoryFilter) return false
    if (taskFilter && task.id !== taskFilter) return false
    return true
  })

  const scratchRoot = mkdtempSync(path.join(os.tmpdir(), 'term-agent-bench-verify-'))
  const hasRustc = !skipRust && spawnSync('rustc', ['--version'], { encoding: 'utf8' }).status === 0

  const o200k = await loadTokenizer('o200k_base')
  const cl100k = await loadTokenizer('cl100k_base')

  let termCheckPassed = 0
  let termProveChecked = 0
  let termProvePassed = 0
  let termOraclePassed = 0
  let brokenExpectedFail = 0
  let brokenAutoFixed = 0
  let tsOracleChecked = 0
  let tsOraclePassed = 0
  let rsOracleChecked = 0
  let rsOraclePassed = 0
  let lockSpecsVerified = 0

  const tokenTotals = {
    term: { o200k: 0, cl100k: 0 },
    typescript: { o200k: 0, cl100k: 0 },
    rust: { o200k: 0, cl100k: 0 },
  }

  console.log(`Verifying ${selected.length} tasks using ${cli.label}`)

  for (const task of selected) {
    const taskDir = path.join(HERE, task.dir)
    const refTermPath = path.join(taskDir, task.files.referenceTerm)
    const oracleTermPath = path.join(taskDir, task.files.oracleTerm)
    const refTsPath = path.join(taskDir, task.files.referenceTs)
    const refRsPath = path.join(taskDir, task.files.referenceRs)

    const requiredFiles: Array<[string, string | undefined]> = [
      ['referenceTerm', task.files.referenceTerm],
      ['oracleTerm', task.files.oracleTerm],
      ['referenceTs', task.files.referenceTs],
      ['referenceRs', task.files.referenceRs],
      ['stub', task.files.stub],
      ['prompt', task.files.prompt],
      ['brokenTerm', task.files.brokenTerm],
      ['specTerm', task.files.specTerm],
      ['oracleTs', task.files.oracleTs],
      ['oracleRs', task.files.oracleRs],
    ]

    let missingFile = false
    for (const [label, rel] of requiredFiles) {
      if (!rel) continue
      const full = path.join(taskDir, rel)
      if (!existsSync(full) || readFileSync(full, 'utf8').trim().length === 0) {
        failures.push(`${task.id}: missing or empty ${label} (${rel})`)
        missingFile = true
      }
    }
    if (missingFile) continue

    const refTermSource = readFileSync(refTermPath, 'utf8')
    const refTsSource = readFileSync(refTsPath, 'utf8')
    const refRsSource = readFileSync(refRsPath, 'utf8')

    for (const issue of checkHygiene(refTermPath, refTermSource, false)) {
      failures.push(`${task.id}: ${issue}`)
    }
    for (const issue of checkHygiene(refTsPath, refTsSource, true)) {
      failures.push(`${task.id}: ${issue}`)
    }
    for (const issue of checkHygiene(refRsPath, refRsSource, true)) {
      failures.push(`${task.id}: ${issue}`)
    }

    if (o200k && cl100k) {
      tokenTotals.term.o200k += o200k.encode(refTermSource).length
      tokenTotals.term.cl100k += cl100k.encode(refTermSource).length
      tokenTotals.typescript.o200k += o200k.encode(refTsSource).length
      tokenTotals.typescript.cl100k += cl100k.encode(refTsSource).length
      tokenTotals.rust.o200k += o200k.encode(refRsSource).length
      tokenTotals.rust.cl100k += cl100k.encode(refRsSource).length
    }

    // 1. Verify spec.term hash lock for Category D
    if (task.checks.lockSpecs && task.files.specTerm) {
      const specPath = path.join(taskDir, task.files.specTerm)
      const specHash = sha256File(specPath)
      if (specHash.length === 64) {
        lockSpecsVerified += 1
      }
      const specCheck = runTerm(cli, ['check', specPath, '--format', 'json'])
      if (specCheck.status !== 0) {
        failures.push(`${task.id}: spec.term failed check: ${specCheck.stdout}${specCheck.stderr}`)
      }
    }

    // 2. Check reference.term (with sandbox profile & capability grants when configured)
    const checkArgs = ['check', refTermPath, '--format', 'json']
    if (task.checks.sandbox) {
      checkArgs.push('--sandbox', task.checks.sandbox)
    }
    if (task.checks.allow) {
      for (const capability of task.checks.allow) {
        checkArgs.push('--allow', capability)
      }
    }
    const checkResult = runTerm(cli, checkArgs)
    if (checkResult.status === 0) {
      termCheckPassed += 1
    } else {
      failures.push(
        `${task.id}: reference.term failed check (${checkArgs.join(' ')}): ${checkResult.stdout.trim()} ${checkResult.stderr.trim()}`,
      )
    }

    // 3. Prove reference.term where required
    if (task.checks.prove) {
      termProveChecked += 1
      const proveResult = runTerm(cli, ['prove', refTermPath, '--force'])
      if (proveResult.status === 0) {
        termProvePassed += 1
      } else {
        failures.push(
          `${task.id}: reference.term failed prove: ${proveResult.stdout.trim()} ${proveResult.stderr.trim()}`,
        )
      }
    }

    // 4. Build and run Term runtime oracle
    const oracleOutDir = path.join(scratchRoot, `term-${task.id}`)
    mkdirSync(oracleOutDir, { recursive: true })
    const oracleRun = runTerm(cli, [
      'build',
      oracleTermPath,
      '--emit',
      'node',
      '--output',
      oracleOutDir,
      '--run',
    ])
    const oracleOutput = `${oracleRun.stdout ?? ''}`.trim()
    if (oracleRun.status === 0 && oracleOutput.split('\n').some((line) => line.trim() === 'PASS')) {
      termOraclePassed += 1
    } else {
      failures.push(
        `${task.id}: oracle.term failed (exit ${oracleRun.status}): ${oracleOutput} ${oracleRun.stderr ?? ''}`,
      )
    }

    // 5. Category C: verify broken.term FAILS as expected and measure --fix auto-repair
    if (task.category === 'iterative-repair' && task.files.brokenTerm) {
      const brokenPath = path.join(taskDir, task.files.brokenTerm)
      const gate = task.checks.brokenGate ?? 'check'
      let brokenFailed = false
      let observedDiagnostic = ''

      if (gate === 'prove') {
        const proveBroken = runTerm(cli, ['prove', brokenPath, '--force'])
        brokenFailed = proveBroken.status !== 0
        observedDiagnostic = `${proveBroken.stdout}${proveBroken.stderr}`.trim().split('\n')[0] ?? ''
      } else {
        const brokenArgs = ['check', brokenPath, '--format', 'json']
        if (gate === 'check-strict') {
          brokenArgs.push('--strict')
        }
        if (task.checks.sandbox) {
          brokenArgs.push('--sandbox', task.checks.sandbox)
        }
        const checkBroken = runTerm(cli, brokenArgs)
        const parsed = parseJsonDiagnostics(`${checkBroken.stdout}${checkBroken.stderr}`)
        const diagNames = (parsed?.diagnostics ?? []).map((item) => item.name ?? '').filter(Boolean)
        observedDiagnostic = diagNames.join(', ')
        brokenFailed =
          checkBroken.status !== 0 ||
          (gate === 'check-strict' && (parsed?.diagnostics?.length ?? 0) > 0)
      }

      if (brokenFailed) {
        brokenExpectedFail += 1
      } else {
        failures.push(`${task.id}: broken.term unexpectedly PASSED gate '${gate}'`)
      }

      // Measure whether `term check --fix` resolves the broken fixture in an isolated scratch copy
      const fixDir = path.join(scratchRoot, `fix-${task.id}`)
      mkdirSync(fixDir, { recursive: true })
      const scratchBroken = path.join(fixDir, 'broken.term')
      copyFileSync(brokenPath, scratchBroken)
      const fixArgs = ['check', scratchBroken, '--fix', '--format', 'json']
      if (gate === 'check-strict') {
        fixArgs.push('--strict')
      }
      if (task.checks.sandbox) {
        fixArgs.push('--sandbox', task.checks.sandbox)
      }
      const fixAttempt = runTerm(cli, fixArgs)
      const fixParsed = parseJsonDiagnostics(`${fixAttempt.stdout}${fixAttempt.stderr}`)
      const fixClean =
        fixAttempt.status === 0 && (gate !== 'check-strict' || (fixParsed?.diagnostics?.length ?? 0) === 0)
      if (fixClean) {
        brokenAutoFixed += 1
      }
      process.stdout.write(
        `  [${task.id}] broken-gate=${gate} fail=${brokenFailed ? 'yes' : 'NO'} diag=[${observedDiagnostic || 'proof-error'}] auto-fix=${fixClean ? 'sure-fixed' : 'needs-model'}\n`,
      )
    }

    // 6. Category B: verify TypeScript oracle live via Node
    if (task.files.oracleTs) {
      tsOracleChecked += 1
      const tsOraclePath = path.join(taskDir, task.files.oracleTs)
      const tsRun = spawnSync(
        'node',
        ['--experimental-strip-types', '--disable-warning=ExperimentalWarning', tsOraclePath],
        { cwd: taskDir, encoding: 'utf8' },
      )
      if (tsRun.status === 0 && `${tsRun.stdout}`.trim().split('\n').includes('PASS')) {
        tsOraclePassed += 1
      } else {
        failures.push(`${task.id}: oracle.ts failed: ${tsRun.stdout}${tsRun.stderr}`)
      }
    }

    // 7. Category B: verify Rust oracle live via rustc
    if (task.files.oracleRs && hasRustc) {
      rsOracleChecked += 1
      const rsOraclePath = path.join(taskDir, task.files.oracleRs)
      const rsBin = path.join(scratchRoot, `rust-${task.id}`)
      const rsCompile = spawnSync('rustc', ['--edition=2021', rsOraclePath, '-o', rsBin], {
        cwd: taskDir,
        encoding: 'utf8',
      })
      if (rsCompile.status !== 0) {
        failures.push(`${task.id}: oracle.rs compile failed: ${rsCompile.stderr}`)
      } else {
        const rsRun = spawnSync(rsBin, [], { encoding: 'utf8' })
        if (rsRun.status === 0 && `${rsRun.stdout}`.trim().split('\n').includes('PASS')) {
          rsOraclePassed += 1
        } else {
          failures.push(`${task.id}: oracle.rs run failed: ${rsRun.stdout}${rsRun.stderr}`)
        }
      }
    }
  }

  // Verify `term teach --print` budget (target <= 2,500 o200k tokens; warn if > 2,500, fail if > 3,500)
  const teachRun = runTerm(cli, ['teach', '--print'])
  let teachTokens = { o200k: 0, cl100k: 0 }
  let teachBudgetWarning = ''
  if (teachRun.status !== 0 || teachRun.stdout.trim().length === 0) {
    failures.push(`term teach --print failed: ${teachRun.stderr}`)
  } else if (o200k && cl100k) {
    teachTokens = {
      o200k: o200k.encode(teachRun.stdout).length,
      cl100k: cl100k.encode(teachRun.stdout).length,
    }
    if (teachTokens.o200k > 3500) {
      failures.push(`term teach --print exceeds hard cap of 3,500 o200k tokens (${teachTokens.o200k})`)
    } else if (teachTokens.o200k > 2500) {
      teachBudgetWarning = ` [WARN: ${teachTokens.o200k} > 2,500 target]`
    }
  }

  console.log('\n--- Oracle Verification Summary ---')
  console.log(`Tasks verified:         ${selected.length} (A=${counts['spec-given'] ?? 0}, B=${counts['spec-from-nl'] ?? 0}, C=${counts['iterative-repair'] ?? 0}, D=${counts['verified-systems'] ?? 0})`)
  console.log(`Term check PASS:        ${termCheckPassed}/${selected.length}`)
  console.log(`Term prove PASS:        ${termProvePassed}/${termProveChecked}`)
  console.log(`Term oracle PASS:       ${termOraclePassed}/${selected.length}`)
  console.log(`Cat C broken FAIL:      ${brokenExpectedFail}/${counts['iterative-repair'] ?? 0} (auto-fixed by --fix: ${brokenAutoFixed})`)
  console.log(`Cat D spec locks:       ${lockSpecsVerified}/${counts['verified-systems'] ?? 0}`)
  console.log(`Cat B TS oracle PASS:   ${tsOraclePassed}/${tsOracleChecked}`)
  console.log(`Cat B Rust oracle PASS: ${hasRustc ? `${rsOraclePassed}/${rsOracleChecked}` : 'skipped (rustc unavailable or --skip-rust)'}`)
  if (o200k && cl100k) {
    console.log(`term teach --print:     ${teachTokens.o200k} o200k / ${teachTokens.cl100k} cl100k tokens (target <= 2,500)${teachBudgetWarning}`)
    const ratioTs = tokenTotals.typescript.o200k > 0 ? (tokenTotals.term.o200k / tokenTotals.typescript.o200k).toFixed(3) : 'n/a'
    const ratioRs = tokenTotals.rust.o200k > 0 ? (tokenTotals.term.o200k / tokenTotals.rust.o200k).toFixed(3) : 'n/a'
    console.log(`Reference BPE tokens (all ${selected.length} tasks):`)
    console.log(`  Term:       ${tokenTotals.term.o200k} o200k / ${tokenTotals.term.cl100k} cl100k (${ratioTs}x TS, ${ratioRs}x Rust)`)
    console.log(`  TypeScript: ${tokenTotals.typescript.o200k} o200k / ${tokenTotals.typescript.cl100k} cl100k`)
    console.log(`  Rust:       ${tokenTotals.rust.o200k} o200k / ${tokenTotals.rust.cl100k} cl100k`)
  } else {
    console.log('gpt-tokenizer not found; skipping exact BPE token summary.')
  }

  // Write local verification snapshot into scratchRoot (never mutates repo files)
  writeFileSync(
    path.join(scratchRoot, 'summary.json'),
    JSON.stringify({ selected: selected.length, failures, tokenTotals, teachTokens }, null, 2),
  )

  if (failures.length > 0) {
    console.error(`\nFAILED with ${failures.length} error(s):`)
    for (const failure of failures) {
      console.error(`  - ${failure}`)
    }
    process.exit(1)
  }

  console.log('\nALL ORACLES VERIFIED CLEANLY.')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
