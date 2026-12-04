// THE READ TRACE behind task/port-build.ts's skip (term-cli-in-term-0002).
//
// A port's output is a function of the compiler (fingerprinted apart, from the bundle's inputs) and of every file the
// compile reads. Rather than predict that set, which spans the load closure, the stdlib, role and lean files, mill
// grammars, native files the prelude reads and any cache the compiler keeps on disk, this module WATCHES it: it wraps
// the synchronous `fs` reads every importer of `node:fs` / `fs` reaches (named ESM imports too, through
// `syncBuiltinESMExports`), and writes down each observation once, as what was seen: a content hash for a read, a yes or
// no for `existsSync`, a kind and size for a stat, the sorted entries for a directory. A later run re-performs every
// observation and skips a module only when each one still sees the same thing.
//
// It must be imported BEFORE the compiler, so a read a compiler module makes while it loads is in the trace too: ESM
// evaluates imports in order, and port-build.ts imports this first.
//
// SOUNDNESS (decision 038 of note/project/term/self-host/change/001-finish-self-host/decision/). Each module is keyed
// by the observations ITS OWN compile made (beginModule / endModule), every one of them, a repeat of an observation an
// earlier module made first included, so a file read while building module k is no key of module k + 1. That holds
// only while no in-memory cache carries one module's reads into another, and the decision lists every cache of the
// stage0 bundle that could: port-build makes the resolver, the role reader and the parse and walk memos per module, and
// the one cache it cannot reach, resolve.ts `codeRootCache` (keyed by a deck.tree's mtime, which it stats on every
// call), is attributed here: a stat that sees a file also records that file's read. Whatever the process observed
// OUTSIDE every module (stage0 loading, port-build between modules) is a key of every later module. A read the trace
// cannot describe (a descriptor it never saw opened for reading, a write open, a stream) marks the process UNTRACKABLE
// from that point on (a read-only `openSync` of a path is a read of it, A READ-ONLY DESCRIPTOR below), and an
// untrackable module is never skipped.
//
// It also keeps, per compile, the `.tree` sources that compile read (openWindow / closeWindow), which port-build
// checks again just before it writes the port, so a run never writes output of a source that has since changed.

import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { syncBuiltinESMExports } from 'node:module'
import { resolve as resolvePath } from 'node:path'
import { fileURLToPath } from 'node:url'

// the unwrapped functions, for port-build's own IO (the module list, reading and writing outputs, the manifest) and for
// checking an observation, none of which belongs in a trace
export const real = {
  readFileSync: fs.readFileSync,
  writeFileSync: fs.writeFileSync,
  existsSync: fs.existsSync,
  statSync: fs.statSync,
  lstatSync: fs.lstatSync,
  readdirSync: fs.readdirSync,
  realpathSync: fs.realpathSync,
  accessSync: fs.accessSync,
  mkdirSync: fs.mkdirSync,
  renameSync: fs.renameSync,
}

// the key an observation is filed under: the operation and the absolute path, `\0` between
export const UNTRACKABLE = 'untrackable\0'

// every distinct observation this process made, in the order first made, with what it saw
const seen = new Map<string, string>()
// stat-stamped content hash cache for `look('read', path)`: avoids redundant open + readFileSync + SHA-256
// across hundreds of entries when a file's (dev, ino, size, mtimeNs, ctimeNs) is unchanged
const readCache = new Map<string, { stamp: string; hash: string }>()
let recording = true
let depth = 0

export function sha(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex')
}

function absolute(path: unknown): string | undefined {
  if (typeof path === 'string') {
    return resolvePath(path)
  }

  if (path instanceof URL) {
    return fileURLToPath(path)
  }

  if (Buffer.isBuffer(path)) {
    return resolvePath(path.toString())
  }

  return undefined
}

function thrown(error: unknown): string {
  return `throw:${(error as { code?: string }).code ?? 'unknown'}`
}

// what the operation sees at the path NOW, through the unwrapped functions. The same function records an observation
// and checks one, so the two can never disagree about what counts as the same
export function observe(op: string, path: string): string {
  return untraced(() => look(op, path))
}

// run port-build's own IO with nothing recorded: Node's `readFileSync` of a Buffer opens the file through the module
// object, which would otherwise mark the process untrackable
export function untraced<T>(run: () => T): T {
  depth++

  try {
    return run()
  } finally {
    depth--
  }
}

function look(op: string, path: string): string {
  try {
    switch (op) {
      case 'read': {
        const stat = real.statSync(path, { bigint: true })

        if (stat.isFile()) {
          const stamp = `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`
          const held = readCache.get(path)

          if (held !== undefined && held.stamp === stamp) {
            return held.hash
          }

          const hash = sha(real.readFileSync(path))

          readCache.set(path, { stamp, hash })
          return hash
        }

        return sha(real.readFileSync(path))
      }
      case 'exists':
        return real.existsSync(path) ? '1' : '0'
      case 'stat':
      case 'lstat': {
        const stat = op === 'stat' ? real.statSync(path) : real.lstatSync(path)
        const kind = stat.isFile() ? 'f' : stat.isDirectory() ? 'd' : stat.isSymbolicLink() ? 'l' : 'o'

        // a file's size, which is what a reader could learn of it without reading it. Never its time: the key is content
        return stat.isFile() ? `${kind}:${stat.size}` : kind
      }
      case 'list':
        return real
          .readdirSync(path, { withFileTypes: true })
          .map(entry => `${entry.name}/${entry.isFile() ? 'f' : entry.isDirectory() ? 'd' : entry.isSymbolicLink() ? 'l' : 'o'}`)
          .sort()
          .join('\n')
      case 'real':
        return real.realpathSync(path)
      case 'access':
        real.accessSync(path)
        return 'ok'
      default:
        return 'unknown-op'
    }
  } catch (error) {
    return thrown(error)
  }
}

function note(op: string, path: unknown): void {
  if (!recording || depth > 0) {
    return
  }

  const at = absolute(path)

  if (at === undefined) {
    seen.set(UNTRACKABLE, 'never')
    return
  }

  touch(op, at)

  // THE STAT-KEYED CACHE (decision 038): resolve.ts `codeRootOf` stats `<dir>/deck.tree` on every call and reads it
  // only when its mtime moved, so a module served from that cache shows the stat and never the read. Any stat that sees
  // a file stands for the read behind it
  if ((op === 'stat' || op === 'lstat') && seen.get(`${op}\0${at}`)?.startsWith('f:')) {
    touch('read', at)
  }
}

// one observation, written down the first time the process makes it, and a key of the module being built (or of every
// later module, outside one) every time
function touch(op: string, at: string): void {
  const key = `${op}\0${at}`

  if (!seen.has(key)) {
    seen.set(key, observe(op, at))
  }

  ;(own ?? outside).add(key)
}

// THE KEY OF ONE MODULE (decision 038): what its own compile observed, and what the process observed outside any
// module, which every module after it carries
let own: Set<string> | undefined
const outside = new Set<string>()

export function beginModule(): void {
  own = new Set()
}

// the module's keys: its own observations, everything observed outside a module so far, and UNTRACKABLE once the
// process has made a read it cannot describe. Each is checked again now, and one that no longer sees what the process
// first saw (a file changed while the run went on) gives UNTRACKABLE, so the entry can never claim a file's old content
// for an output built from its new one. Such a module alone is marked: the process stays trackable for the others
export function endModule(): string[] {
  const keys = new Set([...outside, ...(own ?? [])])
  own = undefined

  for (const key of keys) {
    if (key === UNTRACKABLE) {
      continue
    }

    const cut = key.indexOf('\0')

    if (observe(key.slice(0, cut), key.slice(cut + 1)) !== seen.get(key)) {
      keys.add(UNTRACKABLE)
      break
    }
  }

  if (seen.has(UNTRACKABLE)) {
    keys.add(UNTRACKABLE)
  }

  return [...keys]
}

// THE SOURCES OF ONE COMPILE (term-cli-in-term-0151), for port-build's check at write time. While a window is open,
// every `.tree` file read is written down with the hash of what it held then, the first read of each, whether or not
// the trace saw it before (the trace keeps only a file's FIRST observation in the process). A port is emitted whole,
// with every module it loads, so its output is stale once any of these has changed
let window: Map<string, string> | undefined

export function openWindow(): void {
  window = new Map()
}

export function closeWindow(): Map<string, string> {
  const read = window ?? new Map<string, string>()
  window = undefined
  return read
}

// a wrapper that records the observation, then calls through. Calls the original makes into `fs` itself (Node's
// `readFileSync` opens, stats and reads through the module object) are inside it and not observed again
function wrap<F extends (...args: any[]) => any>(original: F, op: string | null): F {
  return function (this: unknown, ...args: any[]) {
    if (op === null) {
      if (recording && depth === 0) {
        seen.set(UNTRACKABLE, 'never')
      }
    } else {
      note(op, args[0])

      if (op === 'read' && window && depth === 0) {
        const at = absolute(args[0])

        if (at?.endsWith('.tree') && !window.has(at)) {
          window.set(at, observe('read', at))
        }
      }
    }

    depth++

    try {
      return original.apply(this, args)
    } finally {
      depth--
    }
  } as F
}

const target = fs as unknown as Record<string, (...args: any[]) => any>

target.readFileSync = wrap(fs.readFileSync, 'read')
target.existsSync = wrap(fs.existsSync, 'exists')
target.statSync = wrap(fs.statSync, 'stat')
target.lstatSync = wrap(fs.lstatSync, 'lstat')
target.readdirSync = wrap(fs.readdirSync, 'list')
target.realpathSync = wrap(fs.realpathSync, 'real')
target.accessSync = wrap(fs.accessSync, 'access')

;(target.realpathSync as unknown as { native: unknown }).native = wrap(fs.realpathSync.native, 'real')

// A READ-ONLY DESCRIPTOR (item term-self-host-001-1041). An `openSync` of a path for reading is a read of that path:
// whatever is read through the descriptor is the file's content, which the read observation hashes, and an `fstatSync`
// of it learns the kind and size a stat would. Node's own `readFileSync` opens and reads through the module object, and
// from node 23 the ESM loader under tsx's synchronous hooks loads a module's source with the ORIGINAL `readFileSync`,
// at depth 0, so its `openSync` and `readSync` reached here. Marked untrackable, they made every module of every run
// on node 24 a compile (port-build loads stage0 through that loader). So a read-only open is filed as a read, its
// descriptor is remembered until it is closed, and a read or fstat through a remembered descriptor is no untrackable
// read. Any other open (a write, an append, a descriptor this trace never saw opened) stays untrackable
const readOnly = new Set<number>()

function readOnlyFlags(flags: unknown): boolean {
  if (flags === undefined || flags === null) {
    return true
  }

  if (typeof flags === 'string') {
    return flags === 'r' || flags === 'rs' || flags === 'sr'
  }

  if (typeof flags === 'number') {
    const { O_WRONLY, O_RDWR, O_CREAT, O_TRUNC, O_APPEND } = fs.constants

    return (flags & (O_WRONLY | O_RDWR | O_CREAT | O_TRUNC | O_APPEND)) === 0
  }

  return false
}

const openSync = fs.openSync

target.openSync = function (this: unknown, ...args: any[]) {
  const at = absolute(args[0])
  const filed = recording && depth === 0 && at !== undefined && readOnlyFlags(args[1])

  if (filed) {
    note('read', at)

    if (window && at.endsWith('.tree') && !window.has(at)) {
      window.set(at, observe('read', at))
    }
  } else if (recording && depth === 0) {
    seen.set(UNTRACKABLE, 'never')
  }

  depth++

  let fd: number

  try {
    fd = openSync.apply(fs, args as Parameters<typeof fs.openSync>)
  } finally {
    depth--
  }

  if (filed) {
    readOnly.add(fd)
  }

  return fd
} as typeof fs.openSync

for (const name of ['readSync', 'readvSync', 'fstatSync']) {
  const original = target[name]!

  target[name] = function (this: unknown, ...args: any[]) {
    if (recording && depth === 0 && !readOnly.has(args[0])) {
      seen.set(UNTRACKABLE, 'never')
    }

    depth++

    try {
      return original.apply(this, args)
    } finally {
      depth--
    }
  }
}

const closeSync = fs.closeSync

target.closeSync = function (this: unknown, ...args: any[]) {
  readOnly.delete(args[0])
  return closeSync.apply(fs, args as Parameters<typeof fs.closeSync>)
} as typeof fs.closeSync

// reads the trace cannot describe as content at a path, and every asynchronous read, which could land at any time:
// one made while recording marks the process untrackable, so no module after it is skipped
const UNTRACKED = [
  'opendirSync',
  'readlinkSync',
  'createReadStream',
  'readFile',
  'readdir',
  'stat',
  'lstat',
  'access',
  'open',
  'opendir',
  'realpath',
  'exists',
  'readlink',
]

for (const name of UNTRACKED) {
  if (typeof target[name] === 'function') {
    target[name] = wrap(target[name]!, null)
  }
}

const promises = fs.promises as unknown as Record<string, (...args: any[]) => any>

for (const name of ['readFile', 'readdir', 'stat', 'lstat', 'access', 'open', 'opendir', 'realpath', 'readlink']) {
  if (typeof promises[name] === 'function') {
    promises[name] = wrap(promises[name]!, null)
  }
}

syncBuiltinESMExports()

// stop or resume recording: port-build pauses it around its own bookkeeping that reaches `fs` through another module
export function setRecording(on: boolean): void {
  recording = on
}

// A WORKER (port-build's THE JOBS). Each worker process has its own trace, and what a module observes there comes back
// to the process that writes the manifest. What the worker observed while it loaded is the same as what that process
// observed while it loaded, and that process files it as outside every module, so the worker drops it here and endModule
// then answers the module's own keys alone
export function forgetOutside(): void {
  outside.clear()
}

// the module's own keys, each with what this process saw, in the order first made, and whether the process is untrackable
export function sightings(keys: string[]): { rows: [string, string][]; untrackable: boolean } {
  return { rows: keys.filter(key => key !== UNTRACKABLE).map(key => [key, seen.get(key)!]), untrackable: seen.has(UNTRACKABLE) }
}

// one module's observations, made in a worker, taken in as this process would have made them: a row new to the table goes
// on its end, in the order the module made it, so a build by workers writes the table a build in one process writes. The
// answer is the module's keys. `moved`: the worker's endModule found a key no longer holding. A row that disagrees with
// what an earlier module saw is the same fact seen across two processes (a file changed while the run went on), and both
// mark this module alone, the way endModule does. `untrackable` stays, as it does in one process
export function adopt(rows: [string, string][], moved: boolean, untrackable: boolean): string[] {
  const keys = new Set(outside)

  if (untrackable) {
    seen.set(UNTRACKABLE, 'never')
  }

  for (const [key, saw] of rows) {
    const held = seen.get(key)

    if (held === undefined) {
      seen.set(key, saw)
    } else if (held !== saw) {
      moved = true
    }

    keys.add(key)
  }

  if (moved || seen.has(UNTRACKABLE)) {
    keys.add(UNTRACKABLE)
  }

  return [...keys]
}

// every observation so far, in the order first made
export function observations(): [string, string][] {
  return [...seen]
}

export function observationCount(): number {
  return seen.size
}
