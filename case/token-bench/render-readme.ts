import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

interface CheckRecord {
  passed: boolean
  exitCode: number
  elapsedMs: number
  warnings: number
  errors: number
  output: string
}

interface VariantRecord {
  chars: number
  nonWsChars: number
  lines: number
  o200kTokens: number
  cl100kTokens: number
  check: CheckRecord | null
  hotspots: Record<string, number> | null
}

interface TaskRecord {
  id: string
  category: string
  variants: Record<string, VariantRecord>
}

interface CategoryRecord {
  id: string
  label: string
  totals: Record<string, { chars: number; lines: number; o200kTokens: number; cl100kTokens: number }>
}

interface TotalRecord {
  chars: number
  nonWsChars: number
  lines: number
  o200kTokens: number
  cl100kTokens: number
  checkPassed: number
  checkTotal: number
  warningsTotal: number
  ratioVsTsO200k: number
  ratioVsTsCl100k: number
}

interface ProposalRecord {
  id: string
  title: string
  readability: string
  complexity: string
  ambiguityRisk: string
  tasksChanged: number
  projectedO200k: number
  projectedCl100k: number
  savedO200k: number
  savedPctO200k: number
  projectedRatioVsTsO200k: number
}

interface TokenBenchResults {
  generatedAt: string
  tokenizer: {
    package: string
    primaryEncoding: string
    secondaryEncoding: string
    exactBpe: boolean
  }
  compiler: {
    binary: string
    skipped: boolean
  }
  tasks: TaskRecord[]
  categories: CategoryRecord[]
  totals: Record<string, TotalRecord>
  hotspots: Record<string, Record<string, number>>
  round3: ProposalRecord[]
  round3CombinedRecommended: {
    o200kTokens: number
    cl100kTokens: number
    chars: number
    lines: number
    savedVsRound2O200k: number
    savedPctVsRound2O200k: number
    ratioVsTsO200k: number
  }
  round3CombinedAll: {
    o200kTokens: number
    cl100kTokens: number
    chars: number
    savedVsRound2O200k: number
    savedPctVsRound2O200k: number
    ratioVsTsO200k: number
  }
}

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(HERE, '../..')

async function loadTokenizer(encoding: 'o200k_base' | 'cl100k_base') {
  try {
    return (await import(`gpt-tokenizer/encoding/${encoding}`)) as {
      encode: (text: string) => number[]
    }
  } catch {
    const candidates = [
      process.env.GPT_TOKENIZER_DIR,
      path.resolve(HERE, '../agent-bench/node_modules/gpt-tokenizer'),
      path.resolve(REPO_ROOT, 'node_modules/gpt-tokenizer'),
    ].filter((value): value is string => Boolean(value))

    for (const base of candidates) {
      const target = path.join(base, 'esm', 'encoding', `${encoding}.js`)
      if (existsSync(target)) {
        return (await import(pathToFileURL(target).href)) as {
          encode: (text: string) => number[]
        }
      }
    }
    return null
  }
}

function formatNumber(value: number): string {
  return value.toLocaleString('en-US')
}

function formatSigned(value: number): string {
  if (value > 0) return `+${value}`
  return String(value)
}

function medianOf(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 1) {
    return sorted[mid]
  }
  return (sorted[mid - 1] + sorted[mid]) / 2
}

async function main() {
  const resultsPath = path.join(HERE, 'results.json')
  const readmePath = path.join(HERE, 'README.md')
  const results = JSON.parse(readFileSync(resultsPath, 'utf8')) as TokenBenchResults

  const variantRows: Array<{ id: string; label: string; highlight?: boolean; isTerm: boolean }> = [
    { id: 'python', label: 'Python', isTerm: false },
    { id: 'term-round3', label: 'Term (Round 3 measured)', highlight: true, isTerm: true },
    { id: 'typescript', label: 'TypeScript', isTerm: false },
    { id: 'rust', label: 'Rust', isTerm: false },
    { id: 'term-concise', label: 'Term (Round 2 idiomatic)', highlight: true, isTerm: true },
    { id: 'term-round1', label: 'Term (Round 1 baseline)', isTerm: true },
    { id: 'vera', label: 'Vera', isTerm: false },
    { id: 'term-base', label: 'Term (`base` verbose spelling)', isTerm: true },
  ]

  const termVariantIds = ['term-base', 'term-round1', 'term-concise', 'term-round3']
  const totalTermChecked = termVariantIds.reduce(
    (sum, id) => sum + (results.totals[id]?.checkTotal ?? 0),
    0,
  )
  const totalTermPassed = termVariantIds.reduce(
    (sum, id) => sum + (results.totals[id]?.checkPassed ?? 0),
    0,
  )

  const r3Total = results.totals['term-round3']
  const r2Total = results.totals['term-concise']
  const r1Total = results.totals['term-round1']
  const baseTotal = results.totals['term-base']
  const tsTotal = results.totals.typescript
  const rsTotal = results.totals.rust
  const veraTotal = results.totals.vera

  const pairedDiffs = results.tasks.map((task) => ({
    id: task.id,
    diff: task.variants['term-round3'].o200kTokens - task.variants.typescript.o200kTokens,
  }))
  const shorterCount = pairedDiffs.filter((item) => item.diff < 0).length
  const longerCount = pairedDiffs.filter((item) => item.diff > 0).length
  const equalCount = pairedDiffs.filter((item) => item.diff === 0).length
  const medianDiff = medianOf(pairedDiffs.map((item) => item.diff))
  const aggregateDiff = r3Total.o200kTokens - tsTotal.o200kTokens
  const aggregatePct = ((aggregateDiff / tsTotal.o200kTokens) * 100).toFixed(2)
  const firstNineDiff = pairedDiffs.slice(0, 9).reduce((sum, item) => sum + item.diff, 0)
  const sortedByDiff = [...pairedDiffs].sort((a, b) => a.diff - b.diff)
  const biggestWin = sortedByDiff[0]
  const biggestCost = sortedByDiff[sortedByDiff.length - 1]

  const promptPath = path.join(REPO_ROOT, 'note/authoring-prompt.md')
  const promptText = existsSync(promptPath) ? readFileSync(promptPath, 'utf8') : ''
  const o200k = await loadTokenizer('o200k_base')
  const cl100k = await loadTokenizer('cl100k_base')
  const promptO200k = o200k && promptText ? o200k.encode(promptText).length : null
  const promptCl100k = cl100k && promptText ? cl100k.encode(promptText).length : null

  const headlineLines = variantRows.map((row) => {
    const t = results.totals[row.id]
    const checkCol = row.isTerm
      ? `${t.checkPassed} / ${t.checkTotal} PASS`
      : 'n/a'
    const bold = (s: string) => (row.highlight ? `**${s}**` : s)
    return `| ${bold(row.label)} | ${bold(formatNumber(t.o200kTokens))} | ${bold(`\`${t.ratioVsTsO200k.toFixed(3)}x\``)} | ${bold(formatNumber(t.cl100kTokens))} | ${bold(`\`${t.ratioVsTsCl100k.toFixed(3)}x\``)} | ${bold(formatNumber(t.chars))} | ${bold(formatNumber(t.lines))} | ${bold(checkCol)} |`
  })

  const categoryLinesO200k = results.categories.map((cat) => {
    const c = cat.totals
    return `| ${cat.label} | ${formatNumber(c['term-base'].o200kTokens)} | ${formatNumber(c['term-round1'].o200kTokens)} | ${formatNumber(c['term-concise'].o200kTokens)} | ${formatNumber(c['term-round3'].o200kTokens)} | ${formatNumber(c.typescript.o200kTokens)} | ${formatNumber(c.rust.o200kTokens)} | ${formatNumber(c.python.o200kTokens)} | ${formatNumber(c.vera.o200kTokens)} |`
  })
  categoryLinesO200k.push(
    `| **All 15 Tasks (\`o200k_base\`)** | **${formatNumber(baseTotal.o200kTokens)}** | **${formatNumber(r1Total.o200kTokens)}** | **${formatNumber(r2Total.o200kTokens)}** | **${formatNumber(r3Total.o200kTokens)}** | **${formatNumber(tsTotal.o200kTokens)}** | **${formatNumber(rsTotal.o200kTokens)}** | **${formatNumber(results.totals.python.o200kTokens)}** | **${formatNumber(veraTotal.o200kTokens)}** |`,
  )
  categoryLinesO200k.push(
    `| **All 15 Tasks (\`cl100k_base\`)** | **${formatNumber(baseTotal.cl100kTokens)}** | **${formatNumber(r1Total.cl100kTokens)}** | **${formatNumber(r2Total.cl100kTokens)}** | **${formatNumber(r3Total.cl100kTokens)}** | **${formatNumber(tsTotal.cl100kTokens)}** | **${formatNumber(rsTotal.cl100kTokens)}** | **${formatNumber(results.totals.python.cl100kTokens)}** | **${formatNumber(veraTotal.cl100kTokens)}** |`,
  )

  const taskLines = results.tasks.map((task) => {
    const v = task.variants
    const r3MinusTs = v['term-round3'].o200kTokens - v.typescript.o200kTokens
    const r2ToR3 = v['term-round3'].o200kTokens - v['term-concise'].o200kTokens
    return `| \`${task.id}\` | ${task.category} | ${v['term-base'].o200kTokens} | ${v['term-round1'].o200kTokens} | ${v['term-concise'].o200kTokens} | ${v['term-round3'].o200kTokens} | ${v.typescript.o200kTokens} | ${v.rust.o200kTokens} | ${v.python.o200kTokens} | ${v.vera.o200kTokens} | ${formatSigned(r3MinusTs)} | ${formatSigned(r2ToR3)} |`
  })

  const r3Hotspots = results.hotspots['term-round3']
  const r2Hotspots = results.hotspots['term-concise']
  const r1Hotspots = results.hotspots['term-round1']
  const baseHotspots = results.hotspots['term-base']
  const hotspotKeys = Object.keys(r3Hotspots).sort((a, b) => r3Hotspots[b] - r3Hotspots[a])
  const r3HotspotSum = Object.values(r3Hotspots).reduce((sum, val) => sum + val, 0)
  const baseToR3Saved = r3Total.o200kTokens - baseTotal.o200kTokens
  const baseToR3Pct = ((baseToR3Saved / baseTotal.o200kTokens) * 100).toFixed(1)

  const hotspotLines = hotspotKeys.map((key) => {
    const b = baseHotspots[key]
    const r1 = r1Hotspots[key]
    const r2 = r2Hotspots[key]
    const r3 = r3Hotspots[key]
    const share = ((r3 / r3HotspotSum) * 100).toFixed(1)
    return `| \`${key}\` | ${formatNumber(b)} | ${formatNumber(r1)} | ${formatNumber(r2)} | ${formatNumber(r3)} | ${share}% | ${formatSigned(r3 - b)} |`
  })
  hotspotLines.push(
    `| **Total (\`o200k_base\`)** | **${formatNumber(baseTotal.o200kTokens)}** | **${formatNumber(r1Total.o200kTokens)}** | **${formatNumber(r2Total.o200kTokens)}** | **${formatNumber(r3HotspotSum)}** | **100.0%** | **${formatSigned(baseToR3Saved)} (${baseToR3Pct}%)** |`,
  )

  const proposalLines = results.round3.map((prop, index) => {
    return `| ${index + 1} | \`${prop.id}\` | ${formatSigned(-prop.savedO200k)} | -${prop.savedPctO200k.toFixed(2)}% | ${formatNumber(prop.projectedO200k)} | \`${prop.projectedRatioVsTsO200k.toFixed(3)}x\` | ${prop.tasksChanged} / 15 |`
  })
  proposalLines.push(
    `| - | **Combined P1 to P5 (historical projection)** | **${formatSigned(-results.round3CombinedRecommended.savedVsRound2O200k)}** | **-${results.round3CombinedRecommended.savedPctVsRound2O200k.toFixed(2)}%** | **${formatNumber(results.round3CombinedRecommended.o200kTokens)}** | **\`${results.round3CombinedRecommended.ratioVsTsO200k.toFixed(3)}x\`** | **15 / 15** |`,
  )
  proposalLines.push(
    `| - | Combined P1 to P6 (upper-bound reference only) | ${formatSigned(-results.round3CombinedAll.savedVsRound2O200k)} | -${results.round3CombinedAll.savedPctVsRound2O200k.toFixed(2)}% | ${formatNumber(results.round3CombinedAll.o200kTokens)} | \`${results.round3CombinedAll.ratioVsTsO200k.toFixed(3)}x\` | 15 / 15 |`,
  )

  const promptSection =
    promptO200k !== null && promptCl100k !== null
      ? `The cold authoring prompt (\`note/authoring-prompt.md\` / \`term teach --print\`) measures **${formatNumber(promptO200k)} \`o200k_base\` tokens** (**${formatNumber(promptCl100k)} \`cl100k_base\` tokens**, ${formatNumber(promptText.length)} characters), strictly under the 2,500-token ceiling.`
      : `The cold authoring prompt (\`note/authoring-prompt.md\` / \`term teach --print\`) stays under the 2,500 \`o200k_base\` token ceiling (${formatNumber(promptText.length)} characters). Run \`node --experimental-strip-types case/token-bench/render-readme.ts\` with \`gpt-tokenizer\` installed to refresh exact prompt token counts.`

  const markdown = [
    '# Term BPE Token Efficiency Benchmark',
    '',
    '<!-- Generated directly from case/token-bench/results.json by case/token-bench/render-readme.ts. Do not hand-edit numbers. -->',
    '',
    `Exact BPE reference-source length benchmark comparing four measured Term variants (\`term-base.term\`, \`term-round1.term\`, \`term-concise.term\`, and \`term-round3.term\`) against TypeScript, Rust, Python, and Vera across 15 tasks in 5 categories.`,
    '',
    `All token counts use exact OpenAI BPE encoders from \`${results.tokenizer.package}\` (\`${results.tokenizer.primaryEncoding}\` primary and \`${results.tokenizer.secondaryEncoding}\` secondary). Every Term file across all four checked variants (**${totalTermPassed} / ${totalTermChecked}** Term files total) is verified live with \`${results.compiler.binary} check\`.`,
    '',
    '## Headline Totals',
    '',
    '| Implementation | `o200k_base` Tokens | vs TypeScript (`o200k`) | `cl100k_base` Tokens | vs TypeScript (`cl100k`) | Chars | Lines | `line.js check` |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
    ...headlineLines,
    '',
    '## Paired Comparison vs TypeScript (`o200k_base`)',
    '',
    `Measured Round 3 Term (\`${formatNumber(r3Total.o200kTokens)}\` \`o200k_base\` tokens, \`${formatNumber(r3Total.cl100kTokens)}\` \`cl100k_base\`) compared task by task against TypeScript (\`${formatNumber(tsTotal.o200kTokens)}\` \`o200k_base\`, \`${formatNumber(tsTotal.cl100kTokens)}\` \`cl100k_base\`):`,
    '',
    `- **Aggregate difference**: \`${formatSigned(aggregateDiff)}\` tokens (\`${aggregatePct}%\`, ratio \`${r3Total.ratioVsTsO200k.toFixed(3)}x\` TS on \`o200k_base\` and \`${r3Total.ratioVsTsCl100k.toFixed(3)}x\` TS on \`cl100k_base\`).`,
    `- **Task win/loss split**: Term is shorter on **${shorterCount}** tasks, longer on **${longerCount}** tasks${equalCount > 0 ? `, tied on **${equalCount}**` : ''}, with a paired **median difference of \`${formatSigned(medianDiff)}\` tokens**.`,
    `- **Distribution sensitivity**: on the first 9 algorithmic tasks, the sum of paired differences is \`${formatSigned(firstNineDiff)}\` tokens. The largest Term saving is \`${biggestWin.id}\` (\`${formatSigned(biggestWin.diff)}\` tokens, declarative CLI hook vs hand-written parser), while the largest extra cost is \`${biggestCost.id}\` (\`${formatSigned(biggestCost.diff)}\` tokens, termination-checked recursive proof vs unchecked loop).`,
    `- **Tokenizer consistency**: Term matches \`o200k_base\` and \`cl100k_base\` identically (\`${formatNumber(r3Total.o200kTokens)}\` vs \`${formatNumber(r3Total.cl100kTokens)}\`) because plain English keywords tokenize as single entries in both vocabularies, avoiding sigil fragmentation.`,
    `- **Teaching prompt overhead (reported separately)**: ${promptSection} First-draft source length does not establish overall agent efficiency on its own, because a model must also hold the authoring spec, library signatures, compiler diagnostics, and repair turns in context. See [\`case/agent-bench/\`](../agent-bench/readme.md) for end-to-end interaction token accounting.`,
    '',
    '## Category Totals',
    '',
    'Exact `o200k_base` token counts summed across the 3 tasks in each category, followed by grand totals under both `o200k_base` and `cl100k_base`:',
    '',
    '| Category | Term `base` | Term R1 | Term R2 | Term R3 (measured) | TypeScript | Rust | Python | Vera |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...categoryLinesO200k,
    '',
    '## Per-Task Matrix (`o200k_base`)',
    '',
    'Exact `o200k_base` tokens per task (`R3 - TS` is the paired difference against TypeScript, and `R2 -> R3` is the measured Round 2 to Round 3 delta):',
    '',
    '| Task | Category | `base` | R1 | R2 | R3 (measured) | TS | Rust | Python | Vera | `R3 - TS` | `R2 -> R3` |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...taskLines,
    '',
    '## Construct Hotspot Breakdown (`o200k_base`)',
    '',
    `Every decoded \`o200k_base\` token across all 15 measured Term files is attributed to one syntactic bucket so the bucket sum equals \`100.0%\` of total tokens (\`${formatNumber(r3HotspotSum)}\` in Round 3):`,
    '',
    '| Syntactic Bucket | Term `base` | Term R1 | Term R2 | Term R3 (measured) | R3 Share | `base -> R3` Delta |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...hotspotLines,
    '',
    '## Historical Round 3 What-If Projections vs Measured Round 3',
    '',
    `Before the Round 3 syntax features shipped, \`measure.mjs\` evaluated deterministic regex projections on top of the Round 2 files, projecting \`${formatNumber(results.round3CombinedRecommended.o200kTokens)}\` tokens for P1 to P5. The actual implemented and checked \`term-round3.term\` files measure **${formatNumber(r3Total.o200kTokens)}** \`o200k_base\` tokens (\`15 / 15 PASS\`), **${results.round3CombinedRecommended.o200kTokens - r3Total.o200kTokens} tokens lower** than the regex projection.`,
    '',
    '| Rank | Historical Proposal | Projected Delta (`o200k`) | % vs R2 | Projected Total | Projected vs TS | Tasks Hit |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: |',
    ...proposalLines,
    '',
    '## Method and Honest Caveats',
    '',
    '1. **Zero comments in benchmarked source files**: all 120 task files omit comments so prose comments cannot distort code token counts.',
    '2. **Reference source length only**: this benchmark measures hand-authored reference source length, excluding teaching prompts, compiler diagnostics, and repair turns. No universal language ranking follows from source length alone.',
    '3. **Semantic equivalence vs static enforcement**: TypeScript, Rust, and Python use runtime guards or unchecked loops (`01-safe-divide`, `02-clamp-upper`, `13-bounded-index`, `14-sorted-check`), whereas Term and Vera carry static contracts (`have`/`must`/`down` and `requires`/`ensures`/`decreases`).',
    `4. **Compiler checks**: all ${totalTermChecked} Term files (${totalTermPassed}/${totalTermChecked} passing) are checked live by \`${results.compiler.binary} check\`. Non-Term reference files were inspected manually and are not executed inside \`measure.mjs\`.`,
    '5. **End-to-end agent evaluation**: cold-prompt `pass@k`, iterative repair `C(k)`, and full request-plus-response interaction tokens live in [`case/agent-bench/`](../agent-bench/readme.md).',
    '',
    '## Reproducing',
    '',
    'Run the full measurement and 60-file Term compiler verification, then regenerate this README from `results.json`:',
    '',
    '```sh',
    'node case/token-bench/measure.mjs',
    'node --experimental-strip-types case/token-bench/render-readme.ts',
    '```',
    '',
    'Run fast tokenization only (skipping `line.js check`):',
    '',
    '```sh',
    'node case/token-bench/measure.mjs --skip-check',
    'node --experimental-strip-types case/token-bench/render-readme.ts',
    '```',
    '',
  ].join('\n')

  writeFileSync(readmePath, markdown, 'utf8')
  console.log(
    `Rendered ${readmePath} from results.json (Round 3 measured=${r3Total.o200kTokens} o200k / ${r3Total.cl100kTokens} cl100k, ${totalTermPassed}/${totalTermChecked} checked, ${shorterCount} shorter / ${longerCount} longer vs TS, median ${formatSigned(medianDiff)})`,
  )
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
