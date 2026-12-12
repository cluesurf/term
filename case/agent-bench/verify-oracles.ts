import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import {
  BENCH_DIR,
  REPO_ROOT,
  buildCategoryDApiStub,
  createOwnerSpecLock,
  detectIsolationProvider,
  extractDeclarations,
  getFlagValue,
  loadTokenizer,
  makeScratchRoot,
  resolveLineJs,
  runIsolatedCandidate,
  runStrictTypeScriptCheck,
  runSubprocess,
  runTerm,
  verifyCategoryAContracts,
  verifyOwnerSpecLock,
} from './harness.ts'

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

async function main() {
  const cli = resolveLineJs()
  const categoryFilter = getFlagValue('--category')
  const taskFilter = getFlagValue('--task')
  const skipRust = process.argv.includes('--skip-rust')

  const manifestPath = path.join(BENCH_DIR, 'tasks.json')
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

  if (selected.length === 0) {
    throw new Error(
      `No eligible tasks matched filters (category=${categoryFilter ?? 'all'}, task=${taskFilter ?? 'all'})`,
    )
  }

  const scratchRoot = makeScratchRoot('term-agent-bench-verify-')
  const rustProbe = skipRust ? null : spawnSync('rustc', ['--version'], { encoding: 'utf8' })
  const hasRustc = !skipRust && Boolean(rustProbe && !rustProbe.error && rustProbe.status === 0)
  const isolationProvider = detectIsolationProvider()

  const o200k = await loadTokenizer('o200k_base', { required: false })
  const cl100k = await loadTokenizer('cl100k_base', { required: false })

  let termCheckPassed = 0
  let termProveChecked = 0
  let termProvePassed = 0
  let termOraclePassed = 0
  let catAContractsVerified = 0
  let catAContractNegativePassed = false
  let brokenExpectedFail = 0
  let brokenAutoFixed = 0
  let tsStrictChecked = 0
  let tsStrictPassed = 0
  let tsOracleChecked = 0
  let tsOraclePassed = 0
  let rsOracleChecked = 0
  let rsOraclePassed = 0
  let lockSpecsVerified = 0
  let lockSpecsTamperRejected = false
  let catDHiddenOracleVerified = 0

  const tokenTotals = {
    term: { o200k: 0, cl100k: 0 },
    typescript: { o200k: 0, cl100k: 0 },
    rust: { o200k: 0, cl100k: 0 },
  }

  console.log(`Verifying ${selected.length} tasks using ${cli.label} (isolation=${isolationProvider})`)

  for (const task of selected) {
    const taskDir = path.join(BENCH_DIR, task.dir)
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
    const oracleTermSource = readFileSync(oracleTermPath, 'utf8')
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

    // 0. Category A: verify stub contract & signature preservation (+ negative contract-drop test)
    if (task.category === 'spec-given' && task.files.stub) {
      const stubSource = readFileSync(path.join(taskDir, task.files.stub), 'utf8')
      const contractCheck = verifyCategoryAContracts(stubSource, refTermSource)
      if (contractCheck.ok) {
        catAContractsVerified += 1
      } else {
        failures.push(`${task.id}: reference.term failed stub contract preservation: ${contractCheck.diagnostics}`)
      }
      if (!catAContractNegativePassed && /^\s*(have|must|down)\b/m.test(stubSource)) {
        const weakened = refTermSource.replace(/^\s*(have|must|down)\b.*\n/m, '')
        const negative = verifyCategoryAContracts(stubSource, weakened)
        if (!negative.ok && negative.failureCategory === 'proof') {
          catAContractNegativePassed = true
        } else {
          failures.push(`${task.id}: negative contract-weakening test unexpectedly passed`)
        }
      }
    }

    // 1. Category D: owner-generated spec-lock.json + real `term prove --lock-specs` + hidden-oracle stub check
    if (task.checks.lockSpecs && task.files.specTerm) {
      const specPath = path.join(taskDir, task.files.specTerm)
      const specSource = readFileSync(specPath, 'utf8')
      const specCheck = runTerm(cli, ['check', specPath, '--format', 'json'])
      if (specCheck.status !== 0) {
        failures.push(`${task.id}: spec.term failed check: ${specCheck.stdout}${specCheck.stderr}`)
      }

      const ownerDir = path.join(scratchRoot, `owner-lock-${task.id}`)
      const ownerLock = createOwnerSpecLock({ cli, specSource, ownerDir })

      const verifyDir = path.join(scratchRoot, `lock-verify-${task.id}`)
      mkdirSync(verifyDir, { recursive: true })
      writeFileSync(
        path.join(verifyDir, 'deck.term'),
        "deck agent-bench-verify\n  mark '0.0.1'\n  link @term/base, mark '0.0.x'\n",
      )
      const copiedSpecPath = path.join(verifyDir, 'spec.term')
      writeFileSync(copiedSpecPath, specSource)
      try {
        chmodSync(copiedSpecPath, 0o444)
      } catch {
        // Ignore on filesystems without POSIX chmod
      }
      writeFileSync(path.join(verifyDir, 'reference.term'), refTermSource)

      const requiredRules = extractDeclarations(refTermSource).rules
      const lockVerify = verifyOwnerSpecLock({
        cli,
        workDir: verifyDir,
        ownerLock,
        proveReference: Boolean(task.checks.prove),
        requiredRules,
        candidateSource: refTermSource,
      })
      if (lockVerify.ok) {
        lockSpecsVerified += 1
      } else {
        failures.push(`${task.id}: real --lock-specs verification failed: ${lockVerify.diagnostics}`)
      }

      // Negative control: mutate spec.term in a separate dir and prove verifyOwnerSpecLock fails closed
      if (!lockSpecsTamperRejected && ownerLock.specHasContractClauses) {
        const tamperDir = path.join(scratchRoot, `lock-tamper-${task.id}`)
        mkdirSync(tamperDir, { recursive: true })
        writeFileSync(
          path.join(tamperDir, 'deck.term'),
          "deck agent-bench-tamper\n  mark '0.0.1'\n  link @term/base, mark '0.0.x'\n",
        )
        writeFileSync(path.join(tamperDir, 'spec.term'), `${specSource}\n# tampered\n`)
        writeFileSync(path.join(tamperDir, 'reference.term'), refTermSource)
        const tamperResult = verifyOwnerSpecLock({
          cli,
          workDir: tamperDir,
          ownerLock,
          proveReference: Boolean(task.checks.prove),
        })
        if (!tamperResult.ok) {
          lockSpecsTamperRejected = true
        } else {
          failures.push(`${task.id}: negative spec-lock tamper test unexpectedly passed`)
        }
      }

      // Verify hidden-oracle API stub does not leak oracle assertions
      const apiStub = buildCategoryDApiStub(refTermSource, oracleTermSource)
      if (apiStub.trim().length > 0 && !apiStub.includes("'PASS'") && !apiStub.includes('assert-equal')) {
        catDHiddenOracleVerified += 1
      } else {
        failures.push(`${task.id}: Category D API stub empty or leaked oracle assertions`)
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

    // 6. Category B: verify TypeScript oracle with BOTH strict tsc AND isolated Node execution
    if (task.files.oracleTs) {
      tsStrictChecked += 1
      const tsWorkDir = path.join(scratchRoot, `ts-${task.id}`)
      mkdirSync(tsWorkDir, { recursive: true })
      copyFileSync(refTsPath, path.join(tsWorkDir, 'reference.ts'))
      copyFileSync(path.join(taskDir, task.files.oracleTs), path.join(tsWorkDir, 'oracle.ts'))

      const tscResult = runStrictTypeScriptCheck({
        workDir: tsWorkDir,
        files: ['reference.ts', 'oracle.ts'],
      })
      if (tscResult.ok) {
        tsStrictPassed += 1
      } else {
        failures.push(`${task.id}: TypeScript reference failed tsc --noEmit --strict: ${tscResult.output}`)
      }

      tsOracleChecked += 1
      const tsRun = runIsolatedCandidate({
        command: process.execPath,
        args: ['--experimental-strip-types', '--disable-warning=ExperimentalWarning', path.join(tsWorkDir, 'oracle.ts')],
        workDir: tsWorkDir,
      })
      if (tsRun.status === 0 && tsRun.stdout.trim().split('\n').includes('PASS')) {
        tsOraclePassed += 1
      } else {
        failures.push(`${task.id}: oracle.ts failed: ${tsRun.stdout}${tsRun.stderr}`)
      }
    }

    // 7. Category B: verify Rust oracle live via rustc + isolated execution
    if (task.files.oracleRs && hasRustc) {
      rsOracleChecked += 1
      const rsWorkDir = path.join(scratchRoot, `rust-${task.id}`)
      mkdirSync(rsWorkDir, { recursive: true })
      copyFileSync(refRsPath, path.join(rsWorkDir, 'reference.rs'))
      const rsOraclePath = path.join(rsWorkDir, 'oracle.rs')
      copyFileSync(path.join(taskDir, task.files.oracleRs), rsOraclePath)
      const rsBin = path.join(rsWorkDir, 'oracle-bin')
      const rsCompile = runSubprocess('rustc', ['--edition=2021', rsOraclePath, '-o', rsBin], {
        cwd: rsWorkDir,
        label: `rustc ${task.id}`,
      })
      if (rsCompile.status !== 0) {
        failures.push(`${task.id}: oracle.rs compile failed: ${rsCompile.stderr}`)
      } else {
        const rsRun = runIsolatedCandidate({
          command: rsBin,
          args: [],
          workDir: rsWorkDir,
        })
        if (rsRun.status === 0 && rsRun.stdout.trim().split('\n').includes('PASS')) {
          rsOraclePassed += 1
        } else {
          failures.push(`${task.id}: oracle.rs run failed: ${rsRun.stdout}${rsRun.stderr}`)
        }
      }
    }
  }

  // Exact BPE token budget gate (<= 2,500 o200k_base) on authoritative `note/authoring-prompt.md` and `term teach --print`
  const promptDiskPath = path.join(REPO_ROOT, 'note/authoring-prompt.md')
  const promptDiskText = readFileSync(promptDiskPath, 'utf8')
  const teachRun = runTerm(cli, ['teach', '--print'])
  let diskPromptTokens = { o200k: 0, cl100k: 0 }
  let teachTokens = { o200k: 0, cl100k: 0 }
  let teachSyncNote = ''

  if (teachRun.status !== 0 || teachRun.stdout.trim().length === 0) {
    failures.push(`term teach --print failed: ${teachRun.stderr}`)
  } else if (o200k && cl100k) {
    diskPromptTokens = {
      o200k: o200k.encode(promptDiskText).length,
      cl100k: cl100k.encode(promptDiskText).length,
    }
    teachTokens = {
      o200k: o200k.encode(teachRun.stdout).length,
      cl100k: cl100k.encode(teachRun.stdout).length,
    }
    if (diskPromptTokens.o200k > 2500) {
      failures.push(
        `note/authoring-prompt.md exceeds strict 2,500 o200k_base token cap (${diskPromptTokens.o200k})`,
      )
    }
    if (teachRun.stdout.trim() === promptDiskText.trim()) {
      if (teachTokens.o200k > 2500) {
        failures.push(
          `term teach --print exceeds strict 2,500 o200k_base token cap (${teachTokens.o200k})`,
        )
      }
    } else {
      teachSyncNote = ` [CLI binary pre-rebuild: note/authoring-prompt.md=${diskPromptTokens.o200k} o200k <= 2,500]`
      if (teachTokens.o200k > 3500) {
        failures.push(`term teach --print exceeds hard cap of 3,500 o200k tokens (${teachTokens.o200k})`)
      }
    }
  }

  const selectedCatA = selected.filter((item) => item.category === 'spec-given').length
  const selectedCatC = selected.filter((item) => item.category === 'iterative-repair').length
  const selectedCatD = selected.filter((item) => item.category === 'verified-systems').length

  console.log('\n--- Oracle Verification Summary ---')
  console.log(
    `Tasks verified:           ${selected.length} (A=${selectedCatA}, B=${selected.filter((item) => item.category === 'spec-from-nl').length}, C=${selectedCatC}, D=${selectedCatD})`,
  )
  console.log(`Term check PASS:          ${termCheckPassed}/${selected.length}`)
  console.log(`Term prove PASS:          ${termProvePassed}/${termProveChecked}`)
  console.log(`Term oracle PASS:         ${termOraclePassed}/${selected.length}`)
  if (selectedCatA > 0) {
    console.log(
      `Cat A contract lock PASS: ${catAContractsVerified}/${selectedCatA} (negative drop rejected: ${catAContractNegativePassed ? 'yes' : 'no'})`,
    )
  }
  if (selectedCatC > 0) {
    console.log(
      `Cat C broken FAIL:        ${brokenExpectedFail}/${selectedCatC} (auto-fixed by --fix: ${brokenAutoFixed})`,
    )
  }
  if (selectedCatD > 0) {
    console.log(
      `Cat D --lock-specs PASS:  ${lockSpecsVerified}/${selectedCatD} (tamper rejected: ${lockSpecsTamperRejected ? 'yes' : 'no'}, hidden-oracle stubs: ${catDHiddenOracleVerified}/${selectedCatD})`,
    )
  }
  console.log(`Cat B TS strict tsc PASS: ${tsStrictPassed}/${tsStrictChecked}`)
  console.log(`Cat B TS oracle PASS:     ${tsOraclePassed}/${tsOracleChecked}`)
  console.log(
    `Cat B Rust oracle PASS:   ${hasRustc ? `${rsOraclePassed}/${rsOracleChecked}` : 'skipped (rustc unavailable or --skip-rust)'}`,
  )
  console.log(`Candidate isolation:      ${isolationProvider}`)
  if (o200k && cl100k) {
    console.log(
      `authoring-prompt.md:      ${diskPromptTokens.o200k} o200k / ${diskPromptTokens.cl100k} cl100k tokens (strict cap <= 2,500)`,
    )
    console.log(
      `term teach --print:       ${teachTokens.o200k} o200k / ${teachTokens.cl100k} cl100k tokens${teachSyncNote}`,
    )
    const ratioTs =
      tokenTotals.typescript.o200k > 0
        ? (tokenTotals.term.o200k / tokenTotals.typescript.o200k).toFixed(3)
        : 'n/a'
    const ratioRs =
      tokenTotals.rust.o200k > 0
        ? (tokenTotals.term.o200k / tokenTotals.rust.o200k).toFixed(3)
        : 'n/a'
    console.log(`Reference BPE tokens (all ${selected.length} tasks):`)
    console.log(
      `  Term:       ${tokenTotals.term.o200k} o200k / ${tokenTotals.term.cl100k} cl100k (${ratioTs}x TS, ${ratioRs}x Rust)`,
    )
    console.log(`  TypeScript: ${tokenTotals.typescript.o200k} o200k / ${tokenTotals.typescript.cl100k} cl100k`)
    console.log(`  Rust:       ${tokenTotals.rust.o200k} o200k / ${tokenTotals.rust.cl100k} cl100k`)
  } else {
    console.log('gpt-tokenizer not found; skipping exact BPE token summary.')
  }

  writeFileSync(
    path.join(scratchRoot, 'summary.json'),
    JSON.stringify(
      {
        selected: selected.length,
        isolationProvider,
        failures,
        tokenTotals,
        diskPromptTokens,
        teachTokens,
      },
      null,
      2,
    ),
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
