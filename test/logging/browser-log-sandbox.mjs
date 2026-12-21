import fs from 'node:fs'
import vm from 'node:vm'

const runtimePath = process.argv[2]
const domOpsPath = process.argv[3]
const workerOpsPath = process.argv[4]
const rawSource = fs.readFileSync(runtimePath, 'utf8')
const domOps = JSON.parse(fs.readFileSync(domOpsPath, 'utf8'))
const workerOps = JSON.parse(fs.readFileSync(workerOpsPath, 'utf8'))

function stripTypes(source) {
  const mod = process.getBuiltinModule('node:module')
  if (typeof mod?.stripTypeScriptTypes === 'function') {
    return mod.stripTypeScriptTypes(source)
  }
  throw new Error('node:module stripTypeScriptTypes unavailable')
}

const jsSource = stripTypes(rawSource) + '\n;globalThis.__exportedLog = log;\n'

function runInSandbox(withDom, ops) {
  const calls = []
  const mockConsole = {
    debug: (...items) => calls.push({ method: 'debug', args: items }),
    info: (...items) => calls.push({ method: 'info', args: items }),
    warn: (...items) => calls.push({ method: 'warn', args: items }),
    error: (...items) => calls.push({ method: 'error', args: items }),
    log: (...items) => calls.push({ method: 'log', args: items }),
    groupCollapsed: (...items) => calls.push({ method: 'groupCollapsed', args: items }),
    groupEnd: () => calls.push({ method: 'groupEnd', args: [] }),
  }
  const sandbox = { console: mockConsole, JSON, Object, Array, String, Number, Boolean, Math }
  sandbox.globalThis = sandbox
  if (withDom) {
    sandbox.window = {}
    sandbox.document = {}
  }
  vm.runInNewContext(jsSource, sandbox)
  const runtime = sandbox.__exportedLog

  const isBrowser = runtime.isBrowserEnvironment()
  const defaultMode = runtime.defaultLogMode()

  // Exercise context stack
  const prev1 = runtime.contextPush(10)
  const slot1 = runtime.contextSlot()
  const prev2 = runtime.contextPush(20)
  const slot2 = runtime.contextSlot()
  runtime.contextPop(prev2)
  const afterPop1 = runtime.contextSlot()
  runtime.contextPop(prev1)
  const afterPop2 = runtime.contextSlot()

  for (const op of ops) {
    if (op.kind === 'raw') {
      runtime.writeRaw(op.level, op.message)
    } else if (op.kind === 'styled') {
      runtime.writeStyled(op.level, op.pattern, op.styles, op.inspectableJson)
    } else if (op.kind === 'group-open') {
      runtime.openGroup(op.pattern, op.styles)
    } else if (op.kind === 'group-close') {
      runtime.closeGroup()
    } else if (op.kind === 'inspect') {
      runtime.writeObject(op.payloadJson)
    }
  }

  return {
    isBrowser,
    defaultMode,
    context: [prev1, slot1, prev2, slot2, afterPop1, afterPop2],
    calls,
  }
}

const domResult = runInSandbox(true, domOps)
const workerResult = runInSandbox(false, workerOps)

const domSerialized = JSON.stringify(domResult)
const workerSerialized = JSON.stringify(workerResult)

const checks = {
  domIsBrowser: domResult.isBrowser === true,
  domDefaultMode: domResult.defaultMode === 'browser',
  domContext: JSON.stringify(domResult.context) === '[0,10,10,20,10,0]',
  domHasDebug: domResult.calls.some(c => c.method === 'debug' && String(c.args[0]).includes('%c')),
  domHasInfo: domResult.calls.some(c => c.method === 'info' && String(c.args[0]).includes('GET /users 200')),
  domHasWarn: domResult.calls.some(c => c.method === 'warn' && String(c.args[0]).includes('WARN ')),
  domHasError: domResult.calls.some(c => c.method === 'error' && String(c.args[0]).includes('Query failed')),
  domHasNestedGroup: domResult.calls.some(c => c.method === 'groupCollapsed' && String(c.args[0]).includes('Session loaded')),
  domHasErrorDetailsGroup: domResult.calls.some(c => c.method === 'groupCollapsed' && String(c.args[0]).includes('details')),
  domHasStdlibCollapsed: domResult.calls.some(c => c.method === 'groupCollapsed' && String(c.args[0]).includes('stdlib frames (1)')),
  domHasCauseChain: domResult.calls.some(c => c.method === 'log' && String(c.args[0]).includes('caused by: timeout: socket timed out')),
  domHasSourceCaret: domResult.calls.some(c => c.method === 'log' && String(c.args[0]).includes('^^^^^^^^^^^^')),
  domZeroLeaks: !domSerialized.includes('hunter2') && !domSerialized.includes('tok-secret-999'),
  workerNotBrowser: workerResult.isBrowser === false,
  workerDefaultJson: workerResult.defaultMode === 'json',
  workerContext: JSON.stringify(workerResult.context) === '[0,10,10,20,10,0]',
  workerHasJsonInfo: workerResult.calls.some(c => c.method === 'info' && String(c.args[0]).includes('"message":"GET /users 200"')),
  workerHasJsonError: workerResult.calls.some(c => c.method === 'error' && String(c.args[0]).includes('"message":"Query failed"')),
  workerNoPercentC: workerResult.calls.every(c => !String(c.args[0] ?? '').includes('%c')),
  workerZeroLeaks: !workerSerialized.includes('hunter2') && !workerSerialized.includes('tok-secret-999'),
}

const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name)
if (failed.length > 0) {
  process.stderr.write('FAILED: ' + failed.join(', ') + '\n')
  process.exit(1)
}
process.stdout.write('SANDBOX_OK:' + Object.keys(checks).length + '\n')
