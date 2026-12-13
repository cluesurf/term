// Export-manifest and privacy-boundary gate for Term's public packages.
//
// Scans `deck/{base,data,interface,application,package,test}/code/**/*.term`
// (skipping `native/` unless `--all` is given), extracts top-level `task`,
// `form`, `mask`, `bind`, `host`, and form-method declarations together with
// their `mark private|deprecated|unstable|stable` annotations, and verifies:
//   (a) zero `mark private` declarations are imported by external non-test files
//   (b) zero unmarked internal `*-host` / `host-*` bridge tasks leak from the
//       cleaned standard library and application modules (and tracks pending
//       `bind` bridge declarations until `mine bind-def` accepts `mark private`,
//       which `--strict-binds` enforces)
//
// Usage:
//   node --experimental-strip-types --disable-warning=ExperimentalWarning --disable-warning=MODULE_TYPELESS_PACKAGE_JSON task/term/gate/check-exports.ts [--check] [--json] [--all] [--strict-binds]

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, normalize, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const PACKAGE_NAMES = ['base', 'data', 'interface', 'application', 'package', 'test'] as const

const CLEANED_MODULES = new Set([
  'deck/base/code/json.term',
  'deck/base/code/json/check.term',
  'deck/base/code/json/indent.term',
  'deck/base/code/database/sqlite.term',
  'deck/base/code/database/postgres.term',
  'deck/base/code/list/deque.term',
  'deck/base/code/text.term',
  'deck/application/code/http/http.term',
  'deck/application/code/view/reactive.term',
])

// Shared internal helpers explicitly imported across sibling database drivers until driver consolidation.
const ALLOWED_CROSS_MODULE_HOST_BRIDGES = new Set([
  'deck/base/code/database/sqlite.term#host-is-present',
  'deck/base/code/database/sqlite.term#decode-host-sql-param',
  'deck/base/code/database/sqlite.term#decode-host-sql-row',
  'deck/base/code/database/sqlite.term#decode-host-sql-rows',
])

type DeclarationKind = 'task' | 'form' | 'mask' | 'bind' | 'host' | 'method'
type StabilityMark = 'stable' | 'unstable' | 'deprecated' | 'unmarked'

interface ExportDeclaration {
  readonly kind: DeclarationKind
  readonly name: string
  readonly owner: string | null
  readonly line: number
  readonly isPrivate: boolean
  readonly stability: StabilityMark
}

interface ModuleManifest {
  readonly file: string
  readonly modulePath: string
  readonly fileStability: StabilityMark
  readonly declarations: ExportDeclaration[]
}

interface PrivateImportViolation {
  readonly importer: string
  readonly importerLine: number
  readonly targetFile: string
  readonly symbol: string
  readonly declarationLine: number
}

interface HostBridgeLeak {
  readonly file: string
  readonly line: number
  readonly kind: DeclarationKind
  readonly symbol: string
}

function findWorkspaceDirectory(): string {
  const currentDirectory = dirname(fileURLToPath(import.meta.url))
  return resolve(currentDirectory, '../../..')
}

function walkTermFiles(directory: string, includeNative: boolean): string[] {
  const collected: string[] = []
  if (!existsSync(directory)) {
    return collected
  }
  const entries = readdirSync(directory, { withFileTypes: true }).sort((left, right) =>
    left.name.localeCompare(right.name),
  )
  for (const entry of entries) {
    if (
      entry.name === 'node_modules' ||
      entry.name === 'host' ||
      entry.name === '.git' ||
      entry.name === 'target' ||
      entry.name === '.build'
    ) {
      continue
    }
    if (!includeNative && entry.isDirectory() && entry.name === 'native') {
      continue
    }
    const fullPath = join(directory, entry.name)
    if (entry.isDirectory()) {
      collected.push(...walkTermFiles(fullPath, includeNative))
    } else if (entry.name.endsWith('.term')) {
      collected.push(fullPath)
    }
  }
  return collected
}

function modulePathFor(relativeFile: string): string {
  const match = /^deck\/([a-z0-9-]+)\/code\/(.+)\.term$/.exec(relativeFile)
  if (!match) {
    return relativeFile
  }
  return `@term/${match[1]}/${match[2]}`
}

function parseStabilityMark(line: string, indent: string): StabilityMark | null {
  if (line === `${indent}mark deprecated` || line.startsWith(`${indent}mark deprecated,`)) {
    return 'deprecated'
  }
  if (line === `${indent}mark unstable`) {
    return 'unstable'
  }
  if (line === `${indent}mark stable`) {
    return 'stable'
  }
  return null
}

function parseModule(workspaceDirectory: string, absoluteFile: string): ModuleManifest {
  const relativeFile = relative(workspaceDirectory, absoluteFile).replace(/\\/g, '/')
  const lines = readFileSync(absoluteFile, 'utf8').split('\n')

  let fileStability: StabilityMark = 'unmarked'
  const declarations: ExportDeclaration[] = []
  let activeFormName: string | null = null

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]

    const topStability = parseStabilityMark(line, '')
    if (topStability) {
      fileStability = topStability
      continue
    }

    const topMatch = /^(task|form|mask|bind|host) ([a-z0-9-]+)(?:$|,)/.exec(line)
    if (topMatch) {
      const kind = topMatch[1] as DeclarationKind
      const name = topMatch[2]
      activeFormName = kind === 'form' ? name : null

      let isPrivate = false
      let stability: StabilityMark = 'unmarked'

      for (let scan = index + 1; scan < lines.length; scan++) {
        const bodyLine = lines[scan]
        if (bodyLine !== '' && !bodyLine.startsWith('  ')) {
          break
        }
        if (bodyLine === '  mark private') {
          isPrivate = true
        }
        const mark = parseStabilityMark(bodyLine, '  ')
        if (mark && stability === 'unmarked') {
          stability = mark
        }
      }

      declarations.push({
        kind,
        name,
        owner: null,
        line: index + 1,
        isPrivate,
        stability,
      })
      continue
    }

    if (line !== '' && !line.startsWith('  ')) {
      activeFormName = null
    }

    if (activeFormName !== null) {
      const methodMatch = /^  task ([a-z0-9-]+)(?:$|,)/.exec(line)
      if (methodMatch) {
        const name = methodMatch[1]
        let isPrivate = false
        let stability: StabilityMark = 'unmarked'

        for (let scan = index + 1; scan < lines.length; scan++) {
          const bodyLine = lines[scan]
          if (bodyLine !== '' && !bodyLine.startsWith('    ')) {
            break
          }
          if (bodyLine === '    mark private') {
            isPrivate = true
          }
          const mark = parseStabilityMark(bodyLine, '    ')
          if (mark && stability === 'unmarked') {
            stability = mark
          }
        }

        declarations.push({
          kind: 'method',
          name,
          owner: activeFormName,
          line: index + 1,
          isPrivate,
          stability,
        })
      }
    }
  }

  return {
    file: relativeFile,
    modulePath: modulePathFor(relativeFile),
    fileStability,
    declarations,
  }
}

function resolveImportSpecifier(
  workspaceDirectory: string,
  importerRelativeFile: string,
  specifier: string,
): string | null {
  if (specifier.includes('{') || specifier.includes('}')) {
    return null
  }
  const normalizedSpecifier = specifier.replace(/\.term$/, '')
  const packageMatch = /^@term\/([a-z0-9-]+)\/(.+)$/.exec(normalizedSpecifier)
  if (packageMatch) {
    const candidate = `deck/${packageMatch[1]}/code/${packageMatch[2]}.term`
    if (existsSync(join(workspaceDirectory, candidate))) {
      return candidate
    }
    const indexCandidate = `deck/${packageMatch[1]}/code/${packageMatch[2]}/base.term`
    if (existsSync(join(workspaceDirectory, indexCandidate))) {
      return indexCandidate
    }
    return null
  }

  if (normalizedSpecifier.startsWith('./') || normalizedSpecifier.startsWith('../')) {
    const importerDirectory = dirname(importerRelativeFile)
    const candidate = normalize(join(importerDirectory, `${normalizedSpecifier}.term`)).replace(/\\/g, '/')
    if (existsSync(join(workspaceDirectory, candidate))) {
      return candidate
    }
    const indexCandidate = normalize(join(importerDirectory, normalizedSpecifier, 'base.term')).replace(/\\/g, '/')
    if (existsSync(join(workspaceDirectory, indexCandidate))) {
      return indexCandidate
    }
    return null
  }

  return null
}

function isTestFile(relativeFile: string): boolean {
  return (
    relativeFile.startsWith('test/') ||
    relativeFile.startsWith('deck/test/') ||
    relativeFile.includes('/test/')
  )
}

function isInternalHostBridgeName(symbol: string): boolean {
  return symbol.startsWith('host-') || symbol.endsWith('-host')
}

function main(): void {
  const argumentsList = process.argv.slice(2)
  const checkMode = argumentsList.includes('--check')
  const jsonMode = argumentsList.includes('--json')
  const includeNative = argumentsList.includes('--all')
  const strictBinds = argumentsList.includes('--strict-binds')

  const workspaceDirectory = findWorkspaceDirectory()
  const manifests: ModuleManifest[] = []

  for (const packageName of PACKAGE_NAMES) {
    const codeDirectory = join(workspaceDirectory, 'deck', packageName, 'code')
    const files = walkTermFiles(codeDirectory, includeNative)
    for (const file of files) {
      manifests.push(parseModule(workspaceDirectory, file))
    }
  }

  // Index private top-level declarations by target file and symbol name.
  const privateIndex = new Map<string, Map<string, ExportDeclaration>>()
  for (const manifest of manifests) {
    const privateSymbols = new Map<string, ExportDeclaration>()
    for (const declaration of manifest.declarations) {
      if (declaration.kind !== 'method' && declaration.isPrivate) {
        privateSymbols.set(declaration.name, declaration)
      }
    }
    if (privateSymbols.size > 0) {
      privateIndex.set(manifest.file, privateSymbols)
    }
  }

  // Check all non-test `.term` files across the workspace for imports of `mark private` symbols.
  const importerDirectories = ['deck', 'task', 'case', 'mark']
  const privateViolations: PrivateImportViolation[] = []

  for (const folder of importerDirectories) {
    const allTermFiles = walkTermFiles(join(workspaceDirectory, folder), true)
    for (const absoluteImporter of allTermFiles) {
      const importerRelative = relative(workspaceDirectory, absoluteImporter).replace(/\\/g, '/')
      if (isTestFile(importerRelative)) {
        continue
      }
      const lines = readFileSync(absoluteImporter, 'utf8').split('\n')
      let currentTarget: string | null = null

      for (let index = 0; index < lines.length; index++) {
        const line = lines[index]
        if (line.startsWith('load ')) {
          const specifier = line.slice(5).trim().split(',')[0].trim()
          currentTarget = resolveImportSpecifier(workspaceDirectory, importerRelative, specifier)
          continue
        }
        if (currentTarget !== null && line.startsWith('  find ')) {
          const findMatch = /^  find ([a-z0-9-]+)/.exec(line)
          if (findMatch) {
            const symbol = findMatch[1]
            if (currentTarget !== importerRelative) {
              const targetPrivates = privateIndex.get(currentTarget)
              const declaration = targetPrivates?.get(symbol)
              if (declaration) {
                privateViolations.push({
                  importer: importerRelative,
                  importerLine: index + 1,
                  targetFile: currentTarget,
                  symbol,
                  declarationLine: declaration.line,
                })
              }
            }
          }
          continue
        }
        if (!line.startsWith('  ')) {
          currentTarget = null
        }
      }
    }
  }

  // Check for leaked unmarked `*-host` / `host-*` internal bridge symbols in the 8 cleaned modules.
  const hostBridgeLeaks: HostBridgeLeak[] = []
  const pendingBindPrivacy: HostBridgeLeak[] = []

  for (const manifest of manifests) {
    if (!CLEANED_MODULES.has(manifest.file)) {
      continue
    }
    for (const declaration of manifest.declarations) {
      if (declaration.kind === 'method' || declaration.isPrivate) {
        continue
      }
      if (!isInternalHostBridgeName(declaration.name)) {
        continue
      }
      const key = `${manifest.file}#${declaration.name}`
      if (ALLOWED_CROSS_MODULE_HOST_BRIDGES.has(key)) {
        continue
      }
      const record: HostBridgeLeak = {
        file: manifest.file,
        line: declaration.line,
        kind: declaration.kind,
        symbol: declaration.name,
      }
      if (declaration.kind === 'bind' && !strictBinds) {
        pendingBindPrivacy.push(record)
      } else {
        hostBridgeLeaks.push(record)
      }
    }
  }

  const totalDeclarations = manifests.reduce((sum, item) => sum + item.declarations.length, 0)
  const privateCount = manifests.reduce(
    (sum, item) => sum + item.declarations.filter(declaration => declaration.isPrivate).length,
    0,
  )
  const publicCount = totalDeclarations - privateCount
  const stabilityCounts = {
    stable: 0,
    unstable: 0,
    deprecated: 0,
    unmarked: 0,
  }
  for (const manifest of manifests) {
    for (const declaration of manifest.declarations) {
      if (declaration.isPrivate) {
        continue
      }
      const effective =
        declaration.stability !== 'unmarked' ? declaration.stability : manifest.fileStability
      stabilityCounts[effective]++
    }
  }

  const passed = privateViolations.length === 0 && hostBridgeLeaks.length === 0

  if (jsonMode) {
    const payload = {
      ok: passed,
      includeNative,
      strictBinds,
      summary: {
        modules: manifests.length,
        declarations: totalDeclarations,
        public: publicCount,
        private: privateCount,
        stability: stabilityCounts,
        privateViolations: privateViolations.length,
        hostBridgeLeaks: hostBridgeLeaks.length,
        pendingBindPrivacy: pendingBindPrivacy.length,
      },
      privateViolations,
      hostBridgeLeaks,
      pendingBindPrivacy,
      modules: manifests,
    }
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`)
  } else {
    process.stdout.write(
      `term check-exports: ${manifests.length} modules, ${publicCount} public, ${privateCount} private ` +
        `(stable ${stabilityCounts.stable}, unstable ${stabilityCounts.unstable}, ` +
        `deprecated ${stabilityCounts.deprecated}, unmarked ${stabilityCounts.unmarked})\n`,
    )
    if (privateViolations.length > 0) {
      process.stdout.write(`\nPrivate import violations (${privateViolations.length}):\n`)
      for (const violation of privateViolations) {
        process.stdout.write(
          `  ${violation.importer}:${violation.importerLine} imports private "${violation.symbol}" ` +
            `from ${violation.targetFile}:${violation.declarationLine}\n`,
        )
      }
    }
    if (hostBridgeLeaks.length > 0) {
      process.stdout.write(`\nLeaked internal host bridge symbols (${hostBridgeLeaks.length}):\n`)
      for (const leak of hostBridgeLeaks) {
        process.stdout.write(`  ${leak.file}:${leak.line} unmarked ${leak.kind} "${leak.symbol}"\n`)
      }
    }
    if (pendingBindPrivacy.length > 0) {
      process.stdout.write(
        `\nPending bind privacy (${pendingBindPrivacy.length} internal host binds awaiting bind mark-private grammar support; enforce with --strict-binds)\n`,
      )
    }
    if (passed) {
      process.stdout.write(
        `OK: 0 private import violations, 0 leaked internal host bridge tasks\n`,
      )
    }
  }

  if (checkMode && !passed) {
    process.exit(1)
  }
}

main()
