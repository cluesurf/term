export interface HostRange {
  start: { line: number; character: number }
  end: { line: number; character: number }
}

export interface HostCache {
  state: unknown
  isClean?: (file: string) => boolean
}

export interface HostBuiltResult {
  diagnostics?: unknown
  program?: unknown
  warnings?: unknown
  closureKey?: unknown
}

export interface HostDocumentAnswer {
  form: string
  answer?: { result?: unknown }
}

export interface HostGraph {
  session?: {
    parsed?: {
      kept?:
        | Map<string, { text?: string; result?: { tree?: unknown } }>
        | Record<string, { text?: string; result?: { tree?: unknown } } | undefined>
    }
  }
}

export interface HostLintFinding {
  code: string
  severity: string
  message: string
  fix?: unknown
}

export interface HostDiagnostic {
  span: { file?: string }
  file?: string
  severity?: string
  name?: unknown
  message?: unknown
  [key: string]: unknown
}

export interface HostServerOptions {
  resolve?: unknown
  send?: (message: unknown) => void
  debounce?: number
}

export interface HostWorkspaceCallbacks {
  textOf: (file: string) => unknown
  readersOf: (file: string) => unknown
  resolverOf: (root: string) => unknown
}

export interface HostReaders {
  role?: string
  lean?: boolean
}

const HINT_LINT_CODES = new Set([
  'L008',
  'L018',
  'L023',
  'L025',
  'L026',
  'L033',
  'L034',
])

// ---- shared primitives ----

export function noValue(): undefined {
  return undefined
}

export function isDefined(value: unknown): boolean {
  return value !== undefined
}

export function isTruthy(value: unknown): boolean {
  return Boolean(value)
}

export function isSame(one: unknown, other: unknown): boolean {
  return one === other
}

export function optionField(
  options: Record<string, unknown> | undefined | null,
  name: string,
): unknown {
  return options?.[name]
}

export function callOneText(fn: (file: string) => unknown, file: string): unknown {
  return fn(file)
}

// ---- compile cache helpers ----

export function cacheStateOf(cache: HostCache): unknown {
  return cache.state
}

export function cacheHasState(cache: HostCache | undefined | null): boolean {
  return Boolean(cache && cache.state)
}

export function cacheCleanAt(cache: HostCache, file: string): boolean {
  return (cache.isClean ?? (() => true))(file)
}

// ---- language-server host helpers ----

export function normalizeServerOptions(given: unknown): Record<string, unknown> {
  if (typeof given === 'function') {
    return { resolve: given }
  }
  return (given as Record<string, unknown> | null | undefined) ?? {}
}

export function optionResolve(options: HostServerOptions): unknown {
  return options.resolve
}

export function readersAnswer(
  roles: ((file: string) => string | undefined) | undefined | null,
  leans: ((file: string) => boolean | undefined) | undefined | null,
  file: string,
): { role: string | undefined; lean: boolean } {
  return {
    role: roles?.(file) ?? undefined,
    lean: leans?.(file) ?? false,
  }
}

export function workspaceHost(
  texts: (file: string) => unknown,
  readers: (file: string) => unknown,
  resolvers: (root: string) => unknown,
): HostWorkspaceCallbacks {
  return {
    textOf: texts,
    readersOf: readers,
    resolverOf: resolvers,
  }
}

export function callResolver(
  resolve: (importPath: string, origin: string, how?: unknown) => unknown,
  importPath: string,
  origin: string,
  how: unknown,
): unknown {
  return resolve(importPath, origin, how)
}

export function callResolverTwo(
  resolve: (importPath: string, origin: string) => unknown,
  importPath: string,
  origin: string,
): unknown {
  return resolve(importPath, origin)
}

export function sourceFile(found: { file: string }): string {
  return found.file
}

export function clearTimer(timer: ReturnType<typeof setTimeout>): void {
  clearTimeout(timer)
}

// ---- package-index host helpers ----

export function hostTextOf(host: HostWorkspaceCallbacks, file: string): unknown {
  return host.textOf(file)
}

export function hostReadersOf(host: HostWorkspaceCallbacks, file: string): unknown {
  return host.readersOf(file)
}

export function hostResolverOf(host: HostWorkspaceCallbacks, root: string): unknown {
  return host.resolverOf(root)
}

export function readersRole(readers: HostReaders): string {
  return readers.role ?? ''
}

export function readersRoleRaw(readers: HostReaders): string | undefined {
  return readers.role ?? undefined
}

export function readersLean(readers: HostReaders): boolean {
  return Boolean(readers.lean)
}

export function resolveFile(
  resolve: (importPath: string, origin: string) => { file?: string } | undefined | null,
  importPath: string,
  origin: string,
): string {
  return resolve(importPath, origin)?.file ?? ''
}

export function itemAt<T>(items: readonly T[], index: number): T | undefined {
  return items[index]
}

// ---- document/analysis host helpers ----

export function roleAnswer(
  roles: ((file: string) => unknown) | undefined | null,
  file: string,
): unknown {
  return roles?.(file) ?? undefined
}

export function leanAnswer(
  leans: ((file: string) => boolean | undefined) | undefined | null,
  file: string,
): boolean {
  return leans?.(file) ?? true
}

export function documentAsk(
  file: string,
  body: string,
  resolve: unknown,
): Record<string, unknown> {
  return {
    mode: 'document',
    file,
    platform: 'node',
    precomputed: undefined,
    explain: undefined,
    text: body,
    hasText: true,
    env: '',
    keepProgram: true,
    resolve,
  }
}

export function answerResult(answer: HostDocumentAnswer): unknown {
  return answer.form === 'document-built' ? answer.answer?.result : undefined
}

export function failedResult(built: HostBuiltResult): Record<string, unknown> {
  return { ok: false, diagnostics: built.diagnostics }
}

export function builtResult(built: HostBuiltResult): Record<string, unknown> {
  return {
    ok: true,
    program: built.program,
    typescript: '',
    warnings: built.warnings,
  }
}

export function builtClosureKey(built: HostBuiltResult | undefined | null): string {
  return String(built?.closureKey ?? '')
}

export function cachedBuiltResult(
  program: unknown,
  warnings: unknown,
): Record<string, unknown> {
  return {
    ok: true,
    program,
    typescript: '',
    warnings: warnings ?? [],
  }
}

export function graphCachedTree(
  graph: HostGraph | undefined | null,
  file: string,
  body: string,
): unknown {
  const kept = graph?.session?.parsed?.kept
  const hit = kept instanceof Map ? kept.get(file) : kept?.[file]
  return hit && hit.text === body && hit.result?.tree ? hit.result.tree : undefined
}

export function readerOptions(role: unknown, lean: boolean): { role: unknown; lean: boolean } {
  return { role, lean }
}

export function faultMessage(fault: unknown): string {
  const record = fault as { message?: unknown } | null | undefined
  return `the compiler failed on this file: ${record?.message ?? String(fault)}`
}

export function lintDiagnostic(
  finding: HostLintFinding,
  range: HostRange,
): Record<string, unknown> {
  const severity = HINT_LINT_CODES.has(finding.code)
    ? 4
    : finding.severity === 'error'
      ? 1
      : finding.severity === 'warning'
        ? 2
        : 3
  return {
    range,
    severity,
    code: finding.code,
    source: 'term lint',
    message: finding.message,
    ...(finding.code === 'L008' ? { tags: [1] } : {}),
    ...(finding.fix ? { data: { fix: true } } : {}),
  }
}

export function diagnosticFile(found: HostDiagnostic): string {
  return found.span.file || found.file || ''
}

export function isError(found: HostDiagnostic): boolean {
  return found.severity === 'error'
}

export function placedHere(
  lsp: Record<string, unknown>,
  range: HostRange,
  name: unknown,
  fixes: unknown,
): Record<string, unknown> {
  return {
    ...lsp,
    range,
    data: { name, fixes },
  }
}

export function placedOnLoad(
  lsp: Record<string, unknown>,
  line: number,
  width: number,
  message: string,
  name: unknown,
  related: boolean,
  uri: string,
  range: HostRange,
  detail: unknown,
): Record<string, unknown> {
  return {
    ...lsp,
    range: {
      start: { line, character: 0 },
      end: { line, character: width },
    },
    message,
    data: { name },
    ...(related
      ? {
          relatedInformation: [
            {
              location: { uri, range },
              message: detail,
            },
          ],
        }
      : {}),
  }
}

export function publishParameters(
  uri: string,
  version: unknown,
  diagnostics: unknown,
): Record<string, unknown> {
  return { uri, version, diagnostics }
}

export function isDeferred(options: HostServerOptions): boolean {
  return options.send !== undefined && (options.debounce ?? 0) > 0
}

export function startTimer(
  run: () => void,
  options: HostServerOptions,
): ReturnType<typeof setTimeout> {
  return setTimeout(run, options.debounce ?? 0)
}

export function sendMessage(options: HostServerOptions, message: unknown): void {
  options.send?.(message)
}

export function problemText(problem: unknown): string {
  const record = problem as { message?: unknown } | null | undefined
  return String(record?.message ?? problem)
}

export function linesLength(items: readonly unknown[]): number {
  return items.length
}

export function diagnosticName(found: HostDiagnostic | undefined | null): string {
  return typeof found?.name === 'string' ? found.name : ''
}

export function diagnosticMessage(found: HostDiagnostic | undefined | null): string {
  return typeof found?.message === 'string' ? found.message : ''
}

export function withDiagnosticHint(
  found: Record<string, unknown>,
  hint: string,
): Record<string, unknown> {
  return { ...found, hint }
}
