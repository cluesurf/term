// `pnpm term:builder-closure [--inside]`: which deck/compiler/code modules the port builder loads.
//
// The port builder runs `task/port-build.tree` on stage0 through `task/launch.mjs`. This tool computes the real
// closure of both `task/launch.mjs` and the stage0-compiled `task/port-build.tree` program (its `.tree` load closure,
// esbuild metafiles of both the launcher and the compiled program, and the schema 3 port-build manifest at
// `.base/@term/code/port-build.json` to map any `host/unit/<slug>.ts` back to its source module).
//
// It prints the modules OUTSIDE the closure, each marked `port` when a `.tree` port already sits beside it or replaced
// it. `--inside` prints the closure instead.
//
// Every file in the closure must parse, or stage0/esbuild fails and names the file.
//
// Run from the repository root: pnpm term:builder-closure

import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, relative } from 'node:path'
import { pathToFileURL } from 'node:url'

type Stage0Diagnostic = {
  name?: string
  file?: string
  span?: { start?: { line?: number } }
  message?: string
}

type Stage0Module = {
  compile: (
    entry: { file: string; text: string },
    options: { resolve: unknown; leanOf: unknown },
  ) => { ok: boolean; diagnostics: Stage0Diagnostic[]; program: unknown; typescript: string }
  collectModules: (
    entry: { file: string; text: string },
    resolve: unknown,
  ) => { sources: Array<{ file: string; text: string }>; diagnostics: Stage0Diagnostic[] }
  nativePrelude: (program: unknown, env: string, read: (path: string) => string | undefined) => string
  projectResolver: (root: string) => unknown
  projectLeanOf: (root: string) => unknown
}

type UnitsManifest = {
  schema?: number
  units?: Record<string, { sources?: Record<string, string> }>
}

const ROOT = process.cwd()
const inside = process.argv.includes('--inside')
const code = 'deck/compiler/code'

const sha = (data: string | Buffer): string => createHash('sha256').update(data).digest('hex')

function readUnitSources(root: string): Map<string, string[]> {
  const map = new Map<string, string[]>()
  const manifestPath = join(root, '.base', '@term', 'code', 'port-build.json')

  if (!existsSync(manifestPath)) {
    return map
  }

  try {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as UnitsManifest

    if (manifest.schema !== 3 || !manifest.units || typeof manifest.units !== 'object') {
      return map
    }

    for (const [slug, row] of Object.entries(manifest.units)) {
      if (row && row.sources && typeof row.sources === 'object') {
        map.set(`host/unit/${slug}.ts`, Object.keys(row.sources))
      }
    }
  } catch {
    return map
  }

  return map
}

function recordPath(raw: string, unitSources: Map<string, string[]>, loaded: Set<string>): void {
  const normalized = raw.replace(/\\/g, '/')
  const mapped = unitSources.get(normalized)

  if (mapped) {
    for (const source of mapped) {
      recordPath(source, unitSources, loaded)
    }

    return
  }

  const candidate = normalized.replace(/^deck\/compiler\/host\/port\/code\//, `${code}/`)

  if (candidate.startsWith(`${code}/`)) {
    loaded.add(candidate.slice(code.length + 1).replace(/\.(?:term|tree)$|\.ts$/, ''))
  }
}

// the root task/ folder runs as CommonJS, which has no top-level await
void report()

async function report(): Promise<void> {
  process.env.TERM_STDLIB ??= join(ROOT, 'deck', 'base')

  const pin = JSON.parse(readFileSync(join(ROOT, 'task', 'stage0.json'), 'utf8')) as { id: string }
  const bundle = join(homedir(), '.base', '@term', 'code', 'stage0', pin.id, 'compile.mjs')

  if (!existsSync(bundle) || sha(readFileSync(bundle)) !== pin.id) {
    console.error(
      `builder-closure: stage0 ${pin.id} is not installed at ${bundle}. Install it: pnpm --dir ${ROOT} term:boot --install`,
    )
    process.exit(1)
  }

  const stage0 = (await import(pathToFileURL(bundle).href)) as Stage0Module
  const file = join(ROOT, 'task', 'port-build.term')
  const entry = { file, text: readFileSync(file, 'utf8') }
  const resolve = stage0.projectResolver(ROOT)
  const collected = stage0.collectModules(entry, resolve)
  const compiled = stage0.compile(entry, { resolve, leanOf: stage0.projectLeanOf(ROOT) })

  if (!compiled.ok) {
    console.error('builder-closure: task/port-build.term does not compile')

    for (const diagnostic of compiled.diagnostics.slice(0, 5)) {
      const at = diagnostic.file
        ? ` (${diagnostic.file.startsWith(ROOT) ? diagnostic.file.slice(ROOT.length + 1) : diagnostic.file}${diagnostic.span?.start?.line !== undefined ? `:${diagnostic.span.start.line + 1}` : ''})`
        : ''

      console.error(`  ${diagnostic.name ?? 'error'}${at}: ${diagnostic.message ?? ''}`)
    }

    process.exit(1)
  }

  const given = new Set<string>()
  const prelude = stage0.nativePrelude(compiled.program, 'node', path => {
    if (!existsSync(path)) {
      return undefined
    }

    const stat = statSync(path)
    const key = `${stat.dev}:${stat.ino}`

    if (given.has(key)) {
      return ''
    }

    given.add(key)
    return readFileSync(path, 'utf8')
  })
  const programText = `${prelude ? `${prelude}\n` : ''}${compiled.typescript}`

  const [launcherResult, builderResult] = await Promise.all([
    build({
      entryPoints: ['task/launch.mjs'],
      absWorkingDir: ROOT,
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      write: false,
      metafile: true,
      logLevel: 'silent',
      tsconfig: 'tsconfig.json',
    }),
    build({
      stdin: {
        contents: programText,
        resolveDir: join(ROOT, 'task'),
        sourcefile: 'port-build.compiled.ts',
        loader: 'ts',
      },
      absWorkingDir: ROOT,
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      write: false,
      metafile: true,
      logLevel: 'silent',
      tsconfig: 'tsconfig.json',
    }),
  ])

  const unitSources = readUnitSources(ROOT)
  const loaded = new Set<string>()

  for (const source of collected.sources) {
    const rel = relative(ROOT, source.file)

    if (!rel.startsWith('..')) {
      recordPath(rel, unitSources, loaded)
    }
  }

  for (const input of Object.keys(launcherResult.metafile.inputs)) {
    recordPath(input, unitSources, loaded)
  }

  for (const input of Object.keys(builderResult.metafile.inputs)) {
    recordPath(input, unitSources, loaded)
  }

  function walk(dir: string, out: string[] = []): string[] {
    for (const entryName of readdirSync(dir)) {
      const path = join(dir, entryName)

      if (statSync(path).isDirectory()) {
        walk(path, out)
      } else if (path.endsWith('.ts') && !path.endsWith('.d.ts')) {
        out.push(relative(code, path).replace(/\.ts$/, ''))
      }
    }

    return out
  }

  const all = walk(code)
  const shown = all.filter(path => loaded.has(path) === inside).sort()
  const ported = (path: string): boolean => existsSync(join(code, `${path}.term`)) || existsSync(join(code, `${path}.tree`))

  console.log(`the builder loads ${all.filter(path => loaded.has(path)).length} of ${all.length} ${code} .ts files`)
  console.log(`${inside ? 'inside' : 'outside'} the builder (${shown.length}):`)

  for (const path of shown) {
    console.log(`  ${path}.ts${ported(path) ? '  port' : ''}`)
  }
}
