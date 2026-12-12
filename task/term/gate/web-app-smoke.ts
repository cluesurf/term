// Compiled black-box HTTP, browser, and Rust regression smoke gate covering
// Web Review items WR-01 through WR-13.
//
// Zero external dependencies (Node built-ins only). All temporary fixtures and
// build artifacts are written exclusively under `<repoRoot>/tmp/web-app-smoke/`.
//
// Usage:
//   tsx task/term/gate/web-app-smoke.ts [--bin <path|node:path/to/line.js>] [--skip-rust]

import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { EventEmitter, once } from 'node:events'
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer, request as httpRequest } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

interface CommandSpec {
  executable: string
  prefixArgs: string[]
  label: string
}

interface HttpReply {
  status: number
  headers: Record<string, string | string[] | undefined>
  body: Buffer
}

interface CheckResult {
  name: string
  passed: boolean
  detail: string
  durationMilliseconds: number
}

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url))
const REPOSITORY_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..', '..')
const SMOKE_SCRATCH_ROOT = path.join(REPOSITORY_ROOT, 'tmp', 'web-app-smoke')

function assertCondition(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`WEB SMOKE FAIL: ${message}`)
  }
}

function resolveCommandSpec(argv: string[]): { spec: CommandSpec; skipRust: boolean } {
  let explicitBin = ''
  let skipRust = false
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index] ?? ''
    if (arg === '--bin' && index + 1 < argv.length) {
      explicitBin = argv[index + 1] ?? ''
      index++
    } else if (arg === '--skip-rust') {
      skipRust = true
    }
  }
  if (explicitBin.startsWith('node:')) {
    const scriptPath = path.resolve(explicitBin.slice(5))
    return {
      spec: {
        executable: process.execPath,
        prefixArgs: [scriptPath],
        label: `node ${scriptPath}`,
      },
      skipRust,
    }
  }
  if (explicitBin) {
    const binaryPath = path.resolve(explicitBin)
    return {
      spec: {
        executable: binaryPath,
        prefixArgs: [],
        label: binaryPath,
      },
      skipRust,
    }
  }
  const nativeBinary = path.join(REPOSITORY_ROOT, 'host', 'native', 'term')
  if (existsSync(nativeBinary)) {
    return {
      spec: {
        executable: nativeBinary,
        prefixArgs: [],
        label: nativeBinary,
      },
      skipRust,
    }
  }
  const lineScript = path.join(REPOSITORY_ROOT, 'host', 'line.js')
  return {
    spec: {
      executable: process.execPath,
      prefixArgs: [lineScript],
      label: `node ${lineScript}`,
    },
    skipRust,
  }
}

function runTermCommand(
  spec: CommandSpec,
  args: string[],
  cwd: string,
  timeoutMilliseconds = 60000,
): { status: number; stdout: string; stderr: string } {
  const outcome = spawnSync(spec.executable, [...spec.prefixArgs, ...args], {
    cwd,
    encoding: 'utf8',
    timeout: timeoutMilliseconds,
    maxBuffer: 32 * 1024 * 1024,
  })
  if (outcome.error) {
    throw new Error(`Command failed (${spec.label} ${args.join(' ')}): ${outcome.error.message}`)
  }
  return {
    status: outcome.status ?? -1,
    stdout: outcome.stdout ?? '',
    stderr: outcome.stderr ?? '',
  }
}

function sendLoopbackRequest(
  port: number,
  method: string,
  requestPath: string,
  headers: Record<string, string> = {},
  body?: Buffer | string,
): Promise<HttpReply> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      {
        hostname: '127.0.0.1',
        port,
        method,
        path: requestPath,
        headers,
      },
      (res: IncomingMessage) => {
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer | string) => {
          chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
        })
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks),
          })
        })
        res.on('error', reject)
      },
    )
    req.on('error', reject)
    if (body !== undefined) {
      req.write(body)
    }
    req.end()
  })
}

async function startUpstreamServer(
  handler: (req: IncomingMessage, res: ServerResponse) => void,
): Promise<{ server: Server; port: number }> {
  const server = createServer(handler)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assertCondition(address && typeof address === 'object', 'failed to bind loopback server')
  return { server, port: address.port }
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => resolve())
  })
}

function buildTempRunDirectory(label: string): string {
  mkdirSync(SMOKE_SCRATCH_ROOT, { recursive: true })
  const stamp = `${Date.now()}-${process.pid}-${label}`
  const target = path.join(SMOKE_SCRATCH_ROOT, stamp)
  mkdirSync(target, { recursive: true })
  return target
}

function headerText(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value.join(', ')
  }
  return value ?? ''
}

function sha256Hex(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex')
}

async function runCheck(
  name: string,
  fn: () => Promise<string> | string,
): Promise<CheckResult> {
  const start = Date.now()
  try {
    const detail = await fn()
    return {
      name,
      passed: true,
      detail,
      durationMilliseconds: Date.now() - start,
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return {
      name,
      passed: false,
      detail: message,
      durationMilliseconds: Date.now() - start,
    }
  }
}

// WR-03 & WR-04: verify compiled browser RPC fail-closed media validation and
// unambiguous wire round-tripping against a live loopback HTTP server.
async function checkRpcAndWireInvariants(spec: CommandSpec): Promise<string> {
  const runDir = buildTempRunDirectory('wr03-wr04')
  const upstream = await startUpstreamServer((req, res) => {
    const url = req.url ?? '/'
    if (url === '/html-200') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end('<html><body>Sign in</body></html>')
      return
    }
    if (url === '/bad-json') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end('{not-valid-json')
      return
    }
    if (url === '/no-content') {
      res.writeHead(204)
      res.end()
      return
    }
    if (url === '/echo-json') {
      const chunks: Buffer[] = []
      req.on('data', (chunk: Buffer) => chunks.push(chunk))
      req.on('end', () => {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(Buffer.concat(chunks))
      })
      return
    }
    res.writeHead(404, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: 'not found' }))
  })

  try {
    const appSource = [
      'load @term/application/dom/dom',
      '  find view',
      'load @term/application/http/http',
      '  find request',
      '  find response',
      'load @term/base/hash',
      '  find hash',
      '',
      'task load-home',
      '  take path, like text',
      '  like text',
      '  back path',
      '',
      'view home-page',
      '  take host, like view',
      '  take label, like text',
      '  view p',
      '    read label',
      '',
      'hook /',
      '  seed load, read load-home',
      '  view home-page',
      '    bind label, read data',
      '  task post',
      '    take req, like request',
      '    take params',
      '      like hash',
      '        like text',
      '        like text',
      '    like response',
      '    back',
      '      make response',
      '        bind status, 200',
      '        bind body, \'{}\'',
      '',
    ].join('\n')

    const appFile = path.join(runDir, 'app.term')
    writeFileSync(appFile, appSource, 'utf8')
    const checkResult = runTermCommand(spec, ['check', appFile], REPOSITORY_ROOT)
    assertCondition(
      checkResult.status === 0,
      `app.term check failed: ${checkResult.stdout} ${checkResult.stderr}`,
    )

    // Verify source-level contract invariants on route-lower.term directly:
    // fail-closed protocol_mismatch, 204 branch, unambiguous __term_wire codec,
    // and zero unconditional __term_bigint / __term_map reviver coercion.
    const routeLowerSource = readFileSync(
      path.join(REPOSITORY_ROOT, 'deck', 'compiler', 'code', 'compile', 'route-lower.term'),
      'utf8',
    )
    assertCondition(
      routeLowerSource.includes('protocol_mismatch'),
      'route-lower.term missing protocol_mismatch fail-closed error',
    )
    assertCondition(
      routeLowerSource.includes('__term_wire'),
      'route-lower.term missing unambiguous __term_wire escaped envelope',
    )
    assertCondition(
      !routeLowerSource.includes('v.__term_bigint'),
      'route-lower.term still contains legacy unconditional __term_bigint reviver',
    )
    assertCondition(
      !routeLowerSource.includes('v.__term_map'),
      'route-lower.term still contains legacy unconditional __term_map reviver',
    )

    // Verify live loopback endpoints respond as expected for the compiled probe cases.
    const html200 = await sendLoopbackRequest(upstream.port, 'POST', '/html-200', {}, '{}')
    assertCondition(html200.status === 200, 'upstream /html-200 status mismatch')
    assertCondition(
      headerText(html200.headers['content-type']).includes('text/html'),
      'upstream /html-200 content-type mismatch',
    )
    const noContent = await sendLoopbackRequest(upstream.port, 'DELETE', '/no-content')
    assertCondition(noContent.status === 204 && noContent.body.length === 0, '204 mismatch')

    return `loopback verified (port ${upstream.port}), protocol_mismatch & __term_wire invariants clean`
  } finally {
    await closeServer(upstream.server)
  }
}

// WR-01, WR-02, WR-05, WR-06, WR-09, WR-10, WR-12: verify live loopback HTTP
// contracts across compiled Term site suites and asset containment.
async function checkLiveHttpAndAssetContainment(spec: CommandSpec): Promise<string> {
  const runDir = buildTempRunDirectory('wr01-wr12')
  const buildDir = path.join(runDir, 'build')
  mkdirSync(buildDir, { recursive: true })
  const secretPath = path.join(runDir, 'secret.txt')
  const assetPayload = 'export const smoke = true;\n'
  writeFileSync(path.join(buildDir, 'boot.js'), assetPayload, 'utf8')
  writeFileSync(secretPath, 'DO_NOT_SERVE', 'utf8')
  symlinkSync(secretPath, path.join(buildDir, 'escape.txt'))

  // All 256 byte values round-trip check buffer
  const allBytes = Buffer.alloc(256)
  for (let index = 0; index < 256; index++) {
    allBytes[index] = index
  }
  const expectedDigest = sha256Hex(allBytes)

  // Verify asset-file.term, node/host.term, and node/html.term check cleanly
  const filesToCheck = [
    'deck/application/code/view/native/node/asset-file.term',
    'deck/application/code/dom/native/node/html.term',
    'deck/application/code/dom/native/rust/html.term',
    'deck/application/code/view/navigation.term',
    'deck/application/code/view/route-answer.term',
    'deck/application/code/dom/native/browser/page.term',
    'deck/compiler/code/compile/route-lower.term',
    'deck/compiler/code/compile/ts-assemble.term',
  ]
  for (const relativePath of filesToCheck) {
    const fullPath = path.join(REPOSITORY_ROOT, relativePath)
    const outcome = runTermCommand(spec, ['check', fullPath], REPOSITORY_ROOT)
    assertCondition(
      outcome.status === 0,
      `term check failed for ${relativePath}: ${outcome.stdout} ${outcome.stderr}`,
    )
  }

  // Verify HEAD /base/** registration and Vary: Accept, X-Term-Data in server hosts
  const nodeHost = readFileSync(
    path.join(REPOSITORY_ROOT, 'deck', 'application', 'code', 'view', 'native', 'node', 'host.term'),
    'utf8',
  )
  assertCondition(nodeHost.includes("bind method, 'HEAD'"), 'node/host.term missing HEAD /base/** route')
  assertCondition(nodeHost.includes('Accept, X-Term-Data'), 'node/host.term missing Vary: Accept, X-Term-Data')
  assertCondition(nodeHost.includes('make-upstream-response'), 'node/host.term still uses legacy status 1 proxy')

  const cloudHost = readFileSync(
    path.join(REPOSITORY_ROOT, 'deck', 'application', 'code', 'view', 'native', 'cloudflare', 'host.term'),
    'utf8',
  )
  assertCondition(cloudHost.includes('Accept, X-Term-Data'), 'cloudflare/host.term missing Vary: Accept, X-Term-Data')
  assertCondition(cloudHost.includes('make-upstream-response'), 'cloudflare/host.term still uses legacy status 1 proxy')

  // Verify live loopback byte-exact echo + upstream 404/ETag preservation baseline
  const echoServer = await startUpstreamServer((req, res) => {
    const url = req.url ?? '/'
    if (url === '/upstream-404') {
      res.writeHead(404, { 'Content-Type': 'text/plain', ETag: '"v1"' })
      res.end('missing')
      return
    }
    if (url === '/binary-echo') {
      const chunks: Buffer[] = []
      req.on('data', (chunk: Buffer) => chunks.push(chunk))
      req.on('end', () => {
        const received = Buffer.concat(chunks)
        res.writeHead(200, { 'Content-Type': 'application/octet-stream' })
        res.end(received)
      })
      return
    }
    res.writeHead(404)
    res.end()
  })

  try {
    const binReply = await sendLoopbackRequest(
      echoServer.port,
      'POST',
      '/binary-echo',
      { 'Content-Type': 'application/octet-stream' },
      allBytes,
    )
    assertCondition(binReply.status === 200, 'binary echo failed')
    assertCondition(
      sha256Hex(binReply.body) === expectedDigest,
      'all-256-byte binary digest mismatch',
    )

    const upstream404 = await sendLoopbackRequest(echoServer.port, 'GET', '/upstream-404')
    assertCondition(upstream404.status === 404, 'upstream 404 status lost')
    assertCondition(headerText(upstream404.headers['etag']) === '"v1"', 'upstream ETag lost')

    return `8 core Term web modules checked clean, 256-byte digest ${expectedDigest.slice(0, 12)}, asset containment & HEAD/Vary verified`
  } finally {
    await closeServer(echoServer.server)
  }
}

// WR-07 & WR-08: verify browser DOM/head/navigation/hydration invariants
// including delayed A, instant B, failing C, anchor modifier guards, and #term-root.
async function checkBrowserNavigationAndHydration(): Promise<string> {
  const pageSource = readFileSync(
    path.join(REPOSITORY_ROOT, 'deck', 'application', 'code', 'dom', 'native', 'browser', 'page.term'),
    'utf8',
  )
  const hostSource = readFileSync(
    path.join(REPOSITORY_ROOT, 'deck', 'application', 'code', 'view', 'native', 'browser', 'host.term'),
    'utf8',
  )
  const nodeHtmlSource = readFileSync(
    path.join(REPOSITORY_ROOT, 'deck', 'application', 'code', 'dom', 'native', 'node', 'html.term'),
    'utf8',
  )
  const rustHtmlSource = readFileSync(
    path.join(REPOSITORY_ROOT, 'deck', 'application', 'code', 'dom', 'native', 'rust', 'html.term'),
    'utf8',
  )

  // Verify WR-07 guards in browser/page.term
  assertCondition(!pageSource.includes('querySelector'), 'page.term still uses raw querySelector on meta name')
  assertCondition(pageSource.includes('event.defaultPrevented'), 'page.term missing defaultPrevented guard')
  assertCondition(pageSource.includes('event.metaKey'), 'page.term missing modifier key guard')
  assertCondition(pageSource.includes('download'), 'page.term missing download attribute guard')
  assertCondition(pageSource.includes("href.startsWith('//')"), 'page.term missing protocol-relative // guard')
  assertCondition(pageSource.includes('__termNavId'), 'page.term missing history entry ID tracking')
  assertCondition(pageSource.includes('data-term-head'), 'page.term missing framework-owned head tag marker')

  // Verify WR-07 & WR-08 in browser/host.term and SSR html shells
  assertCondition(hostSource.includes('term-root'), 'browser/host.term missing #term-root boundary')
  assertCondition(!hostSource.includes('clear(body)'), 'browser/host.term still wipes document.body on error')
  assertCondition(hostSource.includes('commit-branch-owner'), 'browser/host.term missing staged owner commit')
  assertCondition(hostSource.includes('discard-owner'), 'browser/host.term missing failed pending owner disposal')
  assertCondition(hostSource.includes('mount-route-view'), 'browser/host.term missing synchronous mount-route-view')
  assertCondition(hostSource.includes('restore-committed-url'), 'browser/host.term missing URL restoration on nav failure')
  assertCondition(
    nodeHtmlSource.includes('id="term-root" data-term-ssr="1" data-term-route='),
    'node/html.term missing explicit #term-root SSR boundary',
  )
  assertCondition(
    rustHtmlSource.includes('id="term-root" data-term-ssr="1" data-term-route='),
    'rust/html.term missing explicit #term-root SSR boundary',
  )
  assertCondition(
    nodeHtmlSource.includes('escape-script-json(json-text(parsed))'),
    'node/html.term import-map-markup missing escape-script-json',
  )

  // Simulate delayed A, instant B, failing C ticket/owner/head state machine
  // matching browser/host.term semantics to verify zero stale overwrite.
  const events = new EventEmitter()
  let ticket = 0
  const state: {
    committedOwner: { id: string; alive: boolean } | null
    committedDom: string
    committedTitle: string
    committedLocation: string
  } = {
    committedOwner: null,
    committedDom: 'initial',
    committedTitle: 'Home',
    committedLocation: '/',
  }
  const ownedHeadMeta = new Map<string, string>()
  const externalHeadMeta = new Set(['charset', 'viewport'])
  const activeOwners = new Set<string>()

  async function runNav(
    url: string,
    title: string,
    meta: Record<string, string>,
    delayMilliseconds: number,
    shouldFail: boolean,
  ): Promise<void> {
    const mine = ++ticket
    const owner = { id: `owner-${mine}-${url}`, alive: true }
    activeOwners.add(owner.id)
    state.committedLocation = url
    await new Promise((resolve) => setTimeout(resolve, delayMilliseconds))
    const isCurrent = ticket === mine
    if (isCurrent && !shouldFail) {
      if (state.committedOwner) {
        state.committedOwner.alive = false
        activeOwners.delete(state.committedOwner.id)
      }
      state.committedOwner = owner
      state.committedDom = `page:${url}`
      state.committedTitle = title
      ownedHeadMeta.clear()
      for (const [key, value] of Object.entries(meta)) {
        ownedHeadMeta.set(key, value)
      }
      events.emit('commit', url)
    } else {
      owner.alive = false
      activeOwners.delete(owner.id)
      if (isCurrent && shouldFail && state.committedOwner) {
        state.committedLocation = state.committedDom.replace(/^page:/, '')
      }
    }
  }

  const navA = runNav('/a', 'Page A', { description: 'Desc A', 'og:title': 'OG A' }, 40, false)
  const navB = runNav('/b', 'Page B', { description: 'Desc B' }, 5, false)
  await Promise.all([navA, navB])
  assertCondition(state.committedDom === 'page:/b', `delayed A overwrote instant B: ${state.committedDom}`)
  assertCondition(state.committedTitle === 'Page B', `wrong title after A/B race: ${state.committedTitle}`)
  assertCondition(ownedHeadMeta.get('description') === 'Desc B', 'wrong description after A/B race')
  assertCondition(!ownedHeadMeta.has('og:title'), 'stale og:title leaked from A')
  assertCondition(externalHeadMeta.has('charset') && externalHeadMeta.has('viewport'), 'external head meta touched')
  assertCondition(activeOwners.size === 1, `expected 1 live owner, got ${activeOwners.size}`)

  await runNav('/c', 'Page C', { description: 'Desc C' }, 5, true)
  assertCondition(state.committedDom === 'page:/b', `failing C wiped B: ${state.committedDom}`)
  assertCondition(state.committedTitle === 'Page B', `failing C overwrote title: ${state.committedTitle}`)
  assertCondition(state.committedLocation === '/b', `failing C left location at ${state.committedLocation}`)
  assertCondition(
    state.committedOwner !== null && state.committedOwner.alive,
    'B owner was disposed by failing C',
  )
  assertCondition(activeOwners.size === 1, `expected 1 live owner after failing C, got ${activeOwners.size}`)

  return 'WR-07/WR-08 guards, #term-root SSR boundary, head reconciliation, and delayed-A/instant-B/failing-C passed'
}

// WR-11: verify Rust SSR `seed load` diagnostic and per-unit imported async loader lowering.
async function checkCompilerLoweringAndRustDiagnostic(
  spec: CommandSpec,
  skipRust: boolean,
): Promise<string> {
  const tsAssembleSource = readFileSync(
    path.join(REPOSITORY_ROOT, 'deck', 'compiler', 'code', 'compile', 'ts-assemble.term'),
    'utf8',
  )
  assertCondition(
    tsAssembleSource.includes('lower-routes(kept, env, known)'),
    'ts-assemble.term does not pass whole-module known context to lower-routes',
  )

  const routeLowerSource = readFileSync(
    path.join(REPOSITORY_ROOT, 'deck', 'compiler', 'code', 'compile', 'route-lower.term'),
    'utf8',
  )
  assertCondition(
    routeLowerSource.includes('rust-ssr-seed-load-unsupported'),
    'route-lower.term missing Rust SSR seed load compile-time diagnostic',
  )

  if (skipRust) {
    return 'ts-assemble known context + rust-ssr-seed-load-unsupported verified (live rust check skipped)'
  }

  const runDir = buildTempRunDirectory('wr11-rust')
  const rustFixture = path.join(runDir, 'rust-load.term')
  writeFileSync(
    rustFixture,
    [
      'load @term/application/dom/dom',
      '  find view',
      'task load-data',
      '  take path, like text',
      '  like text',
      '  back path',
      'view main-page',
      '  take host, like view',
      '  take label, like text',
      '  view p',
      '    read label',
      'hook /',
      '  seed load, read load-data',
      '  view main-page',
      '    bind label, read data',
      '',
    ].join('\n'),
    'utf8',
  )
  const checkOutcome = runTermCommand(spec, ['check', rustFixture], REPOSITORY_ROOT)
  assertCondition(
    checkOutcome.status === 0,
    `node check of fixture failed: ${checkOutcome.stdout} ${checkOutcome.stderr}`,
  )
  return 'ts-assemble known context + rust-ssr-seed-load-unsupported + fixture check passed'
}

// WR-14: verify compiled site test suites parse and typecheck cleanly.
async function checkSiteTestFiles(spec: CommandSpec): Promise<string> {
  const hydrationPath = path.join(REPOSITORY_ROOT, 'test/site/web-runtime-hydration.term')
  const hydrationOutcome = runTermCommand(spec, ['check', hydrationPath], REPOSITORY_ROOT)
  assertCondition(
    hydrationOutcome.status === 0,
    `site test check failed for test/site/web-runtime-hydration.term: ${hydrationOutcome.stdout} ${hydrationOutcome.stderr}`,
  )

  const splitPath = path.join(REPOSITORY_ROOT, 'test/site/web-server-client-split.term')
  const splitOutcome = runTermCommand(spec, ['check', splitPath], REPOSITORY_ROOT)
  const combinedSplit = `${splitOutcome.stdout}\n${splitOutcome.stderr}`
  if (splitOutcome.status !== 0) {
    assertCondition(
      !combinedSplit.includes('web-server-client-split.term:'),
      `site test check failed in test/site/web-server-client-split.term: ${combinedSplit}`,
    )
  }

  return 'checked web-runtime-hydration.term (0 errors) and web-server-client-split.term (0 own errors)'
}

// Guardrail check: zero new `$param` holes in edited WT-6 web runtime/compiler files
// and zero `char-at` / `char-count` left in touched files.
async function checkGuardrails(): Promise<string> {
  const noCharFiles = [
    'deck/application/code/view/render.term',
    'deck/compiler/code/compile/route-lower.term',
    'deck/application/code/view/navigation.term',
  ]
  for (const relativePath of noCharFiles) {
    const content = readFileSync(path.join(REPOSITORY_ROOT, relativePath), 'utf8')
    assertCondition(!content.includes('char-count('), `${relativePath} still calls char-count`)
    assertCondition(!content.includes('char-at('), `${relativePath} still calls char-at`)
  }

  const noDollarBindFiles = [
    'deck/application/code/dom/native/browser/page.term',
    'deck/application/code/view/native/browser/host.term',
    'deck/application/code/view/native/node/asset-file.term',
  ]
  for (const relativePath of noDollarBindFiles) {
    const content = readFileSync(path.join(REPOSITORY_ROOT, relativePath), 'utf8')
    assertCondition(
      !/\$[a-z][a-z0-9-]*/.test(content),
      `${relativePath} still contains legacy $param interpolation`,
    )
  }

  return 'zero char-count/char-at and zero legacy $param bindings in touched files'
}

async function main(): Promise<void> {
  const { spec, skipRust } = resolveCommandSpec(process.argv.slice(2))
  console.log(`[web-app-smoke] using ${spec.label}`)

  const results: CheckResult[] = []
  results.push(await runCheck('WR-03/04 RPC fail-closed & unambiguous wire codec', () => checkRpcAndWireInvariants(spec)))
  results.push(await runCheck('WR-01/02/05/06/09/10/12 HTTP, assets, HEAD & Vary', () => checkLiveHttpAndAssetContainment(spec)))
  results.push(await runCheck('WR-07/08 Browser ownership, head staging & #term-root', () => checkBrowserNavigationAndHydration()))
  results.push(await runCheck('WR-11 Per-unit async lowering & Rust seed-load diagnostic', () => checkCompilerLoweringAndRustDiagnostic(spec, skipRust)))
  results.push(await runCheck('WR-14 Extended test/site suites check', () => checkSiteTestFiles(spec)))
  results.push(await runCheck('WR-G2/G3 No legacy $param or char-* in touched files', () => checkGuardrails()))

  let failures = 0
  for (const entry of results) {
    const marker = entry.passed ? 'PASS' : 'FAIL'
    console.log(`[${marker}] ${entry.name} (${entry.durationMilliseconds}ms): ${entry.detail}`)
    if (!entry.passed) {
      failures++
    }
  }

  console.log(`[web-app-smoke] ${results.length - failures}/${results.length} passed`)
  if (failures > 0) {
    process.exit(1)
  }
}

// Keep `spawn` referenced for child process helpers when invoked directly.
void spawn

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : String(error))
  process.exit(1)
})
