// Standalone installed-binary smoke gate for Term's CLI and MCP agent surface.
// Verifies --version, teach + 6 topics, check --format json, prove --force --json,
// one-shot and persistent multi-request stdio MCP sessions, protocol version
// negotiation, all 11 tools, tiny/Unicode term_context budgets, byte-invariant
// term_speculate, fail-closed term_patch (invalid/valid/stale), and stdout JSON-RPC purity.
//
// Usage:
//   tsx task/term/gate/agent-reviewer-smoke.ts [--bin <path|node:path/to/line.js>]

import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'

interface CommandSpec {
  executable: string
  prefixArgs: string[]
  label: string
}

interface JsonRpcMessage {
  jsonrpc: string
  id?: number | string | null
  method?: string
  params?: Record<string, unknown>
  result?: Record<string, unknown>
  error?: { code: number; message: string; data?: unknown }
}

const EXPECTED_TOOLS = [
  'term_check',
  'term_context',
  'term_diff',
  'term_fix',
  'term_format',
  'term_inspect',
  'term_patch',
  'term_prove',
  'term_run',
  'term_speculate',
  'term_test',
] as const

const TEACH_TOPICS: readonly string[][] = [
  [],
  ['syntax'],
  ['proofs'],
  ['dsl'],
  ['stdlib'],
  ['mcp'],
  ['cli'],
]

const FIXTURE_MANIFEST = `deck @local/reviewer-smoke
  mark '0.1.0'
`

const FIXTURE_MATH = `# नमस्ते 𝄞 αβγ safe integer division
task safe-divide
  take numerator, like number
  take denominator, like number

  like number

  have is-above(denominator, 0)

  back divide(numerator, denominator)

# Companion symbol for budget and scope checks
task double-value
  take value, like number

  like number

  back add(value, value)

# Third symbol for tiny budget omission
task triple-value
  take value, like number

  like number

  back multiply(value, 3)
`

const FIXTURE_TEST = `load ../code/math
  find safe-divide
  find double-value

test 'safe-divide divides positive denominators'
  want hold, is-equal(safe-divide(12, 3), 4)

test 'double-value doubles numbers'
  want hold, is-equal(double-value(5), 10)
`

function assertCondition(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`SMOKE FAIL: ${message}`)
  }
}

function resolveRepositoryRoot(): string {
  const currentFile = fileURLToPath(import.meta.url)
  return path.resolve(path.dirname(currentFile), '../../..')
}

function resolveCommandSpec(repositoryRoot: string, argv: string[]): CommandSpec {
  let rawBin = ''
  for (let index = 0; index < argv.length; index++) {
    const token = argv[index]
    if (token === '--bin') {
      rawBin = argv[index + 1] ?? ''
      index++
    } else if (token.startsWith('--bin=')) {
      rawBin = token.slice('--bin='.length)
    }
  }

  if (rawBin.startsWith('node:')) {
    const scriptPath = path.resolve(repositoryRoot, rawBin.slice('node:'.length))
    assertCondition(existsSync(scriptPath), `Node CLI bundle not found: ${scriptPath}`)
    return {
      executable: process.execPath,
      prefixArgs: [scriptPath],
      label: `node ${scriptPath}`,
    }
  }

  if (rawBin !== '') {
    const binaryPath = path.resolve(repositoryRoot, rawBin)
    assertCondition(existsSync(binaryPath), `Term binary not found: ${binaryPath}`)
    return {
      executable: binaryPath,
      prefixArgs: [],
      label: binaryPath,
    }
  }

  const nativeBinary = path.resolve(repositoryRoot, 'host/native/term')
  if (existsSync(nativeBinary)) {
    return {
      executable: nativeBinary,
      prefixArgs: [],
      label: nativeBinary,
    }
  }

  const nodeBundle = path.resolve(repositoryRoot, 'host/line.js')
  if (existsSync(nodeBundle)) {
    return {
      executable: process.execPath,
      prefixArgs: [nodeBundle],
      label: `node ${nodeBundle}`,
    }
  }

  throw new Error(
    `No Term binary found at ${nativeBinary} or ${nodeBundle}. Pass --bin <path> or --bin node:<path>.`,
  )
}

function runCliSync(
  spec: CommandSpec,
  args: string[],
  cwd: string,
  input?: string,
  extraEnv?: Record<string, string>,
): { status: number; stdout: string; stderr: string } {
  const outcome = spawnSync(spec.executable, [...spec.prefixArgs, ...args], {
    cwd,
    encoding: 'utf8',
    input,
    env: extraEnv ? { ...process.env, ...extraEnv } : process.env,
    timeout: 120_000,
    maxBuffer: 16 * 1024 * 1024,
  })
  if (outcome.error) {
    throw new Error(`Failed to spawn ${spec.label} ${args.join(' ')}: ${outcome.error.message}`)
  }
  assertCondition(
    outcome.status !== null,
    `Process terminated by signal (${outcome.signal ?? 'unknown'}) for ${args.join(' ')}`,
  )
  return {
    status: outcome.status,
    stdout: outcome.stdout ?? '',
    stderr: outcome.stderr ?? '',
  }
}

function parsePureJsonRpcLines(rawStdout: string, contextLabel: string): JsonRpcMessage[] {
  const lines = rawStdout.split(/\r?\n/).filter(line => line.length > 0)
  assertCondition(lines.length > 0, `${contextLabel}: stdout was empty`)
  return lines.map((line, index) => {
    let parsed: unknown
    try {
      parsed = JSON.parse(line)
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      throw new Error(
        `${contextLabel}: stdout line ${index + 1} is not pure JSON-RPC (${detail}): ${line.slice(0, 200)}`,
      )
    }
    assertCondition(
      typeof parsed === 'object' && parsed !== null && (parsed as JsonRpcMessage).jsonrpc === '2.0',
      `${contextLabel}: stdout line ${index + 1} is missing jsonrpc "2.0": ${line.slice(0, 200)}`,
    )
    return parsed as JsonRpcMessage
  })
}

class PersistentMcpClient {
  private readonly child: ReturnType<typeof spawn>
  private readonly pending = new Map<
    number,
    {
      resolve: (message: JsonRpcMessage) => void
      reject: (error: Error) => void
      timer: NodeJS.Timeout
    }
  >()
  private readonly stderrChunks: string[] = []
  private nextId = 1
  private protocolError: Error | null = null
  private exited = false

  constructor(spec: CommandSpec, cwd: string) {
    this.child = spawn(spec.executable, [...spec.prefixArgs, 'serve', 'mcp'], {
      cwd,
      stdio: ['pipe', 'pipe', 'pipe'],
    })

    if (!this.child.stdout || !this.child.stdin || !this.child.stderr) {
      throw new Error('Persistent MCP child did not expose stdio pipes')
    }

    this.child.stderr.setEncoding('utf8')
    this.child.stderr.on('data', (chunk: string) => {
      this.stderrChunks.push(chunk)
    })

    const lineReader = readline.createInterface({
      input: this.child.stdout,
      crlfDelay: Infinity,
    })

    lineReader.on('line', (line: string) => {
      if (line.length === 0) {
        return
      }
      let parsed: unknown
      try {
        parsed = JSON.parse(line)
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error)
        this.failAll(
          new Error(`Persistent MCP stdout purity violation (${detail}): ${line.slice(0, 200)}`),
        )
        return
      }
      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        (parsed as JsonRpcMessage).jsonrpc !== '2.0'
      ) {
        this.failAll(
          new Error(`Persistent MCP stdout emitted non-JSON-RPC line: ${line.slice(0, 200)}`),
        )
        return
      }
      const message = parsed as JsonRpcMessage
      if (typeof message.id === 'number') {
        const waiter = this.pending.get(message.id)
        if (waiter) {
          clearTimeout(waiter.timer)
          this.pending.delete(message.id)
          waiter.resolve(message)
        }
      }
    })

    this.child.on('error', (error: Error) => {
      this.failAll(error)
    })

    this.child.on('exit', (code, signal) => {
      this.exited = true
      if (this.pending.size > 0) {
        this.failAll(
          new Error(
            `Persistent MCP server exited early (code=${String(code)}, signal=${String(signal)}): ${this.stderrChunks.join('').slice(0, 400)}`,
          ),
        )
      }
    })
  }

  private failAll(error: Error): void {
    this.protocolError = this.protocolError ?? error
    for (const [id, waiter] of this.pending.entries()) {
      clearTimeout(waiter.timer)
      this.pending.delete(id)
      waiter.reject(error)
    }
  }

  public notify(method: string, params?: Record<string, unknown>): void {
    if (this.protocolError) {
      throw this.protocolError
    }
    assertCondition(!this.exited && this.child.stdin, 'Persistent MCP stdin is closed')
    const payload = params
      ? { jsonrpc: '2.0', method, params }
      : { jsonrpc: '2.0', method }
    this.child.stdin.write(`${JSON.stringify(payload)}\n`)
  }

  public request(method: string, params: Record<string, unknown>): Promise<JsonRpcMessage> {
    if (this.protocolError) {
      return Promise.reject(this.protocolError)
    }
    assertCondition(!this.exited && this.child.stdin, 'Persistent MCP stdin is closed')
    const id = this.nextId++
    const payload = { jsonrpc: '2.0', id, method, params }
    return new Promise<JsonRpcMessage>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(
          new Error(
            `Persistent MCP request timed out (${method}, id=${id}): ${this.stderrChunks.join('').slice(0, 400)}`,
          ),
        )
      }, 90_000)
      this.pending.set(id, { resolve, reject, timer })
      this.child.stdin!.write(`${JSON.stringify(payload)}\n`)
    })
  }

  public async callTool(
    name: string,
    argumentsObject: Record<string, unknown>,
  ): Promise<{ raw: JsonRpcMessage; isError: boolean; payload: Record<string, unknown> }> {
    const raw = await this.request('tools/call', {
      name,
      arguments: argumentsObject,
    })
    assertCondition(
      raw.result !== undefined,
      `tools/call ${name} returned error instead of result: ${JSON.stringify(raw.error)}`,
    )
    const isError = Boolean(raw.result.isError)
    const payload = raw.result.structuredContent as Record<string, unknown>
    assertCondition(
      typeof payload === 'object' && payload !== null,
      `tools/call ${name} missing structuredContent: ${JSON.stringify(raw.result).slice(0, 300)}`,
    )
    return { raw, isError, payload }
  }

  public async close(): Promise<number> {
    if (this.protocolError) {
      throw this.protocolError
    }
    return new Promise<number>((resolve, reject) => {
      if (this.exited) {
        resolve(this.child.exitCode ?? 0)
        return
      }
      const timer = setTimeout(() => {
        this.child.kill('SIGKILL')
        reject(new Error('Persistent MCP server did not exit cleanly on EOF'))
      }, 15_000)
      this.child.once('exit', code => {
        clearTimeout(timer)
        resolve(code ?? 0)
      })
      this.child.stdin?.end()
    })
  }
}

function createFixtureWorkspace(repositoryRoot: string): string {
  const runId = `${Date.now()}-${process.pid}`
  const workspace = path.resolve(repositoryRoot, 'tmp', 'agent-reviewer-smoke', runId)
  mkdirSync(path.join(workspace, 'code'), { recursive: true })
  mkdirSync(path.join(workspace, 'test'), { recursive: true })
  writeFileSync(path.join(workspace, 'deck.term'), FIXTURE_MANIFEST, 'utf8')
  writeFileSync(path.join(workspace, 'code/math.term'), FIXTURE_MATH, 'utf8')
  writeFileSync(path.join(workspace, 'test/math.term'), FIXTURE_TEST, 'utf8')
  return workspace
}

async function main(): Promise<void> {
  const repositoryRoot = resolveRepositoryRoot()
  const spec = resolveCommandSpec(repositoryRoot, process.argv.slice(2))
  const workspace = createFixtureWorkspace(repositoryRoot)
  const mathFile = path.join(workspace, 'code/math.term')

  console.log(`[smoke] binary: ${spec.label}`)
  console.log(`[smoke] workspace: ${workspace}`)

  // 1. --version
  const versionRun = runCliSync(spec, ['--version'], workspace)
  assertCondition(
    versionRun.status === 0 && versionRun.stdout.trim().length > 0,
    `--version failed: status=${versionRun.status} stderr=${versionRun.stderr}`,
  )
  console.log(`[pass] --version -> ${versionRun.stdout.trim()}`)

  // 2. teach + 6 topics
  for (const topic of TEACH_TOPICS) {
    const teachRun = runCliSync(spec, ['teach', ...topic, '--print'], workspace)
    assertCondition(
      teachRun.status === 0 && teachRun.stdout.trim().length > 20,
      `teach ${topic.join(' ')} failed: status=${teachRun.status} stderr=${teachRun.stderr}`,
    )
  }
  console.log(`[pass] teach + 6 topics (${TEACH_TOPICS.length} outputs verified)`)

  // 3. check --format json
  const checkRun = runCliSync(spec, ['check', 'code/math.term', '--format', 'json'], workspace)
  assertCondition(
    checkRun.status === 0,
    `check --format json failed: status=${checkRun.status} stderr=${checkRun.stderr}`,
  )
  const checkJson = JSON.parse(checkRun.stdout) as Record<string, unknown>
  assertCondition(typeof checkJson === 'object' && checkJson !== null, 'check --format json must parse as object')
  console.log('[pass] check code/math.term --format json')

  // 4. prove --force --json (AR-07 structured counts)
  const proveRun = runCliSync(spec, ['prove', 'code/math.term', '--force', '--json'], workspace)
  assertCondition(
    proveRun.status === 0,
    `prove --force --json failed: status=${proveRun.status} stderr=${proveRun.stderr}`,
  )
  const proveJson = JSON.parse(proveRun.stdout) as Record<string, unknown>
  for (const field of [
    'proved',
    'baselined',
    'open',
    'failed',
    'replayed',
    'assumed',
    'skipped',
    'target',
    'arithmetic_model',
  ]) {
    assertCondition(field in proveJson, `prove --json missing required field '${field}'`)
  }
  assertCondition(
    Number(proveJson.proved) >= 1 && Number(proveJson.baselined) === 0 && Number(proveJson.skipped) === 0,
    `Unexpected prove counts: ${JSON.stringify(proveJson).slice(0, 300)}`,
  )
  console.log(
    `[pass] prove --force --json (proved=${String(proveJson.proved)}, replayed=${String(proveJson.replayed)}, target=${String(proveJson.target)})`,
  )

  // 5. One-shot stdio MCP session + protocol negotiation (supported + unknown)
  const oneShotInput = [
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'agent-reviewer-smoke', version: '1.0.0' },
      },
    },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
  ]
    .map(message => JSON.stringify(message))
    .join('\n') + '\n'

  const oneShotRun = runCliSync(spec, ['serve', 'mcp'], workspace, oneShotInput)
  assertCondition(
    oneShotRun.status === 0,
    `One-shot serve mcp failed: status=${oneShotRun.status} stderr=${oneShotRun.stderr}`,
  )
  const oneShotMessages = parsePureJsonRpcLines(oneShotRun.stdout, 'one-shot MCP')
  const initReply = oneShotMessages.find(message => message.id === 1)
  const listReply = oneShotMessages.find(message => message.id === 2)
  assertCondition(initReply?.result?.protocolVersion === '2025-11-25', 'One-shot initialize version mismatch')
  const listedTools = ((listReply?.result?.tools as Array<{ name: string }>) ?? []).map(item => item.name)
  for (const toolName of EXPECTED_TOOLS) {
    assertCondition(listedTools.includes(toolName), `One-shot tools/list missing ${toolName}`)
  }
  console.log(`[pass] one-shot stdio MCP (${listedTools.length} tools, stdout 100% pure JSON-RPC)`)

  const unknownVersionInput =
    JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '1999-01-01',
        capabilities: {},
        clientInfo: { name: 'agent-reviewer-smoke', version: '1.0.0' },
      },
    }) + '\n'
  const unknownVersionRun = runCliSync(spec, ['serve', 'mcp'], workspace, unknownVersionInput)
  assertCondition(unknownVersionRun.status === 0, 'Unknown-version initialize run failed')
  const unknownMessages = parsePureJsonRpcLines(unknownVersionRun.stdout, 'unknown-version MCP')
  assertCondition(
    unknownMessages[0]?.result?.protocolVersion === '2025-11-25',
    `Unknown protocolVersion must negotiate to 2025-11-25, got ${String(unknownMessages[0]?.result?.protocolVersion)}`,
  )
  console.log('[pass] MCP initialize unknown protocolVersion negotiates to 2025-11-25')

  // 6. Persistent multi-request stdio MCP session exercising all 11 tools
  const client = new PersistentMcpClient(spec, workspace)
  try {
    const persistentInit = await client.request('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'agent-reviewer-smoke-persistent', version: '1.0.0' },
    })
    assertCondition(
      persistentInit.result?.protocolVersion === '2024-11-05',
      `Persistent initialize did not echo supported 2024-11-05: ${JSON.stringify(persistentInit)}`,
    )
    client.notify('notifications/initialized')

    const pingReply = await client.request('ping', {})
    assertCondition(pingReply.result !== undefined, 'Persistent ping failed')

    const toolsListReply = await client.request('tools/list', {})
    const persistentToolNames = ((toolsListReply.result?.tools as Array<{ name: string }>) ?? []).map(
      item => item.name,
    )
    assertCondition(persistentToolNames.length === 11, `Expected 11 tools, got ${persistentToolNames.length}`)

    // 6a. term_check
    const checkGood = await client.callTool('term_check', { path: 'code/math.term' })
    assertCondition(checkGood.payload.ok === true, 'term_check failed on valid code/math.term')

    // 6b. term_inspect
    const inspectResult = await client.callTool('term_inspect', { path: 'code/math.term' })
    assertCondition(inspectResult.payload.ok === true, 'term_inspect failed')

    // 6c. term_format
    const formatResult = await client.callTool('term_format', {
      source: 'task   bump\n  take value, like number\n  like number\n  send back, add(value, 1)\n',
    })
    assertCondition(formatResult.payload.ok === true, 'term_format failed')

    // 6d. term_diff
    const diffResult = await client.callTool('term_diff', {
      before: 'task a\n  like number\n  back 1\n',
      after: 'task a\n  like number\n  back 1\n\ntask b\n  like number\n  back 2\n',
    })
    assertCondition(diffResult.payload.ok === true, 'term_diff failed')

    // 6e. term_test
    const testResult = await client.callTool('term_test', { path: 'test/math.term' })
    assertCondition(
      testResult.payload.ok === true && Number(testResult.payload.passed) === 2,
      `term_test failed: ${JSON.stringify(testResult.payload)}`,
    )

    // 6f. term_prove
    const mcpProve = await client.callTool('term_prove', { path: 'code/math.term' })
    assertCondition(mcpProve.payload.ok === true, `term_prove failed: ${JSON.stringify(mcpProve.payload)}`)

    // 6g. term_fix (dry-run, zero disk write)
    const fixDry = await client.callTool('term_fix', { path: 'code/math.term', write: false })
    assertCondition(
      fixDry.payload.ok === true && fixDry.payload.written === false,
      `term_fix dry run failed: ${JSON.stringify(fixDry.payload)}`,
    )

    // 6h. term_run (pure sandbox)
    const runResult = await client.callTool('term_run', {
      source: 'task main\n  like number\n  back add(20, 22)\n',
      sandbox: 'pure',
    })
    assertCondition(
      runResult.payload.ok === true && String(runResult.payload.stdout ?? '').includes('42'),
      `term_run pure failed: ${JSON.stringify(runResult.payload)}`,
    )

    // 6i. term_context — tiny budget + Unicode honesty
    const tinyContext = await client.callTool('term_context', {
      path: 'code/math.term',
      budget: 64,
    })
    assertCondition(
      Number(tinyContext.payload.requested_budget) === 64 &&
        Number(tinyContext.payload.effective_budget) === 64 &&
        tinyContext.payload.estimator === 'rune-div-4-soft' &&
        tinyContext.payload.over_budget === true &&
        Number(tinyContext.payload.omitted_count) === 2 &&
        typeof tinyContext.payload.source_revision === 'string' &&
        (tinyContext.payload.source_revision as string).length === 64,
      `term_context tiny/Unicode check failed: ${JSON.stringify(tinyContext.payload)}`,
    )
    const continuation = tinyContext.payload.continuation as Record<string, unknown>
    assertCondition(
      continuation?.has_more === true && continuation?.next_symbol === 'double-value',
      `term_context continuation failed: ${JSON.stringify(continuation)}`,
    )

    const symbolContext = await client.callTool('term_context', {
      path: 'code/math.term',
      symbol: 'safe-divide',
    })
    const symbols = symbolContext.payload.symbols as Array<Record<string, unknown>>
    const initialHash = String(symbols?.[0]?.symbol_hash ?? '')
    assertCondition(initialHash.length === 64, `Expected 64-hex symbol_hash, got ${initialHash}`)

    // 6j. term_speculate — byte-invariant on disk + scope disclosure
    const beforeBytes = readFileSync(mathFile)
    const invalidSource = FIXTURE_MATH.replace('divide(numerator, denominator)', "'oops'")
    const speculateResult = await client.callTool('term_speculate', {
      path: 'code/math.term',
      source: invalidSource,
    })
    for (const key of [
      'diagnostic_delta',
      'proof_delta',
      'capability_delta',
      'signature_diff',
      'target',
      'rechecked_files',
      'scope',
    ]) {
      assertCondition(key in speculateResult.payload, `term_speculate missing '${key}'`)
    }
    assertCondition(
      Buffer.compare(readFileSync(mathFile), beforeBytes) === 0,
      'term_speculate mutated disk bytes',
    )

    // 6k. term_patch — refuse write=true, check=false
    const uncheckedWriteReply = await client.request('tools/call', {
      name: 'term_patch',
      arguments: {
        path: 'code/math.term',
        symbol: 'safe-divide',
        replacement:
          "task safe-divide\n  take numerator, like number\n  take denominator, like number\n  like number\n  have is-above(denominator, 0)\n  back 'oops'\n",
        expected_hash: initialHash,
        check: false,
        write: true,
      },
    })
    assertCondition(
      uncheckedWriteReply.error?.code === -32602,
      `term_patch write=true check=false must fail with -32602, got ${JSON.stringify(uncheckedWriteReply)}`,
    )
    assertCondition(
      Buffer.compare(readFileSync(mathFile), beforeBytes) === 0,
      'term_patch write=true check=false mutated disk bytes',
    )

    // 6l. term_patch — type-invalid patch must fail closed without touching disk
    const invalidPatch = await client.callTool('term_patch', {
      path: 'code/math.term',
      symbol: 'safe-divide',
      replacement:
        "task safe-divide\n  take numerator, like number\n  take denominator, like number\n  like number\n  have is-above(denominator, 0)\n  back 'oops'\n",
      expected_hash: initialHash,
      check: true,
      write: true,
    })
    assertCondition(
      invalidPatch.isError === true &&
        invalidPatch.payload.ok === false &&
        invalidPatch.payload.written === false &&
        invalidPatch.payload.checked === true &&
        invalidPatch.payload.error_code === 'check_failed' &&
        Buffer.compare(readFileSync(mathFile), beforeBytes) === 0,
      `Type-invalid term_patch failed contract: ${JSON.stringify(invalidPatch)}`,
    )

    // 6m. term_patch — valid replacement applies cleanly
    const validReplacement = `# नमस्ते 𝄞 αβγ safe integer division
task safe-divide
  take numerator, like number
  take denominator, like number

  like number

  have is-above(denominator, 0)

  save quotient, divide(numerator, denominator)
  back quotient`
    const validPatch = await client.callTool('term_patch', {
      path: 'code/math.term',
      symbol: 'safe-divide',
      replacement: validReplacement,
      expected_hash: initialHash,
      check: true,
      write: true,
    })
    assertCondition(
      validPatch.isError === false &&
        validPatch.payload.ok === true &&
        validPatch.payload.written === true &&
        validPatch.payload.checked === true &&
        readFileSync(mathFile, 'utf8').includes('back quotient'),
      `Valid term_patch did not apply cleanly: ${JSON.stringify(validPatch)}`,
    )

    // 6n. term_patch — stale expected_hash must fail closed with hash_mismatch
    const afterValidBytes = readFileSync(mathFile)
    const stalePatch = await client.callTool('term_patch', {
      path: 'code/math.term',
      symbol: 'safe-divide',
      replacement: validReplacement,
      expected_hash: initialHash,
      check: true,
      write: true,
    })
    assertCondition(
      stalePatch.isError === true &&
        stalePatch.payload.ok === false &&
        stalePatch.payload.written === false &&
        stalePatch.payload.error_code === 'hash_mismatch' &&
        Buffer.compare(readFileSync(mathFile), afterValidBytes) === 0,
      `Stale hash term_patch did not fail closed: ${JSON.stringify(stalePatch)}`,
    )

    const exitCode = await client.close()
    assertCondition(exitCode === 0, `Persistent MCP server exited with non-zero code ${exitCode}`)
    console.log('[pass] persistent multi-request stdio MCP (all 11 tools, budgets, fail-closed patch, stdout purity)')
  } catch (error) {
    await client.close().catch(() => 0)
    throw error
  }

  // 7. Final prove after valid patch + AR-07 read-only --lock-specs & strict-zero-baseline checks
  const finalProveRun = runCliSync(spec, ['prove', 'code/math.term', '--force', '--json'], workspace)
  assertCondition(
    finalProveRun.status === 0,
    `Final prove --force --json failed: status=${finalProveRun.status} stderr=${finalProveRun.stderr}`,
  )
  const finalProveJson = JSON.parse(finalProveRun.stdout) as Record<string, unknown>
  assertCondition(
    Number(finalProveJson.proved) >= 1 && Number(finalProveJson.baselined) === 0,
    `Final prove counts unexpected: ${JSON.stringify(finalProveJson).slice(0, 300)}`,
  )

  const lockFile = path.join(workspace, 'spec-lock.json')
  const missingLockRun = runCliSync(
    spec,
    ['prove', 'code/math.term', '--lock-specs', 'spec-lock.json', '--write'],
    workspace,
  )
  assertCondition(
    missingLockRun.status !== 0 && !existsSync(lockFile),
    '--lock-specs --write must fail closed and never create a missing spec-lock manifest',
  )
  const ownerLockRun = runCliSync(
    spec,
    ['prove', 'code/math.term', '--force'],
    workspace,
    undefined,
    { TERM_WRITE_LOCK: 'spec-lock.json' },
  )
  assertCondition(
    ownerLockRun.status === 0 && existsSync(lockFile),
    `Owner lock creation failed: status=${ownerLockRun.status} stderr=${ownerLockRun.stderr}`,
  )
  const verifyLockRun = runCliSync(
    spec,
    ['prove', 'code/math.term', '--lock-specs', 'spec-lock.json', '--force'],
    workspace,
  )
  assertCondition(
    verifyLockRun.status === 0,
    `Read-only --lock-specs verification failed: status=${verifyLockRun.status} stderr=${verifyLockRun.stderr}`,
  )
  console.log('[pass] final prove --force --json + read-only --lock-specs separation')
  console.log('PASS: agent-reviewer-smoke completed all checks with 0 failures.')
}

main().catch(error => {
  console.error(error instanceof Error ? error.stack ?? error.message : String(error))
  process.exit(1)
})
