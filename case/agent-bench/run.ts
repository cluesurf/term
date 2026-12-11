import { createHash } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

type ProviderName = 'anthropic' | 'openai' | 'openrouter' | 'ollama' | 'llamacpp'
type LanguageName = 'term' | 'typescript' | 'rust'
type FailureCategory = 'none' | 'parse' | 'type-or-effect' | 'proof' | 'runtime-wrong-answer'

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

interface RoundRecord {
  round: number
  passed: boolean
  failureCategory: FailureCategory
  autoFixApplied: boolean
  diagnostics: string
  outputTokensO200k: number
  outputTokensCl100k: number
  elapsedMs: number
}

interface TaskTranscript {
  taskId: string
  category: string
  language: LanguageName
  sampleIndex: number
  passed: boolean
  passedAtRound: number | null
  finalFailureCategory: FailureCategory
  firstDraftO200k: number
  firstDraftCl100k: number
  totalOutputO200k: number
  totalOutputCl100k: number
  rounds: RoundRecord[]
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
    throw new Error(
      `Could not resolve gpt-tokenizer/encoding/${encoding}. Install gpt-tokenizer or set GPT_TOKENIZER_DIR.`,
    )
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

function sha256Text(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

function extractCodeBlock(response: string, language: LanguageName): string {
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

function classifyDiagnostics(diagnostics: DiagnosticItem[], stage: 'check' | 'prove' | 'run'): FailureCategory {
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

async function callModel(options: {
  provider: ProviderName
  model: string
  systemPrompt: string
  messages: Array<{ role: 'user' | 'assistant'; content: string }>
  temperature: number
  maxTokens: number
  gbnfGrammar?: string
}): Promise<string> {
  const { provider, model, systemPrompt, messages, temperature, maxTokens, gbnfGrammar } = options

  if (provider === 'anthropic') {
    const apiKey = process.env.ANTHROPIC_API_KEY
    if (!apiKey) throw new Error('ANTHROPIC_API_KEY is required for --provider anthropic')
    const response = await fetch('https://api.anthropic.com/v1/messages', {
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
    }
    return payload.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text ?? '')
      .join('\n')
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
    const response = await fetch(endpoint, {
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
    }
    return payload.choices[0]?.message?.content ?? ''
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
    const payload = (await response.json()) as { message?: { content?: string } }
    return payload.message?.content ?? ''
  }

  // llama.cpp server (OpenAI-compatible /v1/chat/completions with optional GBNF grammar)
  const llamaUrl = (process.env.LLAMACPP_URL ?? 'http://127.0.0.1:8080').replace(/\/$/, '')
  const body: Record<string, unknown> = {
    model,
    temperature,
    max_tokens: maxTokens,
    messages: [{ role: 'system', content: systemPrompt }, ...messages],
  }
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
  }
  return payload.choices[0]?.message?.content ?? ''
}

function buildUserPrompt(
  task: BenchTask,
  taskDir: string,
  language: LanguageName,
  cli: { command: string; prefixArgs: string[] },
): string {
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
      'Return ONLY the complete `.term` file inside one fenced ```term block.',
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
      'Return ONLY the complete `.term` file inside one fenced ```term block.',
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
    return [
      `Repair the following broken Term file (${task.id}: ${task.title}) so it passes compiler checking, verification, and behavior tests.`,
      'Return ONLY the repaired `.term` file inside one fenced ```term block.',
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

  // Category D: verified-systems with locked spec.term
  const specSource = task.files.specTerm
    ? readFileSync(path.join(taskDir, task.files.specTerm), 'utf8')
    : ''
  const oracleSource = readFileSync(path.join(taskDir, task.files.oracleTerm), 'utf8')
  return [
    `Implement the verified Term module for ${task.id}: ${task.title}.`,
    'The file `./spec` is human-owned and immutable (`--lock-specs`). Import needed items with `load ./spec, find ...` and satisfy all required `have`/`must`/`down`/`rule` obligations and sandbox constraints.',
    'Return ONLY the complete `.term` implementation file inside one fenced ```term block.',
    '',
    'Immutable `spec.term`:',
    '```term',
    specSource.trimEnd(),
    '```',
    '',
    'Target runtime oracle (`oracle.term`, for signature reference):',
    '```term',
    oracleSource.trimEnd(),
    '```',
  ].join('\n')
}

function evaluateCandidate(options: {
  task: BenchTask
  taskDir: string
  language: LanguageName
  code: string
  withFix: boolean
  cli: { command: string; prefixArgs: string[] }
  workDir: string
}): { passed: boolean; failureCategory: FailureCategory; autoFixApplied: boolean; diagnostics: string } {
  const { task, taskDir, language, code, withFix, cli, workDir } = options
  mkdirSync(workDir, { recursive: true })

  if (language === 'typescript') {
    const candidatePath = path.join(workDir, 'reference.ts')
    writeFileSync(candidatePath, code)
    if (!task.files.oracleTs) {
      return { passed: true, failureCategory: 'none', autoFixApplied: false, diagnostics: '' }
    }
    const oraclePath = path.join(workDir, 'oracle.ts')
    copyFileSync(path.join(taskDir, task.files.oracleTs), oraclePath)
    const run = spawnSync(
      'node',
      ['--experimental-strip-types', '--disable-warning=ExperimentalWarning', oraclePath],
      { cwd: workDir, encoding: 'utf8' },
    )
    if (run.status === 0 && `${run.stdout}`.trim().split('\n').includes('PASS')) {
      return { passed: true, failureCategory: 'none', autoFixApplied: false, diagnostics: '' }
    }
    const out = `${run.stdout ?? ''}\n${run.stderr ?? ''}`.trim()
    const isSyntax = /SyntaxError/.test(out)
    return {
      passed: false,
      failureCategory: isSyntax ? 'parse' : 'runtime-wrong-answer',
      autoFixApplied: false,
      diagnostics: out,
    }
  }

  if (language === 'rust') {
    const candidatePath = path.join(workDir, 'reference.rs')
    writeFileSync(candidatePath, code)
    if (!task.files.oracleRs) {
      return { passed: true, failureCategory: 'none', autoFixApplied: false, diagnostics: '' }
    }
    const oraclePath = path.join(workDir, 'oracle.rs')
    copyFileSync(path.join(taskDir, task.files.oracleRs), oraclePath)
    const binPath = path.join(workDir, 'oracle-bin')
    const compile = spawnSync('rustc', ['--edition=2021', oraclePath, '-o', binPath], {
      cwd: workDir,
      encoding: 'utf8',
    })
    if (compile.status !== 0) {
      const err = `${compile.stderr ?? ''}`.trim()
      return {
        passed: false,
        failureCategory: /expected|unexpected token/i.test(err) ? 'parse' : 'type-or-effect',
        autoFixApplied: false,
        diagnostics: err,
      }
    }
    const run = spawnSync(binPath, [], { encoding: 'utf8' })
    if (run.status === 0 && `${run.stdout}`.trim().split('\n').includes('PASS')) {
      return { passed: true, failureCategory: 'none', autoFixApplied: false, diagnostics: '' }
    }
    return {
      passed: false,
      failureCategory: 'runtime-wrong-answer',
      autoFixApplied: false,
      diagnostics: `${run.stdout ?? ''}\n${run.stderr ?? ''}`.trim(),
    }
  }

  // Term evaluation
  writeFileSync(
    path.join(workDir, 'deck.term'),
    "deck agent-bench-eval\n  mark '0.0.1'\n  link @term/base, mark '0.0.x'\n",
  )

  let expectedSpecHash = ''
  if (task.checks.lockSpecs && task.files.specTerm) {
    const specSrc = readFileSync(path.join(taskDir, task.files.specTerm), 'utf8')
    expectedSpecHash = sha256Text(specSrc)
    writeFileSync(path.join(workDir, 'spec.term'), specSrc)
  }

  const candidatePath = path.join(workDir, 'reference.term')
  const oraclePath = path.join(workDir, 'oracle.term')
  writeFileSync(candidatePath, code)
  copyFileSync(path.join(taskDir, task.files.oracleTerm), oraclePath)

  // Anti-circular-trust check: confirm spec.term is byte-identical
  if (expectedSpecHash) {
    const liveSpecHash = sha256Text(readFileSync(path.join(workDir, 'spec.term'), 'utf8'))
    if (liveSpecHash !== expectedSpecHash) {
      return {
        passed: false,
        failureCategory: 'proof',
        autoFixApplied: false,
        diagnostics: 'lock-specs violation: spec.term was modified',
      }
    }
  }

  let autoFixApplied = false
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

  if (withFix) {
    const before = readFileSync(candidatePath, 'utf8')
    runTerm(cli, [...checkArgs, '--fix'])
    const after = readFileSync(candidatePath, 'utf8')
    autoFixApplied = before !== after
  }

  const checkRun = runTerm(cli, checkArgs)
  const checkRaw = `${checkRun.stdout ?? ''}${checkRun.stderr ?? ''}`.trim()
  const checkDiags = parseJsonDiagnostics(checkRaw)
  if (
    checkRun.status !== 0 ||
    (task.checks.brokenGate === 'check-strict' && checkDiags.length > 0)
  ) {
    return {
      passed: false,
      failureCategory: classifyDiagnostics(checkDiags, 'check'),
      autoFixApplied,
      diagnostics: checkRaw,
    }
  }

  if (task.checks.prove) {
    const proveRun = runTerm(cli, ['prove', candidatePath, '--force'])
    if (proveRun.status !== 0) {
      return {
        passed: false,
        failureCategory: 'proof',
        autoFixApplied,
        diagnostics: `${proveRun.stdout ?? ''}${proveRun.stderr ?? ''}`.trim(),
      }
    }
  }

  const emitDir = path.join(workDir, 'emitted')
  mkdirSync(emitDir, { recursive: true })
  const oracleRun = runTerm(cli, [
    'build',
    oraclePath,
    '--emit',
    'node',
    '--output',
    emitDir,
    '--run',
  ])
  if (oracleRun.status === 0 && `${oracleRun.stdout}`.trim().split('\n').includes('PASS')) {
    return { passed: true, failureCategory: 'none', autoFixApplied, diagnostics: '' }
  }
  return {
    passed: false,
    failureCategory: 'runtime-wrong-answer',
    autoFixApplied,
    diagnostics: `${oracleRun.stdout ?? ''}\n${oracleRun.stderr ?? ''}`.trim(),
  }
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
  const outDir = getFlagValue('--out') ?? path.join(HERE, 'results')

  const cli = resolveLineJs()
  const o200k = await loadTokenizer('o200k_base')
  const cl100k = await loadTokenizer('cl100k_base')

  const manifest = JSON.parse(
    readFileSync(path.join(HERE, 'tasks.json'), 'utf8'),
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
  if (useGbnf && language === 'term') {
    const gbnfRun = runTerm(cli, ['show', 'grammar', '--format', 'gbnf'])
    if (gbnfRun.status === 0 && gbnfRun.stdout.trim().length > 0) {
      gbnfGrammar = gbnfRun.stdout.trim()
    } else {
      console.warn(
        'Warning: `term show grammar --format gbnf` is not available in this compiler build; continuing without GBNF grammar.',
      )
    }
  }

  if (dryRun) {
    console.log('--- Term Agent Benchmark Dry Run ---')
    console.log(`Provider:      ${provider}`)
    console.log(`Model:         ${model}`)
    console.log(`Language:      ${language}`)
    console.log(`Category:      ${category}`)
    console.log(`Tasks:         ${tasks.length}`)
    console.log(`Rounds:        ${maxRounds} (withFix=${withFix}, gbnf=${Boolean(gbnfGrammar)})`)
    console.log(`Samples:       ${samples} (temperature=${temperature})`)
    console.log(`System prompt: ${systemO200k} o200k / ${systemCl100k} cl100k tokens`)
    if (language === 'term' && systemO200k > 3500) {
      console.error(`ERROR: cold prompt exceeds hard cap of 3,500 o200k tokens (${systemO200k})`)
      process.exit(1)
    }
    if (language === 'term' && systemO200k > 2500) {
      console.warn(`WARNING: cold prompt is ${systemO200k} o200k tokens (target <= 2,500)`)
    }
    if (tasks.length > 0) {
      const samplePrompt = buildUserPrompt(tasks[0], path.join(HERE, tasks[0].dir), language, cli)
      console.log(`Sample prompt (${tasks[0].id}): ${o200k.encode(samplePrompt).length} o200k tokens`)
    }
    console.log('Dry run complete (zero API calls made).')
    return
  }

  mkdirSync(outDir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const safeModel = model.replace(/[^a-zA-Z0-9._-]+/g, '_')
  const runSlug = `${stamp}-${provider}-${safeModel}-${language}${withFix ? '-fix' : ''}`
  const jsonlPath = path.join(outDir, `${runSlug}.jsonl`)
  const summaryPath = path.join(outDir, `${runSlug}.md`)
  const scratchRoot = mkdtempSync(path.join(os.tmpdir(), 'term-agent-bench-run-'))

  const transcripts: TaskTranscript[] = []

  for (const task of tasks) {
    const taskDir = path.join(HERE, task.dir)
    const initialUserPrompt = buildUserPrompt(task, taskDir, language, cli)

    for (let sampleIndex = 0; sampleIndex < samples; sampleIndex += 1) {
      const messages: Array<{ role: 'user' | 'assistant'; content: string }> = [
        { role: 'user', content: initialUserPrompt },
      ]
      const rounds: RoundRecord[] = []
      let passed = false
      let passedAtRound: number | null = null
      let finalFailure: FailureCategory = 'none'
      let firstDraftO200k = 0
      let firstDraftCl100k = 0
      let totalOutputO200k = 0
      let totalOutputCl100k = 0

      for (let round = 1; round <= maxRounds; round += 1) {
        const started = Date.now()
        const reply = await callModel({
          provider,
          model,
          systemPrompt,
          messages,
          temperature,
          maxTokens,
          gbnfGrammar,
        })
        const elapsedMs = Date.now() - started
        const code = extractCodeBlock(reply, language)
        const outO200k = o200k.encode(code).length
        const outCl100k = cl100k.encode(code).length
        if (round === 1) {
          firstDraftO200k = outO200k
          firstDraftCl100k = outCl100k
        }
        totalOutputO200k += outO200k
        totalOutputCl100k += outCl100k

        const evaluation = evaluateCandidate({
          task,
          taskDir,
          language,
          code,
          withFix,
          cli,
          workDir: path.join(scratchRoot, `${task.id}-s${sampleIndex}-r${round}`),
        })

        rounds.push({
          round,
          passed: evaluation.passed,
          failureCategory: evaluation.failureCategory,
          autoFixApplied: evaluation.autoFixApplied,
          diagnostics: evaluation.diagnostics,
          outputTokensO200k: outO200k,
          outputTokensCl100k: outCl100k,
          elapsedMs,
        })

        if (evaluation.passed) {
          passed = true
          passedAtRound = round
          finalFailure = 'none'
          break
        }

        finalFailure = evaluation.failureCategory
        messages.push({ role: 'assistant', content: reply })
        messages.push({
          role: 'user',
          content: [
            `Verification failed on round ${round} (${evaluation.failureCategory}).`,
            'Fix the errors below and return ONLY the complete updated file inside one fenced code block.',
            '',
            '```',
            evaluation.diagnostics.slice(0, 4000),
            '```',
          ].join('\n'),
        })
      }

      const transcript: TaskTranscript = {
        taskId: task.id,
        category: task.category,
        language,
        sampleIndex,
        passed,
        passedAtRound,
        finalFailureCategory: finalFailure,
        firstDraftO200k,
        firstDraftCl100k,
        totalOutputO200k,
        totalOutputCl100k,
        rounds,
      }
      transcripts.push(transcript)
      writeFileSync(jsonlPath, `${transcripts.map((item) => JSON.stringify(item)).join('\n')}\n`)
      console.log(
        `[${task.id}#${sampleIndex + 1}] ${passed ? `PASS@C(${passedAtRound})` : `FAIL(${finalFailure})`} | draft=${firstDraftO200k} tok | total=${totalOutputO200k} tok`,
      )
    }
  }

  const total = transcripts.length
  const c1 = transcripts.filter((item) => item.passedAtRound === 1).length
  const c2 = transcripts.filter(
    (item) => item.passedAtRound !== null && item.passedAtRound <= 2,
  ).length
  const c3 = transcripts.filter(
    (item) => item.passedAtRound !== null && item.passedAtRound <= 3,
  ).length
  const pct = (count: number) => (total > 0 ? `${((count / total) * 100).toFixed(1)}%` : '0.0%')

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

  const firstDraftSum = transcripts.reduce((sum, item) => sum + item.firstDraftO200k, 0)
  const passingTotalSum = transcripts
    .filter((item) => item.passed)
    .reduce((sum, item) => sum + item.totalOutputO200k, 0)
  const passingCount = transcripts.filter((item) => item.passed).length

  const markdown = [
    `# Term Agent Benchmark Summary`,
    '',
    `- Provider: \`${provider}\``,
    `- Model: \`${model}\``,
    `- Language: \`${language}\``,
    `- Category: \`${category}\``,
    `- Rounds: \`${maxRounds}\` (\`--with-fix\`: \`${withFix}\`, \`--gbnf\`: \`${Boolean(gbnfGrammar)}\`)`,
    `- Samples per task: \`${samples}\` (temperature \`${temperature}\`)`,
    `- System prompt tokens: \`${systemO200k}\` (\`o200k_base\`) / \`${systemCl100k}\` (\`cl100k_base\`)`,
    `- Transcript: \`${path.basename(jsonlPath)}\``,
    '',
    '## Convergence',
    '',
    '| Metric | Passed | Total | Rate |',
    '| --- | ---: | ---: | ---: |',
    `| \`pass@1\` / \`C(1)\` | ${c1} | ${total} | ${pct(c1)} |`,
    `| \`C(2)\` | ${c2} | ${total} | ${pct(c2)} |`,
    `| \`C(3)\` | ${c3} | ${total} | ${pct(c3)} |`,
    '',
    '## Token Accounting (`o200k_base`)',
    '',
    `- Mean first-draft output tokens: \`${total > 0 ? (firstDraftSum / total).toFixed(1) : '0.0'}\``,
    `- Mean total tokens-to-passing: \`${passingCount > 0 ? (passingTotalSum / passingCount).toFixed(1) : 'n/a'}\``,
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
    '- Category D tasks enforce immutable SHA-256 `spec.term` verification before evaluating proofs.',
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
