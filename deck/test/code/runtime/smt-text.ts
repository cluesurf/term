// Persistent incremental Z3 bridge for Node/TypeScript (`@term/test/native/node/smt-text`).
//
// Maintains one warm incremental Z3 session protected by a FIFO async queue:
//   1. Prefers a persistent `z3 -in -memory:<MB>` child process (unless `TERM_Z3_MODE=wasm`),
//      framing each script with `(push 1)` / `(pop 1)` + `(echo "__TERM_SMT_FRAME_END__")`,
//      bounded timeout/memory, and automatic restart on crash, timeout, or solver error.
//   2. Falls back cleanly to a persistent `z3-solver` WebAssembly context with heap-copied
//      UTF-8 scripts (avoiding Emscripten worker stack reuse, term-cli-in-term-0128) when
//      the native `z3` executable is absent.
//   3. Returns structured `"unavailable"` (never hanging CI or falsely answering `"unsat"`)
//      when neither `z3` nor `z3-solver` is installed or when `TERM_Z3_DISABLED=1`.
//
// Strictly outside the Trusted Computing Base (TCB): callers must replay positive proofs
// independently and verify every model/counterexample directly.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const FRAME_SENTINEL = '__TERM_SMT_FRAME_END__'
const DEFAULT_TIMEOUT_MS = 5000
const DEFAULT_MEMORY_MB = 512

type Emscripten = {
  _malloc: (size: number) => number
  _free: (at: number) => void
  HEAPU8: Uint8Array
  async_call: (run: () => void) => Promise<string>
  _async_Z3_eval_smtlib2_string: (context: number, at: number) => void
}

type WasmSolver = {
  em: Emscripten
  Z3: Record<string, (...args: unknown[]) => unknown>
}

interface PendingFrame {
  lines: string[]
  resolve: (output: string) => void
  reject: (reason: Error) => void
  timer: ReturnType<typeof setTimeout>
}

interface ProcessSession {
  child: ChildProcessWithoutNullStreams
  buffer: string
  pending: PendingFrame | undefined
  alive: boolean
}

let processSession: ProcessSession | undefined
let exitHookRegistered = false
let nativeBinaryMissing = false
let wasmSolverPromise: Promise<WasmSolver | undefined> | undefined
let wasmContext: number | undefined
let smtQueueTail: Promise<unknown> = Promise.resolve()

function registerProcessExitCleanup(): void {
  if (exitHookRegistered) return
  exitHookRegistered = true
  process.once('exit', () => {
    if (processSession) {
      try {
        processSession.child.kill('SIGKILL')
      } catch {
        // ignore
      }
      processSession = undefined
    }
  })
}

function setSessionIdle(session: ProcessSession, idle: boolean): void {
  const child = session.child as unknown as { ref?: () => void; unref?: () => void }
  const stdout = session.child.stdout as unknown as { ref?: () => void; unref?: () => void }
  const stdin = session.child.stdin as unknown as { ref?: () => void; unref?: () => void }
  if (idle) {
    child.unref?.()
    stdout.unref?.()
    stdin.unref?.()
  } else {
    child.ref?.()
    stdout.ref?.()
    stdin.ref?.()
  }
}

const utf8Encoder = new TextEncoder()

function configuredTimeoutMs(): number {
  const raw = process.env.TERM_Z3_TIMEOUT_MS
  if (!raw) return DEFAULT_TIMEOUT_MS
  const parsed = Number.parseInt(raw, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_TIMEOUT_MS
}

function configuredMemoryMb(): number {
  const raw = process.env.TERM_Z3_MEMORY_MB
  if (!raw) return DEFAULT_MEMORY_MB
  const parsed = Number.parseInt(raw, 10)
  return Number.isFinite(parsed) && parsed >= 64 ? parsed : DEFAULT_MEMORY_MB
}

function isSolverDisabled(): boolean {
  return process.env.TERM_Z3_DISABLED === '1'
}

function preferWasmMode(): boolean {
  return process.env.TERM_Z3_MODE === 'wasm'
}

function isFatalErrorAnswer(answer: string): boolean {
  return answer.trimStart().startsWith('(error')
}

function stripLeadingReset(script: string): { body: string; hasInnerReset: boolean } {
  const lines = script.split('\n')
  let startIndex = 0
  while (startIndex < lines.length && lines[startIndex]!.trim() === '') {
    startIndex += 1
  }
  if (startIndex < lines.length && lines[startIndex]!.trim() === '(reset)') {
    startIndex += 1
  }
  const body = lines.slice(startIndex).join('\n')
  const hasInnerReset = /^\s*\(reset\)\s*$/m.test(body)
  return { body, hasInnerReset }
}

function frameIncrementalScript(script: string, timeoutMs: number): string {
  const { body, hasInnerReset } = stripLeadingReset(script)
  if (hasInnerReset) {
    return `(set-option :timeout ${timeoutMs})\n${body}\n(reset)\n(echo "${FRAME_SENTINEL}")\n`
  }
  const bodyLines = body.split('\n')
  const hoistedOptions: string[] = []
  let firstNonOption = 0
  while (firstNonOption < bodyLines.length) {
    const trimmed = bodyLines[firstNonOption]!.trim()
    if (trimmed === '' || trimmed.startsWith('(set-option ')) {
      if (trimmed.startsWith('(set-option ')) {
        hoistedOptions.push(trimmed)
      }
      firstNonOption += 1
    } else {
      break
    }
  }
  const innerBody = bodyLines.slice(firstNonOption).join('\n')
  return [
    `(set-option :timeout ${timeoutMs})`,
    ...hoistedOptions,
    '(push 1)',
    innerBody,
    '(pop 1)',
    `(echo "${FRAME_SENTINEL}")`,
    '',
  ].join('\n')
}

function teardownProcessSession(session: ProcessSession | undefined, reason?: string): void {
  if (!session) return
  session.alive = false
  if (processSession === session) {
    processSession = undefined
  }
  const pending = session.pending
  session.pending = undefined
  if (pending) {
    clearTimeout(pending.timer)
    pending.reject(new Error(reason ?? 'z3 session terminated'))
  }
  try {
    session.child.kill('SIGKILL')
  } catch {
    // ignore already-exited child
  }
}

function startProcessSession(): Promise<ProcessSession | undefined> {
  if (nativeBinaryMissing) return Promise.resolve(undefined)
  if (processSession && processSession.alive) return Promise.resolve(processSession)

  const binary = process.env.TERM_Z3 || 'z3'
  const memoryArg = `-memory:${configuredMemoryMb()}`

  return new Promise((resolve) => {
    let settled = false
    let child: ChildProcessWithoutNullStreams
    try {
      child = spawn(binary, ['-in', memoryArg], {
        stdio: ['pipe', 'pipe', 'ignore'],
      })
    } catch {
      nativeBinaryMissing = true
      resolve(undefined)
      return
    }

    const session: ProcessSession = {
      child,
      buffer: '',
      pending: undefined,
      alive: true,
    }

    child.on('error', (error: NodeJS.ErrnoException) => {
      if (error && error.code === 'ENOENT') {
        nativeBinaryMissing = true
      }
      teardownProcessSession(session, error?.message || 'z3 spawn failed')
      if (!settled) {
        settled = true
        resolve(undefined)
      }
    })

    child.on('exit', () => {
      teardownProcessSession(session, 'z3 process exited')
      if (!settled) {
        settled = true
        resolve(undefined)
      }
    })

    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      session.buffer += chunk
      let newlineAt = session.buffer.indexOf('\n')
      while (newlineAt >= 0) {
        const line = session.buffer.slice(0, newlineAt).replace(/\r$/, '')
        session.buffer = session.buffer.slice(newlineAt + 1)
        const pending = session.pending
        if (pending) {
          const trimmed = line.trim()
          if (trimmed === FRAME_SENTINEL || trimmed === `"${FRAME_SENTINEL}"`) {
            session.pending = undefined
            clearTimeout(pending.timer)
            setSessionIdle(session, true)
            pending.resolve(pending.lines.join('\n'))
          } else {
            pending.lines.push(line)
          }
        }
        newlineAt = session.buffer.indexOf('\n')
      }
    })

    child.once('spawn', () => {
      registerProcessExitCleanup()
      setSessionIdle(session, true)
      if (!settled) {
        settled = true
        processSession = session
        resolve(session)
      }
    })
  })
}

function evaluateOnProcess(session: ProcessSession, script: string, timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    setSessionIdle(session, false)
    const timer = setTimeout(() => {
      teardownProcessSession(session, `z3 timed out after ${timeoutMs}ms`)
    }, timeoutMs + 500)

    session.pending = {
      lines: [],
      resolve,
      reject,
      timer,
    }

    const payload = frameIncrementalScript(script, timeoutMs)
    try {
      session.child.stdin.write(payload, 'utf8')
    } catch (error) {
      teardownProcessSession(session, error instanceof Error ? error.message : 'z3 stdin write failed')
    }
  })
}

async function tryNativeIncremental(script: string, timeoutMs: number): Promise<string | undefined> {
  const session = await startProcessSession()
  if (!session) return undefined

  try {
    const answer = await evaluateOnProcess(session, script, timeoutMs)
    if (!isFatalErrorAnswer(answer)) return answer
    teardownProcessSession(session, 'z3 error response')
  } catch {
    teardownProcessSession(session, 'z3 query failed')
  }

  // Automatic single restart after crash, timeout, or fatal error frame
  const restarted = await startProcessSession()
  if (!restarted) return undefined
  try {
    return await evaluateOnProcess(restarted, script, timeoutMs)
  } catch {
    teardownProcessSession(restarted, 'z3 retry failed')
    return 'unknown'
  }
}

function freshWasmContext(z3Api: WasmSolver['Z3']): number {
  return z3Api.mk_context!(z3Api.mk_config!()) as number
}

async function loadWasmSolver(): Promise<WasmSolver | undefined> {
  if (wasmSolverPromise) return wasmSolverPromise
  wasmSolverPromise = (async () => {
    try {
      const found = createRequire(join(process.cwd(), 'noop.js')).resolve('z3-solver')
      const loaded = (await import(pathToFileURL(found).href)) as { init: () => Promise<WasmSolver> }
      return await loaded.init()
    } catch {
      return undefined
    }
  })()
  return wasmSolverPromise
}

async function evaluateOnWasm(solver: WasmSolver, context: number, text: string): Promise<string> {
  const bytes = utf8Encoder.encode(text)
  const pointer = solver.em._malloc(bytes.length + 1)
  solver.em.HEAPU8.set(bytes, pointer)
  solver.em.HEAPU8[pointer + bytes.length] = 0
  try {
    return await solver.em.async_call(() => solver.em._async_Z3_eval_smtlib2_string(context, pointer))
  } finally {
    solver.em._free(pointer)
  }
}

async function tryWasmIncremental(script: string, timeoutMs: number): Promise<string | undefined> {
  const solver = await loadWasmSolver()
  if (!solver) return undefined

  wasmContext ??= freshWasmContext(solver.Z3)
  const { body, hasInnerReset } = stripLeadingReset(script)
  const wrapped = hasInnerReset
    ? `(set-option :timeout ${timeoutMs})\n${body}\n`
    : `(set-option :timeout ${timeoutMs})\n(push 1)\n${body}\n(pop 1)\n`

  const answer = await evaluateOnWasm(solver, wasmContext, wrapped)
  if (!isFatalErrorAnswer(answer)) return answer

  solver.Z3.del_context!(wasmContext)
  wasmContext = freshWasmContext(solver.Z3)
  return evaluateOnWasm(solver, wasmContext, wrapped)
}

async function evaluateNow(script: string, timeoutMs?: number): Promise<string> {
  if (isSolverDisabled()) return 'unavailable'
  const effectiveTimeout = timeoutMs && timeoutMs > 0 ? timeoutMs : configuredTimeoutMs()

  if (!preferWasmMode()) {
    const nativeAnswer = await tryNativeIncremental(script, effectiveTimeout)
    if (nativeAnswer !== undefined) return nativeAnswer
  }

  const wasmAnswer = await tryWasmIncremental(script, effectiveTimeout)
  if (wasmAnswer !== undefined) return wasmAnswer

  if (preferWasmMode()) {
    const nativeAnswer = await tryNativeIncremental(script, effectiveTimeout)
    if (nativeAnswer !== undefined) return nativeAnswer
  }

  return 'unavailable'
}

const smtText = {
  evaluate: (text: string): Promise<string> => {
    const answer = smtQueueTail.then(() => evaluateNow(text))
    smtQueueTail = answer.catch(() => undefined)
    return answer
  },
  evaluateIncremental: (text: string, timeoutMs?: number): Promise<string> => {
    const answer = smtQueueTail.then(() => evaluateNow(text, timeoutMs))
    smtQueueTail = answer.catch(() => undefined)
    return answer
  },
  reset: (): void => {
    teardownProcessSession(processSession, 'manual reset')
    nativeBinaryMissing = false
  },
  isAvailable: async (): Promise<boolean> => {
    if (isSolverDisabled()) return false
    const probe = await smtText.evaluate('(check-sat)')
    const first = probe.trim().split('\n')[0]?.trim() ?? ''
    return first === 'sat' || first === 'unsat' || first === 'unknown'
  },
}
