import * as childProcess from 'node:child_process'
import * as crypto from 'node:crypto'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'

export interface VscodeDisposable {
  dispose(): unknown
}

export interface VscodeUri {
  scheme: string
  authority: string
  path: string
  query: string
  fsPath: string
  toString(): string
}

export interface VscodePosition {
  line: number
  character: number
}

export interface VscodeRange {
  start: VscodePosition
  end: VscodePosition
}

export interface VscodeSelection {
  active: VscodePosition
}

export interface VscodeTextDocument {
  uri: VscodeUri
  languageId: string
  isClosed: boolean
  lineCount: number
  getText(): string
}

export interface VscodeTextEditorEdit {
  insert(location: VscodePosition, value: string): void
}

export interface VscodeTextEditor {
  document: VscodeTextDocument
  selection: VscodeSelection
  edit(callback: (editBuilder: VscodeTextEditorEdit) => void): Thenable<boolean>
  revealRange(range: VscodeRange, revealType?: number): void
}

export interface VscodeOutputChannel extends VscodeDisposable {
  show(preserveFocus?: boolean): void
}

export interface VscodeStatusBarItem extends VscodeDisposable {
  text: string
  tooltip: string
  command: string
  show(): void
  hide(): void
}

export interface VscodeTerminal {
  name: string
  show(preserveFocus?: boolean): void
  sendText(text: string, addNewLine?: boolean): void
}

export interface VscodeWebview {
  html: string
  onDidReceiveMessage(listener: (message: unknown) => void): VscodeDisposable
}

export interface VscodeWebviewPanel extends VscodeDisposable {
  webview: VscodeWebview
  reveal(viewColumn?: number, preserveFocus?: boolean): void
  onDidDispose(listener: () => void): VscodeDisposable
}

export interface VscodeWorkspaceFolder {
  uri: VscodeUri
}

export interface VscodeWorkspaceConfiguration {
  get<T>(section: string, defaultValue: T): T
}

export interface VscodeConfigurationChangeEvent {
  affectsConfiguration(section: string): boolean
}

export interface VscodeExtensionContext {
  subscriptions: VscodeDisposable[]
  asAbsolutePath(relativePath: string): string
}

export interface VscodeFileSystemWatcher extends VscodeDisposable {
  onDidCreate(listener: (uri: VscodeUri) => void): VscodeDisposable
  onDidDelete(listener: (uri: VscodeUri) => void): VscodeDisposable
}

export interface VscodeEventEmitter<T> extends VscodeDisposable {
  event: unknown
  fire(data: T): void
}

export interface VscodeCancellationToken {
  isCancellationRequested: boolean
  onCancellationRequested(listener: () => void): VscodeDisposable
}

export interface VscodeTestItemCollection {
  size: number
  get(id: string): VscodeTestItem | undefined
  add(item: VscodeTestItem): void
  delete(id: string): void
  replace(items: readonly VscodeTestItem[]): void
  forEach(callback: (item: VscodeTestItem) => void): void
}

export interface VscodeTestItem {
  id: string
  label: string
  uri?: VscodeUri
  range?: VscodeRange
  children: VscodeTestItemCollection
}

export interface VscodeTestRunRequest {
  include?: readonly VscodeTestItem[]
  exclude?: readonly VscodeTestItem[]
}

export interface VscodeTestRun {
  enqueued(test: VscodeTestItem): void
  started(test: VscodeTestItem): void
  passed(test: VscodeTestItem, duration?: number): void
  failed(test: VscodeTestItem, message: unknown, duration?: number): void
  appendOutput(output: string): void
  end(): void
}

export interface VscodeTestController extends VscodeDisposable {
  items: VscodeTestItemCollection
  resolveHandler?: (item: VscodeTestItem | undefined) => Promise<void> | void
  refreshHandler?: () => Promise<void> | void
  createTestItem(id: string, label: string, uri?: VscodeUri): VscodeTestItem
  createTestRun(request: VscodeTestRunRequest): VscodeTestRun
  createRunProfile(
    label: string,
    kind: number,
    runHandler: (request: VscodeTestRunRequest, token: VscodeCancellationToken) => Promise<void> | void,
    isDefault?: boolean,
  ): VscodeDisposable
}

export interface VscodeDebugConfiguration {
  type?: string
  request?: string
  name?: string
  program?: string
  cwd?: string
  stopOnEntry?: boolean
  target?: string
  [key: string]: unknown
}

export interface VscodeDebugSession {
  configuration?: VscodeDebugConfiguration
  workspaceFolder?: VscodeWorkspaceFolder
}

export interface VscodeQuickPickItem {
  label: string
  description: string
  target: string
  extension: string
  languageId: string
}

export interface VscodeModule {
  StatusBarAlignment: { Right: number }
  ViewColumn: { One: number; Beside: number }
  TextEditorRevealType: { InCenterIfOutsideViewport: number }
  TestRunProfileKind: { Run: number }
  Uri: {
    parse(value: string): VscodeUri
    file(filePath: string): VscodeUri
    from(components: { scheme: string; authority?: string; path?: string; query?: string }): VscodeUri
  }
  Position: new (line: number, character: number) => VscodePosition
  Range: new (
    startOrLine: VscodePosition | number,
    endOrCharacter: VscodePosition | number,
    endLine?: number,
    endCharacter?: number,
  ) => VscodeRange
  Selection: new (anchor: VscodePosition, active: VscodePosition) => VscodeSelection
  EventEmitter: new <T>() => VscodeEventEmitter<T>
  DebugAdapterExecutable: new (
    command: string,
    args?: string[],
    options?: { cwd?: string },
  ) => unknown
  TestMessage: new (message: string) => unknown
  env: {
    clipboard: {
      writeText(value: string): Thenable<void>
    }
  }
  workspace: {
    workspaceFolders?: readonly VscodeWorkspaceFolder[]
    textDocuments: readonly VscodeTextDocument[]
    getConfiguration(section: string): VscodeWorkspaceConfiguration
    registerTextDocumentContentProvider(scheme: string, provider: unknown): VscodeDisposable
    openTextDocument(uri: VscodeUri): Thenable<VscodeTextDocument>
    onDidOpenTextDocument(listener: (document: VscodeTextDocument) => void): VscodeDisposable
    onDidChangeTextDocument(
      listener: (event: { document: VscodeTextDocument }) => void,
    ): VscodeDisposable
    onDidSaveTextDocument(listener: (document: VscodeTextDocument) => void): VscodeDisposable
    onDidCloseTextDocument(listener: (document: VscodeTextDocument) => void): VscodeDisposable
    onDidDeleteFiles(listener: (event: { files?: readonly VscodeUri[] }) => void): VscodeDisposable
    onDidChangeConfiguration(
      listener: (event: VscodeConfigurationChangeEvent) => void,
    ): VscodeDisposable
    asRelativePath(pathOrUri: VscodeUri | string, includeWorkspaceFolder?: boolean): string
    findFiles(include: string, exclude?: string, maxResults?: number): Thenable<VscodeUri[]>
  }
  window: {
    activeTextEditor?: VscodeTextEditor
    visibleTextEditors: readonly VscodeTextEditor[]
    terminals: readonly VscodeTerminal[]
    createOutputChannel(name: string): VscodeOutputChannel
    createStatusBarItem(alignment: number, priority?: number): VscodeStatusBarItem
    createTerminal(name: string): VscodeTerminal
    createWebviewPanel(
      viewType: string,
      title: string,
      showOptions: { viewColumn: number; preserveFocus?: boolean },
      options?: {
        enableScripts?: boolean
        enableFindWidget?: boolean
        retainContextWhenHidden?: boolean
      },
    ): VscodeWebviewPanel
    onDidChangeActiveTextEditor(
      listener: (editor: VscodeTextEditor | undefined) => void,
    ): VscodeDisposable
    onDidChangeTextEditorSelection(listener: () => void): VscodeDisposable
    showErrorMessage(message: string, ...items: string[]): Thenable<string | undefined>
    showInformationMessage(message: string, ...items: string[]): Thenable<string | undefined>
    showQuickPick<T extends VscodeQuickPickItem>(
      items: readonly T[],
      options: { placeHolder: string },
    ): Thenable<T | undefined>
    showTextDocument(
      document: VscodeTextDocument,
      options: { viewColumn: number; preserveFocus?: boolean; preview?: boolean },
    ): Thenable<VscodeTextEditor>
  }
  languages: {
    setTextDocumentLanguage(
      document: VscodeTextDocument,
      languageId: string,
    ): Thenable<VscodeTextDocument>
  }
  commands: {
    registerCommand(command: string, callback: (...parameters: unknown[]) => unknown): VscodeDisposable
    executeCommand(command: string, ...parameters: unknown[]): Thenable<unknown>
  }
  debug: {
    registerDebugConfigurationProvider(debugType: string, provider: unknown): VscodeDisposable
    registerDebugAdapterDescriptorFactory(debugType: string, factory: unknown): VscodeDisposable
  }
  tests: {
    createTestController(id: string, label: string): VscodeTestController
  }
}

export interface VscodeLanguageClient {
  start(): Promise<void>
  stop(): Promise<void>
  onDidChangeState(listener: (event: { newState: number }) => void): VscodeDisposable
  sendRequest<T = unknown>(method: string, params: unknown): Promise<T>
}

export interface LanguageClientModule {
  TransportKind: { stdio: number }
  LanguageClient: new (
    id: string,
    name: string,
    serverOptions: unknown,
    clientOptions: unknown,
  ) => VscodeLanguageClient
}

export interface EmitPreviewController {
  refreshAll(): void
}

interface Thenable<T> {
  then<R1 = T, R2 = never>(
    onfulfilled?: ((value: T) => R1 | Thenable<R1>) | null,
    onrejected?: ((reason: unknown) => R2 | Thenable<R2>) | null,
  ): Thenable<R1 | R2>
}

interface ResolvedCli {
  command: string
  prefixArguments: string[]
}

interface ParsedTestBlock {
  name: string
  startLine: number
  endLine: number
  endColumn: number
}

interface EmitReply {
  error?: unknown
  code?: unknown
}

interface ProofStateReply {
  html?: unknown
}

interface ProofPanelMessage {
  type?: unknown
  text?: unknown
  line?: unknown
  tactic?: unknown
}

function isTermLanguageId(languageId: unknown): boolean {
  return languageId === 'fate' || languageId === 'term' || languageId === 'tree'
}

function termBinaryNames(): string[] {
  return process.platform === 'win32'
    ? ['fate.exe', 'fate.cmd', 'term.exe', 'term.cmd']
    : ['fate', 'term']
}

function findProjectDirectory(startPath: string, fallback: string): string {
  if (!startPath) {
    return fallback
  }
  let current = startPath
  try {
    if (fs.existsSync(current) && fs.statSync(current).isFile()) {
      current = path.dirname(current)
    }
  } catch {
    // ignore stat errors and continue from startPath
  }
  for (let depth = 0; depth < 16; depth++) {
    if (
      fs.existsSync(path.join(current, 'deck.fate')) ||
      fs.existsSync(path.join(current, 'deck.term')) ||
      fs.existsSync(path.join(current, 'deck.tree'))
    ) {
      return current
    }
    const parent = path.dirname(current)
    if (parent === current) {
      break
    }
    current = parent
  }
  return fallback
}

function findNativeTermBinary(vscode: VscodeModule): string {
  const binaryNames = termBinaryNames()
  const folders = vscode?.workspace?.workspaceFolders ?? []
  for (const folder of folders) {
    if (folder?.uri?.fsPath) {
      for (const binaryName of binaryNames) {
        const nativeBinary = path.join(folder.uri.fsPath, 'host', 'native', binaryName)
        if (fs.existsSync(nativeBinary)) {
          return nativeBinary
        }
        const localBinary = path.join(folder.uri.fsPath, 'host', binaryName)
        if (fs.existsSync(localBinary)) {
          return localBinary
        }
      }
    }
  }
  for (const scope of ['@fate', '@term']) {
    for (const binaryName of binaryNames) {
      const homeBinary = path.join(os.homedir(), '.base', scope, 'code', 'call', binaryName)
      if (fs.existsSync(homeBinary)) {
        return homeBinary
      }
    }
  }
  const rawPath = String(process.env.PATH || '')
  for (const entry of rawPath.split(path.delimiter)) {
    if (!entry) {
      continue
    }
    for (const binaryName of binaryNames) {
      const candidate = path.join(entry, binaryName)
      try {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return candidate
        }
      } catch {
        // skip unreadable PATH entries
      }
    }
  }
  return ''
}

function resolveTermCli(vscode: VscodeModule, initialRoots: string[]): ResolvedCli {
  const roots = [...initialRoots]
  const folders = vscode.workspace.workspaceFolders ?? []
  for (const folder of folders) {
    if (folder?.uri?.fsPath) {
      roots.push(folder.uri.fsPath)
    }
  }
  const binaryNames = termBinaryNames()
  for (const root of roots) {
    if (!root) {
      continue
    }
    for (const binaryName of binaryNames) {
      const nativeBinary = path.join(root, 'host', 'native', binaryName)
      if (fs.existsSync(nativeBinary)) {
        return { command: nativeBinary, prefixArguments: [] }
      }
      const localBinary = path.join(root, 'host', binaryName)
      if (fs.existsSync(localBinary)) {
        return { command: localBinary, prefixArguments: [] }
      }
    }
  }
  for (const scope of ['@fate', '@term']) {
    for (const binaryName of binaryNames) {
      const homeBinary = path.join(os.homedir(), '.base', scope, 'code', 'call', binaryName)
      if (fs.existsSync(homeBinary)) {
        return { command: homeBinary, prefixArguments: [] }
      }
    }
  }
  for (const root of roots) {
    if (!root) {
      continue
    }
    const lineScript = path.join(root, 'host', 'line.js')
    if (fs.existsSync(lineScript)) {
      return { command: process.execPath, prefixArguments: [lineScript] }
    }
  }
  return { command: 'fate', prefixArguments: [] }
}

function quoteShellToken(text: string): string {
  if (process.platform === 'win32') {
    return '"' + text.replace(/"/g, '\\"') + '"'
  }
  return "'" + text.replace(/'/g, "'\\''") + "'"
}

function parseSourceQuery(query: string): string {
  const parameters = new URLSearchParams(query || '')
  return parameters.get('source') || ''
}

function parseTestBlocks(sourceText: string): ParsedTestBlock[] {
  const lines = String(sourceText || '').split(/\r?\n/)
  const output: ParsedTestBlock[] = []
  for (let index = 0; index < lines.length; index++) {
    const row = lines[index] ?? ''
    if (!row.startsWith('test ')) {
      continue
    }
    const remainder = row.slice(5).trim()
    if (!remainder) {
      continue
    }
    let testName = ''
    if (remainder.startsWith('<')) {
      const closeIndex = remainder.lastIndexOf('>')
      if (closeIndex > 1) {
        testName = remainder.slice(1, closeIndex)
      }
    } else if (remainder.startsWith("'")) {
      const closeIndex = remainder.lastIndexOf("'")
      if (closeIndex > 1) {
        testName = remainder.slice(1, closeIndex)
      }
    } else {
      const matched = /^([^\s,]+)/.exec(remainder)
      if (matched?.[1]) {
        testName = matched[1]
      }
    }
    if (!testName) {
      continue
    }
    let endLine = index
    for (let cursor = index + 1; cursor < lines.length; cursor++) {
      const nextRow = lines[cursor] ?? ''
      if (nextRow.trim() === '') {
        continue
      }
      if (/^\s/.test(nextRow)) {
        endLine = cursor
      } else {
        break
      }
    }
    const endText = lines[endLine] ?? ''
    output.push({
      name: testName,
      startLine: index,
      endLine,
      endColumn: endText.length,
    })
  }
  return output
}

function resolveEditorForUri(
  vscode: VscodeModule,
  uriText: string,
  fallbackEditor: VscodeTextEditor | undefined,
): VscodeTextEditor | undefined {
  const visible = vscode.window.visibleTextEditors.find(
    (editor) => editor.document && editor.document.uri.toString() === uriText,
  )
  if (visible) {
    return visible
  }
  if (
    fallbackEditor?.document &&
    !fallbackEditor.document.isClosed &&
    (!uriText || fallbackEditor.document.uri.toString() === uriText)
  ) {
    return fallbackEditor
  }
  return undefined
}

// ---- shared value & subscription helpers ----

export function noValue(): undefined {
  return undefined
}

export function isGiven(value: unknown): boolean {
  return value !== undefined && value !== null
}

export function disposeOne(item: VscodeDisposable | undefined | null): void {
  if (item && typeof item.dispose === 'function') {
    item.dispose()
  }
}

export function keepSubscription(context: VscodeExtensionContext, item: VscodeDisposable): void {
  context.subscriptions.push(item)
}

export function registerCommand(
  vscode: VscodeModule,
  name: string,
  run: () => void,
): VscodeDisposable {
  return vscode.commands.registerCommand(name, run)
}

export function registerCommandWithArgument(
  vscode: VscodeModule,
  name: string,
  run: (argument: unknown) => void,
): VscodeDisposable {
  return vscode.commands.registerCommand(name, run)
}

export function registerCommandWithTwoArguments(
  vscode: VscodeModule,
  name: string,
  run: (first: unknown, second: unknown) => void,
): VscodeDisposable {
  return vscode.commands.registerCommand(name, run)
}

export function clearPendingTimer(handle: ReturnType<typeof setTimeout> | undefined | null): void {
  if (handle !== undefined && handle !== null) {
    clearTimeout(handle)
  }
}

export function scheduleTimer(milliseconds: number, run: () => void): ReturnType<typeof setTimeout> {
  return setTimeout(run, milliseconds)
}

// ---- extension client & lifecycle helpers ----

export function stdioTransport(languageClient: LanguageClientModule): number {
  return languageClient.TransportKind.stdio
}

export function configuredServerPath(vscode: VscodeModule): string {
  const fatePath = String(
    vscode.workspace.getConfiguration('fate').get('server.path', '') || '',
  ).trim()
  if (fatePath) {
    return fatePath
  }
  return String(vscode.workspace.getConfiguration('term').get('server.path', '') || '').trim()
}

export function configuredServerMode(vscode: VscodeModule): string {
  const fateMode = String(
    vscode.workspace.getConfiguration('fate').get('server.mode', '') || '',
  ).trim()
  if (fateMode) {
    return fateMode.toLowerCase()
  }
  return String(vscode.workspace.getConfiguration('term').get('server.mode', 'auto') || 'auto')
    .trim()
    .toLowerCase()
}

export function serverOptions(
  vscode: VscodeModule,
  defaultServer: string,
  customPath: string,
  serverMode: string,
  transport: number,
): Record<string, unknown> {
  if (customPath) {
    if (/\.(c|m)?js$/i.test(customPath)) {
      return {
        run: { module: customPath, transport },
        debug: { module: customPath, transport },
      }
    }
    return {
      run: { command: customPath, transport },
      debug: { command: customPath, transport },
    }
  }
  if (serverMode === 'native' || serverMode === 'auto') {
    const nativeBinary = findNativeTermBinary(vscode)
    if (nativeBinary) {
      return {
        run: { command: nativeBinary, args: ['serve', 'language'], transport },
        debug: { command: nativeBinary, args: ['serve', 'language'], transport },
      }
    }
    if (serverMode === 'native' && (!defaultServer || !fs.existsSync(defaultServer))) {
      const fallbackCommand = process.platform === 'win32' ? 'fate.exe' : 'fate'
      return {
        run: { command: fallbackCommand, args: ['serve', 'language'], transport },
        debug: { command: fallbackCommand, args: ['serve', 'language'], transport },
      }
    }
  }
  return {
    run: { module: defaultServer, transport },
    debug: { module: defaultServer, transport },
  }
}

// `revealOutputChannelOn: 4` (`RevealOutputChannelOn.Never`)
// prevents unsolicited Output panel popups.
export function clientOptions(
  watcher: VscodeFileSystemWatcher,
  output: VscodeOutputChannel,
): Record<string, unknown> {
  return {
    documentSelector: [
      { scheme: 'file', language: 'fate' },
      { scheme: 'untitled', language: 'fate' },
      { scheme: 'file', language: 'term' },
      { scheme: 'untitled', language: 'term' },
      { scheme: 'file', language: 'tree' },
      { scheme: 'untitled', language: 'tree' },
    ],
    synchronize: {
      fileEvents: watcher,
      configurationSection: 'fate',
    },
    outputChannel: output,
    revealOutputChannelOn: 4,
  }
}

export function newLanguageClient(
  languageClient: LanguageClientModule,
  serving: unknown,
  options: unknown,
): VscodeLanguageClient {
  return new languageClient.LanguageClient('fate', 'Fate Language Server', serving, options)
}

export function createOutputChannel(vscode: VscodeModule): VscodeOutputChannel {
  return vscode.window.createOutputChannel('Fate Language Server')
}

export function showOutputChannel(output: VscodeOutputChannel | undefined | null): void {
  if (output) {
    output.show(true)
  }
}

export function createStatusBar(vscode: VscodeModule): VscodeStatusBarItem {
  return vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100)
}

export function updateStatusItem(
  item: VscodeStatusBarItem | undefined | null,
  label: string,
  tooltip: string,
  command: string,
): void {
  if (item) {
    item.text = label
    item.tooltip = tooltip
    item.command = command
  }
}

export function syncStatusVisibility(
  vscode: VscodeModule,
  item: VscodeStatusBarItem | undefined | null,
): void {
  if (!item) {
    return
  }
  const editor = vscode.window.activeTextEditor
  if (editor?.document && isTermLanguageId(editor.document.languageId)) {
    item.show()
  } else {
    item.hide()
  }
}

export function onActiveEditorChange(
  vscode: VscodeModule,
  run: (editor: VscodeTextEditor | undefined) => void,
): VscodeDisposable {
  return vscode.window.onDidChangeActiveTextEditor(run)
}

export function onClientStateChange(
  client: VscodeLanguageClient,
  run: (stateCode: number) => void,
): VscodeDisposable {
  return client.onDidChangeState((event) => {
    run(Number(event.newState) || 0)
  })
}

export function showCrashToast(vscode: VscodeModule): void {
  void vscode.window
    .showErrorMessage(
      'Fate language server stopped unexpectedly.',
      'Restart Server',
      'Show Output',
    )
    .then((choice) => {
      if (choice === 'Restart Server') {
        void vscode.commands.executeCommand('fate.restartServer')
      } else if (choice === 'Show Output') {
        void vscode.commands.executeCommand('fate.showOutput')
      }
    })
}

export function startClientAsync(client: VscodeLanguageClient, finished: () => void): void {
  void Promise.resolve()
    .then(() => client.start())
    .catch(() => undefined)
    .finally(finished)
}

export function stopThen(
  client: VscodeLanguageClient | undefined | null,
  after: () => void,
): void {
  void Promise.resolve()
    .then(() => (client ? client.stop() : undefined))
    .catch(() => undefined)
    .finally(after)
}

export function stopClientPromise(
  client: VscodeLanguageClient | undefined | null,
): Promise<void> | undefined {
  return client ? client.stop() : undefined
}

// Run `fate <verb> <file>` (with optional `--case <name>` for
// `test`) from the file's nearest deck.fate/deck.term/deck.tree
// folder in a reusable "Fate" integrated terminal.
export function runInTermTerminal(
  vscode: VscodeModule,
  verb: string,
  targetArgument: unknown,
  caseName: unknown,
): void {
  const resolveFilePath = (input: unknown): string => {
    if (typeof input === 'string' && input.trim()) {
      return input.startsWith('file:') ? vscode.Uri.parse(input).fsPath : input
    }
    if (input && typeof input === 'object') {
      const record = input as { fsPath?: unknown; uri?: unknown }
      if (typeof record.fsPath === 'string' && record.fsPath) {
        return record.fsPath
      }
      if (record.uri !== undefined) {
        return resolveFilePath(record.uri)
      }
    }
    const editor = vscode.window.activeTextEditor
    if (
      editor?.document &&
      isTermLanguageId(editor.document.languageId) &&
      editor.document.uri.scheme === 'file'
    ) {
      return editor.document.uri.fsPath
    }
    return ''
  }

  const filePath = resolveFilePath(targetArgument)
  if (!filePath) {
    void vscode.window.showInformationMessage('Open a saved .fate, .term, or .tree file to run Fate.')
    return
  }

  const fileDirectory = path.dirname(filePath)
  const projectDirectory = findProjectDirectory(fileDirectory, fileDirectory)
  const relativePath = path.relative(projectDirectory, filePath) || filePath
  const caseText = typeof caseName === 'string' && caseName.trim() ? caseName.trim() : ''
  const extraArguments = verb === 'test' && caseText ? ' --case ' + quoteShellToken(caseText) : ''
  const command =
    process.platform === 'win32'
      ? 'Set-Location ' +
        quoteShellToken(projectDirectory) +
        '; fate ' +
        verb +
        ' ' +
        quoteShellToken(relativePath) +
        extraArguments
      : 'cd ' +
        quoteShellToken(projectDirectory) +
        ' && fate ' +
        verb +
        ' ' +
        quoteShellToken(relativePath) +
        extraArguments

  let terminal = vscode.window.terminals.find((item) => item.name === 'Fate')
  if (!terminal) {
    terminal = vscode.window.createTerminal('Fate')
  }
  terminal.show(true)
  terminal.sendText(command, true)
}

// Register the read-only `fate-emit://`
// TextDocumentContentProvider and `fate.showGeneratedCode`
// QuickPick command, opening generated code beside the active
// `.fate`/`.term`/`.tree` editor and refreshing on edit and save.
export function startEmitPreview(
  vscode: VscodeModule,
  context: VscodeExtensionContext,
  getClient: () => VscodeLanguageClient | undefined,
): EmitPreviewController {
  const emitter = new vscode.EventEmitter<VscodeUri>()
  const tracked = new Map<string, Map<string, VscodeUri>>()
  const timers = new Map<string, ReturnType<typeof setTimeout>>()
  let lastTermUri = ''

  const targets: readonly VscodeQuickPickItem[] = [
    {
      label: 'TypeScript',
      description: 'Emit TypeScript (.ts)',
      target: 'typescript',
      extension: '.ts',
      languageId: 'typescript',
    },
    {
      label: 'Rust',
      description: 'Emit Rust (.rs)',
      target: 'rust',
      extension: '.rs',
      languageId: 'rust',
    },
    {
      label: 'Swift',
      description: 'Emit Swift (.swift)',
      target: 'swift',
      extension: '.swift',
      languageId: 'swift',
    },
    {
      label: 'Kotlin',
      description: 'Emit Kotlin (.kt)',
      target: 'kotlin',
      extension: '.kt',
      languageId: 'kotlin',
    },
  ]

  const fireForSource = (sourceUri: string): void => {
    const bucket = tracked.get(sourceUri)
    if (!bucket) {
      return
    }
    for (const uri of bucket.values()) {
      emitter.fire(uri)
    }
  }

  const fireAll = (): void => {
    for (const bucket of tracked.values()) {
      for (const uri of bucket.values()) {
        emitter.fire(uri)
      }
    }
  }

  const provider = {
    onDidChange: emitter.event,
    async provideTextDocumentContent(uri: VscodeUri): Promise<string> {
      const target = (uri.authority || 'typescript').toLowerCase()
      const sourceUri = parseSourceQuery(uri.query)
      if (!sourceUri) {
        return '// No source .fate, .term, or .tree document URI specified.\n'
      }
      const client = getClient()
      if (!client) {
        return '// Fate language server is starting...\n'
      }
      try {
        const reply = await client.sendRequest<EmitReply>('term/emitMapped', {
          uri: sourceUri,
          target,
        })
        if (reply && typeof reply.error === 'string' && reply.error.length > 0) {
          const lines = reply.error
            .split('\n')
            .map((line) => '// ' + line)
            .join('\n')
          return '// Fate emit preview (' + target + ') error:\n' + lines + '\n'
        }
        if (reply && typeof reply.code === 'string') {
          return reply.code
        }
        return '// Empty generated output for ' + target + '.\n'
      } catch (failure) {
        const errorRecord = failure as { message?: unknown } | null
        const message =
          errorRecord && errorRecord.message ? String(errorRecord.message) : String(failure)
        return '// Fate emit preview failed: ' + message + '\n'
      }
    },
  }

  const activeTermUri = (): string => {
    const editor = vscode.window.activeTextEditor
    if (editor?.document) {
      if (isTermLanguageId(editor.document.languageId)) {
        lastTermUri = editor.document.uri.toString()
        return lastTermUri
      }
      if (editor.document.uri.scheme === 'fate-emit' || editor.document.uri.scheme === 'term-emit') {
        const fromQuery = parseSourceQuery(editor.document.uri.query)
        if (fromQuery) {
          return fromQuery
        }
      }
    }
    return lastTermUri
  }

  const showCommand = vscode.commands.registerCommand('fate.showGeneratedCode', async () => {
    const sourceUri = activeTermUri()
    if (!sourceUri) {
      void vscode.window.showInformationMessage(
        'Open a .fate, .term, or .tree file to show generated code.',
      )
      return
    }
    const picked = await vscode.window.showQuickPick(targets, {
      placeHolder: 'Select target language for generated code preview',
    })
    if (!picked) {
      return
    }
    let stem = 'preview'
    try {
      const parsed = vscode.Uri.parse(sourceUri)
      const baseName = path.basename(parsed.path || 'preview.fate')
      stem =
        baseName.endsWith('.fate') || baseName.endsWith('.term') || baseName.endsWith('.tree')
          ? baseName.slice(0, -5)
          : baseName
    } catch {
      // fall back to default preview stem
    }
    const previewUri = vscode.Uri.from({
      scheme: 'fate-emit',
      authority: picked.target,
      path: '/' + stem + picked.extension,
      query: 'source=' + encodeURIComponent(sourceUri),
    })
    let bucket = tracked.get(sourceUri)
    if (!bucket) {
      bucket = new Map<string, VscodeUri>()
      tracked.set(sourceUri, bucket)
    }
    bucket.set(previewUri.toString(), previewUri)
    emitter.fire(previewUri)
    const document = await vscode.workspace.openTextDocument(previewUri)
    try {
      await vscode.languages.setTextDocumentLanguage(document, picked.languageId)
    } catch {
      // ignore if target language grammar is not installed
    }
    await vscode.window.showTextDocument(document, {
      viewColumn: vscode.ViewColumn.Beside,
      preserveFocus: true,
      preview: true,
    })
  })

  const onEditor = vscode.window.onDidChangeActiveTextEditor((editor) => {
    if (editor?.document && isTermLanguageId(editor.document.languageId)) {
      lastTermUri = editor.document.uri.toString()
    }
  })

  const onChange = vscode.workspace.onDidChangeTextDocument((event) => {
    if (!event?.document || !isTermLanguageId(event.document.languageId)) {
      return
    }
    const sourceUri = event.document.uri.toString()
    if (!tracked.has(sourceUri)) {
      return
    }
    const previousTimer = timers.get(sourceUri)
    if (previousTimer) {
      clearTimeout(previousTimer)
    }
    timers.set(
      sourceUri,
      setTimeout(() => {
        timers.delete(sourceUri)
        fireForSource(sourceUri)
      }, 150),
    )
  })

  const onSave = vscode.workspace.onDidSaveTextDocument((document) => {
    if (!document || !isTermLanguageId(document.languageId)) {
      return
    }
    const sourceUri = document.uri.toString()
    if (!tracked.has(sourceUri)) {
      return
    }
    const previousTimer = timers.get(sourceUri)
    if (previousTimer) {
      clearTimeout(previousTimer)
      timers.delete(sourceUri)
    }
    fireForSource(sourceUri)
  })

  const onClose = vscode.workspace.onDidCloseTextDocument((document) => {
    if (
      !document ||
      (document.uri.scheme !== 'fate-emit' && document.uri.scheme !== 'term-emit')
    ) {
      return
    }
    const sourceUri = parseSourceQuery(document.uri.query)
    const bucket = tracked.get(sourceUri)
    if (!bucket) {
      return
    }
    bucket.delete(document.uri.toString())
    if (bucket.size === 0) {
      tracked.delete(sourceUri)
    }
  })

  context.subscriptions.push(
    emitter,
    vscode.workspace.registerTextDocumentContentProvider('fate-emit', provider),
    showCommand,
    onEditor,
    onChange,
    onSave,
    onClose,
  )

  return { refreshAll: fireAll }
}

export function refreshEmitPreviews(
  controller: EmitPreviewController | undefined | null,
): void {
  if (controller && typeof controller.refreshAll === 'function') {
    controller.refreshAll()
  }
}

// Register zero-config F5 debugging (`type: "fate"`): fills
// active `.fate`/`.term`/`.tree` launch config when no launch.json
// exists and spawns `fate debug --dap` via the resolved CLI.
export function startDebugger(vscode: VscodeModule, context: VscodeExtensionContext): void {
  const configurationProvider = {
    provideDebugConfigurations(folder: VscodeWorkspaceFolder | undefined) {
      return [
        {
          type: 'fate',
          request: 'launch',
          name: 'Debug Fate File',
          program: '${file}',
          cwd: folder?.uri ? folder.uri.fsPath : '${workspaceFolder}',
          stopOnEntry: false,
        },
      ]
    },
    resolveDebugConfiguration(
      folder: VscodeWorkspaceFolder | undefined,
      configuration: VscodeDebugConfiguration | undefined,
    ) {
      const resolved: VscodeDebugConfiguration = configuration ? { ...configuration } : {}
      if (!resolved.type && !resolved.request && !resolved.name) {
        const editor = vscode.window.activeTextEditor
        if (editor?.document && isTermLanguageId(editor.document.languageId)) {
          resolved.type = 'fate'
          resolved.name = 'Debug Fate File'
          resolved.request = 'launch'
          resolved.program = editor.document.uri.fsPath
          resolved.cwd = folder?.uri ? folder.uri.fsPath : path.dirname(editor.document.uri.fsPath)
          resolved.stopOnEntry = false
        }
      }
      if (!resolved.program) {
        return vscode.window
          .showInformationMessage('Open a .fate, .term, or .tree file to debug with Fate.')
          .then(() => undefined)
      }
      if (!resolved.cwd) {
        resolved.cwd = folder?.uri ? folder.uri.fsPath : path.dirname(String(resolved.program))
      }
      return resolved
    },
  }

  const adapterFactory = {
    createDebugAdapterDescriptor(session: VscodeDebugSession) {
      const configuration = session?.configuration ?? {}
      const folderPath = session?.workspaceFolder?.uri?.fsPath ?? ''
      const programDirectory =
        typeof configuration.program === 'string' && configuration.program
          ? path.dirname(configuration.program)
          : ''
      const workingDirectory =
        typeof configuration.cwd === 'string' && configuration.cwd
          ? configuration.cwd
          : folderPath || programDirectory
      const initialRoots = workingDirectory
        ? [findProjectDirectory(workingDirectory, workingDirectory), workingDirectory]
        : []
      const cli = resolveTermCli(vscode, initialRoots)
      const launchArguments = cli.prefixArguments.concat(['debug', '--dap'])
      if (configuration.target === 'rust') {
        launchArguments.push('--target', 'rust')
      }
      const options = workingDirectory ? { cwd: workingDirectory } : undefined
      return new vscode.DebugAdapterExecutable(cli.command, launchArguments, options)
    },
  }

  context.subscriptions.push(
    vscode.debug.registerDebugConfigurationProvider('fate', configurationProvider),
    vscode.debug.registerDebugAdapterDescriptorFactory('fate', adapterFactory),
  )
}

// Register the VS Code Test Explorer (`fateTests`) with live
// discovery of `test <name>` blocks, gutter badges, and a `Run`
// profile executing `fate test` with NDJSON + fallback parsing.
export function startTestExplorer(
  vscode: VscodeModule,
  context: VscodeExtensionContext,
  watcher: VscodeFileSystemWatcher | undefined | null,
): void {
  const controller = vscode.tests.createTestController('fateTests', 'Fate Tests')
  const timers = new Map<string, ReturnType<typeof setTimeout>>()

  const syncText = (uri: VscodeUri, text: string): void => {
    if (!uri || uri.scheme !== 'file') {
      return
    }
    const fileId = uri.toString()
    const blocks = parseTestBlocks(text)
    if (blocks.length === 0) {
      controller.items.delete(fileId)
      return
    }
    const relativeLabel = vscode.workspace.asRelativePath(uri, false) || path.basename(uri.fsPath)
    let fileItem = controller.items.get(fileId)
    if (!fileItem) {
      fileItem = controller.createTestItem(fileId, relativeLabel, uri)
      controller.items.add(fileItem)
    } else {
      fileItem.label = relativeLabel
    }
    const children: VscodeTestItem[] = []
    for (let index = 0; index < blocks.length; index++) {
      const block = blocks[index]
      if (!block) {
        continue
      }
      const itemId = fileId + '::' + String(index) + '::' + block.name
      const child = controller.createTestItem(itemId, block.name, uri)
      child.range = new vscode.Range(block.startLine, 0, block.endLine, block.endColumn)
      children.push(child)
    }
    fileItem.children.replace(children)
  }

  const syncUri = (uri: VscodeUri): void => {
    if (!uri || uri.scheme !== 'file') {
      return
    }
    const openDocument = vscode.workspace.textDocuments.find(
      (document) => document?.uri && document.uri.toString() === uri.toString(),
    )
    if (openDocument) {
      syncText(uri, openDocument.getText())
      return
    }
    try {
      const body = fs.readFileSync(uri.fsPath, 'utf8')
      syncText(uri, body)
    } catch {
      controller.items.delete(uri.toString())
    }
  }

  const discoverAll = async (): Promise<void> => {
    for (const document of vscode.workspace.textDocuments) {
      if (document && isTermLanguageId(document.languageId) && document.uri.scheme === 'file') {
        syncText(document.uri, document.getText())
      }
    }
    try {
      const uris = await vscode.workspace.findFiles(
        '**/*.{fate,term,tree}',
        '**/{node_modules,host,.base,.git,tmp,make}/**',
        500,
      )
      for (const uri of uris) {
        syncUri(uri)
      }
    } catch {
      // ignore workspace scan errors
    }
  }

  const runBatch = (
    run: VscodeTestRun,
    token: VscodeCancellationToken,
    projectDirectory: string,
    relativePath: string,
    items: readonly VscodeTestItem[],
    caseFilter: string,
  ): Promise<void> =>
    new Promise<void>((resolve) => {
      const cli = resolveTermCli(vscode, [projectDirectory])
      const launchArguments = cli.prefixArguments.concat([
        'test',
        relativePath,
        '--log-format',
        'json',
      ])
      if (caseFilter) {
        launchArguments.push('--case', caseFilter)
      }
      const startedAt = Date.now()
      for (const item of items) {
        run.started(item)
      }
      let stdout = ''
      let stderr = ''
      const child = childProcess.spawn(cli.command, launchArguments, { cwd: projectDirectory })
      const cancelSubscription = token.onCancellationRequested(() => {
        try {
          child.kill()
        } catch {
          // ignore kill failures if child already exited
        }
      })
      child.stdout.on('data', (chunk: Buffer | string) => {
        const text = String(chunk)
        stdout += text
        run.appendOutput(text.replace(/\r?\n/g, '\r\n'))
      })
      child.stderr.on('data', (chunk: Buffer | string) => {
        const text = String(chunk)
        stderr += text
        run.appendOutput(text.replace(/\r?\n/g, '\r\n'))
      })
      child.on('error', (failure: Error) => {
        cancelSubscription.dispose()
        const elapsed = Math.max(1, Date.now() - startedAt)
        const message = failure?.message ? String(failure.message) : String(failure)
        for (const item of items) {
          run.failed(item, new vscode.TestMessage(message), elapsed)
        }
        resolve()
      })
      child.on('close', (exitCode: number | null) => {
        cancelSubscription.dispose()
        const elapsed = Math.max(1, Date.now() - startedAt)
        const failedCases = new Map<string, { message: string; duration: number }>()
        const passedCases = new Map<string, number>()
        const fileErrors: string[] = []
        let fileDuration = 0
        for (const rawLine of stdout.split(/\r?\n/)) {
          const trimmed = rawLine.trim()
          if (!trimmed || !trimmed.startsWith('{')) {
            continue
          }
          try {
            const event = JSON.parse(trimmed) as {
              verb?: unknown
              glyph?: unknown
              subject?: unknown
              duration?: unknown
              message?: unknown
            }
            const verb = typeof event.verb === 'string' ? event.verb : ''
            const glyph = typeof event.glyph === 'string' ? event.glyph : ''
            const subject = typeof event.subject === 'string' ? event.subject : ''
            const duration = typeof event.duration === 'number' ? event.duration : 0
            const messages = Array.isArray(event.message)
              ? event.message.map((item) => String(item)).join('\n')
              : ''
            if (verb === 'case' && subject) {
              if (glyph === 'failed') {
                failedCases.set(subject, {
                  message: messages || 'Test assertion failed',
                  duration,
                })
              } else if (glyph === 'done') {
                passedCases.set(subject, duration)
              }
            } else if (verb === 'test') {
              if (duration > 0) {
                fileDuration = duration
              }
              if (glyph === 'failed' && messages) {
                fileErrors.push(messages)
              }
            } else if (glyph === 'failed' && messages) {
              fileErrors.push(messages)
            }
          } catch {
            // ignore non-JSON stdout lines
          }
        }
        const totalMilliseconds = fileDuration > 0 ? fileDuration : elapsed
        const perItemMilliseconds = Math.max(
          1,
          Math.round(totalMilliseconds / Math.max(1, items.length)),
        )
        for (const item of items) {
          const failure = failedCases.get(item.label)
          if (failure) {
            run.failed(
              item,
              new vscode.TestMessage(failure.message),
              failure.duration > 0 ? failure.duration : perItemMilliseconds,
            )
          } else if (exitCode === 0) {
            const passedMilliseconds = passedCases.get(item.label)
            run.passed(
              item,
              passedMilliseconds && passedMilliseconds > 0
                ? passedMilliseconds
                : perItemMilliseconds,
            )
          } else if (failedCases.size > 0) {
            run.passed(item, perItemMilliseconds)
          } else {
            const fallbackMessage =
              fileErrors.join('\n') ||
              stderr.trim() ||
              stdout.trim() ||
              'fate test exited with code ' + String(exitCode)
            run.failed(item, new vscode.TestMessage(fallbackMessage), totalMilliseconds)
          }
        }
        resolve()
      })
    })

  const collectLeaves = (
    item: VscodeTestItem | undefined,
    excluded: Set<string>,
    output: VscodeTestItem[],
  ): void => {
    if (!item || excluded.has(item.id)) {
      return
    }
    if (item.children && item.children.size > 0) {
      item.children.forEach((child) => collectLeaves(child, excluded, output))
    } else {
      output.push(item)
    }
  }

  controller.resolveHandler = async (item) => {
    if (!item) {
      await discoverAll()
    } else if (item.uri) {
      syncUri(item.uri)
    }
  }

  controller.refreshHandler = async () => {
    controller.items.replace([])
    await discoverAll()
  }

  const runProfile = controller.createRunProfile(
    'Run',
    vscode.TestRunProfileKind.Run,
    async (request, token) => {
      const run = controller.createTestRun(request)
      const excluded = new Set<string>()
      if (request.exclude) {
        for (const excludedItem of request.exclude) {
          excluded.add(excludedItem.id)
        }
      }
      const leaves: VscodeTestItem[] = []
      if (request.include) {
        for (const includedItem of request.include) {
          collectLeaves(includedItem, excluded, leaves)
        }
      } else {
        controller.items.forEach((rootItem) => collectLeaves(rootItem, excluded, leaves))
      }
      const byFile = new Map<string, VscodeTestItem[]>()
      for (const leaf of leaves) {
        if (!leaf.uri || leaf.uri.scheme !== 'file') {
          continue
        }
        run.enqueued(leaf)
        const key = leaf.uri.fsPath
        let list = byFile.get(key)
        if (!list) {
          list = []
          byFile.set(key, list)
        }
        list.push(leaf)
      }
      for (const [filePath, items] of byFile.entries()) {
        if (token.isCancellationRequested) {
          break
        }
        const fileDirectory = path.dirname(filePath)
        const projectDirectory = findProjectDirectory(fileDirectory, fileDirectory)
        const relativePath = path.relative(projectDirectory, filePath) || filePath
        const fileItem = controller.items.get(vscode.Uri.file(filePath).toString())
        const totalInFile = fileItem ? fileItem.children.size : items.length
        if (items.length === totalInFile) {
          await runBatch(run, token, projectDirectory, relativePath, items, '')
        } else {
          for (const singleItem of items) {
            if (token.isCancellationRequested) {
              break
            }
            await runBatch(run, token, projectDirectory, relativePath, [singleItem], singleItem.label)
          }
        }
      }
      run.end()
    },
    true,
  )

  for (const document of vscode.workspace.textDocuments) {
    if (document && isTermLanguageId(document.languageId) && document.uri.scheme === 'file') {
      syncText(document.uri, document.getText())
    }
  }

  const onOpen = vscode.workspace.onDidOpenTextDocument((document) => {
    if (document && isTermLanguageId(document.languageId) && document.uri.scheme === 'file') {
      syncText(document.uri, document.getText())
    }
  })

  const onChange = vscode.workspace.onDidChangeTextDocument((event) => {
    if (
      !event?.document ||
      !isTermLanguageId(event.document.languageId) ||
      event.document.uri.scheme !== 'file'
    ) {
      return
    }
    const key = event.document.uri.toString()
    const previousTimer = timers.get(key)
    if (previousTimer) {
      clearTimeout(previousTimer)
    }
    timers.set(
      key,
      setTimeout(() => {
        timers.delete(key)
        syncText(event.document.uri, event.document.getText())
      }, 200),
    )
  })

  const onSave = vscode.workspace.onDidSaveTextDocument((document) => {
    if (document && isTermLanguageId(document.languageId) && document.uri.scheme === 'file') {
      syncText(document.uri, document.getText())
    }
  })

  const onDelete = vscode.workspace.onDidDeleteFiles((event) => {
    if (!event?.files) {
      return
    }
    for (const uri of event.files) {
      controller.items.delete(uri.toString())
    }
  })

  context.subscriptions.push(controller, runProfile, onOpen, onChange, onSave, onDelete)
  if (watcher) {
    context.subscriptions.push(
      watcher.onDidCreate((uri) => syncUri(uri)),
      watcher.onDidDelete((uri) => controller.items.delete(uri.toString())),
    )
  }
}

// ---- Proof View helpers (`info-view.fate`) ----

export function onSelectionChange(vscode: VscodeModule, run: () => void): VscodeDisposable {
  return vscode.window.onDidChangeTextEditorSelection(run)
}

export function onDocumentSave(vscode: VscodeModule, run: () => void): VscodeDisposable {
  return vscode.workspace.onDidSaveTextDocument(() => {
    run()
  })
}

export function onConfigurationChange(
  vscode: VscodeModule,
  run: (event: VscodeConfigurationChangeEvent) => void,
): VscodeDisposable {
  return vscode.workspace.onDidChangeConfiguration(run)
}

export function affectsProofStyle(event: VscodeConfigurationChangeEvent | undefined | null): boolean {
  return Boolean(
    event &&
      typeof event.affectsConfiguration === 'function' &&
      (event.affectsConfiguration('fate.proofView.style') ||
        event.affectsConfiguration('term.proofView.style')),
  )
}

export function createProofPanel(vscode: VscodeModule): VscodeWebviewPanel {
  return vscode.window.createWebviewPanel(
    'fateProof',
    'Fate Proof',
    { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
    { enableScripts: true, enableFindWidget: true, retainContextWhenHidden: true },
  )
}

export function disposePanel(panel: VscodeWebviewPanel): void {
  panel.dispose()
}

export function onPanelDispose(panel: VscodeWebviewPanel, run: () => void): void {
  void panel.onDidDispose(run)
}

export function onPanelMessage(
  panel: VscodeWebviewPanel,
  run: (message: unknown) => void,
): void {
  void panel.webview.onDidReceiveMessage(run)
}

export function revealPanel(panel: VscodeWebviewPanel): void {
  panel.reveal(undefined, true)
}

export function activeEditor(vscode: VscodeModule): VscodeTextEditor | undefined {
  return vscode.window.activeTextEditor
}

export function isTreeEditor(editor: VscodeTextEditor | undefined | null): boolean {
  return Boolean(
    editor?.document &&
      !editor.document.isClosed &&
      isTermLanguageId(editor.document.languageId),
  )
}

export function documentUri(editor: VscodeTextEditor): string {
  return String(editor.document.uri.toString())
}

export function cursorLine(editor: VscodeTextEditor): number {
  return editor.selection.active.line
}

export function cursorCharacter(editor: VscodeTextEditor): number {
  return editor.selection.active.character
}

export function configDebounceMilliseconds(vscode: VscodeModule): number {
  const fateValue = vscode.workspace
    .getConfiguration('fate')
    .get<number | undefined>('proofView.debounceMs', undefined)
  if (typeof fateValue === 'number' && !Number.isNaN(fateValue)) {
    return Math.max(0, fateValue)
  }
  return Math.max(
    0,
    Number(vscode.workspace.getConfiguration('term').get('proofView.debounceMs', 50)) || 0,
  )
}

export function configAutoOpen(vscode: VscodeModule): boolean {
  const fateValue = vscode.workspace
    .getConfiguration('fate')
    .get<boolean | undefined>('proofView.autoOpen', undefined)
  if (typeof fateValue === 'boolean') {
    return fateValue
  }
  return Boolean(vscode.workspace.getConfiguration('term').get('proofView.autoOpen', false))
}

export function configCustomStyle(vscode: VscodeModule): string {
  const fateStyle = String(
    vscode.workspace.getConfiguration('fate').get('proofView.style', '') || '',
  )
  if (fateStyle) {
    return fateStyle
  }
  return String(vscode.workspace.getConfiguration('term').get('proofView.style', '') || '')
}

export function sendProofState(
  client: VscodeLanguageClient | undefined | null,
  parameters: unknown,
  answered: (answer: unknown) => void,
): void {
  void Promise.resolve()
    .then(() => (client ? client.sendRequest('proof/state', parameters) : undefined))
    .then(answered)
    .catch(() => undefined)
}

export function hasHtml(answer: ProofStateReply | undefined | null): boolean {
  return typeof answer?.html === 'string'
}

export function answerHtml(answer: ProofStateReply): string {
  return String(answer.html)
}

export function setPanelHtml(panel: VscodeWebviewPanel, html: string): void {
  panel.webview.html = html
}

export function messageType(message: ProofPanelMessage | undefined | null): string {
  return String(message?.type || '')
}

export function messageText(message: ProofPanelMessage | undefined | null): string {
  return String(message?.text || '')
}

export function messageLine(message: ProofPanelMessage | undefined | null): number {
  return Number(message?.line) || 0
}

export function messageTactic(message: ProofPanelMessage | undefined | null): string {
  return String(message?.tactic || '')
}

export function copyToClipboard(vscode: VscodeModule, content: string): void {
  void vscode.env.clipboard.writeText(content)
}

// Insert a one-click tactic or `down` measure line beneath the
// target rule line in the active `.term`/`.tree` editor without
// stealing focus from Proof View.
export function insertTacticAtLine(
  vscode: VscodeModule,
  uriText: string,
  fallbackEditor: VscodeTextEditor | undefined,
  line: number,
  snippet: string,
): void {
  void (async () => {
    try {
      if (!snippet) {
        return
      }
      let editor = resolveEditorForUri(vscode, uriText, fallbackEditor)
      if (!editor && uriText) {
        const document = await vscode.workspace.openTextDocument(vscode.Uri.parse(uriText))
        editor = await vscode.window.showTextDocument(document, {
          viewColumn: vscode.ViewColumn.One,
          preserveFocus: true,
        })
      }
      if (!editor) {
        await vscode.env.clipboard.writeText(snippet)
        return
      }
      const maximumLine = Math.max(0, editor.document.lineCount - 1)
      const safeLine = Math.min(Math.max(0, Math.floor(line)), maximumLine)
      const insertLine = Math.min(safeLine + 1, editor.document.lineCount)
      const insertPosition = new vscode.Position(insertLine, 0)
      await editor.edit((builder) => {
        builder.insert(insertPosition, snippet + '\n')
      })
    } catch {
      try {
        await vscode.env.clipboard.writeText(snippet)
      } catch {
        // ignore clipboard errors when unavailable
      }
    }
  })()
}

// Jump the matching `.term`/`.tree` editor to `line` (0-based),
// opening it if needed.
export function revealEditorLine(
  vscode: VscodeModule,
  uriText: string,
  fallbackEditor: VscodeTextEditor | undefined,
  line: number,
): void {
  void (async () => {
    try {
      const safeLine = Math.max(0, Math.floor(line))
      let editor = resolveEditorForUri(vscode, uriText, fallbackEditor)
      if (!editor && uriText) {
        const document = await vscode.workspace.openTextDocument(vscode.Uri.parse(uriText))
        editor = await vscode.window.showTextDocument(document, {
          viewColumn: vscode.ViewColumn.One,
          preserveFocus: false,
        })
      }
      if (!editor) {
        return
      }
      const maximumLine = Math.max(0, editor.document.lineCount - 1)
      const clampedLine = Math.min(safeLine, maximumLine)
      const targetPosition = new vscode.Position(clampedLine, 0)
      const targetRange = new vscode.Range(targetPosition, targetPosition)
      editor.selection = new vscode.Selection(targetPosition, targetPosition)
      editor.revealRange(targetRange, vscode.TextEditorRevealType.InCenterIfOutsideViewport)
    } catch {
      // ignore reveal errors for closed or synthetic documents
    }
  })()
}

// Inject per-render CSP nonce, optional custom style, Pin /
// Pause / Refresh bar, and interactive webview message bridge.
export function decorateHtml(
  rawHtml: string,
  pinned: boolean,
  paused: boolean,
  customStyle: string,
): string {
  const nonce = crypto.randomBytes(16).toString('hex')
  const csp =
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">`
  const safeStyle = customStyle.replace(/<\/style/gi, '<\\/style')
  const extraStyle = safeStyle.trim() ? `\n<style>\n${safeStyle}\n</style>` : ''
  const pinClass = pinned ? 'tool active' : 'tool'
  const pauseClass = paused ? 'tool active' : 'tool'
  const pinLabel = pinned ? 'Unpin' : 'Pin'
  const pauseLabel = paused ? 'Resume' : 'Pause'
  const note =
    pinned && paused ? 'Pinned, paused' : pinned ? 'Pinned' : paused ? 'Paused' : ''
  const noteHtml = note ? `<span class="toolbar-note">${note}</span>` : ''
  const toolbar =
    `<div class="toolbar">` +
    `<button class="${pinClass}" type="button" data-action="pin">${pinLabel}</button>` +
    `<button class="${pauseClass}" type="button" data-action="pause">${pauseLabel}</button>` +
    `<button class="tool" type="button" data-action="refresh">Refresh</button>` +
    `${noteHtml}</div>`
  const script =
    `<script nonce="${nonce}">(function(){` +
    `const api=acquireVsCodeApi();` +
    `document.addEventListener('click',function(ev){` +
    `const btn=ev.target&&ev.target.closest?ev.target.closest('button'):null;` +
    `if(!btn)return;` +
    `const act=btn.getAttribute('data-action');` +
    `if(act==='pin'||act==='pause'||act==='refresh'){api.postMessage({type:act});return;}` +
    `if(act==='tactic'){` +
    `const ln=Number(btn.getAttribute('data-line'));` +
    `const insertText=btn.getAttribute('data-insert')||'';` +
    `const tacticName=btn.getAttribute('data-tactic')||'';` +
    `if(!Number.isNaN(ln)&&insertText){` +
    `api.postMessage({type:'tactic',tactic:tacticName,line:ln,text:insertText});` +
    `const prev=btn.textContent;btn.textContent='Applied';` +
    `setTimeout(function(){btn.textContent=prev;},1200);` +
    `}return;}` +
    `if(btn.classList.contains('jump')){` +
    `const ln=Number(btn.getAttribute('data-line'));` +
    `if(!Number.isNaN(ln)){api.postMessage({type:'reveal',line:ln});}` +
    `return;}` +
    `if(btn.classList.contains('copy')){` +
    `const item=btn.closest('li');if(!item)return;` +
    `const nameEl=item.querySelector('b');` +
    `const badgeEl=item.querySelector('.badge');` +
    `const detailEl=item.querySelector('.detail');` +
    `const head=(nameEl?nameEl.textContent:'')+(badgeEl?' ('+badgeEl.textContent+')':'');` +
    `const body=detailEl?detailEl.textContent:'';` +
    `const out=body?head+'\\n'+body:head;` +
    `api.postMessage({type:'copy',text:out});` +
    `const prev=btn.textContent;btn.textContent='Copied';` +
    `setTimeout(function(){btn.textContent=prev;},1200);` +
    `}});})();</script>`

  let output = rawHtml
  if (output.includes('<head>')) {
    output = output.replace('<head>', `<head>\n${csp}`)
  }
  if (extraStyle && output.includes('</head>')) {
    output = output.replace('</head>', `${extraStyle}\n</head>`)
  }
  if (output.includes('<body>')) {
    output = output.replace('<body>', `<body>\n  ${toolbar}`)
  }
  if (output.includes('</body>')) {
    output = output.replace('</body>', `  ${script}\n</body>`)
  }
  return output
}
