// Programmatic LSP corpus gate: spawns a live `term serve language` process over
// stdio JSON-RPC, opens a representative sweep of `.term` files across the repo,
// and asserts all 5 span, symbol, and diagnostic invariants.
//
// Zero npm dependencies; runs on Node 22+ built-ins alone:
//   node --experimental-strip-types --disable-warning=ExperimentalWarning \
//     --disable-warning=MODULE_TYPELESS_PACKAGE_JSON \
//     task/term/gate/check-lsp-corpus.ts [--bin <path|node:path/to/line.js>] [--workspace <dir>]

import { spawn } from 'node:child_process'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

interface CommandSpec {
  executable: string
  prefixArguments: string[]
  label: string
}

interface LspPosition {
  line: number
  character: number
}

interface LspRange {
  start: LspPosition
  end: LspPosition
}

interface LspDiagnostic {
  range: LspRange
  severity?: number
  code?: number | string
  source?: string
  message: string
  data?: { name?: string; rule?: string; code?: string }
}

interface LspDocumentSymbol {
  name: string
  detail?: string
  kind: number
  range: LspRange
  selectionRange: LspRange
  children?: LspDocumentSymbol[]
}

interface JsonRpcPacket {
  jsonrpc?: string
  id?: number | string | null
  method?: string
  params?: Record<string, unknown>
  result?: unknown
  error?: { code: number; message: string; data?: unknown }
}

interface Violation {
  file: string
  invariant: string
  range: string
  message: string
}

interface DeclarationRange {
  name: string
  startLine: number
  endLine: number
}

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url))
const DEFAULT_WORKSPACE = path.resolve(SCRIPT_DIR, '..', '..', '..')
const REQUEST_TIMEOUT_MS = 60_000
const DEFAULT_NATIVE_DIAGNOSTIC_TIMEOUT_MS = 90_000
const DEFAULT_NODE_DIAGNOSTIC_TIMEOUT_MS = 420_000

function parseArguments(argv: string[]): {
  binOption: string
  workspace: string
  extraFiles: string[]
  onlyFiles: string[]
  maxBaseFiles: number
  strictClean: boolean
  timeoutMs: number
} {
  let binOption = ''
  let workspace = DEFAULT_WORKSPACE
  const extraFiles: string[] = []
  const onlyFiles: string[] = []
  let maxBaseFiles = 12
  let strictClean = true
  let timeoutMs = 0

  for (let index = 0; index < argv.length; index++) {
    const token = argv[index]
    if (token === '--bin' && index + 1 < argv.length) {
      binOption = argv[++index]
    } else if (token === '--workspace' && index + 1 < argv.length) {
      workspace = path.resolve(argv[++index])
    } else if (token === '--file' && index + 1 < argv.length) {
      extraFiles.push(argv[++index])
    } else if (token === '--only-file' && index + 1 < argv.length) {
      onlyFiles.push(argv[++index])
    } else if (token === '--max-base' && index + 1 < argv.length) {
      maxBaseFiles = Math.max(1, Number.parseInt(argv[++index], 10) || 12)
    } else if (token === '--timeout-ms' && index + 1 < argv.length) {
      timeoutMs = Math.max(1000, Number.parseInt(argv[++index], 10) || 0)
    } else if (token === '--allow-clean-warnings') {
      strictClean = false
    } else if (token === '--help' || token === '-h') {
      console.log(
        [
          'Usage: node --experimental-strip-types task/term/gate/check-lsp-corpus.ts [options]',
          '  --bin <path|node:path/to/line.js|server:path/to/server.js>  LSP executable',
          '  --workspace <directory>            Workspace directory (default: repo containing this script)',
          '  --file <relative-or-abs-path>      Additional .term file to verify (repeatable)',
          '  --only-file <relative-or-abs-path> Restrict corpus strictly to these files (repeatable)',
          '  --max-base <n>                     Max files sampled from deck/base/code (default: 12)',
          '  --timeout-ms <ms>                  Per-file publishDiagnostics timeout in ms',
        ].join('\n'),
      )
      process.exit(0)
    }
  }

  return { binOption, workspace, extraFiles, onlyFiles, maxBaseFiles, strictClean, timeoutMs }
}

function resolveCommand(binOption: string, workspace: string): CommandSpec {
  if (binOption.startsWith('server:')) {
    const scriptPath = path.resolve(binOption.slice('server:'.length))
    return {
      executable: process.execPath,
      prefixArguments: [scriptPath],
      label: `node ${scriptPath}`,
    }
  }
  if (binOption.startsWith('node:')) {
    const scriptPath = path.resolve(binOption.slice('node:'.length))
    return {
      executable: process.execPath,
      prefixArguments: [scriptPath, 'serve', 'language'],
      label: `node ${scriptPath} serve language`,
    }
  }
  if (binOption !== '') {
    const resolved = path.resolve(binOption)
    if (resolved.endsWith('.js') || resolved.endsWith('.mjs')) {
      return {
        executable: process.execPath,
        prefixArguments: [resolved, 'serve', 'language'],
        label: `node ${resolved} serve language`,
      }
    }
    return {
      executable: resolved,
      prefixArguments: ['serve', 'language'],
      label: `${resolved} serve language`,
    }
  }
  const localLine = path.join(workspace, 'host', 'line.js')
  if (existsSync(localLine)) {
    return {
      executable: process.execPath,
      prefixArguments: [localLine, 'serve', 'language'],
      label: `node ${localLine} serve language`,
    }
  }
  const frontTerm = path.join(os.homedir(), '.base', '@term', 'code', 'front', 'term')
  if (existsSync(frontTerm)) {
    return {
      executable: frontTerm,
      prefixArguments: ['serve', 'language'],
      label: `${frontTerm} serve language`,
    }
  }
  return {
    executable: 'term',
    prefixArguments: ['serve', 'language'],
    label: 'term serve language',
  }
}

function listTermFiles(directory: string, limit?: number): string[] {
  if (!existsSync(directory)) {
    return []
  }
  const entries = readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.term'))
    .map((entry) => path.join(directory, entry.name))
    .sort()
  return typeof limit === 'number' ? entries.slice(0, limit) : entries
}

function collectCorpusFiles(
  workspace: string,
  extraFiles: string[],
  maxBaseFiles: number,
): string[] {
  const seen = new Set<string>()
  const ordered: string[] = []
  const add = (filePath: string) => {
    const resolved = path.resolve(workspace, filePath)
    if (existsSync(resolved) && !seen.has(resolved)) {
      seen.add(resolved)
      ordered.push(resolved)
    }
  }

  add('test/dev/serving.term')
  add('test/dev/daemon-cli.term')
  for (const filePath of listTermFiles(path.join(workspace, 'test', 'dev'))) {
    add(filePath)
  }
  for (const filePath of listTermFiles(path.join(workspace, 'deck', 'base', 'code'), maxBaseFiles)) {
    add(filePath)
  }
  for (const filePath of listTermFiles(path.join(workspace, 'deck', 'compiler', 'code', 'parser'))) {
    add(filePath)
  }
  for (const filePath of listTermFiles(path.join(workspace, 'deck', 'cli', 'code', 'line'))) {
    add(filePath)
  }
  for (const extra of extraFiles) {
    add(extra)
  }
  return ordered
}

class LspClient {
  private child: ChildProcessWithoutNullStreams
  private buffer: Buffer = Buffer.alloc(0)
  private nextId = 1
  private pending = new Map<
    number,
    {
      resolve: (value: unknown) => void
      reject: (error: Error) => void
      timer: NodeJS.Timeout
    }
  >()
  private diagnosticsByUri = new Map<string, LspDiagnostic[]>()
  private diagnosticWaiters = new Map<
    string,
    Array<{ resolve: (items: LspDiagnostic[]) => void; timer: NodeJS.Timeout }>
  >()
  private stderrChunks: string[] = []
  private exited = false

  constructor(command: CommandSpec, workspace: string) {
    this.child = spawn(command.executable, command.prefixArguments, {
      cwd: workspace,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env },
    })
    this.child.stdout.on('data', (chunk: Buffer) => this.onStdout(chunk))
    this.child.stderr.on('data', (chunk: Buffer) => {
      this.stderrChunks.push(chunk.toString('utf8'))
    })
    this.child.on('exit', (code, signal) => {
      this.exited = true
      const reason = `LSP exited early (code=${code}, signal=${signal}): ${this.stderrChunks.join('').slice(-500)}`
      for (const entry of this.pending.values()) {
        clearTimeout(entry.timer)
        entry.reject(new Error(reason))
      }
      this.pending.clear()
      for (const waiters of this.diagnosticWaiters.values()) {
        for (const waiter of waiters) {
          clearTimeout(waiter.timer)
          waiter.resolve([])
        }
      }
      this.diagnosticWaiters.clear()
    })
  }

  private onStdout(chunk: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, chunk])
    while (true) {
      const headerEnd = this.buffer.indexOf('\r\n\r\n')
      if (headerEnd === -1) {
        return
      }
      const headerText = this.buffer.subarray(0, headerEnd).toString('ascii')
      const match = /content-length:\s*(\d+)/i.exec(headerText)
      if (!match) {
        this.buffer = this.buffer.subarray(headerEnd + 4)
        continue
      }
      const contentLength = Number.parseInt(match[1], 10)
      const totalLength = headerEnd + 4 + contentLength
      if (this.buffer.length < totalLength) {
        return
      }
      const payloadText = this.buffer.subarray(headerEnd + 4, totalLength).toString('utf8')
      this.buffer = this.buffer.subarray(totalLength)
      let packet: JsonRpcPacket
      try {
        packet = JSON.parse(payloadText) as JsonRpcPacket
      } catch {
        continue
      }
      this.handlePacket(packet)
    }
  }

  private handlePacket(packet: JsonRpcPacket): void {
    if (typeof packet.id === 'number' && this.pending.has(packet.id)) {
      const entry = this.pending.get(packet.id)!
      this.pending.delete(packet.id)
      clearTimeout(entry.timer)
      if (packet.error) {
        entry.reject(new Error(`LSP error ${packet.error.code}: ${packet.error.message}`))
      } else {
        entry.resolve(packet.result)
      }
      return
    }
    if (packet.method === 'textDocument/publishDiagnostics' && packet.params) {
      const uri = String(packet.params.uri ?? '')
      const diagnostics = Array.isArray(packet.params.diagnostics)
        ? (packet.params.diagnostics as LspDiagnostic[])
        : []
      this.diagnosticsByUri.set(uri, diagnostics)
      const waiters = this.diagnosticWaiters.get(uri)
      if (waiters && waiters.length > 0) {
        this.diagnosticWaiters.delete(uri)
        for (const waiter of waiters) {
          clearTimeout(waiter.timer)
          waiter.resolve(diagnostics)
        }
      }
    }
  }

  private writeMessage(message: Record<string, unknown>): void {
    const body = JSON.stringify(message)
    const header = `Content-Length: ${Buffer.byteLength(body, 'utf8')}\r\n\r\n`
    this.child.stdin.write(header + body, 'utf8')
  }

  request(method: string, params: Record<string, unknown>): Promise<unknown> {
    if (this.exited) {
      return Promise.reject(new Error(`LSP already exited before request ${method}`))
    }
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`LSP request timed out (${REQUEST_TIMEOUT_MS}ms): ${method}`))
      }, REQUEST_TIMEOUT_MS)
      this.pending.set(id, { resolve, reject, timer })
      this.writeMessage({ jsonrpc: '2.0', id, method, params })
    })
  }

  notify(method: string, params: Record<string, unknown>): void {
    if (!this.exited) {
      this.writeMessage({ jsonrpc: '2.0', method, params })
    }
  }

  openAndWaitDiagnostics(
    uri: string,
    text: string,
    diagnosticTimeoutMs: number,
  ): Promise<LspDiagnostic[]> {
    this.diagnosticsByUri.delete(uri)
    const waitPromise = new Promise<LspDiagnostic[]>((resolve, reject) => {
      const timer = setTimeout(() => {
        const list = this.diagnosticWaiters.get(uri) ?? []
        this.diagnosticWaiters.set(
          uri,
          list.filter((entry) => entry.timer !== timer),
        )
        const stderrTail = this.stderrChunks.join('').slice(-500).trim()
        const detail = stderrTail !== '' ? ` (stderr: ${stderrTail})` : ''
        reject(
          new Error(
            `Timed out waiting ${diagnosticTimeoutMs}ms for publishDiagnostics on ${uri}${detail}`,
          ),
        )
      }, diagnosticTimeoutMs)
      const list = this.diagnosticWaiters.get(uri) ?? []
      list.push({ resolve, timer })
      this.diagnosticWaiters.set(uri, list)
    })
    this.notify('textDocument/didOpen', {
      textDocument: {
        uri,
        languageId: 'term',
        version: 1,
        text,
      },
    })
    return waitPromise
  }

  async close(): Promise<void> {
    if (this.exited) {
      return
    }
    try {
      await this.request('shutdown', {})
    } catch {
      // ignore shutdown race
    }
    this.notify('exit', {})
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        this.child.kill('SIGKILL')
        resolve()
      }, 2000)
      this.child.once('exit', () => {
        clearTimeout(timer)
        resolve()
      })
    })
  }
}

function formatRange(range: LspRange | undefined): string {
  if (!range || !range.start || !range.end) {
    return '<missing>'
  }
  return `${range.start.line}:${range.start.character}-${range.end.line}:${range.end.character}`
}

function isPositionBefore(left: LspPosition, right: LspPosition): boolean {
  return left.line < right.line || (left.line === right.line && left.character < right.character)
}

function checkRangeValid(
  file: string,
  label: string,
  range: LspRange | undefined,
  lineCount: number,
  violations: Violation[],
): boolean {
  if (!range || !range.start || !range.end) {
    violations.push({
      file,
      invariant: 'bounds',
      range: '<missing>',
      message: `${label} is missing range coordinates`,
    })
    return false
  }
  let valid = true
  if (
    range.start.line < 0 ||
    range.end.line < 0 ||
    range.start.line >= lineCount ||
    range.end.line >= lineCount
  ) {
    violations.push({
      file,
      invariant: '1-bounds',
      range: formatRange(range),
      message: `${label} line out of bounds (file has ${lineCount} lines)`,
    })
    valid = false
  }
  if (isPositionBefore(range.end, range.start)) {
    violations.push({
      file,
      invariant: '2-non-inverted',
      range: formatRange(range),
      message: `${label} has inverted range (end precedes start)`,
    })
    valid = false
  }
  return valid
}

function scanTopLevelDeclarations(lines: string[]): Map<string, DeclarationRange> {
  const declarations: DeclarationRange[] = []
  const headerPattern = /^(?:task|form|mask|rule|claim|theorem|host|bind|view)\s+([a-zA-Z0-9_-]+)/

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    const match = headerPattern.exec(line)
    if (match) {
      declarations.push({
        name: match[1],
        startLine: index,
        endLine: lines.length - 1,
      })
    }
  }
  for (let index = 0; index < declarations.length; index++) {
    if (index + 1 < declarations.length) {
      declarations[index].endLine = declarations[index + 1].startLine - 1
    }
  }
  const map = new Map<string, DeclarationRange>()
  for (const decl of declarations) {
    if (!map.has(decl.name)) {
      map.set(decl.name, decl)
    }
  }
  return map
}

function verifySymbols(
  file: string,
  symbols: LspDocumentSymbol[],
  lines: string[],
  violations: Violation[],
): number {
  let count = 0
  const walk = (list: LspDocumentSymbol[]) => {
    for (const symbol of list) {
      count++
      const rangeOk = checkRangeValid(
        file,
        `symbol(${symbol.name}).range`,
        symbol.range,
        lines.length,
        violations,
      )
      const selectOk = checkRangeValid(
        file,
        `symbol(${symbol.name}).selectionRange`,
        symbol.selectionRange,
        lines.length,
        violations,
      )
      if (rangeOk && selectOk) {
        if (
          isPositionBefore(symbol.selectionRange.start, symbol.range.start) ||
          isPositionBefore(symbol.range.end, symbol.selectionRange.end)
        ) {
          violations.push({
            file,
            invariant: '2-selection-inside-range',
            range: `${formatRange(symbol.selectionRange)} outside ${formatRange(symbol.range)}`,
            message: `symbol "${symbol.name}" selectionRange is not contained in range`,
          })
        }
        const selectLine = lines[symbol.selectionRange.start.line] ?? ''
        if (symbol.name !== '' && !selectLine.includes(symbol.name)) {
          violations.push({
            file,
            invariant: '3-symbol-name-on-line',
            range: formatRange(symbol.selectionRange),
            message: `symbol "${symbol.name}" not found on line ${symbol.selectionRange.start.line}: ${selectLine.trim()}`,
          })
        }
      }
      if (Array.isArray(symbol.children) && symbol.children.length > 0) {
        walk(symbol.children)
      }
    }
  }
  walk(symbols)
  return count
}

function verifyDiagnostics(
  file: string,
  diagnostics: LspDiagnostic[],
  lines: string[],
  declarations: Map<string, DeclarationRange>,
  strictClean: boolean,
  violations: Violation[],
): void {
  for (const diagnostic of diagnostics) {
    const label = `diagnostic(${diagnostic.source ?? 'term'}:${diagnostic.code ?? '?'})`
    checkRangeValid(file, label, diagnostic.range, lines.length, violations)

    const diagName = diagnostic.data?.name ?? ''
    const isTermination =
      diagnostic.code === 14 || diagnostic.code === '14' || diagName === 'non-terminating'

    // Invariant 5a: zero term(14) diagnostics spanning more than 1 line
    if (isTermination && diagnostic.range.start.line !== diagnostic.range.end.line) {
      violations.push({
        file,
        invariant: '5-term14-single-line',
        range: formatRange(diagnostic.range),
        message: `term(14) spans ${diagnostic.range.end.line - diagnostic.range.start.line + 1} lines: ${diagnostic.message.split('\n')[0]}`,
      })
    }

    // Invariant 5b: zero false-positive unknown-name or compiler-fault errors on clean repo files
    if (
      strictClean &&
      (diagnostic.severity ?? 1) === 1 &&
      (diagName === 'unknown-name' ||
        diagName === 'compiler-fault' ||
        diagnostic.message.includes('unknown-name') ||
        diagnostic.message.includes('compiler-fault'))
    ) {
      violations.push({
        file,
        invariant: '5-clean-repo-file',
        range: formatRange(diagnostic.range),
        message: `unexpected ${diagName || 'error'}: ${diagnostic.message.split('\n')[0]}`,
      })
    }

    // Invariant 4: if a termination diagnostic names a top-level declaration `"foo"` as
    // its subject (`"foo" contains a loop...` or `"foo" calls...`), it must land inside
    // that declaration's true line range in the file (never on comments/imports above it)
    const firstLine = diagnostic.message.split('\n')[0] ?? ''
    const subjectMatch = /^"([a-zA-Z0-9_-]+)"/.exec(firstLine)
    if (isTermination && subjectMatch) {
      const subjectName = subjectMatch[1]
      const declaration = declarations.get(subjectName)
      if (declaration) {
        const line = diagnostic.range.start.line
        if (line < declaration.startLine || line > declaration.endLine) {
          violations.push({
            file,
            invariant: '4-diagnostic-in-declaration',
            range: formatRange(diagnostic.range),
            message: `diagnostic naming "${subjectName}" landed on line ${line}, outside declaration lines ${declaration.startLine}..${declaration.endLine}`,
          })
        }
      }
    }
  }
}

async function main(): Promise<void> {
  const options = parseArguments(process.argv.slice(2))
  const command = resolveCommand(options.binOption, options.workspace)
  const files =
    options.onlyFiles.length > 0
      ? options.onlyFiles
          .map((filePath) => path.resolve(options.workspace, filePath))
          .filter((filePath) => existsSync(filePath))
      : collectCorpusFiles(options.workspace, options.extraFiles, options.maxBaseFiles)

  if (files.length === 0) {
    console.error(`No corpus .term files found under ${options.workspace}`)
    process.exit(1)
  }

  const diagnosticTimeoutMs =
    options.timeoutMs > 0
      ? options.timeoutMs
      : command.executable === process.execPath
        ? DEFAULT_NODE_DIAGNOSTIC_TIMEOUT_MS
        : DEFAULT_NATIVE_DIAGNOSTIC_TIMEOUT_MS

  console.log(`check-lsp-corpus: ${command.label}`)
  console.log(`workspace: ${options.workspace} (${files.length} files, timeout=${diagnosticTimeoutMs}ms)`)

  const client = new LspClient(command, options.workspace)
  const violations: Violation[] = []
  let totalDiagnostics = 0
  let totalSymbols = 0

  try {
    await client.request('initialize', {
      processId: process.pid,
      rootUri: pathToFileURL(options.workspace).href,
      capabilities: {},
    })
    client.notify('initialized', {})

    for (const filePath of files) {
      const relative = path.relative(options.workspace, filePath)
      const content = readFileSync(filePath, 'utf8')
      const lines = content.split('\n')
      const uri = pathToFileURL(filePath).href
      const declarations = scanTopLevelDeclarations(lines)

      const beforeViolations = violations.length
      const diagnostics = await client.openAndWaitDiagnostics(uri, content, diagnosticTimeoutMs)
      const symbolResult = await client.request('textDocument/documentSymbol', {
        textDocument: { uri },
      })
      const symbols = Array.isArray(symbolResult) ? (symbolResult as LspDocumentSymbol[]) : []

      totalDiagnostics += diagnostics.length
      verifyDiagnostics(relative, diagnostics, lines, declarations, options.strictClean, violations)
      const symbolCount = verifySymbols(relative, symbols, lines, violations)
      totalSymbols += symbolCount

      client.notify('textDocument/didClose', { textDocument: { uri } })

      const fileViolations = violations.length - beforeViolations
      const mark = fileViolations === 0 ? 'PASS' : 'FAIL'
      console.log(
        `  [${mark}] ${relative} (${lines.length} lines, ${symbolCount} symbols, ${diagnostics.length} diagnostics${fileViolations > 0 ? `, ${fileViolations} violations` : ''})`,
      )
    }
  } finally {
    await client.close()
  }

  console.log(
    `\nSummary: ${files.length} files, ${totalSymbols} symbols, ${totalDiagnostics} diagnostics, ${violations.length} violations`,
  )

  if (violations.length > 0) {
    console.error('\nViolations:')
    for (const violation of violations) {
      console.error(
        `  - [${violation.invariant}] ${violation.file} @ ${violation.range}: ${violation.message}`,
      )
    }
    process.exit(1)
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.stack ?? error.message : String(error))
  process.exit(1)
})
