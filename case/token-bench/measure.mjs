import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const TASKS_DIR = path.join(HERE, 'tasks')
const WORKTREE_LINE_JS = path.resolve(HERE, '../../host/line.js')
const lineFlagIndex = process.argv.indexOf('--line')
const LINE_JS =
  (lineFlagIndex >= 0 && process.argv[lineFlagIndex + 1]) ||
  process.env.TERM_LINE_JS ||
  WORKTREE_LINE_JS
const SKIP_CHECK = process.argv.includes('--skip-check')

async function loadTokenizer(encoding) {
  try {
    return await import(`gpt-tokenizer/encoding/${encoding}`)
  } catch {
    const candidates = [
      process.env.GPT_TOKENIZER_DIR,
      path.resolve(HERE, '../../node_modules/gpt-tokenizer'),
      path.resolve(HERE, '../../../../../mesh/node_modules/gpt-tokenizer'),
      path.resolve(HERE, '../../../../../../../mesh/node_modules/gpt-tokenizer'),
    ].filter(Boolean)
    for (const base of candidates) {
      const target = path.join(base, 'esm', 'encoding', `${encoding}.js`)
      if (existsSync(target)) {
        return await import(pathToFileURL(target).href)
      }
    }
    throw new Error(
      `Could not resolve gpt-tokenizer/encoding/${encoding}. Install gpt-tokenizer or set GPT_TOKENIZER_DIR.`,
    )
  }
}

const { encode: encodeO200k, decode: decodeO200k } = await loadTokenizer('o200k_base')
const { encode: encodeCl100k } = await loadTokenizer('cl100k_base')

const CATEGORIES = [
  {
    id: 'math-contracts',
    label: 'Pure math and contracts',
    tasks: ['01-safe-divide', '02-clamp-upper', '03-sum-even'],
  },
  {
    id: 'adt-matching',
    label: 'ADTs and pattern matching',
    tasks: ['04-expr-eval', '05-result-chain', '06-state-transition'],
  },
  {
    id: 'collections-algorithms',
    label: 'Collections and algorithms',
    tasks: ['07-binary-search', '08-word-count', '09-dedup-ordered'],
  },
  {
    id: 'application-dsl',
    label: 'Application and DSLs',
    tasks: ['10-http-route', '11-cli-command', '12-ui-card'],
  },
  {
    id: 'verified-proofs',
    label: 'Verified and proof-bearing code',
    tasks: ['13-bounded-index', '14-sorted-check', '15-sandbox-fetch'],
  },
]

const VARIANTS = [
  { id: 'term-base', label: 'Term (base)', file: 'term-base.term', isTerm: true },
  { id: 'term-round1', label: 'Term (Round 1)', file: 'term-round1.term', isTerm: true },
  { id: 'term-concise', label: 'Term (Round 2)', file: 'term-concise.term', isTerm: true },
  { id: 'term-round3', label: 'Term (Round 3)', file: 'term-round3.term', isTerm: true },
  { id: 'typescript', label: 'TypeScript', file: 'solution.ts', isTerm: false },
  { id: 'rust', label: 'Rust', file: 'solution.rs', isTerm: false },
  { id: 'python', label: 'Python', file: 'solution.py', isTerm: false },
  { id: 'vera', label: 'Vera', file: 'solution.vera', isTerm: false },
]

function measureText(source) {
  const normalized = source.replace(/\r\n/g, '\n').trimEnd() + '\n'
  const o200kIds = encodeO200k(normalized)
  const cl100kIds = encodeCl100k(normalized)
  const lines = normalized.trimEnd().split('\n').length
  const nonWsChars = normalized.replace(/\s+/g, '').length
  return {
    chars: normalized.length,
    nonWsChars,
    lines,
    o200kTokens: o200kIds.length,
    cl100kTokens: cl100kIds.length,
    o200kIds,
    normalized,
  }
}

function classifyTermHotspots(source) {
  const normalized = source.replace(/\r\n/g, '\n').trimEnd() + '\n'
  const ids = encodeO200k(normalized)
  const buckets = {
    whitespace_indent: 0,
    type_annotations: 0,
    param_declarations: 0,
    control_flow: 0,
    adt_matching: 0,
    construction_binding: 0,
    returns: 0,
    contracts_proofs: 0,
    imports_declarations: 0,
    expressions_identifiers: 0,
  }

  // Build per-character syntactic role map for exact 100%-sum BPE attribution
  const charRole = new Array(normalized.length).fill('expressions_identifiers')
  const lines = normalized.split('\n')
  let offset = 0

  const controlWords = new Set(['fork', 'test', 'hook', 'hold', 'miss', 'walk', 'size', 'next', 'turn'])
  const adtWords = new Set(['form', 'case', 'sift', 'link'])
  const constructWords = new Set(['make', 'save', 'bind', 'host', 'read', 'call', 'send', 'code'])
  const returnWords = new Set(['back'])
  const contractWords = new Set(['have', 'must', 'down', 'rule', 'seat', 'show', 'mark'])
  const declWords = new Set(['load', 'find', 'task', 'view'])
  const paramWords = new Set(['take', 'slot'])

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex]
    const lineStart = offset
    const indentMatch = line.match(/^[ \t]*/)
    const indentLen = indentMatch ? indentMatch[0].length : 0
    for (let i = 0; i < indentLen; i += 1) {
      charRole[lineStart + i] = 'whitespace_indent'
    }

    const trimmed = line.slice(indentLen)
    const contentStart = lineStart + indentLen

    // Mark `like ...` type annotation spans
    const likeMatch = trimmed.match(/(?:^|,\s*)(like\b.*)$/)
    let likeStartInTrimmed = -1
    if (likeMatch) {
      const idx = trimmed.indexOf(likeMatch[1])
      likeStartInTrimmed = idx
      for (let i = idx; i < trimmed.length; i += 1) {
        charRole[contentStart + i] = 'type_annotations'
      }
      // Include preceding `, ` into type_annotations when part of `, like ...`
      if (idx >= 2 && trimmed.slice(idx - 2, idx) === ', ') {
        charRole[contentStart + idx - 2] = 'type_annotations'
        charRole[contentStart + idx - 1] = 'type_annotations'
      }
    }

    // Tokenize remaining words on the line before any `like ...` span
    const scanEnd = likeStartInTrimmed >= 0 ? likeStartInTrimmed : trimmed.length
    const prefix = trimmed.slice(0, scanEnd)

    // Entire `load ...` or `find ...` line is imports_declarations
    if (/^(load|find)\b/.test(trimmed)) {
      for (let i = 0; i < trimmed.length; i += 1) {
        charRole[contentStart + i] = 'imports_declarations'
      }
    } else {
      const wordRegex = /[a-zA-Z_][a-zA-Z0-9_-]*/g
      let match
      let isFirstWord = true
      while ((match = wordRegex.exec(prefix)) !== null) {
        const word = match[0]
        const wStart = contentStart + match.index
        let role = null
        if (paramWords.has(word) && isFirstWord) role = 'param_declarations'
        else if (returnWords.has(word)) role = 'returns'
        else if (contractWords.has(word) && isFirstWord) role = 'contracts_proofs'
        else if (adtWords.has(word) && isFirstWord) role = 'adt_matching'
        else if (controlWords.has(word)) role = 'control_flow'
        else if (constructWords.has(word)) role = 'construction_binding'
        else if (declWords.has(word) && isFirstWord) role = 'imports_declarations'
        else if (word === 'like') role = 'type_annotations'

        if (role) {
          for (let i = 0; i < word.length; i += 1) {
            charRole[wStart + i] = role
          }
        }
        isFirstWord = false
      }
    }

    // Newline character belongs to whitespace_indent
    if (lineStart + line.length < normalized.length) {
      charRole[lineStart + line.length] = 'whitespace_indent'
    }
    offset += line.length + 1
  }

  // Attribute each real BPE token by its exact span in normalized text
  let cursor = 0
  for (const id of ids) {
    const piece = decodeO200k([id])
    const pieceLen = piece.length
    if (/^\s+$/.test(piece)) {
      buckets.whitespace_indent += 1
      cursor += pieceLen
      continue
    }

    // Pick the dominant non-whitespace character role inside this token piece
    const counts = new Map()
    for (let i = 0; i < pieceLen; i += 1) {
      const pos = cursor + i
      if (pos >= charRole.length) break
      if (/\s/.test(normalized[pos])) continue
      const r = charRole[pos]
      counts.set(r, (counts.get(r) ?? 0) + 1)
    }

    let chosen = 'expressions_identifiers'
    let best = -1
    for (const [role, count] of counts.entries()) {
      if (count > best) {
        best = count
        chosen = role
      }
    }
    buckets[chosen] += 1
    cursor += pieceLen
  }

  return buckets
}

function checkTermFile(filePath) {
  const started = Date.now()
  const run = spawnSync('node', [LINE_JS, 'check', filePath], {
    cwd: path.resolve(HERE, '../..'),
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
  })
  const elapsedMs = Date.now() - started
  const output = `${run.stdout ?? ''}${run.stderr ?? ''}`.trim()
  const warningsMatch = output.match(/(\d+)\s+warnings?/)
  const errorsMatch = output.match(/(\d+)\s+errors?/)
  return {
    passed: run.status === 0,
    exitCode: run.status,
    elapsedMs,
    warnings: warningsMatch ? Number(warningsMatch[1]) : 0,
    errors: errorsMatch ? Number(errorsMatch[1]) : (run.status === 0 ? 0 : 1),
    output: run.status === 0 ? '' : output,
  }
}

// Round 3 deterministic compiler/syntax micro-proposals measured on the real 15 term-concise.term files
const ROUND3_PROPOSALS = [
  {
    id: 'P1-bare-collection-types',
    title: 'Bare type arguments for native list and hash',
    summary: 'Allow `like list number` and `like hash text number` (matching existing `like maybe number` in minting-values.term:2101) instead of `like list, like number` and 3-line indented `like hash`.',
    readability: 'High (cleaner than double `like` and eliminates 3-line `hash` signatures)',
    complexity: 'Tiny (~12 lines in minting-values.term:1966-1995 reading existing `applied` words)',
    ambiguityRisk: 'Very low (already shipped for user-defined generics like `maybe` and `resource-state`)',
    transform(src) {
      let out = src
      // 3-line `like hash\n  like K\n  like V` -> `like hash K V`
      out = out.replace(
        /^([ ]*)take ([a-z0-9-]+)\n\1  like hash\n\1    like ([a-z0-9-]+)\n\1    like ([a-z0-9-]+)$/gm,
        '$1take $2, like hash $3 $4'
      )
      out = out.replace(
        /^([ ]*)like hash\n\1  like ([a-z0-9-]+)\n\1  like ([a-z0-9-]+)$/gm,
        '$1like hash $2 $3'
      )
      // `like list, like T` -> `like list T`
      out = out.replace(/\blike list, like ([a-z0-9-]+)/g, 'like list $1')
      out = out.replace(/\blike maybe, like ([a-z0-9-]+)/g, 'like maybe $1')
      return out
    },
  },
  {
    id: 'P2-inline-make-records',
    title: 'Lean field syntax on `make` and positional single-field variants',
    summary: 'Allow `make ok(value)` for single-field variants and `make response, status 200, body \'ok\'` (enabling Term\'s existing `is-lean(state, \'make\')` field-name-as-head rule by default in concise mode).',
    readability: 'High (eliminates repeated `bind` noise while keeping named fields explicit for 2+ fields)',
    complexity: 'Small (~25 lines in minting-values.term:3870-3915 + checker)',
    ambiguityRisk: 'Low (field names are validated against the declared form schema)',
    transform(src) {
      let out = src
      // Multi-field `make(form, bind(k1, v1), bind k2, v2)` -> `make form(k1: v1, k2: v2)` wait: keep pure Term tree style `make form(status 200, body 'ok')`
      out = out.replace(
        /make\(response, bind\(status, (\d+)\), bind body, ([^)]+)\)/g,
        'make response(status $1, body $2)'
      )
      out = out.replace(
        /make\(route, bind\(method, ([^)]+)\), bind\(path, ([^)]+)\), bind handle, ([^)]+)\)/g,
        'make route(method $1, path $2, handle $3)'
      )
      // Single-field variant `make ok, bind value, <expr>` -> `make ok(<expr>)`
      out = out.replace(
        /make (ok|failed), bind (?:value|reason|body), ([^\n]+)/g,
        'make $1($2)'
      )
      return out
    },
  },
  {
    id: 'P3-grouped-takes-and-inline-load',
    title: 'Grouped same-type `take` and single-line multi-`find` `load`',
    summary: 'Allow `take numerator, denominator, like number` when adjacent parameters share a type, and `load @term/application/http/http, find request, response, route, server, route-server` on one line.',
    readability: 'High (reduces vertical import/parameter boilerplate without changing Term\'s English word grammar)',
    complexity: 'Small (~30 lines across load/mine.term, take/mine.term, minting-flow.term)',
    ambiguityRisk: 'Very low (unambiguous delimiter words `find` and `like`)',
    transform(src) {
      let out = src
      // Collapse multi-line `load <mod>\n  find a\n  find b...` into `load <mod>, find a, b, ...`
      out = out.replace(
        /^load ([^\n]+)((?:\n  find [^\n]+)+)/gm,
        (_, mod, finds) => {
          const names = finds
            .trim()
            .split('\n')
            .map((l) => l.trim().replace(/^find /, ''))
          return `load ${mod}, find ${names.join(', ')}`
        }
      )
      // Group consecutive same-type `take a, like T\n  take b, like T` -> `take a, b, like T`
      let prev
      do {
        prev = out
        out = out.replace(
          /^([ ]*)take ([a-z0-9-, ]+), like ([a-z0-9 -]+)\n\1take ([a-z0-9-]+), like \3$/gm,
          '$1take $2, $4, like $3'
        )
      } while (out !== prev)
      return out
    },
  },
  {
    id: 'P4-compact-value-fork-with-proofs',
    title: 'Inline value-position `fork` with branch-fact proof propagation',
    summary: 'Propagate branch facts from value-position `fork test` into the prover (fixing `02-clamp-upper` `must` failure) and allow `back fork test, cond / hold a / miss b` on 2-3 lines without stacked `back` repeats.',
    readability: 'High (unifies statement and expression `fork test` under one proof semantics)',
    complexity: 'Medium (~40 lines in check/holding.term + fork/mine.term)',
    ambiguityRisk: 'Low (strictly extends proof tracking for an existing expression form)',
    transform(src) {
      let out = src
      // `fork test, <cond>\n  hold back <a>\n  miss back <b>` -> `back fork <cond>\n  hold <a>\n  miss <b>`
      out = out.replace(
        /^([ ]*)fork test, ([^\n]+)\n\1  hold back ([^\n]+)\n\1  miss back ([^\n]+)$/gm,
        '$1back fork $2\n$1  hold $3\n$1  miss $4'
      )
      // Single-arm `fork test, <cond>\n  hold <stmt>` -> `fork <cond>, hold <stmt>`
      out = out.replace(
        /^([ ]*)fork test, ([^\n]+)\n\1  hold ([^\n]+)$/gm,
        '$1fork $2, hold $3'
      )
      return out
    },
  },
  {
    id: 'P5-inline-case-destructure',
    title: 'Inline `case` destructuring and single-line `case` arms',
    summary: 'Allow `case addition, link left, right` and `case stop, back make stopped` (matching already-working single-line `hold back x` and `miss back x`) to eliminate 1-2 extra indented lines per ADT match arm.',
    readability: 'High (reads like a crisp table in `sift` blocks, matching `hold`/`miss` symmetry)',
    complexity: 'Small (~25 lines in fork/mine.term + minting-flow.term)',
    ambiguityRisk: 'Very low (`case` already opens an arm; `link` and `back` are reserved statement heads)',
    transform(src) {
      let out = src
      out = out.replace(
        /^([ ]*)case ([a-z0-9-]+)\n\1  link ([a-z0-9-]+)\n\1  link ([a-z0-9-]+)$/gm,
        '$1case $2, link $3, $4'
      )
      out = out.replace(
        /^([ ]*)case ([a-z0-9-]+)\n\1  link ([a-z0-9-]+)$/gm,
        '$1case $2, link $3'
      )
      out = out.replace(
        /^([ ]*)case ([a-z0-9-]+)\n\1  back ([^\n]+)$/gm,
        '$1case $2, back $3'
      )
      out = out.replace(
        /^([ ]*)case ([a-z0-9-]+)\n\1  ([a-z0-9-]+)$/gm,
        '$1case $2, $3'
      )
      return out
    },
  },
  {
    id: 'P6-colon-type-annotations',
    title: 'Colon type annotations (`take x: T` instead of `take x, like T`) [reference only]',
    summary: 'Evaluates replacing `, like T` with `: T` on `take`, `link`, and `slot` declarations as a punctuation-syntax upper-bound reference point.',
    readability: 'Mixed (familiar to TS/Rust readers, but breaks Term\'s punctuation-free English tree aesthetic)',
    complexity: 'High (lexer/parser/formatter/grammar change across entire ecosystem)',
    ambiguityRisk: 'Medium (collides with `:` in URL route params like `/users/:id` and string interpolation)',
    transform(src) {
      let out = src
      out = out.replace(/^(  *)(take|link|slot) ([a-z0-9-, ]+), like ([a-z0-9 -]+)$/gm, '$1$2 $3: $4')
      return out
    },
  },
]

async function main() {
  const results = {
    generatedAt: new Date().toISOString(),
    tokenizer: {
      package: 'gpt-tokenizer@4.0.0',
      primaryEncoding: 'o200k_base',
      secondaryEncoding: 'cl100k_base',
      exactBpe: true,
    },
    compiler: {
      binary: 'host/line.js',
      skipped: SKIP_CHECK,
    },
    tasks: [],
    categories: [],
    totals: {},
    hotspots: {},
    round3: [],
    round3TopThree: null,
    round3CombinedRecommended: null,
    round3CombinedAll: null,
  }

  for (const v of VARIANTS) {
    results.totals[v.id] = {
      chars: 0,
      nonWsChars: 0,
      lines: 0,
      o200kTokens: 0,
      cl100kTokens: 0,
      checkPassed: 0,
      checkTotal: 0,
      warningsTotal: 0,
    }
    if (v.isTerm) {
      results.hotspots[v.id] = {
        whitespace_indent: 0,
        type_annotations: 0,
        param_declarations: 0,
        control_flow: 0,
        adt_matching: 0,
        construction_binding: 0,
        returns: 0,
        contracts_proofs: 0,
        imports_declarations: 0,
        expressions_identifiers: 0,
      }
    }
  }

  const conciseSources = []

  for (const cat of CATEGORIES) {
    const catTotals = Object.fromEntries(
      VARIANTS.map((v) => [v.id, { chars: 0, lines: 0, o200kTokens: 0, cl100kTokens: 0 }])
    )

    for (const taskId of cat.tasks) {
      const taskRecord = {
        id: taskId,
        category: cat.id,
        variants: {},
      }

      for (const v of VARIANTS) {
        const filePath = path.join(TASKS_DIR, taskId, v.file)
        const source = await fs.readFile(filePath, 'utf8')
        const m = measureText(source)

        let check = null
        if (v.isTerm && !SKIP_CHECK) {
          check = checkTermFile(filePath)
          results.totals[v.id].checkTotal += 1
          if (check.passed) results.totals[v.id].checkPassed += 1
          results.totals[v.id].warningsTotal += check.warnings
        }

        let hotspots = null
        if (v.isTerm) {
          hotspots = classifyTermHotspots(source)
          for (const [k, val] of Object.entries(hotspots)) {
            results.hotspots[v.id][k] += val
          }
        }

        if (v.id === 'term-concise') {
          conciseSources.push({ taskId, category: cat.id, source: m.normalized })
        }

        taskRecord.variants[v.id] = {
          chars: m.chars,
          nonWsChars: m.nonWsChars,
          lines: m.lines,
          o200kTokens: m.o200kTokens,
          cl100kTokens: m.cl100kTokens,
          check,
          hotspots,
        }

        catTotals[v.id].chars += m.chars
        catTotals[v.id].lines += m.lines
        catTotals[v.id].o200kTokens += m.o200kTokens
        catTotals[v.id].cl100kTokens += m.cl100kTokens

        results.totals[v.id].chars += m.chars
        results.totals[v.id].nonWsChars += m.nonWsChars
        results.totals[v.id].lines += m.lines
        results.totals[v.id].o200kTokens += m.o200kTokens
        results.totals[v.id].cl100kTokens += m.cl100kTokens
      }

      results.tasks.push(taskRecord)
    }

    results.categories.push({
      id: cat.id,
      label: cat.label,
      totals: catTotals,
    })
  }

  // Compute ratios vs TypeScript
  const tsO200k = results.totals.typescript.o200kTokens
  const tsCl100k = results.totals.typescript.cl100kTokens
  for (const v of VARIANTS) {
    results.totals[v.id].ratioVsTsO200k = Number((results.totals[v.id].o200kTokens / tsO200k).toFixed(3))
    results.totals[v.id].ratioVsTsCl100k = Number((results.totals[v.id].cl100kTokens / tsCl100k).toFixed(3))
  }

  // Round 3 what-if evaluation on the exact 15 term-concise.term files
  const r2O200k = results.totals['term-concise'].o200kTokens
  const r2Cl100k = results.totals['term-concise'].cl100kTokens

  for (const prop of ROUND3_PROPOSALS) {
    let o200k = 0
    let cl100k = 0
    let chars = 0
    let tasksChanged = 0
    const perTaskDelta = {}
    for (const item of conciseSources) {
      const transformed = prop.transform(item.source)
      const m = measureText(transformed)
      const orig = measureText(item.source)
      o200k += m.o200kTokens
      cl100k += m.cl100kTokens
      chars += m.chars
      const diff = orig.o200kTokens - m.o200kTokens
      if (diff !== 0) tasksChanged += 1
      perTaskDelta[item.taskId] = diff
    }
    const savedO200k = r2O200k - o200k
    const savedCl100k = r2Cl100k - cl100k
    results.round3.push({
      id: prop.id,
      title: prop.title,
      summary: prop.summary,
      readability: prop.readability,
      complexity: prop.complexity,
      ambiguityRisk: prop.ambiguityRisk,
      tasksChanged,
      projectedO200k: o200k,
      projectedCl100k: cl100k,
      projectedChars: chars,
      savedO200k,
      savedPctO200k: Number(((savedO200k / r2O200k) * 100).toFixed(2)),
      savedCl100k,
      savedPctCl100k: Number(((savedCl100k / r2Cl100k) * 100).toFixed(2)),
      projectedRatioVsTsO200k: Number((o200k / tsO200k).toFixed(3)),
      perTaskDelta,
    })
  }

  // Top 3 ship-now combined (P1 + P2 + P3)
  {
    const topProps = ROUND3_PROPOSALS.slice(0, 3)
    let o200k = 0
    let cl100k = 0
    let chars = 0
    let lines = 0
    for (const item of conciseSources) {
      let cur = item.source
      for (const p of topProps) cur = p.transform(cur)
      const m = measureText(cur)
      o200k += m.o200kTokens
      cl100k += m.cl100kTokens
      chars += m.chars
      lines += m.lines
    }
    results.round3TopThree = {
      proposals: topProps.map((p) => p.id),
      o200kTokens: o200k,
      cl100kTokens: cl100k,
      chars,
      lines,
      savedVsRound2O200k: r2O200k - o200k,
      savedPctVsRound2O200k: Number((((r2O200k - o200k) / r2O200k) * 100).toFixed(2)),
      savedVsBaseO200k: results.totals['term-base'].o200kTokens - o200k,
      savedPctVsBaseO200k: Number(
        (((results.totals['term-base'].o200kTokens - o200k) / results.totals['term-base'].o200kTokens) * 100).toFixed(2)
      ),
      ratioVsTsO200k: Number((o200k / tsO200k).toFixed(3)),
      ratioVsTsCl100k: Number((cl100k / tsCl100k).toFixed(3)),
    }
  }

  // Combined recommended (P1..P5, keeping pure Term English aesthetic without P6 `:`)
  {
    const recProps = ROUND3_PROPOSALS.slice(0, 5)
    let o200k = 0
    let cl100k = 0
    let chars = 0
    let lines = 0
    const perTask = {}
    for (const item of conciseSources) {
      let cur = item.source
      for (const p of recProps) cur = p.transform(cur)
      const m = measureText(cur)
      o200k += m.o200kTokens
      cl100k += m.cl100kTokens
      chars += m.chars
      lines += m.lines
      perTask[item.taskId] = { o200kTokens: m.o200kTokens, cl100kTokens: m.cl100kTokens, chars: m.chars, lines: m.lines }
    }
    results.round3CombinedRecommended = {
      proposals: recProps.map((p) => p.id),
      o200kTokens: o200k,
      cl100kTokens: cl100k,
      chars,
      lines,
      savedVsRound2O200k: r2O200k - o200k,
      savedPctVsRound2O200k: Number((((r2O200k - o200k) / r2O200k) * 100).toFixed(2)),
      savedVsRound1O200k: results.totals['term-round1'].o200kTokens - o200k,
      savedPctVsRound1O200k: Number(
        (((results.totals['term-round1'].o200kTokens - o200k) / results.totals['term-round1'].o200kTokens) * 100).toFixed(2)
      ),
      savedVsBaseO200k: results.totals['term-base'].o200kTokens - o200k,
      savedPctVsBaseO200k: Number(
        (((results.totals['term-base'].o200kTokens - o200k) / results.totals['term-base'].o200kTokens) * 100).toFixed(2)
      ),
      ratioVsTsO200k: Number((o200k / tsO200k).toFixed(3)),
      ratioVsTsCl100k: Number((cl100k / tsCl100k).toFixed(3)),
      perTask,
    }
  }

  // Combined all (P1..P5 upper bound)
  {
    let o200k = 0
    let cl100k = 0
    let chars = 0
    for (const item of conciseSources) {
      let cur = item.source
      for (const p of ROUND3_PROPOSALS) cur = p.transform(cur)
      const m = measureText(cur)
      o200k += m.o200kTokens
      cl100k += m.cl100kTokens
      chars += m.chars
    }
    results.round3CombinedAll = {
      proposals: ROUND3_PROPOSALS.map((p) => p.id),
      o200kTokens: o200k,
      cl100kTokens: cl100k,
      chars,
      savedVsRound2O200k: r2O200k - o200k,
      savedPctVsRound2O200k: Number((((r2O200k - o200k) / r2O200k) * 100).toFixed(2)),
      ratioVsTsO200k: Number((o200k / tsO200k).toFixed(3)),
      ratioVsTsCl100k: Number((cl100k / tsCl100k).toFixed(3)),
    }
  }

  await fs.writeFile(path.join(HERE, 'results.json'), JSON.stringify(results, null, 2) + '\n', 'utf8')

  // Print concise human-readable summary
  console.log('=== 15-TASK EXACT BPE TOKEN BENCHMARK (gpt-tokenizer@4.0.0) ===')
  for (const v of VARIANTS) {
    const t = results.totals[v.id]
    const checkStr = v.isTerm && !SKIP_CHECK ? `  check=${t.checkPassed}/${t.checkTotal}` : ''
    console.log(
      `${v.label.padEnd(16)} o200k=${String(t.o200kTokens).padStart(4)} (${t.ratioVsTsO200k.toFixed(2)}x TS)  cl100k=${String(t.cl100kTokens).padStart(4)} (${t.ratioVsTsCl100k.toFixed(2)}x TS)  chars=${String(t.chars).padStart(5)}  lines=${String(t.lines).padStart(3)}${checkStr}`
    )
  }

  console.log('\n=== ROUND 2 TERM CONSTRUCT HOTSPOTS (o200k_base) ===')
  const r2Hot = results.hotspots['term-concise']
  const r2Sum = Object.values(r2Hot).reduce((a, b) => a + b, 0)
  for (const [k, val] of Object.entries(r2Hot).sort((a, b) => b[1] - a[1])) {
    const pct = ((val / r2Sum) * 100).toFixed(1)
    console.log(`  ${k.padEnd(25)} ${String(val).padStart(4)} tokens (${pct.padStart(5)}%)`)
  }
  console.log(`  TOTAL CHECK: ${r2Sum} vs ${r2O200k}`)

  console.log('\n=== ROUND 3 WHAT-IF PROPOSALS (vs Round 2 Term Concise) ===')
  for (const p of results.round3) {
    console.log(
      `  ${p.id.padEnd(32)} -${String(p.savedO200k).padStart(3)} o200k (-${p.savedPctO200k.toFixed(1)}%) -> ${p.projectedO200k} (${p.projectedRatioVsTsO200k.toFixed(2)}x TS)  tasks=${p.tasksChanged}/15`
    )
  }
  const rec = results.round3CombinedRecommended
  console.log(
    `  COMBINED P1..P5 (recommended)    -${String(rec.savedVsRound2O200k).padStart(3)} o200k (-${rec.savedPctVsRound2O200k.toFixed(1)}%) -> ${rec.o200kTokens} (${rec.ratioVsTsO200k.toFixed(2)}x TS)`
  )
  const all = results.round3CombinedAll
  console.log(
    `  COMBINED P1..P6 (upper bound)    -${String(all.savedVsRound2O200k).padStart(3)} o200k (-${all.savedPctVsRound2O200k.toFixed(1)}%) -> ${all.o200kTokens} (${all.ratioVsTsO200k.toFixed(2)}x TS)`
  )
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
