import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import yaml from 'js-yaml'

interface CrossrefEntry {
  slug?: unknown
  name?: unknown
  camp?: unknown
  relation?: unknown
}

interface CatalogueFrontmatter {
  name?: unknown
  camp?: unknown
  spans_camps?: unknown
  one_liner?: unknown
  url?: unknown
  repo?: unknown
  paper?: unknown
  author?: unknown
  implementation_language?: unknown
  compilation_target?: unknown
  license?: unknown
  maturity?: unknown
  date_appeared?: unknown
  agent_tooling?: unknown
  key_idea?: unknown
  crossrefs?: unknown
}

interface ValidationFinding {
  code: string
  severity: 'error' | 'warning'
  message: string
}

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(HERE, '../../..')
const DEFAULT_SAMPLE_PATH = path.join(
  REPO_ROOT,
  'case/token-bench/tasks/01-safe-divide/term-round3.term',
)

const REQUIRED_FIELDS = [
  'name',
  'camp',
  'spans_camps',
  'one_liner',
  'url',
  'repo',
  'paper',
  'author',
  'implementation_language',
  'compilation_target',
  'license',
  'maturity',
  'date_appeared',
  'agent_tooling',
  'key_idea',
  'crossrefs',
] as const

const EXPECTED_CROSSREFS = ['vera', 'lom', 'axis'] as const

const BRITISH_SPELLING_RULES: Array<{ pattern: RegExp; preferred: string }> = [
  { pattern: /\bcentres\b/gi, preferred: 'centers' },
  { pattern: /\bcentre\b/gi, preferred: 'center' },
  { pattern: /\bneighbouring\b/gi, preferred: 'neighboring' },
  { pattern: /\bneighbours\b/gi, preferred: 'neighbors' },
  { pattern: /\bneighbour\b/gi, preferred: 'neighbor' },
  { pattern: /\bbehavioural\b/gi, preferred: 'behavioral' },
  { pattern: /\bbehaviours\b/gi, preferred: 'behaviors' },
  { pattern: /\bbehaviour\b/gi, preferred: 'behavior' },
  { pattern: /\bcolours\b/gi, preferred: 'colors' },
  { pattern: /\bcolour\b/gi, preferred: 'color' },
  { pattern: /\boptimise(?:d|s|ing)?\b/gi, preferred: 'optimize*' },
  { pattern: /\banalyse(?:d|s|ing)?\b/gi, preferred: 'analyze*' },
  { pattern: /\borganise(?:d|s|ing)?\b/gi, preferred: 'organize*' },
  { pattern: /\bstandardise(?:d|s|ing)?\b/gi, preferred: 'standardize*' },
  { pattern: /\brealise(?:d|s|ing)?\b/gi, preferred: 'realize*' },
  { pattern: /\bmodelling\b/gi, preferred: 'modeling' },
  { pattern: /\bmodelled\b/gi, preferred: 'modeled' },
]

function getFlagValue(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag)
  return index >= 0 && index + 1 < args.length ? args[index + 1] : undefined
}

function resolveTargetPath(args: string[]): string | undefined {
  const fromFlag = getFlagValue(args, '--file')
  if (fromFlag) return path.resolve(fromFlag)
  for (let index = 0; index < args.length; index += 1) {
    const token = args[index]
    if (token === '--sample' || token === '--file') {
      index += 1
      continue
    }
    if (token.startsWith('--')) continue
    return path.resolve(token)
  }
  return undefined
}

function unescapeHtml(raw: string): string {
  return raw
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
}

function isValidHttpsUrl(value: string): boolean {
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'https:' && parsed.hostname.includes('.')
  } catch {
    return false
  }
}

export function validateCatalogueEntry(options: {
  entryPath: string
  samplePath?: string
  allowUkSpelling?: boolean
  requirePinnedLinks?: boolean
}): { ok: boolean; wordCount: number; findings: ValidationFinding[] } {
  const findings: ValidationFinding[] = []
  const samplePath = options.samplePath ?? DEFAULT_SAMPLE_PATH

  if (!existsSync(options.entryPath)) {
    return {
      ok: false,
      wordCount: 0,
      findings: [
        {
          code: 'file_not_found',
          severity: 'error',
          message: `Catalogue entry file does not exist: ${options.entryPath}`,
        },
      ],
    }
  }

  const rawText = readFileSync(options.entryPath, 'utf8').replace(/\r\n/g, '\n')
  const frontmatterMatch = rawText.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
  if (!frontmatterMatch) {
    return {
      ok: false,
      wordCount: 0,
      findings: [
        {
          code: 'missing_frontmatter',
          severity: 'error',
          message: 'Expected YAML frontmatter delimited by leading and closing --- lines.',
        },
      ],
    }
  }

  const [, rawFrontmatter, body] = frontmatterMatch
  let parsed: CatalogueFrontmatter
  try {
    const loaded = yaml.load(rawFrontmatter)
    if (!loaded || typeof loaded !== 'object' || Array.isArray(loaded)) {
      throw new Error('Frontmatter must be a YAML mapping.')
    }
    parsed = loaded as CatalogueFrontmatter
  } catch (error) {
    return {
      ok: false,
      wordCount: 0,
      findings: [
        {
          code: 'invalid_yaml',
          severity: 'error',
          message: `Invalid YAML frontmatter: ${error instanceof Error ? error.message : String(error)}`,
        },
      ],
    }
  }

  for (const field of REQUIRED_FIELDS) {
    if (!(field in parsed)) {
      findings.push({
        code: 'missing_field',
        severity: 'error',
        message: `Missing required frontmatter field: ${field}`,
      })
    }
  }

  if (parsed.name !== 'Term') {
    findings.push({
      code: 'invalid_name',
      severity: 'error',
      message: `Expected name to be "Term", found ${JSON.stringify(parsed.name)}.`,
    })
  }

  if (parsed.camp !== 'verification') {
    findings.push({
      code: 'invalid_camp',
      severity: 'error',
      message: `Expected camp to be "verification", found ${JSON.stringify(parsed.camp)}.`,
    })
  }

  if (
    !Array.isArray(parsed.spans_camps) ||
    !parsed.spans_camps.every((item) => typeof item === 'string') ||
    !parsed.spans_camps.includes('syntactic')
  ) {
    findings.push({
      code: 'invalid_spans_camps',
      severity: 'error',
      message: 'Expected spans_camps to be a string list including "syntactic".',
    })
  }

  if (parsed.maturity !== 'working_compiler') {
    findings.push({
      code: 'invalid_maturity',
      severity: 'error',
      message: `Expected maturity to be "working_compiler", found ${JSON.stringify(parsed.maturity)}.`,
    })
  }

  if (parsed.license !== 'Apache-2.0') {
    findings.push({
      code: 'invalid_license',
      severity: 'error',
      message: `Expected license to be "Apache-2.0", found ${JSON.stringify(parsed.license)}.`,
    })
  }

  for (const textField of [
    'one_liner',
    'author',
    'implementation_language',
    'compilation_target',
    'key_idea',
  ] as const) {
    const val = parsed[textField]
    if (typeof val !== 'string' || val.trim().length === 0) {
      findings.push({
        code: 'empty_text_field',
        severity: 'error',
        message: `Frontmatter field "${textField}" must be a non-empty string.`,
      })
    }
  }

  if (typeof parsed.url !== 'string' || !isValidHttpsUrl(parsed.url)) {
    findings.push({
      code: 'invalid_url',
      severity: 'error',
      message: `Frontmatter "url" must be a valid https URL, found ${JSON.stringify(parsed.url)}.`,
    })
  }

  if (parsed.paper !== null && parsed.paper !== undefined) {
    if (typeof parsed.paper !== 'string' || !isValidHttpsUrl(parsed.paper)) {
      findings.push({
        code: 'invalid_paper_url',
        severity: 'error',
        message: `Frontmatter "paper" must be null or a valid https URL, found ${JSON.stringify(parsed.paper)}.`,
      })
    }
  }

  if (
    typeof parsed.repo !== 'string' ||
    !/^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/.test(parsed.repo)
  ) {
    findings.push({
      code: 'invalid_repo',
      severity: 'error',
      message: `Frontmatter "repo" must match owner/name, found ${JSON.stringify(parsed.repo)}.`,
    })
  }

  if (
    !Array.isArray(parsed.agent_tooling) ||
    parsed.agent_tooling.length === 0 ||
    !parsed.agent_tooling.every((item) => typeof item === 'string' && item.trim().length > 0)
  ) {
    findings.push({
      code: 'invalid_agent_tooling',
      severity: 'error',
      message: 'Frontmatter "agent_tooling" must be a non-empty list of strings.',
    })
  }

  const rawDate = String(parsed.date_appeared ?? '')
  if (/CONFIRM|TBD|TODO|YYYY/i.test(rawDate)) {
    findings.push({
      code: 'unresolved_date_placeholder',
      severity: 'error',
      message: `Unresolved date_appeared placeholder (${JSON.stringify(rawDate)}). Confirm YYYY-MM before submitting.`,
    })
  } else if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(rawDate)) {
    findings.push({
      code: 'invalid_date_format',
      severity: 'error',
      message: `Frontmatter "date_appeared" must match YYYY-MM (01-12), found ${JSON.stringify(rawDate)}.`,
    })
  }

  if (!Array.isArray(parsed.crossrefs)) {
    findings.push({
      code: 'invalid_crossrefs',
      severity: 'error',
      message: 'Frontmatter "crossrefs" must be a list of cross-reference objects.',
    })
  } else {
    const entries = parsed.crossrefs as CrossrefEntry[]
    const slugs = entries.map((entry) => entry.slug)
    const expected = [...EXPECTED_CROSSREFS]
    if (
      slugs.length !== expected.length ||
      slugs.some((slug, idx) => slug !== expected[idx])
    ) {
      findings.push({
        code: 'unexpected_crossref_slugs',
        severity: 'error',
        message: `Expected crossrefs slugs ${JSON.stringify(expected)}, found ${JSON.stringify(slugs)}.`,
      })
    }
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index]
      for (const key of ['slug', 'name', 'camp', 'relation'] as const) {
        const value = entry[key]
        if (typeof value !== 'string' || value.trim().length === 0) {
          findings.push({
            code: 'invalid_crossref_entry',
            severity: 'error',
            message: `crossrefs[${index}].${key} must be a non-empty string.`,
          })
        }
      }
    }
  }

  const preMatch = body.match(/<pre>([\s\S]*?)<\/pre>/)
  if (!preMatch) {
    findings.push({
      code: 'missing_code_sample',
      severity: 'error',
      message: 'Body must contain a <pre>...</pre> code sample block.',
    })
  } else {
    const sampleHtml = preMatch[1]
    if (sampleHtml.includes('\n\n')) {
      findings.push({
        code: 'blank_line_in_sample',
        severity: 'error',
        message: 'Code sample inside <pre> must not contain blank lines (\\n\\n).',
      })
    }
    if (existsSync(samplePath)) {
      const expectedSample = readFileSync(samplePath, 'utf8').replace(/\r\n/g, '\n').trim()
      const renderedSample = unescapeHtml(sampleHtml.replace(/<[^>]+>/g, '')).trim()
      if (renderedSample !== expectedSample) {
        findings.push({
          code: 'sample_mismatch',
          severity: 'error',
          message: `Rendered <pre> sample does not match ${samplePath}.`,
        })
      }
    } else {
      findings.push({
        code: 'missing_reference_sample',
        severity: 'warning',
        message: `Reference sample file not found for comparison: ${samplePath}`,
      })
    }
  }

  const plainBodyWords = body
    .replace(/<[^>]+>/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  const wordCount = plainBodyWords.length
  if (wordCount < 200) {
    findings.push({
      code: 'body_too_short',
      severity: 'error',
      message: `Body word count is ${wordCount} (minimum 200 words required).`,
    })
  }

  const fullTextForProse = `${rawFrontmatter}\n${body.replace(/<pre>[\s\S]*?<\/pre>/g, '')}`
  if (!options.allowUkSpelling) {
    for (const rule of BRITISH_SPELLING_RULES) {
      const matches = fullTextForProse.match(rule.pattern)
      if (matches && matches.length > 0) {
        findings.push({
          code: 'british_spelling',
          severity: 'error',
          message: `Found British spelling "${matches[0]}" (${matches.length} occurrence(s)); use American English "${rule.preferred}" (or pass --allow-uk-spelling).`,
        })
      }
    }
  }

  if (fullTextForProse.includes('\u2014')) {
    findings.push({
      code: 'em_dash_found',
      severity: 'error',
      message: 'Prose contains an em-dash (—). Use commas or separate sentences instead.',
    })
  }

  if (options.requirePinnedLinks) {
    const unpinnedMatch = rawText.match(
      /https:\/\/github\.com\/cluesurf\/term\/(?:blob|tree)\/make\b/g,
    )
    if (unpinnedMatch) {
      findings.push({
        code: 'unpinned_branch_link',
        severity: 'error',
        message: `Found ${unpinnedMatch.length} unpinned GitHub /make/ link(s); pin evidence URLs to an exact release tag or commit SHA.`,
      })
    }
  }

  const hasErrors = findings.some((item) => item.severity === 'error')
  return { ok: !hasErrors, wordCount, findings }
}

function main() {
  const args = process.argv.slice(2)
  const entryPath = resolveTargetPath(args)
  if (!entryPath) {
    console.error(
      'Usage: node --experimental-strip-types task/term/gate/check-catalogue-entry.ts <path/to/term.md> [--sample <path>] [--allow-uk-spelling] [--require-pinned-links] [--json]',
    )
    process.exit(2)
  }

  const sampleFlag = getFlagValue(args, '--sample')
  const allowUkSpelling = args.includes('--allow-uk-spelling')
  const requirePinnedLinks = args.includes('--require-pinned-links')
  const jsonMode = args.includes('--json')

  const result = validateCatalogueEntry({
    entryPath,
    samplePath: sampleFlag ? path.resolve(sampleFlag) : DEFAULT_SAMPLE_PATH,
    allowUkSpelling,
    requirePinnedLinks,
  })

  if (jsonMode) {
    console.log(JSON.stringify({ file: entryPath, ...result }, null, 2))
  } else {
    console.log(
      `${result.ok ? 'PASS' : 'FAIL'} ${entryPath} (words=${result.wordCount}, findings=${result.findings.length})`,
    )
    for (const finding of result.findings) {
      console.log(`  [${finding.severity.toUpperCase()}] ${finding.code}: ${finding.message}`)
    }
  }

  if (!result.ok) {
    process.exit(1)
  }
}

const isEntrypoint =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))

if (isEntrypoint) {
  main()
}
