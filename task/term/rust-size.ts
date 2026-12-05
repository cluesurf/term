// Release binary size and component breakdown for the native Term executable (06-the-rust-emitter.md, 07-the-binary.md,
// 11-decisions.md). Reports file bytes, Mach-O/ELF sections, component share from the emitted Rust (including whether
// the prover check/cad* or holds dominates), and compares against the baseline in
// note/project/term/self-host/rust-size.json when present (a rise over 10% fails, exit 1).
//
//   pnpm term:rust-size
//   pnpm term:rust-size --bin /path/to/term
//   pnpm term:rust-size --build
//   pnpm term:rust-size --commit
//
// Reports by default and writes nothing unless --commit is passed. Exits 2 when the binary does not exist.

import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { CALLER_CWD, TERM_ROOT, parentRoot } from './root'

const argv = process.argv.slice(2)
const binAt = argv.indexOf('--bin')
const bin = binAt >= 0 ? resolve(CALLER_CWD, argv[binAt + 1]!) : join(TERM_ROOT, 'host', 'native', 'term')
const doBuild = argv.includes('--build')
const commit = argv.includes('--commit')
const BUILD_DIR = join(TERM_ROOT, '.base', '@term', 'code', 'native', 'build')
const BASELINE = (): string => join(parentRoot(), 'note/project/term/self-host/rust-size.json')
const RISE_LIMIT = 0.10

type Sections = Record<string, number>
type ComponentShare = { name: string; bytes: number; percent: number }

function formatMiB(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`
}

function readSections(path: string): Sections {
  const out: Sections = {}
  try {
    const raw = execFileSync('size', [path], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    const lines = raw.trim().split('\n').map(l => l.trim()).filter(Boolean)
    if (lines.length >= 2) {
      const headers = lines[0]!.split(/\s+/)
      const values = lines[1]!.split(/\s+/)
      for (let i = 0; i < Math.min(headers.length, values.length); i++) {
        const key = headers[i]!
        const num = Number(values[i])
        if (Number.isFinite(num) && key !== 'others' && key !== 'dec' && key !== 'hex') {
          out[key] = num
        }
      }
    }
  } catch {
    // size(1) unavailable on this host
  }
  return out
}

function findEmittedRust(dir: string): string | undefined {
  if (!existsSync(dir)) return undefined
  for (const name of readdirSync(dir)) {
    const at = join(dir, name)
    if (statSync(at).isDirectory()) {
      if (name === 'target') continue
      const nested = findEmittedRust(at)
      if (nested) return nested
    } else if (name === 'main.rs') {
      return at
    }
  }
  return undefined
}

function classifyItem(header: string): { bucket: string; isProver: boolean } {
  if (/^mod\s+/.test(header)) return { bucket: 'runtime/shims', isProver: false }
  if (/^(?:pub\s+)?(?:struct|enum|impl|trait|macro_rules!)\s+/.test(header)) {
    return { bucket: 'types/forms', isProver: false }
  }
  if (/^(?:pub\s+)?(?:static|const|thread_local!)\b/.test(header)) {
    return { bucket: 'statics/tables', isProver: false }
  }
  const fnMatch = /^(?:pub\s+)?(?:async\s+)?fn\s+([a-zA-Z0-9_]+)/.exec(header)
  if (!fnMatch) return { bucket: 'other', isProver: false }
  const name = fnMatch[1]!
  if (/^(?:cad_|hold_|holds_|prove_|prover_|smt_|z3_|refine_|interval_|bound_|poly_|sturm_|sign_|subresultant_|resultant_|witness_)/.test(name)) {
    return { bucket: 'prover', isProver: true }
  }
  if (/^(?:emit_|rust_|swift_|kotlin_|typescript_|ts_|js_|wasm_|llvm_|wgsl_|hvm_|c_emit|emit_rust|emit_swift|emit_kotlin|emit_ts)/.test(name)) {
    return { bucket: 'emitters', isProver: false }
  }
  if (/^(?:parse_|lex_|scan_|mill_|mine_|token_|read_tree|grammar_)/.test(name)) {
    return { bucket: 'parser/mill', isProver: false }
  }
  if (/^(?:check_|infer_|unify_|solve_|elaborate_|type_|subtype_|borrow_|effect_|scope_|bind_|ir_|lower_|prune_|ssa_|anf_)/.test(name)) {
    return { bucket: 'checker/ir', isProver: false }
  }
  if (/^(?:console_|cli_|help_|hook_|refusal_|verb_|call_|make_|boot_|halt_|hunt_|knit_|link_|lint_|look_|mind_|mold_|move_|note_|roll_|save_|seek_|self_|show_|test_|toss_|view_|wake_|walk_|wash_|work_|zone_|feed_|form_|host_|load_|mark_)/.test(name)) {
    return { bucket: 'cli/verbs', isProver: false }
  }
  return { bucket: 'compiler/stdlib', isProver: false }
}

// Classify emitted Rust bytes by top-level declaration so component and prover shares stay visible even when the
// release binary is stripped of symbol tables.
function readComponents(rsPath: string | undefined): { totalRsBytes: number; shares: ComponentShare[]; proverBytes: number; proverPercent: number } {
  if (!rsPath || !existsSync(rsPath)) {
    return { totalRsBytes: 0, shares: [], proverBytes: 0, proverPercent: 0 }
  }
  const text = readFileSync(rsPath, 'utf8')
  const totalRsBytes = Buffer.byteLength(text, 'utf8')
  const buckets = new Map<string, number>()
  let proverBytes = 0
  let current = 'runtime/shims'
  let currentIsProver = false

  for (const line of text.split('\n')) {
    const bytes = Buffer.byteLength(line, 'utf8') + 1
    if (line.length > 0 && line[0] !== ' ' && line[0] !== '\t' && line[0] !== '}' && !line.startsWith('//') && !line.startsWith('#[')) {
      const classified = classifyItem(line)
      current = classified.bucket
      currentIsProver = classified.isProver
    }
    buckets.set(current, (buckets.get(current) ?? 0) + bytes)
    if (currentIsProver) proverBytes += bytes
  }

  const shares: ComponentShare[] = [...buckets.entries()]
    .map(([name, bytes]) => ({
      name,
      bytes,
      percent: totalRsBytes > 0 ? Number(((bytes / totalRsBytes) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.bytes - a.bytes)

  const proverPercent = totalRsBytes > 0 ? Number(((proverBytes / totalRsBytes) * 100).toFixed(1)) : 0
  return { totalRsBytes, shares, proverBytes, proverPercent }
}

function main(): void {
  let buildSeconds: number | undefined
  if (doBuild) {
    const started = Date.now()
    const ran = spawnSync('pnpm', ['run', 'make:native'], { cwd: TERM_ROOT, stdio: 'inherit' })
    if (ran.status !== 0) {
      console.error(`term:rust-size: make:native failed (exit ${ran.status ?? ran.signal})`)
      process.exit(1)
    }
    buildSeconds = Number(((Date.now() - started) / 1000).toFixed(1))
  }

  if (!existsSync(bin)) {
    console.error(`term:rust-size: native binary not found (${bin}): run pnpm make:native`)
    process.exit(2)
  }

  const bytes = statSync(bin).size
  const sections = readSections(bin)
  const rsPath = findEmittedRust(BUILD_DIR)
  const components = readComponents(rsPath)

  console.log(`term rust-size: ${bin}`)
  console.log(`  file size:    ${bytes.toLocaleString('en-US')} bytes (${formatMiB(bytes)})`)
  if (buildSeconds !== undefined) {
    console.log(`  build wall:   ${buildSeconds} s`)
  }

  const sectionEntries = Object.entries(sections)
  if (sectionEntries.length > 0) {
    console.log('  sections:')
    for (const [name, size] of sectionEntries) {
      const pct = bytes > 0 ? ((size / bytes) * 100).toFixed(1) : '0.0'
      console.log(`    ${name.padEnd(14)} ${size.toLocaleString('en-US').padStart(12)} bytes  (${pct.padStart(5)}%)`)
    }
  }

  if (components.shares.length > 0) {
    console.log(`  emitted Rust: ${components.totalRsBytes.toLocaleString('en-US')} bytes (${formatMiB(components.totalRsBytes)})`)
    for (const share of components.shares.slice(0, 10)) {
      console.log(`    ${share.name.padEnd(16)} ${share.bytes.toLocaleString('en-US').padStart(12)} bytes  (${share.percent.toFixed(1).padStart(5)}%)`)
    }
    console.log(`  prover share: ${components.proverBytes.toLocaleString('en-US')} bytes (${components.proverPercent.toFixed(1)}% of emitted Rust, ${components.proverPercent >= 50 ? 'dominates, consider splitting' : 'does not dominate, keep single binary'})`)
  }

  let baselineBytes: number | undefined
  if (process.env.TERM_PARENT_ROOT) {
    const baselinePath = BASELINE()
    if (existsSync(baselinePath)) {
      const saved = JSON.parse(readFileSync(baselinePath, 'utf8')) as { bytes?: number }
      if (typeof saved.bytes === 'number' && saved.bytes > 0) baselineBytes = saved.bytes
    }
  }

  if (baselineBytes !== undefined) {
    const delta = bytes - baselineBytes
    const ratio = delta / baselineBytes
    const pct = (ratio * 100).toFixed(1)
    const sign = delta >= 0 ? '+' : ''
    console.log(`  baseline:     ${baselineBytes.toLocaleString('en-US')} bytes (${sign}${delta.toLocaleString('en-US')} bytes, ${sign}${pct}%, budget +${(RISE_LIMIT * 100).toFixed(0)}%)`)
    if (ratio > RISE_LIMIT && !commit) {
      console.error(`term:rust-size: FAIL binary grew ${pct}%, exceeding +${(RISE_LIMIT * 100).toFixed(0)}% budget`)
      process.exitCode = 1
    }
  } else {
    console.log('  baseline:     none recorded yet (pass --commit to record)')
  }

  if (commit) {
    const out = BASELINE()
    const record = {
      taken: new Date().toISOString(),
      platform: `${process.platform}-${process.arch}`,
      bytes,
      ...(buildSeconds !== undefined ? { buildSeconds } : {}),
      sections,
      proverPercent: components.proverPercent,
      components: components.shares,
    }
    writeFileSync(out, `${JSON.stringify(record, null, 2)}\n`)
    console.log(`wrote ${out}`)
  }
}

main()
