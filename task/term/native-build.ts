// THE NATIVE TERM (item term-self-host-001-0161 requirement 1, 07-the-binary.md "Forwarding, during the transition"):
// the console, deck/cli/code/line/base.tree, emitted for Rust by this checkout's CLI and built by cargo in release
// mode (`term build --emit rust --compile`), the binary put at host/native/term, beside host/line.js, which is where its
// forward finds the node build (work/hook/console.tree `console-forward`). The lowering (item 0800) decides which
// verbs are native from the build's own closure, and writes the command line of every forwarded route as the program's
// `console-forwarded`. This reads that record back from the emitted Rust, and the task of each arm of the match, and
// writes host/native/build.json, the record `pnpm term:native-verbs` prints.
//
//   pnpm make:native
//   tsx task/term/native-build.ts --emit-only --out <dir> [--toolchain <channel>]
//   tsx task/term/native-build.ts --crate <dir> --target <triple> --out-bin <file> [--record <file>]
//
// The default build writes under .base/@term/code/native/ (its Rust and its cargo target) and host/native/. Nothing else.

import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { CALLER_CWD, TERM_ROOT } from './root'

const LINE = join(TERM_ROOT, 'host', 'line.js')
const ENTRY = 'code/line/base.term'
const CALL = join(TERM_ROOT, 'deck', 'cli')
const WORK = join(TERM_ROOT, '.base', '@term', 'code', 'native')
const BUILD = join(WORK, 'build')
const EMIT_STAGE = join(WORK, 'emit')
const HOST = join(TERM_ROOT, 'host', 'native')
const BINARY = join(HOST, process.platform === 'win32' ? 'term.exe' : 'term')
const RECORD = join(HOST, 'build.json')

export type NativeRecord = {
  // the console the binary was built from, relative to the Term root
  entry: string
  bytes: number
  // the command line of every route the build forwards to the node build, as the lowering wrote them
  forwarded: string[]
  // the task of every arm of the match: called directly (native), or forwarded
  nativeTasks: string[]
  forwardedTasks: string[]
  // what the binary answers --version with (empty when cross-built for a target this host cannot execute)
  version: string
  // optional Rust target triple when built via --crate --target
  target?: string
}

export type NativeEmitRecord = {
  entry: string
  crateDir: string
  nativeTasks: string[]
  forwardedTasks: string[]
  forwarded: string[]
}

const PE_CPU: Record<number, string> = {
  0x8664: 'x64',
  0xaa64: 'arm64',
  0x014c: 'ia32',
}

function fail(message: string): never {
  console.error(`make:native: ${message}`)
  process.exit(1)
}

// every file under a folder, the cargo target left out
function filesUnder(dir: string): string[] {
  const found: string[] = []
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) {
      if (name !== 'target') found.push(...filesUnder(path))
    } else {
      found.push(path)
    }
  }
  return found
}

// the texts of the `console-forwarded` static in the emitted Rust (`static MODULE_CONSOLE_FORWARDED: ... =
// ...vec!["term base init".to_string(), ...]`): every string literal between its `=` and its `;`
export function forwardedOf(rust: string): string[] | undefined {
  const at = rust.search(/CONSOLE_FORWARDED\b/)
  if (at < 0) return undefined
  const start = rust.indexOf('=', at)
  const end = rust.indexOf(';', start)
  if (start < 0 || end < 0) return undefined
  return [...rust.slice(start, end).matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(m => m[1]!)
}

// the arms of `console_call`: each `task_name == "<task>"` branch, forwarded when its body calls console_forward
export function armsOf(rust: string): { native: string[]; forwarded: string[] } | undefined {
  const body = /fn console_call\b[\s\S]*?\n\}/.exec(rust)?.[0]
  if (body === undefined) return undefined
  const native: string[] = []
  const forwarded: string[] = []
  const arm = /"([^"]+)"[^{]*\{([^}]*)\}/g
  for (const hit of body.matchAll(arm)) {
    if (/\bconsole_forward\b/.test(hit[2]!)) forwarded.push(hit[1]!)
    else native.push(hit[1]!)
  }
  return { native, forwarded }
}

function parsePeHeader(pe: Buffer, offset = 0): string[] | undefined {
  if (offset + 6 > pe.length) return undefined
  if (pe[offset] !== 0x50 || pe[offset + 1] !== 0x45 || pe[offset + 2] !== 0x00 || pe[offset + 3] !== 0x00) {
    return undefined
  }
  const machine = pe.readUInt16LE(offset + 4)
  return [PE_CPU[machine] ?? `machine 0x${machine.toString(16)}`]
}

// Parse binary target architectures from a header buffer (Mach-O thin/universal, ELF, or Windows PE/COFF).
export function binaryArchesFromBuffer(head: Buffer): string[] | undefined {
  if (head.length < 20) return undefined
  const machCpu: Record<number, string> = { 0x01000007: 'x64', 0x0100000c: 'arm64', 7: 'ia32', 12: 'arm' }
  // Mach-O, this machine's byte order (every Mac is little-endian): 0xfeedfacf or 0xfeedface
  const magic = head.readUInt32LE(0)
  if (magic === 0xfeedfacf || magic === 0xfeedface) return [machCpu[head.readInt32LE(4)] ?? `cpu ${head.readInt32LE(4)}`]
  // a universal Mach-O, its header big-endian: one fat_arch of 20 bytes per slice from byte 8
  if (head.readUInt32BE(0) === 0xcafebabe) {
    const count = head.readUInt32BE(4)
    if (count === 0 || count > 16 || 8 + count * 20 > head.length) return undefined
    return Array.from({ length: count }, (_, i) => machCpu[head.readInt32BE(8 + i * 20)] ?? `cpu ${head.readInt32BE(8 + i * 20)}`)
  }
  // ELF: e_machine at byte 18, in the byte order EI_DATA names
  if (head[0] === 0x7f && head[1] === 0x45 && head[2] === 0x4c && head[3] === 0x46) {
    const machine = head[5] === 2 ? head.readUInt16BE(18) : head.readUInt16LE(18)
    const elfCpu: Record<number, string> = { 0x3e: 'x64', 0xb7: 'arm64', 0x03: 'ia32', 0x28: 'arm', 0xf3: 'riscv64' }
    return [elfCpu[machine] ?? `machine ${machine}`]
  }
  // Windows PE/COFF: DOS header 'MZ' at 0, e_lfanew uint32LE at 0x3c, 'PE\0\0' signature, Machine uint16LE at +4
  if (head[0] === 0x4d && head[1] === 0x5a && head.length >= 0x40) {
    const peOffset = head.readUInt32LE(0x3c)
    return parsePeHeader(head, peOffset)
  }
  return undefined
}

// the machines a built binary runs on, as node names them (process.arch), read from its header: a Mach-O (thin or
// universal), an ELF, or a Windows PE/COFF executable. Undefined for any other format, which nothing here judges.
// host/native/term is not tracked, so a copy of a checkout carries whatever the last build made: one built while
// cargo's default toolchain was x86_64 cannot spawn on an arm64 Mac without Rosetta (EBADARCH, item term-self-host-001-2106)
export function binaryArches(path: string): string[] | undefined {
  let fd: number | undefined
  try {
    fd = openSync(path, 'r')
    const buf = Buffer.alloc(4096)
    const bytesRead = readSync(fd, buf, 0, buf.length, 0)
    const head = buf.subarray(0, bytesRead)
    const parsed = binaryArchesFromBuffer(head)
    if (parsed !== undefined) return parsed
    // Handle PE/COFF files with an unusually large DOS stub where e_lfanew sits past the first 4096 bytes
    if (head.length >= 0x40 && head[0] === 0x4d && head[1] === 0x5a) {
      const peOffset = head.readUInt32LE(0x3c)
      if (peOffset + 6 > head.length) {
        const peBuf = Buffer.alloc(6)
        const peRead = readSync(fd, peBuf, 0, peBuf.length, peOffset)
        if (peRead === 6) return parsePeHeader(peBuf, 0)
      }
    }
    return undefined
  } catch {
    return undefined
  } finally {
    if (fd !== undefined) {
      try {
        closeSync(fd)
      } catch {
        // ignore close errors
      }
    }
  }
}

export function expectedArchForTarget(triple: string): string | undefined {
  const arch = triple.split('-')[0]
  if (arch === 'aarch64' || arch === 'arm64') return 'arm64'
  if (arch === 'x86_64') return 'x64'
  if (arch === 'i686' || arch === 'i586' || arch === 'i386') return 'ia32'
  if (arch === 'armv7' || arch === 'arm') return 'arm'
  if (arch === 'riscv64' || arch === 'riscv64gc') return 'riscv64'
  return undefined
}

export function expectedPlatformForTarget(triple: string): NodeJS.Platform | undefined {
  if (triple.includes('-apple-darwin')) return 'darwin'
  if (triple.includes('-linux-')) return 'linux'
  if (triple.includes('-windows-')) return 'win32'
  if (triple.includes('-freebsd')) return 'freebsd'
  return undefined
}

export function isWindowsTarget(triple: string): boolean {
  return triple.includes('-windows-')
}

export function canRunTargetOnHost(triple: string): boolean {
  const targetPlatform = expectedPlatformForTarget(triple)
  const targetArch = expectedArchForTarget(triple)
  if (targetPlatform === process.platform && targetArch === process.arch) return true
  if (process.platform === 'darwin' && process.arch === 'arm64' && triple === 'x86_64-apple-darwin') {
    const rosetta = spawnSync('arch', ['-x86_64', '/usr/bin/true'], { stdio: 'ignore' })
    return rosetta.status === 0
  }
  return false
}

export function tomlBasic(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

export function tomlPath(value: string): string {
  const stripped = value.startsWith('\\\\?\\') ? value.slice(4) : value
  return stripped.replace(/\\/g, '/').replace(/"/g, '\\"')
}

function writeCargoConfig(crateDir: string, env: NodeJS.ProcessEnv): void {
  const real = realpathSync(crateDir)
  const home = homedir()
  const cargoHome = env.CARGO_HOME && env.CARGO_HOME.trim() !== '' ? env.CARGO_HOME : join(home, '.cargo')
  const epoch = env.SOURCE_DATE_EPOCH && env.SOURCE_DATE_EPOCH.trim() !== '' ? env.SOURCE_DATE_EPOCH : '315532800'
  const realToml = tomlPath(real)
  const homeToml = tomlPath(home)
  const cargoHomeToml = tomlPath(cargoHome)
  const epochToml = tomlBasic(epoch)
  const configDir = join(crateDir, '.cargo')
  mkdirSync(configDir, { recursive: true })
  const configText = [
    '[build]',
    `rustflags = ["--remap-path-prefix=${homeToml}=/home", "--remap-path-prefix=${cargoHomeToml}=/cargo", "--remap-path-prefix=${realToml}=/build"]`,
    '',
    `[target.'cfg(target_os = "macos")']`,
    `rustflags = ["--remap-path-prefix=${homeToml}=/home", "--remap-path-prefix=${cargoHomeToml}=/cargo", "--remap-path-prefix=${realToml}=/build", "-C", "link-arg=-Wl,-oso_prefix,${realToml}/"]`,
    '',
    '[env]',
    `SOURCE_DATE_EPOCH = { value = "${epochToml}", force = false }`,
    `ZERO_AR_DATE = { value = "1", force = false }`,
    '',
  ].join('\n')
  writeFileSync(join(configDir, 'config.toml'), configText)
}

function cleanTermEnv(extra?: Record<string, string | undefined>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env }
  for (const name of ['TERM_LINE_NAME', 'TERM_DEPTH']) delete env[name]
  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      if (value === undefined) delete env[key]
      else env[key] = value
    }
  }
  return env
}

function parsePackageName(cargoTomlPath: string): string {
  const toml = readFileSync(cargoTomlPath, 'utf8')
  const match = /^\[package\][\s\S]*?^\s*name\s*=\s*"([^"]+)"/m.exec(toml)
  return match?.[1] ?? 'base'
}

function resolveCrateDir(given: string): string {
  const root = resolve(CALLER_CWD, given)
  if (existsSync(join(root, 'Cargo.toml'))) return root
  const emitPath = join(root, 'emit.json')
  if (existsSync(emitPath)) {
    const parsed = JSON.parse(readFileSync(emitPath, 'utf8')) as Partial<NativeEmitRecord>
    if (parsed.crateDir && existsSync(join(parsed.crateDir, 'Cargo.toml'))) return parsed.crateDir
  }
  const nested = join(root, 'base-cargo')
  if (existsSync(join(nested, 'Cargo.toml'))) return nested
  fail(`no Cargo.toml found under ${root}`)
}

function readEmitMetadata(crateDir: string): {
  entry: string
  forwarded: string[]
  nativeTasks: string[]
  forwardedTasks: string[]
} {
  for (const candidate of [join(crateDir, 'emit.json'), join(dirname(crateDir), 'emit.json')]) {
    if (existsSync(candidate)) {
      const parsed = JSON.parse(readFileSync(candidate, 'utf8')) as NativeEmitRecord
      return {
        entry: parsed.entry,
        forwarded: parsed.forwarded,
        nativeTasks: parsed.nativeTasks,
        forwardedTasks: parsed.forwardedTasks,
      }
    }
  }
  const mainRs = join(crateDir, 'src', 'main.rs')
  if (!existsSync(mainRs)) fail(`no emit.json or src/main.rs found under ${crateDir}`)
  const rust = readFileSync(mainRs, 'utf8')
  const forwarded = forwardedOf(rust)
  const arms = armsOf(rust)
  if (forwarded === undefined) fail('the console-forwarded record does not read')
  if (arms === undefined) fail('the console-call match does not read')
  return {
    entry: `deck/cli/${ENTRY}`,
    forwarded,
    nativeTasks: arms.native,
    forwardedTasks: arms.forwarded,
  }
}

function emitCrateOnly(options: { out: string; toolchain?: string }): void {
  if (!existsSync(LINE)) fail(`there is no node build at ${LINE}: run pnpm run make:line first`)
  const outDir = resolve(CALLER_CWD, options.out)
  mkdirSync(WORK, { recursive: true })
  mkdirSync(EMIT_STAGE, { recursive: true })
  const env = cleanTermEnv({
    TERM_CARGO_EMIT_ONLY: '1',
    ...(options.toolchain ? { TERM_RUST_TOOLCHAIN: options.toolchain } : {}),
  })
  if (!/max-old-space-size/.test(env.NODE_OPTIONS ?? '')) {
    env.NODE_OPTIONS = `${env.NODE_OPTIONS ?? ''} --max-old-space-size=16384`.trim()
  }
  const started = Date.now()
  console.log(`make:native: emitting pinned Rust crate (${ENTRY}) into ${outDir}`)
  const emitted = spawnSync(
    'node',
    [LINE, 'build', ENTRY, '--emit', 'rust', '--compile', '--output', EMIT_STAGE, '--color', 'never', '--no-progress'],
    { cwd: CALL, env, stdio: 'inherit' },
  )
  if (emitted.status !== 0) fail(`term build --emit rust exited ${emitted.status ?? emitted.signal}`)

  const stagedCrates = readdirSync(EMIT_STAGE)
    .filter(name => name.endsWith('-cargo'))
    .map(name => join(EMIT_STAGE, name))
    .filter(path => existsSync(join(path, 'Cargo.toml')) && existsSync(join(path, 'src', 'main.rs')))
  if (stagedCrates.length !== 1) fail(`expected one emitted cargo crate under ${EMIT_STAGE}, found ${stagedCrates.length}`)
  const staged = stagedCrates[0]!

  const rust = readFileSync(join(staged, 'src', 'main.rs'), 'utf8')
  const forwarded = forwardedOf(rust)
  const arms = armsOf(rust)
  if (forwarded === undefined) fail('the console-forwarded record does not read')
  if (arms === undefined) fail('the console-call match does not read')
  if (forwarded.length !== 0) {
    fail(`CONSOLE_FORWARDED is not empty (${forwarded.length} forwarded routes: ${forwarded.join(', ')})`)
  }
  if (arms.forwarded.length !== 0) {
    fail(`console_call still forwards ${arms.forwarded.length} tasks (${arms.forwarded.join(', ')})`)
  }

  mkdirSync(join(outDir, 'src'), { recursive: true })
  copyFileSync(join(staged, 'Cargo.toml'), join(outDir, 'Cargo.toml'))
  copyFileSync(join(staged, 'src', 'main.rs'), join(outDir, 'src', 'main.rs'))
  const stagedLock = join(staged, 'Cargo.lock')
  if (!existsSync(stagedLock)) fail(`expected Cargo.lock in emitted crate ${staged}`)
  copyFileSync(stagedLock, join(outDir, 'Cargo.lock'))
  const stagedToolchain = join(staged, 'rust-toolchain.toml')
  if (existsSync(stagedToolchain)) {
    copyFileSync(stagedToolchain, join(outDir, 'rust-toolchain.toml'))
  }
  writeCargoConfig(outDir, env)

  // Reconcile the copied stdlib Cargo.lock against the emitted crate's Cargo.toml so subsequent
  // `cargo build --release --locked --target <triple>` invocations succeed on every OS/architecture.
  const meta = spawnSync('cargo', ['metadata', '--format-version', '1'], {
    cwd: outDir,
    env,
    stdio: ['ignore', 'ignore', 'pipe'],
    encoding: 'utf8',
  })
  if (meta.error) fail(`could not run cargo metadata to lock Cargo.lock: ${meta.error.message}`)
  if (meta.status !== 0) {
    fail(`cargo metadata exited ${meta.status ?? meta.signal}: ${(meta.stderr ?? '').trim()}`)
  }

  const emitRecord: NativeEmitRecord = {
    entry: `deck/cli/${ENTRY}`,
    crateDir: outDir,
    nativeTasks: arms.native,
    forwardedTasks: arms.forwarded,
    forwarded,
  }
  writeFileSync(join(outDir, 'emit.json'), `${JSON.stringify(emitRecord, null, 2)}\n`)
  console.log(`make:native: emitted pinned crate at ${outDir} in ${Math.round((Date.now() - started) / 1000)} s`)
  console.log(`make:native: ${emitRecord.nativeTasks.length} native verbs, ${emitRecord.forwarded.length} forwarded routes`)
}

function buildFromCrate(options: { crateDir: string; target: string; outBin: string; record?: string }): void {
  const crateDir = resolveCrateDir(options.crateDir)
  const outBin = resolve(CALLER_CWD, options.outBin)
  const triple = options.target
  const cargoToml = join(crateDir, 'Cargo.toml')
  const cargoLock = join(crateDir, 'Cargo.lock')
  if (!existsSync(cargoLock)) fail(`missing Cargo.lock in ${crateDir}: emit the crate with --emit-only first`)

  const env = cleanTermEnv()
  writeCargoConfig(crateDir, env)

  const started = Date.now()
  console.log(`make:native: cargo build --release --locked --target ${triple} (${crateDir})`)
  const built = spawnSync('cargo', ['build', '--release', '--locked', '--target', triple], {
    cwd: crateDir,
    env,
    stdio: 'inherit',
  })
  if (built.error) fail(`could not run cargo build: ${built.error.message}`)
  if (built.status !== 0) fail(`cargo build --target ${triple} exited ${built.status ?? built.signal}`)

  const pkgName = parsePackageName(cargoToml)
  const binName = isWindowsTarget(triple) ? `${pkgName}.exe` : pkgName
  const builtBin = join(crateDir, 'target', triple, 'release', binName)
  if (!existsSync(builtBin) || !statSync(builtBin).isFile()) {
    fail(`expected release binary at ${builtBin}`)
  }

  const arches = binaryArches(builtBin)
  const expectedArch = expectedArchForTarget(triple)
  if (arches === undefined) {
    fail(`unrecognized binary format at ${builtBin} for target ${triple}`)
  }
  if (expectedArch !== undefined && !arches.includes(expectedArch)) {
    fail(`cargo built ${builtBin} for ${arches.join(', ')}, expected ${expectedArch} for target ${triple}`)
  }

  mkdirSync(dirname(outBin), { recursive: true })
  copyFileSync(builtBin, outBin)
  if (!isWindowsTarget(triple) && process.platform !== 'win32') {
    chmodSync(outBin, 0o755)
  }

  let version = ''
  if (canRunTargetOnHost(triple)) {
    const probeEnv = { ...env, TERM_BASE: join(WORK, 'probe-empty-home') }
    const asked = spawnSync(outBin, ['--version'], { encoding: 'utf8', env: probeEnv })
    if (asked.error) fail(`could not run ${outBin} --version: ${asked.error.message}`)
    if (asked.status !== 0) fail(`${outBin} --version exited ${asked.status ?? asked.signal}`)
    version = (asked.stdout ?? '').trim()
  }

  const bytes = statSync(outBin).size
  if (options.record) {
    const recordPath = resolve(CALLER_CWD, options.record)
    const meta = readEmitMetadata(crateDir)
    const record: NativeRecord = {
      entry: meta.entry,
      bytes,
      forwarded: meta.forwarded,
      nativeTasks: meta.nativeTasks,
      forwardedTasks: meta.forwardedTasks,
      version,
      target: triple,
    }
    mkdirSync(dirname(recordPath), { recursive: true })
    writeFileSync(recordPath, `${JSON.stringify(record, null, 2)}\n`)
  }

  console.log(`make:native: ${outBin} (${triple}, ${arches.join(', ')}), ${bytes} bytes, in ${Math.round((Date.now() - started) / 1000)} s`)
  if (version !== '') {
    console.log(`make:native: --version prints ${version}`)
  } else {
    console.log(`make:native: --version skipped for cross-target ${triple} on ${process.platform}/${process.arch}`)
  }
}

function buildLocalDefault(): void {
  if (!existsSync(LINE)) fail(`there is no node build at ${LINE}: run pnpm run make:line first`)
  mkdirSync(WORK, { recursive: true })
  const env = cleanTermEnv()
  // the whole CLI's closure is read in one process: the default heap is too small for it
  if (!/max-old-space-size/.test(env.NODE_OPTIONS ?? '')) env.NODE_OPTIONS = `${env.NODE_OPTIONS ?? ''} --max-old-space-size=16384`.trim()
  const started = Date.now()
  console.log(`make:native: term build ${ENTRY} --emit rust --compile (deck/cli)`)
  const built = spawnSync('node', [LINE, 'build', ENTRY, '--emit', 'rust', '--compile', '--output', BUILD, '--color', 'never', '--no-progress'], { cwd: CALL, env, stdio: 'inherit' })
  if (built.status !== 0) fail(`term build exited ${built.status ?? built.signal}`)

  const files = filesUnder(BUILD)
  const exeSuffix = process.platform === 'win32' ? '.exe' : ''
  const binaries = readdirSync(BUILD)
    .filter(name => name.endsWith('-cargo'))
    .map(name => join(BUILD, name, 'target', 'release', `${name.slice(0, -'-cargo'.length)}${exeSuffix}`))
    .filter(path => existsSync(path) && statSync(path).isFile())
  if (binaries.length !== 1) fail(`expected one release binary under ${BUILD}, found ${binaries.length}`)
  // cargo builds for its default toolchain's host, which need not be this machine's (an x86_64 rustup default on an
  // arm64 Mac): the binary must run here natively, never through a translator (item term-self-host-001-2106)
  const arches = binaryArches(binaries[0]!)
  if (arches !== undefined && !arches.includes(process.arch)) {
    fail(`cargo built ${binaries[0]} for ${arches.join(', ')}, and this machine is ${process.arch}: make the ${process.arch} toolchain cargo's default (rustup default stable) and run pnpm make:native again`)
  }
  const sources = files.filter(path => path.endsWith('.rs')).filter(path => /CONSOLE_FORWARDED\b/.test(readFileSync(path, 'utf8')))
  if (sources.length === 0) fail(`no emitted Rust under ${BUILD} holds console-forwarded: the console was not lowered`)
  const rust = readFileSync(sources[0]!, 'utf8')
  const forwarded = forwardedOf(rust)
  const arms = armsOf(rust)
  if (forwarded === undefined) fail('the console-forwarded record does not read')
  if (arms === undefined) fail('the console-call match does not read')

  mkdirSync(HOST, { recursive: true })
  copyFileSync(binaries[0]!, BINARY)
  if (process.platform !== 'win32') chmodSync(BINARY, 0o755)
  const probeEnv = { ...env, TERM_BASE: join(WORK, 'probe-empty-home') }
  const asked = spawnSync(BINARY, ['--version'], { encoding: 'utf8', env: probeEnv })
  const record: NativeRecord = {
    entry: `deck/cli/${ENTRY}`,
    bytes: statSync(BINARY).size,
    forwarded,
    nativeTasks: arms.native,
    forwardedTasks: arms.forwarded,
    version: (asked.stdout ?? '').trim(),
  }
  writeFileSync(RECORD, `${JSON.stringify(record, null, 2)}\n`)
  console.log(`make:native: host/native/term, ${record.bytes} bytes, in ${Math.round((Date.now() - started) / 1000)} s`)
  console.log(`make:native: ${record.nativeTasks.length} native verbs and --help, --version; ${record.forwarded.length} forwarded routes`)
  console.log(`make:native: --version prints ${record.version}`)
}

type CliOptions = {
  emitOnly: boolean
  out?: string
  toolchain?: string
  crateDir?: string
  target?: string
  outBin?: string
  record?: string
}

function parseCliArgs(argv: string[]): CliOptions {
  const opts: CliOptions = { emitOnly: false }
  const takeValue = (flag: string, inline: string | undefined, index: number): { value: string; nextIndex: number } => {
    if (inline !== undefined) return { value: inline, nextIndex: index }
    const next = argv[index + 1]
    if (next === undefined || next.startsWith('--')) fail(`${flag} requires a value`)
    return { value: next, nextIndex: index + 1 }
  }
  for (let i = 0; i < argv.length; i++) {
    const raw = argv[i]!
    const eq = raw.indexOf('=')
    const flag = eq >= 0 ? raw.slice(0, eq) : raw
    const inline = eq >= 0 ? raw.slice(eq + 1) : undefined
    if (flag === '--emit-only') {
      opts.emitOnly = true
    } else if (flag === '--out') {
      const taken = takeValue(flag, inline, i)
      opts.out = taken.value
      i = taken.nextIndex
    } else if (flag === '--toolchain') {
      const taken = takeValue(flag, inline, i)
      opts.toolchain = taken.value
      i = taken.nextIndex
    } else if (flag === '--crate') {
      const taken = takeValue(flag, inline, i)
      opts.crateDir = taken.value
      i = taken.nextIndex
    } else if (flag === '--target') {
      const taken = takeValue(flag, inline, i)
      opts.target = taken.value
      i = taken.nextIndex
    } else if (flag === '--out-bin') {
      const taken = takeValue(flag, inline, i)
      opts.outBin = taken.value
      i = taken.nextIndex
    } else if (flag === '--record') {
      const taken = takeValue(flag, inline, i)
      opts.record = taken.value
      i = taken.nextIndex
    } else {
      fail(`unknown argument: ${raw}`)
    }
  }
  return opts
}

function main(): void {
  const argv = process.argv.slice(2)
  if (argv.length === 0) {
    buildLocalDefault()
    return
  }
  const opts = parseCliArgs(argv)
  if (opts.emitOnly) {
    if (!opts.out) fail('--emit-only requires --out <dir>')
    if (opts.crateDir || opts.target || opts.outBin) fail('--emit-only cannot be combined with --crate, --target, or --out-bin')
    emitCrateOnly({ out: opts.out, toolchain: opts.toolchain })
    return
  }
  if (opts.crateDir || opts.target || opts.outBin || opts.record) {
    if (!opts.crateDir || !opts.target || !opts.outBin) {
      fail('--crate <dir> --target <triple> --out-bin <file> are all required together')
    }
    if (opts.out) fail('--out cannot be combined with --crate (use --out-bin)')
    buildFromCrate({ crateDir: opts.crateDir, target: opts.target, outBin: opts.outBin, record: opts.record })
    return
  }
  fail('unrecognized flag combination')
}

if (process.argv[1] && /native-build\.ts$/.test(process.argv[1])) main()
