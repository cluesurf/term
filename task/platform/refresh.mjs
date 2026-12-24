#!/usr/bin/env node
/**
 * Repeatable refresh runner for `@fate/platform` bindings.
 *
 * Invokes the four standalone `*-doc-definition-parser` repositories to
 * regenerate `deck/platform/code/` for TypeScript/JavaScript/Browser/Node,
 * Rust, Swift, and Kotlin.
 *
 * Usage:
 *   node task/platform/refresh.mjs --parsers-dir <path-to-parsers-parent>
 *   TERM_PARSERS_DIR=<path-to-parsers-parent> node task/platform/refresh.mjs
 *
 * Optional flags:
 *   --parsers-dir <path>        Parent directory containing the 4 parser repos
 *   --parsers-directory <path>  Alias for --parsers-dir
 *   --output <path>             Target output directory (default: deck/platform/code)
 *   --only <list>               Comma-separated subset: typescript,rust,swift,kotlin
 */

import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))
const repositoryRoot = path.resolve(scriptDirectory, '..', '..')
const defaultOutputDirectory = path.join(repositoryRoot, 'deck', 'platform', 'code')

const PARSER_SPECS = [
  {
    key: 'typescript',
    repository: 'typescript-doc-definition-parser',
    entry: 'generate.mjs',
  },
  {
    key: 'rust',
    repository: 'rust-doc-definition-parser',
    entry: 'generate.mjs',
  },
  {
    key: 'swift',
    repository: 'swift-doc-definition-parser',
    entry: 'generate.mjs',
  },
  {
    key: 'kotlin',
    repository: 'kotlin-doc-definition-parser',
    entry: 'generate.mjs',
  },
]

function parseArguments(argv) {
  let parsersDirectory = process.env.TERM_PARSERS_DIR
    ? path.resolve(process.env.TERM_PARSERS_DIR)
    : null
  let outputDirectory = defaultOutputDirectory
  let typescriptPath = process.env.TYPESCRIPT_PATH
    ? path.resolve(process.env.TYPESCRIPT_PATH)
    : null
  let only = null

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (
      (token === '--parsers-dir' || token === '--parsers-directory') &&
      argv[index + 1]
    ) {
      parsersDirectory = path.resolve(argv[index + 1])
      index += 1
    } else if ((token === '--output' || token === '--out') && argv[index + 1]) {
      outputDirectory = path.resolve(argv[index + 1])
      index += 1
    } else if (token === '--typescript' && argv[index + 1]) {
      typescriptPath = path.resolve(argv[index + 1])
      index += 1
    } else if (token === '--only' && argv[index + 1]) {
      only = new Set(
        argv[index + 1]
          .split(',')
          .map(item => item.trim().toLowerCase())
          .filter(Boolean),
      )
      index += 1
    }
  }

  return { parsersDirectory, outputDirectory, typescriptPath, only }
}

function findTypescriptCompilerApi(explicitPath) {
  if (explicitPath && existsSync(explicitPath)) return explicitPath
  const candidates = [
    path.join(repositoryRoot, 'node_modules', 'typescript', 'lib', 'typescript.js'),
    path.resolve(repositoryRoot, '..', '..', 'term', 'node_modules', 'typescript', 'lib', 'typescript.js'),
  ]
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  return null
}

function main() {
  const { parsersDirectory, outputDirectory, typescriptPath, only } =
    parseArguments(process.argv.slice(2))
  const resolvedTypescript = findTypescriptCompilerApi(typescriptPath)

  if (!parsersDirectory) {
    console.error(
      'Missing parsers directory. Pass --parsers-dir <path> or set TERM_PARSERS_DIR.',
    )
    process.exit(1)
  }

  if (!existsSync(parsersDirectory)) {
    console.error(`Parsers directory does not exist: ${parsersDirectory}`)
    process.exit(1)
  }

  const selected = only
    ? PARSER_SPECS.filter(spec => only.has(spec.key))
    : PARSER_SPECS

  if (selected.length === 0) {
    console.error('No matching parsers selected for --only.')
    process.exit(1)
  }

  const startedAt = Date.now()
  console.log(
    `Refreshing @fate/platform bindings (${selected.map(s => s.key).join(', ')}) -> ${outputDirectory}`,
  )

  for (const spec of selected) {
    const scriptPath = path.join(parsersDirectory, spec.repository, spec.entry)
    if (!existsSync(scriptPath)) {
      console.error(`Missing parser entry script: ${scriptPath}`)
      process.exit(1)
    }

    const stepStart = Date.now()
    console.log(`\n==> Running ${spec.repository}`)
    const args = [scriptPath, '--output', outputDirectory]
    if (spec.key === 'typescript' && resolvedTypescript) {
      args.push('--typescript', resolvedTypescript)
    }
    execFileSync(process.execPath, args, {
      cwd: path.join(parsersDirectory, spec.repository),
      stdio: 'inherit',
    })
    const stepSeconds = ((Date.now() - stepStart) / 1000).toFixed(2)
    console.log(`==> Finished ${spec.repository} in ${stepSeconds}s`)
  }

  const totalSeconds = ((Date.now() - startedAt) / 1000).toFixed(2)
  console.log(`\nPlatform refresh complete in ${totalSeconds}s.`)
}

main()
