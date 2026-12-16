import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import {
  BENCH_DIR,
  REPO_ROOT,
  type CliSpec,
  type FailureCategory,
  type IsolationProvider,
  type LanguageName,
  type OwnerSpecLock,
  type ProviderName,
  buildCategoryDApiStub,
  buildCompactDiff,
  createOwnerSpecLock,
  detectIsolationProvider,
  estimatePassAtK,
  extractDeclarations,
  getFlagValue,
  loadTokenizer,
  makeScratchRoot,
  resolveLineJs,
  runIsolatedCandidate,
  runStrictTypeScriptCheck,
  runSubprocess,
  runTerm,
  sha256File,
  verifyCategoryAContracts,
  verifyOwnerSpecLock,
} from './harness.ts'

interface BenchTask {
  id: string
  category: 'spec-given' | 'spec-from-nl' | 'iterative-repair' | 'verified-systems'
  slug: string
  title: string
  difficulty: string
  dir: string
  files: {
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
  checks: {
    prove?: boolean
    sandbox?: string
    allow?: string[]
    lockSpecs?: boolean
    brokenGate?: 'check' | 'check-strict' | 'prove'
    failureMode?: string
  }
}

interface BenchManifest {
  version: string
  benchmark: string
  tasks: BenchTask[]
}

interface DiagnosticItem {
  name?: string
  code?: number | string
  severity?: string
  message?: string
  hint?: string
}

interface ProviderTokenUsage {
  inputTokens: number | null
  outputTokens: number | null
}

interface RoundRecord {
  round: number
  rawPassed: boolean
  rawFailureCategory: FailureCategory
  compilerOnlyPassed: boolean
  passed: boolean
  failureCategory: FailureCategory
  typecheckPassed: boolean | null
  runtimePassed: boolean | null
  autoFixApplied: boolean
  diagnostics: string
  requestTokensO200k: number
  requestTokensCl100k: number
  rawCompletionO200k: number
  rawCompletionCl100k: number
  sourceTokensO200k: number
  sourceTokensCl100k: number
  providerUsage: ProviderTokenUsage
  elapsedMs: number
}

interface TaskTranscript {
  taskId: string
  category: BenchTask['category']
  language: LanguageName
  sampleIndex: number
  rawRound1Passed: boolean
  compilerOnlyRound1Passed: boolean
  passed: boolean
  passedAtRound: number | null
  finalFailureCategory: FailureCategory
  firstDraftSourceO200k: number
  firstDraftSourceCl100k: number
  totalRequestO200k: number
  totalRequestCl100k: number
  totalCompletionO200k: number
  totalCompletionCl100k: number
  totalInteractionO200k: number
  totalInteractionCl100k: number
  totalProviderInputTokens: number
  totalProviderOutputTokens: number
  rounds: RoundRecord[]
}

function extractCodeBlock(response: string, language: LanguageName, rawSourceMode: boolean): string {
  if (rawSourceMode) {
    return `${response.trim()}\n`
  }
  const fenceRegex =
    language === 'term'
      ? /```(?:term|tree)?\s*\n([\s\S]*?)```/i
      : language === 'typescript'
        ? /```(?:ts|typescript)?\s*\n([\s\S]*?)```/i
        : /```(?:rs|rust)?\s*\n([\s\S]*?)```/i
  const match = response.match(fenceRegex)
  if (match && match[1].trim().length > 0) {
    return `${match[1].trimEnd()}\n`
  }
  return `${response.trim()}\n`
}

function classifyDiagnostics(
  diagnostics: DiagnosticItem[],
  stage: 'check' | 'prove' | 'run',
): FailureCategory {
  if (stage === 'run') return 'runtime-wrong-answer'
  if (stage === 'prove') return 'proof'
  const parseNames = new Set([
    'syntax-error',
    'invalid-nesting',
    'invalid-indentation',
    'unexpected-node',
    'slash-member',
  ])
  const proofNames = new Set([
    'unproven',
    'invalid-proof',
    'unchecked-hold',
    'non-terminating',
    'open-claim',
    'unverified-proof',
    'looping-proof',
    'impure-proof',
  ])
  for (const item of diagnostics) {
    if (item.name && parseNames.has(item.name)) return 'parse'
  }
  for (const item of diagnostics) {
    if (item.name && proofNames.has(item.name)) return 'proof'
  }
  return 'type-or-effect'
}

function parseJsonDiagnostics(raw: string): DiagnosticItem[] {
  const start = raw.indexOf('{')
  if (start < 0) return []
  try {
    const parsed = JSON.parse(raw.slice(start)) as { diagnostics?: DiagnosticItem[] }
    return parsed.diagnostics ?? []
  } catch {
    return []
  }
}

async function fetchWithTransientRetry(
  url: string,
  init: RequestInit,
  maxAttempts = 5,
): Promise<Response> {
  const retryStatuses = new Set([429, 502, 503, 504, 529])
  let lastError: unknown
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(120_000),
      })
      if (!retryStatuses.has(response.status) || attempt === maxAttempts) {
        return response
      }
      await response.text().catch(() => '')
      const waitMs = Math.min(2000 * 2 ** (attempt - 1), 30_000)
      await new Promise((resolve) => setTimeout(resolve, waitMs))
    } catch (error) {
      lastError = error
      if (attempt === maxAttempts) throw error
      const waitMs = Math.min(2000 * 2 ** (attempt - 1), 30_000)
      await new Promise((resolve) => setTimeout(resolve, waitMs))
    }
  }
  throw lastError
}

async function callModel(options: {
  provider: ProviderName
  model: string
  systemPrompt: string
  messages: Array<{ role: 'user' | 'assistant'; content: string }>
  temperature: number
  maxTokens: number
  gbnfGrammar?: string
}): Promise<{ text: string; usage: ProviderTokenUsage; gbnfTransmitted: boolean }> {
  const { provider, model, systemPrompt, messages, temperature, maxTokens, gbnfGrammar } = options

  if (provider === 'anthropic') {
    const apiKey = process.env.ANTHROPIC_API_KEY
    if (!apiKey) throw new Error('ANTHROPIC_API_KEY is required for --provider anthropic')
    const response = await fetchWithTransientRetry('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        temperature,
        system: systemPrompt,
        messages,
      }),
    })
    if (!response.ok) {
      throw new Error(`Anthropic API error ${response.status}: ${await response.text()}`)
    }
    const payload = (await response.json()) as {
      content: Array<{ type: string; text?: string }>
      usage?: { input_tokens?: number; output_tokens?: number }
    }
    const text = payload.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text ?? '')
      .join('\n')
    return {
      text,
      usage: {
        inputTokens: payload.usage?.input_tokens ?? null,
        outputTokens: payload.usage?.output_tokens ?? null,
      },
      gbnfTransmitted: false,
    }
  }

  if (provider === 'openai' || provider === 'openrouter') {
    const isOpenRouter = provider === 'openrouter'
    const apiKey = isOpenRouter ? process.env.OPENROUTER_API_KEY : process.env.OPENAI_API_KEY
    if (!apiKey) {
      throw new Error(
        `${isOpenRouter ? 'OPENROUTER_API_KEY' : 'OPENAI_API_KEY'} is required for --provider ${provider}`,
      )
    }
    const endpoint = isOpenRouter
      ? 'https://openrouter.ai/api/v1/chat/completions'
      : process.env.OPENAI_BASE_URL
        ? `${process.env.OPENAI_BASE_URL.replace(/\/$/, '')}/chat/completions`
        : 'https://api.openai.com/v1/chat/completions'
    const response = await fetchWithTransientRetry(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature,
        max_tokens: maxTokens,
        messages: [{ role: 'system', content: systemPrompt }, ...messages],
      }),
    })
    if (!response.ok) {
      throw new Error(`${provider} API error ${response.status}: ${await response.text()}`)
    }
    const payload = (await response.json()) as {
      choices: Array<{ message?: { content?: string } }>
      usage?: { prompt_tokens?: number; completion_tokens?: number }
    }
    return {
      text: payload.choices[0]?.message?.content ?? '',
      usage: {
        inputTokens: payload.usage?.prompt_tokens ?? null,
        outputTokens: payload.usage?.completion_tokens ?? null,
      },
      gbnfTransmitted: false,
    }
  }

  if (provider === 'ollama') {
    const baseUrl = (process.env.OLLAMA_HOST ?? 'http://127.0.0.1:11434').replace(/\/$/, '')
    const response = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: false,
        options: { temperature, num_predict: maxTokens },
        messages: [{ role: 'system', content: systemPrompt }, ...messages],
      }),
    })
    if (!response.ok) {
      throw new Error(`Ollama API error ${response.status}: ${await response.text()}`)
    }
    const payload = (await response.json()) as {
      message?: { content?: string }
      prompt_eval_count?: number
      eval_count?: number
    }
    return {
      text: payload.message?.content ?? '',
      usage: {
        inputTokens: payload.prompt_eval_count ?? null,
        outputTokens: payload.eval_count ?? null,
      },
      gbnfTransmitted: false,
    }
  }

  // llama.cpp server (OpenAI-compatible /v1/chat/completions with optional GBNF grammar)
  const llamaUrl = (process.env.LLAMACPP_URL ?? 'http://127.0.0.1:8080').replace(/\/$/, '')
  const body: Record<string, unknown> = {
    model,
    temperature,
    max_tokens: maxTokens,
    messages: [{ role: 'system', content: systemPrompt }, ...messages],
  }
  const gbnfTransmitted = Boolean(gbnfGrammar)
  if (gbnfGrammar) {
    body.grammar = gbnfGrammar
  }
  const response = await fetch(`${llamaUrl}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!response.ok) {
    throw new Error(`llama.cpp API error ${response.status}: ${await response.text()}`)
  }
  const payload = (await response.json()) as {
    choices: Array<{ message?: { content?: string } }>
    usage?: { prompt_tokens?: number; completion_tokens?: number }
  }
  return {
    text: payload.choices[0]?.message?.content ?? '',
    usage: {
      inputTokens: payload.usage?.prompt_tokens ?? null,
      outputTokens: payload.usage?.completion_tokens ?? null,
    },
    gbnfTransmitted,
  }
}

function buildUserPrompt(options: {
  task: BenchTask
  taskDir: string
  language: LanguageName
  cli: CliSpec
  rawSourceMode: boolean
}): string {
  const { task, taskDir, language, cli, rawSourceMode } = options
  const termOutputRule = rawSourceMode
    ? 'Return ONLY bare `.term` source code with NO Markdown fences and NO prose.'
    : 'Return ONLY the complete `.term` file inside one fenced ```term block.'

  if (language === 'typescript') {
    const promptBody = task.files.prompt
      ? readFileSync(path.join(taskDir, task.files.prompt), 'utf8')
      : `Task ${task.id}: ${task.title}`
    return `${promptBody}\n\nReturn ONLY a single fenced TypeScript code block exporting the required symbols. Do not include test harness code.`
  }

  if (language === 'rust') {
    const promptBody = task.files.prompt
      ? readFileSync(path.join(taskDir, task.files.prompt), 'utf8')
      : `Task ${task.id}: ${task.title}`
    return `${promptBody}\n\nReturn ONLY a single fenced Rust code block defining the required public items. Do not include fn main().`
  }

  if (task.category === 'spec-given' && task.files.stub) {
    const stub = readFileSync(path.join(taskDir, task.files.stub), 'utf8')
    return [
      `Implement every \`hole\` in the following Term module (${task.id}: ${task.title}).`,
      'Preserve all declared forms, task names, parameters, return types, and contracts (`have`, `must`, `down`).',
      termOutputRule,
      '',
      '```term',
      stub.trimEnd(),
      '```',
    ].join('\n')
  }

  if (task.category === 'spec-from-nl' && task.files.prompt) {
    const promptBody = readFileSync(path.join(taskDir, task.files.prompt), 'utf8')
    return [
      promptBody.trimEnd(),
      '',
      'Write the complete solution in concise Term 3.5.0+ syntax.',
      termOutputRule,
    ].join('\n')
  }

  if (task.category === 'iterative-repair' && task.files.brokenTerm) {
    const brokenPath = path.join(taskDir, task.files.brokenTerm)
    const broken = readFileSync(brokenPath, 'utf8')
    const gate = task.checks.brokenGate ?? 'check'
    const diagArgs =
      gate === 'prove'
        ? ['prove', brokenPath, '--force']
        : [
            'check',
            brokenPath,
            '--format',
            'json',
            ...(gate === 'check-strict' ? ['--strict'] : []),
            ...(task.checks.sandbox ? ['--sandbox', task.checks.sandbox] : []),
          ]
    const initialDiag = runTerm(cli, diagArgs)
    const diagText = `${initialDiag.stdout ?? ''}${initialDiag.stderr ?? ''}`.trim()
    const brokenDiags = gate === 'prove' ? [] : parseJsonDiagnostics(diagText)
    const failedAsExpected =
      initialDiag.status !== 0 || (gate === 'check-strict' && brokenDiags.length > 0)
    if (!failedAsExpected) {
      throw new Error(
        `Category C fixture ${task.id} (${brokenPath}) unexpectedly passed gate '${gate}' before prompting.`,
      )
    }
    return [
      `Repair the following broken Term file (${task.id}: ${task.title}) so it passes compiler checking, verification, and behavior tests.`,
      termOutputRule,
      '',
      'Broken file:',
      '```term',
      broken.trimEnd(),
      '```',
      '',
      'Compiler diagnostics:',
      '```',
      diagText,
      '```',
    ].join('\n')
  }

  // Category D: verified-systems with locked spec.term and hidden oracle (API stub only, never oracle.term)
  const specSource = task.files.specTerm
    ? readFileSync(path.join(taskDir, task.files.specTerm), 'utf8')
    : ''
  const referenceSource = readFileSync(path.join(taskDir, task.files.referenceTerm), 'utf8')
  const oracleSource = readFileSync(path.join(taskDir, task.files.oracleTerm), 'utf8')
  const apiStub = buildCategoryDApiStub(referenceSource, oracleSource)

  return [
    `Implement the verified Term module for ${task.id}: ${task.title}.`,
    'The file `./spec` is human-owned and immutable (`--lock-specs`). Import needed items with `load ./spec, find ...` and satisfy all required `have`/`must`/`down`/`rule` obligations and sandbox constraints.',
    'Runtime grading uses a hidden test oracle against the exported interface below.',
    termOutputRule,
    '',
    'Immutable `spec.term`:',
    '```term',
    specSource.trimEnd(),
    '```',
    '',
    'Required module interface and proof obligations (fill in every `hole` and rule proof):',
    '```term',
    apiStub.trimEnd(),
    '```',
  ].join('\n')
}

function evaluateSingleTermSource(options: {
  task: BenchTask
  taskDir: string
  code: string
  cli: CliSpec
  workDir: string
  ownerLock?: OwnerSpecLock
  requiredRules?: string[]
}): {
  passed: boolean
  failureCategory: FailureCategory
  diagnostics: string
} {
  const { task, taskDir, code, cli, workDir, ownerLock, requiredRules } = options
  mkdirSync(workDir, { recursive: true })

  // Category A contract preservation gate (fail closed if candidate removed or weakened stub declarations/contracts)
  if (task.category === 'spec-given' && task.files.stub) {
    const stubSource = readFileSync(path.join(taskDir, task.files.stub), 'utf8')
    const contractVerdict = verifyCategoryAContracts(stubSource, code)
    if (!contractVerdict.ok) {
      return {
        passed: false,
        failureCategory: contractVerdict.failureCategory,
        diagnostics: contractVerdict.diagnostics,
      }
    }
  }

  writeFileSync(
    path.join(workDir, 'deck.term'),
    "deck agent-bench-eval\n  mark '0.0.1'\n  link @term/code, mark '3.8.x'\n",
  )

  if (ownerLock && task.files.specTerm) {
    const specSrc = readFileSync(path.join(taskDir, task.files.specTerm), 'utf8')
    const specTarget = path.join(workDir, 'spec.term')
    writeFileSync(specTarget, specSrc)
    try {
      chmodSync(specTarget, 0o444)
    } catch {
      // Ignore on filesystems without POSIX chmod
    }
  }

  const candidatePath = path.join(workDir, 'reference.term')
  const oraclePath = path.join(workDir, 'oracle.term')
  writeFileSync(candidatePath, code)
  copyFileSync(path.join(taskDir, task.files.oracleTerm), oraclePath)
  try {
    chmodSync(oraclePath, 0o444)
  } catch {
    // Ignore on filesystems without POSIX chmod
  }
  const oracleDigestBefore = sha256File(oraclePath)

  const checkArgs = ['check', candidatePath, '--format', 'json']
  if (task.checks.brokenGate === 'check-strict') {
    checkArgs.push('--strict')
  }
  if (task.checks.sandbox) {
    checkArgs.push('--sandbox', task.checks.sandbox)
  }
  if (task.checks.allow) {
    for (const capability of task.checks.allow) {
      checkArgs.push('--allow', capability)
    }
  }

  const checkRun = runTerm(cli, checkArgs, { cwd: workDir, scrubEnv: true, workDir })
  const checkRaw = `${checkRun.stdout ?? ''}${checkRun.stderr ?? ''}`.trim()
  const checkDiags = parseJsonDiagnostics(checkRaw)
  if (
    checkRun.status !== 0 ||
    (task.checks.brokenGate === 'check-strict' && checkDiags.length > 0)
  ) {
    return {
      passed: false,
      failureCategory: classifyDiagnostics(checkDiags, 'check'),
      diagnostics: checkRaw,
    }
  }

  if (ownerLock) {
    const lockVerdict = verifyOwnerSpecLock({
      cli,
      workDir,
      ownerLock,
      proveReference: Boolean(task.checks.prove),
      requiredRules,
      candidateSource: code,
    })
    if (!lockVerdict.ok) {
      return {
        passed: false,
        failureCategory: 'proof',
        diagnostics: lockVerdict.diagnostics,
      }
    }
  } else if (task.checks.prove) {
    const proveRun = runTerm(cli, ['prove', candidatePath, '--force'], {
      cwd: workDir,
      scrubEnv: true,
      workDir,
    })
    const proveOut = `${proveRun.stdout ?? ''}${proveRun.stderr ?? ''}`.trim()
    if (proveRun.status !== 0 || /\b[1-9]\d*\s+in the baseline\b/i.test(proveOut)) {
      return {
        passed: false,
        failureCategory: 'proof',
        diagnostics: proveOut,
      }
    }
  }

  const emitDir = path.join(workDir, 'emitted')
  mkdirSync(emitDir, { recursive: true })
  const emittedOracle = path.join(emitDir, 'oracle.ts')
  const buildRun = runTerm(
    cli,
    ['build', oraclePath, '--emit', 'node', '--output', emittedOracle],
    { cwd: workDir, scrubEnv: true, workDir },
  )
  if (buildRun.status !== 0) {
    const buildOut = `${buildRun.stdout ?? ''}\n${buildRun.stderr ?? ''}`.trim()
    const failureCategory: FailureCategory =
      /\bx prove\b|\bunproven\b|\bunchecked-hold\b/i.test(buildOut)
        ? 'proof'
        : /\bparse\b|\bunexpected\b/i.test(buildOut)
          ? 'parse'
          : /\btype\b|\bunknown-name\b/i.test(buildOut)
            ? 'type-or-effect'
            : 'runtime-wrong-answer'
    return {
      passed: false,
      failureCategory,
      diagnostics: buildOut,
    }
  }

  // Locate emitted entry JS/TS and invoke its exported `run()` inside isolated candidate sandbox (scrubbed env, no network)
  const emittedEntry = existsSync(emittedOracle)
    ? emittedOracle
    : existsSync(path.join(emitDir, 'oracle.mjs'))
      ? path.join(emitDir, 'oracle.mjs')
      : existsSync(path.join(emitDir, 'oracle.js'))
        ? path.join(emitDir, 'oracle.js')
        : null

  if (emittedEntry) {
    writeFileSync(path.join(emitDir, 'package.json'), '{"type":"module"}\n')
    const runnerScript = path.join(emitDir, 'run-oracle.mjs')
    const entryBase = path.basename(emittedEntry)
    writeFileSync(
      runnerScript,
      `import * as mod from './${entryBase}'\nconst out = typeof mod.run === 'function' ? await mod.run() : undefined\nif (out !== undefined) console.log(String(out))\n`,
    )
    const runner = runIsolatedCandidate({
      command: process.execPath,
      args: ['--experimental-strip-types', '--disable-warning=ExperimentalWarning', runnerScript],
      workDir,
    })
    if (sha256File(oraclePath) !== oracleDigestBefore) {
      return {
        passed: false,
        failureCategory: 'runtime-wrong-answer',
        diagnostics: 'Trusted oracle.term was modified during candidate execution.',
      }
    }
    if (runner.status === 0 && runner.stdout.trim().split('\n').includes('PASS')) {
      return { passed: true, failureCategory: 'none', diagnostics: '' }
    }
    return {
      passed: false,
      failureCategory: 'runtime-wrong-answer',
      diagnostics: `${runner.stdout}\n${runner.stderr}`.trim(),
    }
  }

  // Fallback: run `term build ... --run` inside isolated candidate runner
  const isolatedBuildRun = runIsolatedCandidate({
    command: cli.command,
    args: [...cli.prefixArgs, 'build', oraclePath, '--emit', 'node', '--output', emitDir, '--run'],
    workDir,
  })
  if (isolatedBuildRun.status === 0 && isolatedBuildRun.stdout.trim().split('\n').includes('PASS')) {
    return { passed: true, failureCategory: 'none', diagnostics: '' }
  }
  return {
    passed: false,
    failureCategory: 'runtime-wrong-answer',
    diagnostics: `${isolatedBuildRun.stdout}\n${isolatedBuildRun.stderr}`.trim(),
  }
}

function evaluateCandidate(options: {
  task: BenchTask
  taskDir: string
  language: LanguageName
  code: string
  withFix: boolean
  cli: CliSpec
  workDir: string
  ownerLock?: OwnerSpecLock
  requiredRules?: string[]
}): {
  rawPassed: boolean
  rawFailureCategory: FailureCategory
  compilerOnlyPassed: boolean
  passed: boolean
  failureCategory: FailureCategory
  typecheckPassed: boolean | null
  runtimePassed: boolean | null
  autoFixApplied: boolean
  patchedCode: string
  appliedDiff: string
  diagnostics: string
} {
  const { task, taskDir, language, code, withFix, cli, workDir, ownerLock, requiredRules } = options
  mkdirSync(workDir, { recursive: true })

  if (language === 'typescript') {
    if (!task.files.oracleTs) {
      throw new Error(`Missing required TypeScript oracle (oracleTs) for ${task.id}`)
    }
    const candidatePath = path.join(workDir, 'reference.ts')
    const oraclePath = path.join(workDir, 'oracle.ts')
    writeFileSync(candidatePath, code)
    copyFileSync(path.join(taskDir, task.files.oracleTs), oraclePath)
    try {
      chmodSync(oraclePath, 0o444)
    } catch {
      // Ignore
    }

    const tscResult = runStrictTypeScriptCheck({
      workDir,
      files: ['reference.ts', 'oracle.ts'],
    })
    const run = runIsolatedCandidate({
      command: process.execPath,
      args: ['--experimental-strip-types', '--disable-warning=ExperimentalWarning', oraclePath],
      workDir,
    })
    const runtimePassed = run.status === 0 && run.stdout.trim().split('\n').includes('PASS')

    if (!tscResult.ok) {
      const isSyntax = /TS1\d{3}:/.test(tscResult.output)
      const category: FailureCategory = isSyntax ? 'parse' : 'type-or-effect'
      return {
        rawPassed: false,
        rawFailureCategory: category,
        compilerOnlyPassed: false,
        passed: false,
        failureCategory: category,
        typecheckPassed: false,
        runtimePassed,
        autoFixApplied: false,
        patchedCode: code,
        appliedDiff: '',
        diagnostics: `tsc --noEmit --strict failed:\n${tscResult.output}`,
      }
    }
    if (runtimePassed) {
      return {
        rawPassed: true,
        rawFailureCategory: 'none',
        compilerOnlyPassed: false,
        passed: true,
        failureCategory: 'none',
        typecheckPassed: true,
        runtimePassed: true,
        autoFixApplied: false,
        patchedCode: code,
        appliedDiff: '',
        diagnostics: '',
      }
    }
    const out = `${run.stdout}\n${run.stderr}`.trim()
    const isSyntax = /SyntaxError/.test(out)
    const category: FailureCategory = isSyntax ? 'parse' : 'runtime-wrong-answer'
    return {
      rawPassed: false,
      rawFailureCategory: category,
      compilerOnlyPassed: false,
      passed: false,
      failureCategory: category,
      typecheckPassed: true,
      runtimePassed: false,
      autoFixApplied: false,
      patchedCode: code,
      appliedDiff: '',
      diagnostics: out,
    }
  }

  if (language === 'rust') {
    if (!task.files.oracleRs) {
      throw new Error(`Missing required Rust oracle (oracleRs) for ${task.id}`)
    }
    const candidatePath = path.join(workDir, 'reference.rs')
    const oraclePath = path.join(workDir, 'oracle.rs')
    writeFileSync(candidatePath, code)
    copyFileSync(path.join(taskDir, task.files.oracleRs), oraclePath)
    try {
      chmodSync(oraclePath, 0o444)
    } catch {
      // Ignore
    }
    const binPath = path.join(workDir, 'oracle-bin')
    const compile = runSubprocess('rustc', ['--edition=2021', oraclePath, '-o', binPath], {
      cwd: workDir,
      label: `rustc ${task.id}`,
    })
    if (compile.status !== 0) {
      const err = `${compile.stderr ?? ''}`.trim()
      const category: FailureCategory = /expected|unexpected token/i.test(err)
        ? 'parse'
        : 'type-or-effect'
      return {
        rawPassed: false,
        rawFailureCategory: category,
        compilerOnlyPassed: false,
        passed: false,
        failureCategory: category,
        typecheckPassed: false,
        runtimePassed: false,
        autoFixApplied: false,
        patchedCode: code,
        appliedDiff: '',
        diagnostics: err,
      }
    }
    const run = runIsolatedCandidate({
      command: binPath,
      args: [],
      workDir,
    })
    const runtimePassed = run.status === 0 && run.stdout.trim().split('\n').includes('PASS')
    if (runtimePassed) {
      return {
        rawPassed: true,
        rawFailureCategory: 'none',
        compilerOnlyPassed: false,
        passed: true,
        failureCategory: 'none',
        typecheckPassed: true,
        runtimePassed: true,
        autoFixApplied: false,
        patchedCode: code,
        appliedDiff: '',
        diagnostics: '',
      }
    }
    return {
      rawPassed: false,
      rawFailureCategory: 'runtime-wrong-answer',
      compilerOnlyPassed: false,
      passed: false,
      failureCategory: 'runtime-wrong-answer',
      typecheckPassed: true,
      runtimePassed: false,
      autoFixApplied: false,
      patchedCode: code,
      appliedDiff: '',
      diagnostics: `${run.stdout}\n${run.stderr}`.trim(),
    }
  }

  // Term evaluation: ALWAYS evaluate raw candidate first before any `--fix` pass
  const rawEval = evaluateSingleTermSource({
    task,
    taskDir,
    code,
    cli,
    workDir: path.join(workDir, 'raw'),
    ownerLock,
    requiredRules,
  })

  if (rawEval.passed || !withFix) {
    return {
      rawPassed: rawEval.passed,
      rawFailureCategory: rawEval.failureCategory,
      compilerOnlyPassed: false,
      passed: rawEval.passed,
      failureCategory: rawEval.failureCategory,
      typecheckPassed: rawEval.failureCategory !== 'parse' && rawEval.failureCategory !== 'type-or-effect',
      runtimePassed: rawEval.passed,
      autoFixApplied: false,
      patchedCode: code,
      appliedDiff: '',
      diagnostics: rawEval.diagnostics,
    }
  }

  // Run compiler `--fix` in isolated directory and re-evaluate patched source independently
  const fixDir = path.join(workDir, 'fixed')
  mkdirSync(fixDir, { recursive: true })
  const fixTarget = path.join(fixDir, 'reference.term')
  writeFileSync(fixTarget, code)
  if (ownerLock && task.files.specTerm) {
    const specCopy = path.join(fixDir, 'spec.term')
    writeFileSync(specCopy, readFileSync(path.join(taskDir, task.files.specTerm), 'utf8'))
    try {
      chmodSync(specCopy, 0o444)
    } catch {
      // Ignore
    }
  }

  const fixArgs = ['check', fixTarget, '--format', 'json', '--fix']
  if (task.checks.brokenGate === 'check-strict') {
    fixArgs.push('--strict')
  }
  if (task.checks.sandbox) {
    fixArgs.push('--sandbox', task.checks.sandbox)
  }
  if (task.checks.allow) {
    for (const capability of task.checks.allow) {
      fixArgs.push('--allow', capability)
    }
  }
  runTerm(cli, fixArgs, { cwd: fixDir, scrubEnv: true, workDir: fixDir })

  const patchedCode = readFileSync(fixTarget, 'utf8')
  const autoFixApplied = patchedCode !== code
  const appliedDiff = autoFixApplied ? buildCompactDiff(code, patchedCode) : ''

  if (!autoFixApplied) {
    return {
      rawPassed: false,
      rawFailureCategory: rawEval.failureCategory,
      compilerOnlyPassed: false,
      passed: false,
      failureCategory: rawEval.failureCategory,
      typecheckPassed: false,
      runtimePassed: false,
      autoFixApplied: false,
      patchedCode: code,
      appliedDiff: '',
      diagnostics: rawEval.diagnostics,
    }
  }

  const fixedEval = evaluateSingleTermSource({
    task,
    taskDir,
    code: patchedCode,
    cli,
    workDir: path.join(workDir, 'post-fix'),
    ownerLock,
    requiredRules,
  })

  return {
    rawPassed: false,
    rawFailureCategory: rawEval.failureCategory,
    compilerOnlyPassed: fixedEval.passed,
    passed: fixedEval.passed,
    failureCategory: fixedEval.failureCategory,
    typecheckPassed: fixedEval.failureCategory !== 'parse' && fixedEval.failureCategory !== 'type-or-effect',
    runtimePassed: fixedEval.passed,
    autoFixApplied: true,
    patchedCode,
    appliedDiff,
    diagnostics: fixedEval.diagnostics,
  }
}

function serializeRequestForTokens(
  systemPrompt: string,
  messages: Array<{ role: 'user' | 'assistant'; content: string }>,
): string {
  const parts = [`[system]\n${systemPrompt}`]
  for (const msg of messages) {
    parts.push(`[${msg.role}]\n${msg.content}`)
  }
  return parts.join('\n\n')
}

async function main() {
  const provider = (getFlagValue('--provider') ?? 'anthropic') as ProviderName
  const model = getFlagValue('--model') ?? 'claude-sonnet-4-5'
  const language = (getFlagValue('--language') ?? 'term') as LanguageName
  const category = getFlagValue('--category') ?? 'all'
  const taskIdFilter = getFlagValue('--task')
  const limit = Number(getFlagValue('--limit') ?? '0')
  const maxRounds = Math.max(1, Math.min(3, Number(getFlagValue('--rounds') ?? '3')))
  const samples = Math.max(1, Number(getFlagValue('--samples') ?? '1'))
  const temperature = Number(getFlagValue('--temperature') ?? (samples > 1 ? '0.6' : '0'))
  const maxTokens = Number(getFlagValue('--max-tokens') ?? '2048')
  const withFix = process.argv.includes('--with-fix')
  const useGbnf = process.argv.includes('--gbnf')
  const dryRun = process.argv.includes('--dry-run')
  const outDir = getFlagValue('--out') ?? path.join(BENCH_DIR, 'results')

  if (useGbnf && (provider !== 'llamacpp' || language !== 'term')) {
    throw new Error('--gbnf requires --provider llamacpp --language term')
  }

  const cli = resolveLineJs()
  const o200k = (await loadTokenizer('o200k_base', { required: true }))!
  const cl100k = (await loadTokenizer('cl100k_base', { required: true }))!
  const isolationProvider: IsolationProvider = detectIsolationProvider()

  const manifest = JSON.parse(
    readFileSync(path.join(BENCH_DIR, 'tasks.json'), 'utf8'),
  ) as BenchManifest

  let tasks = manifest.tasks.filter((task) => {
    if (category !== 'all' && task.category !== category) return false
    if (taskIdFilter && task.id !== taskIdFilter) return false
    if (language !== 'term' && task.category !== 'spec-from-nl') return false
    return true
  })
  if (limit > 0) {
    tasks = tasks.slice(0, limit)
  }

  if (tasks.length === 0) {
    throw new Error(
      `No eligible tasks for requested filters (language=${language}, category=${category}, task=${taskIdFilter ?? 'none'})`,
    )
  }

  // Pre-verify every non-Term task has its required executable oracle before spending any API tokens
  if (language === 'typescript') {
    for (const task of tasks) {
      if (!task.files.oracleTs || !existsSync(path.join(BENCH_DIR, task.dir, task.files.oracleTs))) {
        throw new Error(`Missing required TypeScript oracle (oracleTs) for ${task.id}`)
      }
    }
  } else if (language === 'rust') {
    for (const task of tasks) {
      if (!task.files.oracleRs || !existsSync(path.join(BENCH_DIR, task.dir, task.files.oracleRs))) {
        throw new Error(`Missing required Rust oracle (oracleRs) for ${task.id}`)
      }
    }
  }

  let systemPrompt = ''
  if (language === 'term') {
    const teachRun = runTerm(cli, ['teach', '--print'])
    if (teachRun.status !== 0 || teachRun.stdout.trim().length === 0) {
      throw new Error(`Failed to load cold prompt via term teach --print: ${teachRun.stderr}`)
    }
    systemPrompt = teachRun.stdout.trim()
  } else if (language === 'typescript') {
    systemPrompt =
      'You are an expert TypeScript engineer. Write clean, strictly typed TypeScript with zero external dependencies.'
  } else {
    systemPrompt =
      'You are an expert Rust engineer. Write clean, safe Rust 2021 edition code using only the standard library.'
  }

  const systemO200k = o200k.encode(systemPrompt).length
  const systemCl100k = cl100k.encode(systemPrompt).length

  let gbnfGrammar: string | undefined
  if (useGbnf) {
    const gbnfRun = runTerm(cli, ['show', 'grammar', '--format', 'gbnf'])
    if (gbnfRun.status === 0 && gbnfRun.stdout.trim().length > 0) {
      gbnfGrammar = gbnfRun.stdout.trim()
    } else {
      throw new Error(
        'Requested GBNF grammar is unavailable from `term show grammar --format gbnf`. Refusing to label an unconstrained run as constrained.',
      )
    }
  }

  const rawSourceMode = Boolean(gbnfGrammar)

  if (dryRun) {
    const promptDiskPath = path.join(REPO_ROOT, 'note/authoring-prompt.md')
    const diskPromptO200k = existsSync(promptDiskPath)
      ? o200k.encode(readFileSync(promptDiskPath, 'utf8')).length
      : systemO200k
    console.log('--- Term Agent Benchmark Dry Run ---')
    console.log(`Provider:      ${provider}`)
    console.log(`Model:         ${model}`)
    console.log(`Language:      ${language}`)
    console.log(`Category:      ${category}`)
    console.log(`Tasks:         ${tasks.length}`)
    console.log(`Rounds:        ${maxRounds} (withFix=${withFix}, gbnfRequested=${useGbnf}, gbnfReady=${Boolean(gbnfGrammar)})`)
    console.log(`Samples:       ${samples} (temperature=${temperature})`)
    console.log(`Isolation:     ${isolationProvider}`)
    console.log(`System prompt: ${systemO200k} o200k / ${systemCl100k} cl100k tokens (disk authoring-prompt.md=${diskPromptO200k} o200k)`)
    if (language === 'term' && diskPromptO200k > 2500) {
      console.error(`ERROR: note/authoring-prompt.md exceeds 2,500 o200k tokens (${diskPromptO200k})`)
      process.exit(1)
    }
    if (language === 'term' && systemO200k > 3500) {
      console.error(`ERROR: cold prompt exceeds hard cap of 3,500 o200k tokens (${systemO200k})`)
      process.exit(1)
    }
    const samplePrompt = buildUserPrompt({
      task: tasks[0],
      taskDir: path.join(BENCH_DIR, tasks[0].dir),
      language,
      cli,
      rawSourceMode,
    })
    console.log(`Sample prompt (${tasks[0].id}): ${o200k.encode(samplePrompt).length} o200k tokens`)
    console.log('Dry run complete (zero API calls made).')
    return
  }

  mkdirSync(outDir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const safeModel = model.replace(/[^a-zA-Z0-9._-]+/g, '_')
  const runSlug = `${stamp}-${provider}-${safeModel}-${language}${withFix ? '-fix' : ''}${useGbnf ? '-gbnf' : ''}`
  const jsonlPath = path.join(outDir, `${runSlug}.jsonl`)
  const summaryPath = path.join(outDir, `${runSlug}.md`)
  const scratchRoot = makeScratchRoot('term-agent-bench-run-')

  // Pre-build owner-controlled spec locks for Category D outside candidate writable roots
  const ownerLocks = new Map<string, OwnerSpecLock>()
  const requiredRulesByTask = new Map<string, string[]>()
  if (language === 'term') {
    for (const task of tasks) {
      if (task.checks.lockSpecs && task.files.specTerm) {
        const taskDir = path.join(BENCH_DIR, task.dir)
        const specSource = readFileSync(path.join(taskDir, task.files.specTerm), 'utf8')
        const refSource = readFileSync(path.join(taskDir, task.files.referenceTerm), 'utf8')
        ownerLocks.set(
          task.id,
          createOwnerSpecLock({
            cli,
            specSource,
            ownerDir: path.join(scratchRoot, 'owner-locks', task.id),
          }),
        )
        requiredRulesByTask.set(task.id, extractDeclarations(refSource).rules)
      }
    }
  }

  const transcripts: TaskTranscript[] = []
  let anyGbnfTransmitted = false

  for (const task of tasks) {
    const taskDir = path.join(BENCH_DIR, task.dir)
    const initialUserPrompt = buildUserPrompt({
      task,
      taskDir,
      language,
      cli,
      rawSourceMode,
    })
    const ownerLock = ownerLocks.get(task.id)
    const requiredRules = requiredRulesByTask.get(task.id)

    for (let sampleIndex = 0; sampleIndex < samples; sampleIndex += 1) {
      const messages: Array<{ role: 'user' | 'assistant'; content: string }> = [
        { role: 'user', content: initialUserPrompt },
      ]
      const rounds: RoundRecord[] = []
      let rawRound1Passed = false
      let compilerOnlyRound1Passed = false
      let passed = false
      let passedAtRound: number | null = null
      let finalFailure: FailureCategory = 'none'
      let firstDraftSourceO200k = 0
      let firstDraftSourceCl100k = 0
      let totalRequestO200k = 0
      let totalRequestCl100k = 0
      let totalCompletionO200k = 0
      let totalCompletionCl100k = 0
      let totalProviderInputTokens = 0
      let totalProviderOutputTokens = 0

      for (let round = 1; round <= maxRounds; round += 1) {
        const serializedRequest = serializeRequestForTokens(systemPrompt, messages)
        const requestTokensO200k = o200k.encode(serializedRequest).length
        const requestTokensCl100k = cl100k.encode(serializedRequest).length
        totalRequestO200k += requestTokensO200k
        totalRequestCl100k += requestTokensCl100k

        const started = Date.now()
        const response = await callModel({
          provider,
          model,
          systemPrompt,
          messages,
          temperature,
          maxTokens,
          gbnfGrammar,
        })
        const elapsedMs = Date.now() - started
        if (response.gbnfTransmitted) anyGbnfTransmitted = true

        const rawCompletionO200k = o200k.encode(response.text).length
        const rawCompletionCl100k = cl100k.encode(response.text).length
        totalCompletionO200k += rawCompletionO200k
        totalCompletionCl100k += rawCompletionCl100k
        totalProviderInputTokens += response.usage.inputTokens ?? 0
        totalProviderOutputTokens += response.usage.outputTokens ?? 0

        const code = extractCodeBlock(response.text, language, rawSourceMode)
        const sourceTokensO200k = o200k.encode(code).length
        const sourceTokensCl100k = cl100k.encode(code).length
        if (round === 1) {
          firstDraftSourceO200k = sourceTokensO200k
          firstDraftSourceCl100k = sourceTokensCl100k
        }

        const evaluation = evaluateCandidate({
          task,
          taskDir,
          language,
          code,
          withFix,
          cli,
          workDir: path.join(scratchRoot, `${task.id}-s${sampleIndex}-r${round}`),
          ownerLock,
          requiredRules,
        })

        if (round === 1) {
          rawRound1Passed = evaluation.rawPassed
          compilerOnlyRound1Passed = evaluation.compilerOnlyPassed
        }

        rounds.push({
          round,
          rawPassed: evaluation.rawPassed,
          rawFailureCategory: evaluation.rawFailureCategory,
          compilerOnlyPassed: evaluation.compilerOnlyPassed,
          passed: evaluation.passed,
          failureCategory: evaluation.failureCategory,
          typecheckPassed: evaluation.typecheckPassed,
          runtimePassed: evaluation.runtimePassed,
          autoFixApplied: evaluation.autoFixApplied,
          diagnostics: evaluation.diagnostics,
          requestTokensO200k,
          requestTokensCl100k,
          rawCompletionO200k,
          rawCompletionCl100k,
          sourceTokensO200k,
          sourceTokensCl100k,
          providerUsage: response.usage,
          elapsedMs,
        })

        if (evaluation.passed) {
          passed = true
          passedAtRound = round
          finalFailure = 'none'
          break
        }

        finalFailure = evaluation.failureCategory
        messages.push({ role: 'assistant', content: response.text })

        const repairFollowUp: string[] = [
          `Verification failed on round ${round} (${evaluation.failureCategory}).`,
        ]
        if (evaluation.autoFixApplied) {
          repairFollowUp.push(
            'The compiler applied deterministic `--fix` edits before re-checking. The current patched source and diff are shown below; fix the remaining diagnostics on top of this patched file.',
            '',
            'Applied `--fix` diff:',
            '```diff',
            evaluation.appliedDiff.slice(0, 2000),
            '```',
            '',
            'Current patched file:',
            '```term',
            evaluation.patchedCode.trimEnd().slice(0, 6000),
            '```',
          )
        }
        repairFollowUp.push(
          rawSourceMode
            ? 'Fix the errors below and return ONLY bare `.term` source code with no Markdown fences.'
            : 'Fix the errors below and return ONLY the complete updated file inside one fenced code block.',
          '',
          'Diagnostics:',
          '```',
          evaluation.diagnostics.slice(0, 4000),
          '```',
        )
        messages.push({ role: 'user', content: repairFollowUp.join('\n') })
      }

      const transcript: TaskTranscript = {
        taskId: task.id,
        category: task.category,
        language,
        sampleIndex,
        rawRound1Passed,
        compilerOnlyRound1Passed,
        passed,
        passedAtRound,
        finalFailureCategory: finalFailure,
        firstDraftSourceO200k,
        firstDraftSourceCl100k,
        totalRequestO200k,
        totalRequestCl100k,
        totalCompletionO200k,
        totalCompletionCl100k,
        totalInteractionO200k: totalRequestO200k + totalCompletionO200k,
        totalInteractionCl100k: totalRequestCl100k + totalCompletionCl100k,
        totalProviderInputTokens,
        totalProviderOutputTokens,
        rounds,
      }
      transcripts.push(transcript)
      writeFileSync(jsonlPath, `${transcripts.map((item) => JSON.stringify(item)).join('\n')}\n`)
      console.log(
        `[${task.id}#${sampleIndex + 1}] ${passed ? `PASS@C(${passedAtRound})` : `FAIL(${finalFailure})`} | rawR1=${rawRound1Passed ? 'yes' : 'no'} | src=${firstDraftSourceO200k} tok | interaction=${transcript.totalInteractionO200k} tok`,
      )
    }
  }

  // Group transcripts by taskId for unbiased per-problem pass@k
  const byTask = new Map<string, TaskTranscript[]>()
  for (const item of transcripts) {
    const group = byTask.get(item.taskId) ?? []
    group.push(item)
    byTask.set(item.taskId, group)
  }

  const ksToReport = [1, ...(samples >= 5 ? [5] : []), ...(samples > 1 && samples !== 5 ? [samples] : [])]
  const computeMeanPassAtK = (selector: (t: TaskTranscript) => boolean, k: number): number => {
    let sum = 0
    for (const group of byTask.values()) {
      const c = group.filter(selector).length
      sum += estimatePassAtK(group.length, c, k)
    }
    return byTask.size > 0 ? sum / byTask.size : 0
  }

  const totalTrials = transcripts.length
  const pct = (count: number, denom: number) =>
    denom > 0 ? `${((count / denom) * 100).toFixed(1)}%` : '0.0%'

  const rawR1Count = transcripts.filter((item) => item.rawRound1Passed).length
  const compilerOnlyR1Count = transcripts.filter((item) => item.compilerOnlyRound1Passed).length
  const c1 = transcripts.filter((item) => item.passedAtRound === 1).length
  const c2 = transcripts.filter((item) => item.passedAtRound !== null && item.passedAtRound <= 2).length
  const c3 = transcripts.filter((item) => item.passedAtRound !== null && item.passedAtRound <= 3).length

  const taxonomy: Record<FailureCategory, number> = {
    none: 0,
    parse: 0,
    'type-or-effect': 0,
    proof: 0,
    'runtime-wrong-answer': 0,
  }
  for (const item of transcripts) {
    taxonomy[item.finalFailureCategory] += 1
  }

  const mean = (sum: number, denom: number) => (denom > 0 ? (sum / denom).toFixed(1) : 'n/a')
  const firstDraftSourceSum = transcripts.reduce((sum, item) => sum + item.firstDraftSourceO200k, 0)
  const allInteractionSum = transcripts.reduce((sum, item) => sum + item.totalInteractionO200k, 0)
  const passingTranscripts = transcripts.filter((item) => item.passed)
  const passingInteractionSum = passingTranscripts.reduce(
    (sum, item) => sum + item.totalInteractionO200k,
    0,
  )
  const allProviderInput = transcripts.reduce((sum, item) => sum + item.totalProviderInputTokens, 0)
  const allProviderOutput = transcripts.reduce((sum, item) => sum + item.totalProviderOutputTokens, 0)

  const categoryRows: string[] = []
  for (const catId of ['spec-given', 'spec-from-nl', 'iterative-repair', 'verified-systems'] as const) {
    const items = transcripts.filter((item) => item.category === catId)
    if (items.length === 0) continue
    const catRawR1 = items.filter((item) => item.rawRound1Passed).length
    const catFixOnly = items.filter((item) => item.compilerOnlyRound1Passed).length
    const catFinal = items.filter((item) => item.passed).length
    categoryRows.push(
      `| \`${catId}\` | ${items.length} | ${catRawR1} (${pct(catRawR1, items.length)}) | ${catFixOnly} (${pct(catFixOnly, items.length)}) | ${catFinal} (${pct(catFinal, items.length)}) |`,
    )
  }

  const repairRows: string[] = [
    `| Raw round 1 (before \`--fix\`) | ${rawR1Count} | ${totalTrials} | ${pct(rawR1Count, totalTrials)} |`,
  ]
  if (withFix) {
    repairRows.push(
      `| Compiler \`--fix\` alone solved round 1 | ${compilerOnlyR1Count} | ${totalTrials} | ${pct(compilerOnlyR1Count, totalTrials)} |`,
    )
  }
  repairRows.push(`| Sequential repair \`C(1)\` | ${c1} | ${totalTrials} | ${pct(c1, totalTrials)} |`)
  if (maxRounds >= 2) {
    repairRows.push(`| Sequential repair \`C(2)\` | ${c2} | ${totalTrials} | ${pct(c2, totalTrials)} |`)
  }
  if (maxRounds >= 3) {
    repairRows.push(`| Sequential repair \`C(3)\` | ${c3} | ${totalTrials} | ${pct(c3, totalTrials)} |`)
  }

  const passAtKRows = ksToReport.map((k) => {
    const rawRate = (computeMeanPassAtK((t) => t.rawRound1Passed, k) * 100).toFixed(1)
    const afterC1Rate = (computeMeanPassAtK((t) => t.passedAtRound === 1, k) * 100).toFixed(1)
    return `| \`pass@${k}\` (n=${samples}) | ${rawRate}% | ${afterC1Rate}% |`
  })

  const scopeLabel =
    language === 'term'
      ? `${byTask.size} Term tasks (compare only \`spec-from-nl\` against non-Term controls)`
      : `${byTask.size} \`spec-from-nl\` control tasks`

  const markdown = [
    '# Term Agent Benchmark Summary',
    '',
    `- Provider: \`${provider}\``,
    `- Model: \`${model}\``,
    `- Language: \`${language}\``,
    `- Scope: ${scopeLabel}`,
    `- Rounds: \`${maxRounds}\` (\`--with-fix\`: \`${withFix}\`)`,
    `- GBNF constrained decoding: requested=\`${useGbnf}\`, transmitted=\`${anyGbnfTransmitted}\`, confirmed=\`${anyGbnfTransmitted}\``,
    `- Samples per task: \`${samples}\` (temperature \`${temperature}\`)`,
    `- Candidate isolation: \`${isolationProvider}\` (scrubbed env, read-only fixtures)`,
    `- System prompt tokens: \`${systemO200k}\` (\`o200k_base\`) / \`${systemCl100k}\` (\`cl100k_base\`)`,
    `- Transcript: \`${path.basename(jsonlPath)}\``,
    '',
    '## Independent-Sample `pass@k` (Unbiased Per-Problem Estimator)',
    '',
    '| Metric | Raw Draft (Before `--fix`) | Round 1 Final |',
    '| --- | ---: | ---: |',
    ...passAtKRows,
    '',
    '## Sequential Repair Convergence (`C(k)`)',
    '',
    '| Stage | Passed | Trials | Rate |',
    '| --- | ---: | ---: | ---: |',
    ...repairRows,
    '',
    '## Per-Category Breakdown',
    '',
    'Never aggregate all 60 Term tasks against 15 non-Term controls. Compare cross-language results strictly on `spec-from-nl` (15 tasks).',
    '',
    '| Category | Trials | Raw Round 1 | Compiler `--fix` Only | Final Passed |',
    '| --- | ---: | ---: | ---: | ---: |',
    ...categoryRows,
    '',
    '## Full Interaction Token Accounting (`o200k_base`, Including Failed Trials)',
    '',
    `- Mean extracted first-draft source tokens: \`${mean(firstDraftSourceSum, totalTrials)}\``,
    `- Mean total interaction tokens per attempted trial (all requests + raw completions): \`${mean(allInteractionSum, totalTrials)}\``,
    `- Mean total interaction tokens per passing trial: \`${mean(passingInteractionSum, passingTranscripts.length)}\``,
    `- Total interaction tokens across all trials (local \`o200k_base\`): \`${allInteractionSum}\``,
    `- Total provider-reported tokens across all trials: input=\`${allProviderInput}\`, output=\`${allProviderOutput}\``,
    '',
    '## Failure Taxonomy (Final State)',
    '',
    '| Category | Count |',
    '| --- | ---: |',
    `| \`parse\` | ${taxonomy.parse} |`,
    `| \`type-or-effect\` | ${taxonomy['type-or-effect']} |`,
    `| \`proof\` | ${taxonomy.proof} |`,
    `| \`runtime-wrong-answer\` | ${taxonomy['runtime-wrong-answer']} |`,
    '',
    '## Caveats',
    '',
    '- Cold-prompt evaluation only (`term teach --print`, zero repository context, zero hidden retries).',
    '- Category A verifies that candidate code preserves all `stub.term` form shapes, task signatures, and `have`/`must`/`down` contracts.',
    '- Category B TypeScript candidates are verified with pinned `tsc --noEmit --strict` alongside isolated Node runtime execution.',
    '- Category D tasks enforce owner-generated `spec-lock.json` via `term prove --lock-specs` (without `--write`), independent post-run protected-file SHA-256 checks, and hidden-oracle grading.',
    '',
  ].join('\n')

  writeFileSync(summaryPath, markdown)
  console.log(`\nWrote transcript: ${jsonlPath}`)
  console.log(`Wrote summary:    ${summaryPath}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
