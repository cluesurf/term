// THE GRAMMAR COMPILER: a mill text grammar compiled to Term, so a reader runs its grammar as code rather than through
// the text grammar engine's interpreter (deck/compiler/code/compile/mine-text.tree), and reads to the SAME outcome: the same
// match tree, the same `matched`, the same place and the same `expected` when it fails. note/term/mill/04-latex-grammar.md.
//
// What the interpreter does at every step, the compiled grammar did once, here:
//
//   the interpreter                                  the compiled grammar
//   looks a rule up by name, in a hash               calls the rule's own task
//   keys its memo with a text, `{name}@{at}`         keys it with a number, the place times the rule count plus the rule
//   reads a range's bound into code points per test  compares against the code points, written in
//   asks a rule's first characters per alternative  tests the merged intervals, written in
//   builds a step object for every rule it tries     pushes onto one stack the run holds, and cuts it back on a failure
//   builds a node for every rule it reaches          builds none for the rules the grammar's reader never reads
//
// The run is `mark shared` and the stack is its field, so no task writes into a list it was handed: under value
// semantics (D1) such a write would reach a copy. A rule notes how high the stack stood, runs its body, and lifts what
// the body pushed into its own node.
//
// The rules and their first characters are read from the ENGINE the interpreter runs (the grammar's `engine.tree`, as
// the package build emits it), never worked out a second time, so the compiled grammar and the interpreter cannot be
// built from two readings of the grammar. `pnpm term:latex-katex` holds the two equal on every start rule.
//
//   pnpm term:grammar-compile              report what would change
//   pnpm term:grammar-compile --commit     write each compiled grammar
//   pnpm term:grammar-compile --check      write nothing, exit 1 when one is not what its engine compiles to
//
// The engine is the package build's: run `term make --trees` in deck/grammar first.

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { TERM_ROOT } from './root'

const ROOT = TERM_ROOT
const MILL = join(TERM_ROOT, 'deck/grammar')

// each grammar compiled: the module holding its engine, the task that makes it, where the compiled grammar goes, and
// the name its tasks and forms are prefixed with
const GRAMMARS = [
  {
    engine: 'host/code/text/latex/engine.ts',
    make: 'latexEngine',
    out: 'code/text/latex/compiled.term',
    prefix: 'latex',
    source: './mine.term',
    // the rules the reader starts a run from, the most often first: tested before every other name, so a run's
    // start costs a comparison or two. Any rule may still start a run
    starts: [
      'tokens', 'size-search', 'size-text', 'color-text', 'url-text', 'url-tokens', 'url-protocol', 'url-scheme-name',
      'float-text', 'whole-number', 'column-count', 'integer-text', 'graphic-number', 'data-attributes',
      'graphic-attributes', 'verb-command',
    ],
    // rules the reader never reads by name and never reads the children of: their nodes are not built, and what they
    // matched stands in their parent in their place. Every character of a source reaches one or more of these, so
    // they are most of the nodes a run would build. `latex-grammar-elided` names them, and the check holds the
    // compiled tree equal to the interpreter's with exactly these taken out
    elide: [
      'base-character', 'combining-mark', 'command-letter', 'space-character', 'line-space', 'line-space-run', 'digit',
      'lower-letter', 'latin-letter', 'url-blank', 'verb-line-character',
    ],
  },
]

type Rule = { kind: string; [field: string]: unknown }
type First = { open: boolean; low: number[]; high: number[] }
type Engine = { rules: Map<string, Rule[]>; firsts: Map<string, First>; refused: string[] }

// ---- Term text ----

// a text as the content of a Term text literal, or none when it holds a character a literal should not carry
function literal(text: string): string | undefined {
  let out = ''

  for (const c of text) {
    const code = c.codePointAt(0)!

    if (c === '\\' || c === '<' || c === '>' || c === '{' || c === '}') {
      out += `\\${c}`
    } else if (code === 10) {
      out += '\\n'
    } else if (code === 13) {
      out += '\\r'
    } else if (code === 9) {
      out += '\\t'
    } else if (!/^[\p{L}\p{N}\p{P}\p{S} ]$/u.test(c) || (code >= 0xfdd0 && code <= 0xfdef) || (code & 0xfffe) === 0xfffe) {
      // a control, a mark, a private use or unassigned code point, a noncharacter: spelled as its code point, so
      // nothing invisible or reserved is ever written into a literal any backend has to read
      return undefined
    } else {
      out += c
    }
  }

  return out
}

// a text as a Term expression: the literal, or its code points made into a text when no literal should spell it
function textExpression(text: string, p: string): string {
  const spelled = literal(text)

  if (spelled !== undefined) {
    return `<${spelled}>`
  }

  return `${p}-text-of(make(list, ${[...text].map(c => c.codePointAt(0)).join(', ')}))`
}

function firstCode(text: string): number {
  return text.length === 0 ? -1 : text.codePointAt(0)!
}

// intervals sorted and joined where they meet, which says the same as the interpreter's list and tests faster
function merged(first: First): [number, number][] {
  const pairs = first.low.map((low, k) => [low, first.high[k]] as [number, number]).sort((a, b) => a[0] - b[0])
  const out: [number, number][] = []

  for (const [low, high] of pairs) {
    const last = out[out.length - 1]

    if (last && low <= last[1] + 1) {
      last[1] = Math.max(last[1], high)
    } else {
      out.push([low, high])
    }
  }

  return out
}

// whether `code` is in the intervals, as a balanced tree of `or`s so no expression nests deeply
function within(code: string, intervals: [number, number][]): string {
  if (intervals.length === 0) {
    return 'false'
  }

  if (intervals.length === 1) {
    const [low, high] = intervals[0]

    return low === high ? `is-equal(${code}, ${low})` : `and(is-minimum(${code}, ${low}), is-maximum(${code}, ${high}))`
  }

  const half = Math.ceil(intervals.length / 2)

  return `or(${within(code, intervals.slice(0, half))}, ${within(code, intervals.slice(half))})`
}

type AsciiBitset = {
  w0: number
  w1: number
  w2: number
  w3: number
  hasAscii: boolean
  overflow: [number, number][]
}

type TrieNode = {
  id: number
  edges: { code: number; next: number }[]
  accept: boolean
  literal: string
}

type LiteralTrie = {
  ruleName: string
  nodes: TrieNode[]
  count: number
}

type PrefixFactorGroup = {
  ruleName: string
  prefix: string
  branchIndices: number[]
}

type PrecedenceLevel = {
  ruleName: string
  operandRule: string
  operatorRule: string
  bindingPower: number
  rightAssociative: boolean
}

type PrecedenceChain = {
  entryRule: string
  atomRule: string
  levels: PrecedenceLevel[]
}

type GrammarDiagnostic = {
  severity: 'error' | 'warning'
  kind: 'nullable-loop' | 'direct-left-recursion' | 'mutual-left-recursion'
  ruleName: string
  message: string
}

type RuleTier = 'regular' | 'll1' | 'llk-factored' | 'pratt' | 'packrat-selective'

type GrammarPlan = {
  overallTier: RuleTier
  ruleOrder: string[]
  ruleTier: Map<string, RuleTier>
  nullable: Map<string, boolean>
  memoSet: Set<string>
  autoElide: Set<string>
  tries: LiteralTrie[]
  factoredGroups: PrefixFactorGroup[]
  precedenceChains: PrecedenceChain[]
  diagnostics: GrammarDiagnostic[]
  counts: Record<RuleTier, number>
}

function buildAsciiBitset(intervals: [number, number][]): AsciiBitset {
  let w0 = 0
  let w1 = 0
  let w2 = 0
  let w3 = 0
  let hasAscii = false
  const overflow: [number, number][] = []

  for (const [low, high] of intervals) {
    const aLo = Math.max(low, 0)
    const aHi = Math.min(high, 127)

    if (aLo <= aHi) {
      hasAscii = true

      for (let c = aLo; c <= aHi; c++) {
        if (c < 32) {
          w0 = (w0 | (1 << c)) >>> 0
        } else if (c < 64) {
          w1 = (w1 | (1 << (c - 32))) >>> 0
        } else if (c < 96) {
          w2 = (w2 | (1 << (c - 64))) >>> 0
        } else {
          w3 = (w3 | (1 << (c - 96))) >>> 0
        }
      }
    }

    if (high >= 128) {
      overflow.push([Math.max(low, 128), high])
    }
  }

  return { w0, w1, w2, w3, hasAscii, overflow }
}

function withinBitset(prefix: string, code: string, intervals: [number, number][]): string {
  if (intervals.length === 0) {
    return 'false'
  }

  if (intervals.length === 1) {
    return within(code, intervals)
  }

  const bs = buildAsciiBitset(intervals)

  if (!bs.hasAscii) {
    return within(code, intervals)
  }

  const asciiExpr = `${prefix}-in-bitset(${code}, ${bs.w0}, ${bs.w1}, ${bs.w2}, ${bs.w3})`

  if (bs.overflow.length === 0) {
    return asciiExpr
  }

  return `or(${asciiExpr}, ${within(code, bs.overflow)})`
}

function anyOf(prefix: string, code: string, codes: number[]): string {
  return withinBitset(prefix, code, merged({ open: false, low: codes, high: codes }))
}

function intervalsOverlap(a: [number, number][], b: [number, number][]): boolean {
  let i = 0
  let j = 0

  while (i < a.length && j < b.length) {
    const lo = Math.max(a[i]![0], b[j]![0])
    const hi = Math.min(a[i]![1], b[j]![1])

    if (lo <= hi) {
      return true
    }

    if (a[i]![1] < b[j]![1]) {
      i++
    } else {
      j++
    }
  }

  return false
}

function isRuleNullable(rule: Rule, nullable: Map<string, boolean>): boolean {
  switch (rule.kind) {
    case 'list':
    case 'optional':
    case 'maybe':
    case 'not':
    case 'send':
    case 'until':
      return true
    case 'char':
    case 'range':
      return false
    case 'text':
      return (rule.literal as string).length === 0
    case 'form':
      return nullable.get(rule.name as string) ?? false
    case 'span':
      return isSeqNullable(rule.children as Rule[], nullable)
    case 'mark':
      return (rule.width as number) <= 0 || isSeqNullable(rule.children as Rule[], nullable)
    case 'any':
      return (rule.children as Rule[]).some(c => isRuleNullable(c, nullable))
    default:
      return false
  }
}

function isSeqNullable(seq: Rule[], nullable: Map<string, boolean>): boolean {
  return seq.every(r => isRuleNullable(r, nullable))
}

function firstOfBranch(engine: Engine, nullable: Map<string, boolean>, rule: Rule): First {
  switch (rule.kind) {
    case 'char': {
      const c = Math.trunc(rule.literal as number)

      return { open: false, low: [c], high: [c] }
    }
    case 'text': {
      const lit = rule.literal as string

      if (lit.length === 0) {
        return { open: true, low: [], high: [] }
      }

      const c = firstCode(lit)

      return { open: false, low: [c], high: [c] }
    }
    case 'range':
      return { open: false, low: [firstCode(rule.base as string)], high: [firstCode(rule.head as string)] }
    case 'form': {
      const name = rule.name as string

      if (nullable.get(name)) {
        return { open: true, low: [], high: [] }
      }

      return engine.firsts.get(name) ?? { open: true, low: [], high: [] }
    }
    case 'any': {
      const low: number[] = []
      const high: number[] = []

      for (const child of rule.children as Rule[]) {
        const inner = firstOfBranch(engine, nullable, child)

        if (inner.open) {
          return { open: true, low: [], high: [] }
        }

        low.push(...inner.low)
        high.push(...inner.high)
      }

      return { open: false, low, high }
    }
    default:
      return { open: true, low: [], high: [] }
  }
}

function allDisjointFirst(engine: Engine, nullable: Map<string, boolean>, branches: Rule[]): boolean {
  if (branches.length <= 1) {
    return true
  }

  const branchIvs: [number, number][][] = []

  for (const branch of branches) {
    const f = firstOfBranch(engine, nullable, branch)

    if (f.open) {
      return false
    }

    const ivs = merged(f)

    if (ivs.length === 0) {
      return false
    }

    branchIvs.push(ivs)
  }

  for (let i = 0; i < branchIvs.length; i++) {
    for (let j = i + 1; j < branchIvs.length; j++) {
      if (intervalsOverlap(branchIvs[i]!, branchIvs[j]!)) {
        return false
      }
    }
  }

  return true
}

function extractLiteralBranches(branches: Rule[]): string[] {
  if (branches.length < 4) {
    return []
  }

  const out: string[] = []

  for (const b of branches) {
    if (b.send !== undefined) {
      return []
    }

    if (b.kind === 'text') {
      out.push(b.literal as string)
    } else if (b.kind === 'char') {
      out.push(String.fromCodePoint(Math.trunc(b.literal as number)))
    } else {
      return []
    }
  }

  for (let i = 0; i < out.length; i++) {
    for (let j = i + 1; j < out.length; j++) {
      if (out[i]!.length < out[j]!.length && out[j]!.startsWith(out[i]!)) {
        return []
      }
    }
  }

  return out
}

function buildLiteralTrie(ruleName: string, literals: string[]): LiteralTrie {
  const nodes: TrieNode[] = [{ id: 0, edges: [], accept: false, literal: '' }]

  for (const lit of literals) {
    let cur = 0

    for (const ch of lit) {
      const code = ch.codePointAt(0)!
      const node = nodes[cur]!
      let edge = node.edges.find(e => e.code === code)

      if (!edge) {
        const nextId = nodes.length

        nodes.push({ id: nextId, edges: [], accept: false, literal: '' })
        edge = { code, next: nextId }
        node.edges.push(edge)
      }

      cur = edge.next
    }

    if (!nodes[cur]!.accept) {
      nodes[cur]!.accept = true
      nodes[cur]!.literal = lit
    }
  }

  for (const node of nodes) {
    node.edges.sort((a, b) => a.code - b.code)
  }

  return { ruleName, nodes, count: literals.length }
}

function branchLeadingKey(engine: Engine, branch: Rule): string {
  if (branch.kind === 'text') {
    return `lit:${branch.literal as string}`
  }

  if (branch.kind === 'char') {
    return `lit:${String.fromCodePoint(Math.trunc(branch.literal as number))}`
  }

  if (branch.kind === 'form') {
    const body = engine.rules.get(branch.name as string)

    if (body && body.length > 0) {
      const head = body[0]!

      if (head.kind === 'form') {
        return `form:${head.name as string}`
      }

      if (head.kind === 'text') {
        return `lit:${head.literal as string}`
      }

      if (head.kind === 'char') {
        return `lit:${String.fromCodePoint(Math.trunc(head.literal as number))}`
      }
    }
  }

  return ''
}

function sharedPrefixOf(a: string, b: string): string {
  if (!a || !b) {
    return ''
  }

  if (a.startsWith('form:') && a === b) {
    return a
  }

  if (a.startsWith('lit:') && b.startsWith('lit:')) {
    const ra = [...a.slice(4)]
    const rb = [...b.slice(4)]
    const common: string[] = []

    for (let k = 0; k < ra.length && k < rb.length && ra[k] === rb[k]; k++) {
      common.push(ra[k]!)
    }

    return common.join('')
  }

  return ''
}

function detectPrefixGroups(engine: Engine, ruleName: string, branches: Rule[]): PrefixFactorGroup[] {
  const keys = branches.map(b => branchLeadingKey(engine, b))
  const seen = new Set<string>()
  const groups: PrefixFactorGroup[] = []

  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      const pfx = sharedPrefixOf(keys[i]!, keys[j]!)

      if (pfx && !seen.has(pfx)) {
        seen.add(pfx)
        const idxs: number[] = []

        for (let m = 0; m < keys.length; m++) {
          const mp = sharedPrefixOf(keys[i]!, keys[m]!)

          if (mp && (mp === pfx || mp.startsWith(pfx))) {
            idxs.push(m)
          }
        }

        if (idxs.length >= 2) {
          groups.push({ ruleName, prefix: pfx, branchIndices: idxs })
        }
      }
    }
  }

  return groups
}

function analyzeGrammar(engine: Engine, starts: string[]): GrammarPlan {
  const order = [...engine.rules.keys()]
  const startSet = new Set(starts)
  const nullable = new Map<string, boolean>()

  for (const name of order) {
    nullable.set(name, false)
  }

  for (let changed = true, round = 0; changed && round < order.length + 2; round++) {
    changed = false

    for (const name of order) {
      if (!nullable.get(name) && isSeqNullable(engine.rules.get(name)!, nullable)) {
        nullable.set(name, true)
        changed = true
      }
    }
  }

  const graph = new Map<string, string[]>()
  const collectCallees = (seq: Rule[], out: Set<string>): void => {
    for (const r of seq) {
      if (r.kind === 'form') {
        out.add(r.name as string)
      } else if (Array.isArray(r.children)) {
        collectCallees(r.children as Rule[], out)
      }
    }
  }

  for (const name of order) {
    const out = new Set<string>()

    collectCallees(engine.rules.get(name)!, out)
    graph.set(name, [...out])
  }

  // Tarjan SCCs
  let nextIdx = 0
  const indices = new Map<string, number>()
  const lowlinks = new Map<string, number>()
  const onStack = new Set<string>()
  const stack: string[] = []
  const sccs: string[][] = []

  const visit = (v: string): void => {
    indices.set(v, nextIdx)
    lowlinks.set(v, nextIdx)
    nextIdx++
    stack.push(v)
    onStack.add(v)

    for (const w of graph.get(v) ?? []) {
      if (!graph.has(w)) {
        continue
      }

      if (!indices.has(w)) {
        visit(w)
        lowlinks.set(v, Math.min(lowlinks.get(v)!, lowlinks.get(w)!))
      } else if (onStack.has(w)) {
        lowlinks.set(v, Math.min(lowlinks.get(v)!, indices.get(w)!))
      }
    }

    if (lowlinks.get(v) === indices.get(v)) {
      const comp: string[] = []

      while (stack.length > 0) {
        const w = stack.pop()!

        onStack.delete(w)
        comp.push(w)

        if (w === v) {
          break
        }
      }

      sccs.push(comp)
    }
  }

  for (const name of order) {
    if (!indices.has(name)) {
      visit(name)
    }
  }

  const recursive = new Set<string>()

  for (const comp of sccs) {
    for (const name of comp) {
      if (comp.length > 1 || (graph.get(name) ?? []).includes(name)) {
        recursive.add(name)
      }
    }
  }

  // Soundness diagnostics
  const diagnostics: GrammarDiagnostic[] = []
  const checkLoops = (owner: string, seq: Rule[]): void => {
    for (const r of seq) {
      if (r.kind === 'list') {
        const children = r.children as Rule[]

        if (isSeqNullable(children, nullable)) {
          diagnostics.push({
            severity: 'error',
            kind: 'nullable-loop',
            ruleName: owner,
            message: `\`${owner}\` contains a \`mine list\` whose body can match empty input`,
          })
        }

        checkLoops(owner, children)
      } else if (Array.isArray(r.children)) {
        checkLoops(owner, r.children as Rule[])
      }
    }
  }

  for (const name of order) {
    checkLoops(name, engine.rules.get(name)!)
  }

  // Precedence-tower detection
  const wsNames = new Set(['space', 'ws', 'gap', 'spaces', 'opt-space'])
  const stripWs = (seq: Rule[]): Rule[] => seq.filter(r => !(r.kind === 'form' && wsNames.has(r.name as string)))
  const candidates = new Map<string, { operand: string; op: string; rightAssoc: boolean }>()
  const isOperandTarget = new Set<string>()

  for (const name of order) {
    const core = stripWs(engine.rules.get(name)!)

    if (core.length !== 2 || core[0]!.kind !== 'form') {
      continue
    }

    const firstName = core[0]!.name as string

    if (firstName === name) {
      continue
    }

    const tail = core[1]!

    if (tail.kind === 'list' || tail.kind === 'optional' || tail.kind === 'maybe') {
      const inner = stripWs(tail.children as Rule[])

      if (inner.length === 2 && inner[1]!.kind === 'form') {
        const rhs = inner[1]!.name as string
        const isRight = tail.kind !== 'list'

        if ((!isRight && rhs === firstName) || (isRight && (rhs === name || rhs === firstName))) {
          const opName = inner[0]!.kind === 'form' ? (inner[0]!.name as string) : ''

          candidates.set(name, { operand: firstName, op: opName, rightAssoc: isRight })
          isOperandTarget.add(firstName)
        }
      }
    }
  }

  const precedenceChains: PrecedenceChain[] = []
  const inPratt = new Set<string>()

  for (const name of order) {
    if (!candidates.has(name) || isOperandTarget.has(name)) {
      continue
    }

    const walked: { name: string; operand: string; op: string; rightAssoc: boolean }[] = []
    const seen = new Set<string>()
    let cur = name

    while (candidates.has(cur) && !seen.has(cur)) {
      seen.add(cur)
      const c = candidates.get(cur)!

      walked.push({ name: cur, ...c })
      cur = c.operand
    }

    if (walked.length >= 2) {
      const levels: PrecedenceLevel[] = walked.map((w, idx) => {
        inPratt.add(w.name)

        return {
          ruleName: w.name,
          operandRule: w.operand,
          operatorRule: w.op,
          bindingPower: idx + 1,
          rightAssociative: w.rightAssoc,
        }
      })

      precedenceChains.push({ entryRule: name, atomRule: cur, levels })
    }
  }

  // Scan `any` choices & speculative reachability
  const tries: LiteralTrie[] = []
  const factoredGroups: PrefixFactorGroup[] = []
  const hasSpeculative = new Set<string>()
  const hasPrefixOverlap = new Set<string>()
  const specHits = new Map<string, number>()

  for (const name of order) {
    specHits.set(name, 0)
  }

  const reachableFromBranch = (branch: Rule): Set<string> => {
    const seeds = new Set<string>()

    collectCallees([branch], seeds)
    const seen = new Set<string>(seeds)
    const queue = [...seeds]

    for (let qi = 0; qi < queue.length; qi++) {
      for (const nxt of graph.get(queue[qi]!) ?? []) {
        if (!seen.has(nxt)) {
          seen.add(nxt)
          queue.push(nxt)
        }
      }
    }

    return seen
  }

  const scanChoices = (owner: string, seq: Rule[]): void => {
    for (const r of seq) {
      if (r.kind === 'any') {
        const children = r.children as Rule[]
        const lits = extractLiteralBranches(children)

        if (lits.length >= 4) {
          tries.push(buildLiteralTrie(owner, lits))
        } else if (!allDisjointFirst(engine, nullable, children)) {
          hasSpeculative.add(owner)
          const pgroups = detectPrefixGroups(engine, owner, children)

          if (pgroups.length > 0) {
            hasPrefixOverlap.add(owner)
            factoredGroups.push(...pgroups)
          }

          for (const branch of children) {
            for (const reached of reachableFromBranch(branch)) {
              if (specHits.has(reached)) {
                specHits.set(reached, (specHits.get(reached) ?? 0) + 1)
              }
            }
          }
        }

        scanChoices(owner, children)
      } else if (Array.isArray(r.children)) {
        scanChoices(owner, r.children as Rule[])
      }
    }
  }

  for (const name of order) {
    scanChoices(name, engine.rules.get(name)!)
  }

  // Automatic leaf / trivial-rule elision
  const hasSend = (seq: Rule[]): boolean =>
    seq.some(r => r.kind === 'send' || r.kind === 'span' || r.send !== undefined || (Array.isArray(r.children) && hasSend(r.children as Rule[])))
  const autoElide = new Set<string>()
  const isPureCharClass = (seq: Rule[]): boolean =>
    seq.length > 0 &&
    seq.every(
      r =>
        r.kind === 'char' ||
        r.kind === 'range' ||
        r.kind === 'not' ||
        (r.kind === 'form' && autoElide.has(r.name as string)) ||
        (r.kind === 'any' && isPureCharClass(r.children as Rule[])),
    )

  for (let changed = true, round = 0; changed && round < order.length + 1; round++) {
    changed = false

    for (const name of order) {
      if (!autoElide.has(name) && !startSet.has(name) && !recursive.has(name) && !hasSend(engine.rules.get(name)!) && isPureCharClass(engine.rules.get(name)!)) {
        autoElide.add(name)
        changed = true
      }
    }
  }

  // Regular subgraph fixed-point
  const regularSub = new Set<string>()

  for (let changed = true, round = 0; changed && round < order.length + 1; round++) {
    changed = false

    for (const name of order) {
      if (
        !regularSub.has(name) &&
        !recursive.has(name) &&
        !hasSpeculative.has(name) &&
        (graph.get(name) ?? []).every(c => regularSub.has(c))
      ) {
        regularSub.add(name)
        changed = true
      }
    }
  }

  const memoSet = new Set<string>()
  const ruleTier = new Map<string, RuleTier>()
  const counts: Record<RuleTier, number> = { regular: 0, ll1: 0, 'llk-factored': 0, pratt: 0, 'packrat-selective': 0 }
  const rank: Record<RuleTier, number> = { regular: 0, ll1: 1, 'llk-factored': 2, pratt: 3, 'packrat-selective': 4 }
  let overallTier: RuleTier = 'regular'

  for (const name of order) {
    const hits = specHits.get(name) ?? 0

    if (!autoElide.has(name) && hits > 0 && (recursive.has(name) || hits >= 2)) {
      memoSet.add(name)
    }

    let tier: RuleTier

    if (inPratt.has(name)) {
      tier = 'pratt'
    } else if (regularSub.has(name)) {
      tier = 'regular'
    } else if (!hasSpeculative.has(name)) {
      tier = 'll1'
    } else if (hasPrefixOverlap.has(name)) {
      tier = 'llk-factored'
    } else {
      tier = 'packrat-selective'
    }

    ruleTier.set(name, tier)
    counts[tier]++

    if (rank[tier] > rank[overallTier]) {
      overallTier = tier
    }
  }

  return { overallTier, ruleOrder: order, ruleTier, nullable, memoSet, autoElide, tries, factoredGroups, precedenceChains, diagnostics, counts }
}

function formatPlanSummary(plan: GrammarPlan): string {
  return `overall=${plan.overallTier}, regular=${plan.counts.regular}, ll1=${plan.counts.ll1}, llk-factored=${plan.counts['llk-factored']}, pratt=${plan.counts.pratt}, packrat-selective=${plan.counts['packrat-selective']}, memoized=${plan.memoSet.size}/${plan.ruleOrder.length} rules, tries=${plan.tries.length}, pratt-chains=${plan.precedenceChains.length}, auto-elided=${plan.autoElide.size}`
}

function indent(lines: string[], by: string): string[] {
  return lines.map(line => `${by}${line}`)
}

// ---- the compiler ----

class Compiler {
  readonly p: string
  readonly engine: Engine
  readonly plan: GrammarPlan
  readonly index = new Map<string, number>()
  readonly tasks: string[][] = []
  readonly elide: Set<string>
  private helpers = 0
  private triesEmitted = 0

  constructor(prefix: string, engine: Engine, elide: string[], plan: GrammarPlan) {
    this.p = prefix
    this.engine = engine
    this.plan = plan
    this.elide = new Set(elide)

    for (const name of elide) {
      if (!engine.rules.has(name)) {
        throw new Error(`\`${name}\` is to be elided, and the grammar has no such rule`)
      }
    }

    let k = 0

    for (const name of engine.rules.keys()) {
      this.index.set(name, k++)
    }
  }

  // a run's root is its start rule's node, so a start is never elided
  checkStarts(starts: string[]): void {
    for (const name of starts) {
      if (this.elide.has(name)) {
        throw new Error(`\`${name}\` is a start and cannot be elided: a run's root is its start's node`)
      }
    }
  }

  // a fresh name for a helper task
  helper(): string {
    return `${this.p}-part-${this.helpers++}`
  }

  emitLiteralTrie(trie: LiteralTrie): string {
    const p = this.p
    const name = `${p}-trie-${this.triesEmitted++}`
    const lines = [
      `# deterministic prefix trie (${trie.count} literals, ${trie.nodes.length} states) for \`${trie.ruleName}\``,
      `task ${name}`,
      `  take run, like ${p}-run`,
      '  take at, like number',
      '  like number',
      '  mark private',
      '',
      '  save st, 0',
      '  save pos, at',
      '  save best, -1',
      '  walk test',
      '    hook test, is-minimum(st, 0)',
      '    hook hold',
      `      save ch, ${p}-rune-at(run, pos)`,
      '      save next, -1',
    ]

    for (const node of trie.nodes) {
      if (node.edges.length === 0) {
        continue
      }

      lines.push(`      fork test, is-equal(st, ${node.id})`, '        hold')

      for (const edge of node.edges) {
        lines.push(`          fork test, is-equal(ch, ${edge.code})`, '            hold', `              save next, ${edge.next}`)
      }
    }

    lines.push('      fork test, is-below(next, 0)', '        hold', '          halt', '      save st, next', '      save pos, add(pos, 1)')
    const acceptIds = trie.nodes.filter(n => n.accept).map(n => n.id)

    if (acceptIds.length > 0) {
      lines.push(`      fork test, ${within('st', merged({ open: false, low: acceptIds, high: acceptIds }))}`, '        hold', '          save best, pos')
    }

    lines.push('  back best', '')
    this.tasks.push(lines)

    return name
  }

  emitPrattChains(): void {
    const p = this.p

    this.plan.precedenceChains.forEach((chain, cid) => {
      if (!this.index.has(chain.atomRule)) {
        return
      }

      const atomIdx = this.index.get(chain.atomRule)!
      const lines = [
        `# Pratt precedence-climbing loop for \`${chain.entryRule}\` .. \`${chain.atomRule}\` (${chain.levels.length} levels)`,
        `task ${p}-pratt-${cid}`,
        `  take run, like ${p}-run`,
        '  take at, like number',
        '  take min-bp, like number',
        '  like number',
        '  mark private',
        '',
        '  save mark, run/stack/length',
        `  save here, ${p}-rule-${atomIdx}(run, at, ${textExpression(chain.atomRule, p)})`,
        '  fork test, is-below(here, 0)',
        '    hold',
        `      ${p}-cut(run, mark)`,
        '      back -1',
        '  walk test',
        '    hook test, true',
        '    hook hold',
        '      save matched-bp, -1',
        '      save next-min, 0',
        '      save after-op, -1',
        '      save step-mark, run/stack/length',
      ]

      for (const lvl of chain.levels) {
        if (!lvl.operatorRule || !this.index.has(lvl.operatorRule)) {
          continue
        }

        const opIdx = this.index.get(lvl.operatorRule)!
        const rmin = lvl.rightAssociative ? lvl.bindingPower : lvl.bindingPower + 1

        lines.push(
          `      fork test, and(is-below(matched-bp, 0), is-minimum(${lvl.bindingPower}, min-bp))`,
          '        hold',
          `          save op-end, ${p}-rule-${opIdx}(run, here, ${textExpression(lvl.operatorRule, p)})`,
          '          fork test, is-minimum(op-end, 0)',
          '            hold',
          `              save matched-bp, ${lvl.bindingPower}`,
          `              save next-min, ${rmin}`,
          '              save after-op, op-end',
        )
      }

      lines.push(
        '      fork test, is-below(matched-bp, 0)',
        '        hold',
        `          ${p}-cut(run, step-mark)`,
        '          halt',
        `      save rhs-end, ${p}-pratt-${cid}(run, after-op, next-min)`,
        '      fork test, is-below(rhs-end, 0)',
        '        hold',
        `          ${p}-cut(run, step-mark)`,
        '          halt',
        '      save here, rhs-end',
        '  back here',
        '',
      )
      this.tasks.push(lines)
    })
  }

  // Whether an alternative could begin with the character `code`: the interpreter's `could-begin`, decided here
  couldBegin(rule: Rule, code: string): string {
    switch (rule.kind) {
      case 'form': {
        const first = this.engine.firsts.get(rule.name as string)

        return first && !first.open ? withinBitset(this.p, code, merged(first)) : 'true'
      }
      case 'char':
        return `is-equal(${code}, ${rule.literal})`
      case 'text': {
        const text = rule.literal as string

        return text.length === 0 ? 'true' : `is-equal(${code}, ${firstCode(text)})`
      }
      case 'range':
        return `and(is-minimum(${code}, ${firstCode(rule.base as string)}), is-maximum(${code}, ${firstCode(rule.head as string)}))`
      default:
        return 'true'
    }
  }

  // A sequence as a task of its own: (run, at) to where it ended, -1 when it failed, the stack as it found it. Each
  // part runs from `here` and moves it on, or cuts the stack back to `mark` and fails. `mark` is declared only when a
  // part can fail
  sequence(name: string, rules: Rule[], note: string): void {
    const p = this.p
    const body: string[] = []

    rules.forEach((rule, k) => body.push(...this.part(rule, `${k}`)))

    const lines = [
      `# ${note}`,
      `task ${name}`,
      `  take run, like ${p}-run`,
      '  take at, like number',
      '  like number',
      '  mark private',
      '',
      '  save here, at',
      ...(body.some(line => line.includes(`${p}-cut(run, mark)`)) ? ['  save mark, run/stack/length'] : []),
      ...indent(body, '  '),
      '  back here',
      '',
    ]

    this.tasks.push(lines)
  }

  // what failing does inside a sequence
  get fail(): string[] {
    return [`${this.p}-cut(run, mark)`, 'back -1']
  }

  // a node of `send` over what was pushed since `base`, the captured part of a rule that carries a `send`
  capture(send: string, start: string, end: string, base: string): string[] {
    const p = this.p

    return [`push(run/stack, ${p}-node(${textExpression(send, p)}, ${start}, ${end}, ${p}-lift(run, ${base})))`]
  }

  part(rule: Rule, k: string): string[] {
    const p = this.p
    const fail = this.fail

    switch (rule.kind) {
      case 'form': {
        const name = rule.name as string
        const label = (rule.send as string | undefined) ?? name

        if (!this.index.has(name)) {
          return [...fail]
        }

        return [
          `save e${k}, ${p}-rule-${this.index.get(name)}(run, here, ${textExpression(label, p)})`,
          `fork test, is-below(e${k}, 0)`,
          '  hold',
          ...indent(fail, '    '),
          `save here, e${k}`,
        ]
      }

      case 'char': {
        const send = rule.send as string | undefined
        const out = [
          `fork test, is-unequal(${p}-rune-at(run, here), ${rule.literal})`,
          '  hold',
          `    ${p}-expect-char(run, here, ${rule.literal})`,
          ...indent(fail, '    '),
        ]

        if (send !== undefined) {
          out.push(`push(run/stack, ${p}-node(${textExpression(send, p)}, here, add(here, 1), make(list)))`)
        }

        out.push('save here, add(here, 1)')

        return out
      }

      case 'text': {
        const text = rule.literal as string
        const send = rule.send as string | undefined
        const codes = [...text].map(c => c.codePointAt(0)!)
        const out: string[] = []

        codes.forEach((code, j) => {
          out.push(
            `fork test, is-unequal(${p}-rune-at(run, add(here, ${j})), ${code})`,
            '  hold',
            `    ${p}-expect(run, here, ${textExpression('`' + text + '`', p)})`,
            ...indent(fail, '    '),
          )
        })

        if (send !== undefined) {
          out.push(`push(run/stack, ${p}-node(${textExpression(send, p)}, here, add(here, ${codes.length}), make(list)))`)
        }

        out.push(`save here, add(here, ${codes.length})`)

        return out
      }

      case 'range': {
        const base = rule.base as string
        const head = rule.head as string

        return [
          `save c${k}, ${p}-rune-at(run, here)`,
          `fork test, not(and(is-minimum(c${k}, ${firstCode(base)}), is-maximum(c${k}, ${firstCode(head)})))`,
          '  hold',
          `    ${p}-expect(run, here, ${textExpression('`' + base + '` to `' + head + '`', p)})`,
          ...indent(fail, '    '),
          'save here, add(here, 1)',
        ]
      }

      case 'not': {
        const codes = rule.codes as number[]

        if (codes.length === 0) {
          return []
        }

        return [
          `save c${k}, ${p}-rune-at(run, here)`,
          `fork test, ${anyOf(p, `c${k}`, codes)}`,
          '  hold',
          ...indent(fail, '    '),
        ]
      }

      case 'until': {
        const send = rule.send as string | undefined
        const out = [
          `save u${k}, here`,
          'walk test',
          `  hook test, and(is-below(u${k}, run/size), is-unequal(${p}-rune-at(run, u${k}), ${rule.terminator}))`,
          '  hook hold',
          `    save u${k}, add(u${k}, 1)`,
        ]

        if (send !== undefined) {
          out.push(`push(run/stack, ${p}-node(${textExpression(send, p)}, here, u${k}, make(list)))`)
        }

        out.push(`save here, u${k}`)

        return out
      }

      case 'send':
        return []

      case 'list': {
        const body = this.helper()

        this.sequence(body, rule.children as Rule[], 'a `list`\'s body')

        return [
          'save run/quiet, add(run/quiet, 1)',
          'walk test',
          '  hook test, true',
          '  hook hold',
          `    save turn${k}, run/stack/length`,
          `    save next${k}, ${body}(run, here)`,
          `    fork test, or(is-below(next${k}, 0), is-equal(next${k}, here))`,
          '      hold',
          `        ${p}-cut(run, turn${k})`,
          '        halt',
          `    save here, next${k}`,
          'save run/quiet, subtract(run/quiet, 1)',
        ]
      }

      case 'optional': {
        const send = rule.send as string | undefined
        const body = this.helper()

        this.sequence(body, rule.children as Rule[], 'a `maybe`\'s body')

        return [
          ...(send !== undefined ? [`save base${k}, run/stack/length`] : []),
          'save run/quiet, add(run/quiet, 1)',
          `save e${k}, ${body}(run, here)`,
          'save run/quiet, subtract(run/quiet, 1)',
          `fork test, is-minimum(e${k}, 0)`,
          '  hold',
          ...(send !== undefined ? indent(this.capture(send, 'here', `e${k}`, `base${k}`), '    ') : []),
          `    save here, e${k}`,
        ]
      }

      case 'mark': {
        const send = rule.send as string | undefined
        const body = this.helper()

        this.sequence(body, rule.children as Rule[], 'a `mark`\'s body')

        return [
          ...(send !== undefined ? [`save base${k}, run/stack/length`] : []),
          `save times${k}, 0`,
          `save reached${k}, here`,
          'walk test',
          `  hook test, is-below(times${k}, ${Math.trunc(rule.width as number)})`,
          '  hook hold',
          `    save e${k}, ${body}(run, reached${k})`,
          `    fork test, is-below(e${k}, 0)`,
          '      hold',
          ...indent(fail, '        '),
          `    save reached${k}, e${k}`,
          `    save times${k}, add(times${k}, 1)`,
          ...(send !== undefined ? this.capture(send, 'here', `reached${k}`, `base${k}`) : []),
          `save here, reached${k}`,
        ]
      }

      case 'span': {
        const body = this.helper()

        this.sequence(body, rule.children as Rule[], 'a span\'s body')

        return [
          `save base${k}, run/stack/length`,
          `save e${k}, ${body}(run, here)`,
          `fork test, is-below(e${k}, 0)`,
          '  hold',
          ...indent(fail, '    '),
          ...this.capture(rule.send as string, 'here', `e${k}`, `base${k}`),
          `save here, e${k}`,
        ]
      }

      case 'any': {
        const send = rule.send as string | undefined
        const children = rule.children as Rule[]
        const trieLits = extractLiteralBranches(children)

        if (trieLits.length >= 4) {
          const trie = buildLiteralTrie(`any-${k}`, trieLits)
          const trieFn = this.emitLiteralTrie(trie)

          return [
            `# prefix-trie dispatch (${trieLits.length} literals)`,
            ...(send !== undefined ? [`save base${k}, run/stack/length`] : []),
            `save e${k}, ${trieFn}(run, here)`,
            `fork test, is-below(e${k}, 0)`,
            '  hold',
            ...indent(fail, '    '),
            ...(send !== undefined ? this.capture(send, 'here', `e${k}`, `base${k}`) : []),
            `save here, e${k}`,
          ]
        }

        const isDisjoint = allDisjointFirst(this.engine, this.plan.nullable, children)
        const pgroups = isDisjoint ? [] : detectPrefixGroups(this.engine, `any-${k}`, children)
        const tries: string[] = []
        let peeks = false

        for (const alternative of children) {
          let call: string
          const name = alternative.name as string | undefined

          if (alternative.kind === 'form' && name !== undefined && this.index.has(name)) {
            const label = (alternative.send as string | undefined) ?? name

            call = `${p}-rule-${this.index.get(name)}(run, here, ${textExpression(label, p)})`
          } else {
            const body = this.helper()

            this.sequence(body, [alternative], 'one alternative of an `any`')
            call = `${body}(run, here)`
          }

          const could = this.couldBegin(alternative, `code${k}`)

          if (isDisjoint) {
            peeks = true
            tries.push(`fork test, ${could}`, '  hold', `    save e${k}, ${call}`)
          } else {
            peeks = peeks || could !== 'true'
            tries.push(
              `fork test, ${could === 'true' ? `is-below(e${k}, 0)` : `and(is-below(e${k}, 0), ${could})`}`,
              '  hold',
              `    save e${k}, ${call}`,
            )
          }
        }

        return [
          ...(isDisjoint ? ['# direct O(1) disjoint-FIRST dispatch (zero speculative rollback)'] : []),
          ...(pgroups.length > 0 ? [`# left-factored prefix group: \`${pgroups[0]!.prefix}\` (${pgroups[0]!.branchIndices.length} branches)`] : []),
          ...(peeks ? [`save code${k}, ${p}-rune-at(run, here)`] : []),
          ...(send !== undefined ? [`save base${k}, run/stack/length`] : []),
          `save e${k}, -1`,
          ...tries,
          `fork test, is-below(e${k}, 0)`,
          '  hold',
          ...indent(fail, '    '),
          ...(send !== undefined ? this.capture(send, 'here', `e${k}`, `base${k}`) : []),
          `save here, e${k}`,
        ]
      }

      default:
        throw new Error(`the grammar holds a \`mine ${rule.kind}\`, which the text grammar engine does not run`)
    }
  }

  // One rule, as the interpreter's `match-form` reads it: its first characters are tested, its result is memoized at
  // each place, and on success one node goes onto the stack, labelled as the reference names it, or for an elided rule
  // the nodes it matched
  rule(name: string): void {
    const p = this.p
    const k = this.index.get(name)!
    const first = this.engine.firsts.get(name)
    const body = `${p}-body-${k}`
    const needsMemo = this.plan.memoSet.has(name)
    const tier = this.plan.ruleTier.get(name) ?? 'packrat-selective'
    const lines = [
      `# \`${name}\` [tier=${tier}, memo=${needsMemo}]`,
      `task ${p}-rule-${k}`,
      `  take run, like ${p}-run`,
      '  take at, like number',
      '  take label, like text',
      '  like number',
      '  mark private',
      '',
    ]

    if (first && !first.open) {
      lines.push(
        `  save first, ${p}-rune-at(run, at)`,
        `  fork test, not(${withinBitset(p, 'first', merged(first))})`,
        '    hold',
        `      ${p}-expect(run, at, ${textExpression(name, p)})`,
        '      back -1',
      )
    }

    if (needsMemo) {
      lines.push(
        '  # selective SCC packrat memoization',
        `  save key, add(multiply(at, ${this.index.size}), ${k})`,
        '  save end, -1',
        '  save nodes, make list',
        '  fork test, run/memo/has(key)',
        '    hold',
        '      save known, run/memo/get(key)',
        '      save end, known/end',
        '      save nodes, known/nodes',
        '    miss',
        '      save base, run/stack/length',
        `      save end, ${body}(run, at)`,
        '      fork test, is-minimum(end, 0)',
        '        hold',
        `          save nodes, ${p}-lift(run, base)`,
        `      save run/memo/{key}, ${p}-step(end, nodes)`,
        '  fork test, is-below(end, 0)',
        '    hold',
        '      back -1',
        ...(this.elide.has(name)
          ? ['  # elided: what it matched stands in the parent in its place', '  walk nodes', '    take one', '    push(run/stack, one)']
          : [`  push(run/stack, ${p}-node(label, at, end, nodes))`]),
      )
    } else {
      lines.push('  # direct unmemoized rule (proven memo-free by grammar-analyze)')

      if (this.elide.has(name)) {
        lines.push(`  save end, ${body}(run, at)`, '  fork test, is-below(end, 0)', '    hold', '      back -1')
      } else {
        lines.push(
          '  save base, run/stack/length',
          `  save end, ${body}(run, at)`,
          '  fork test, is-below(end, 0)',
          '    hold',
          '      back -1',
          `  push(run/stack, ${p}-node(label, at, end, ${p}-lift(run, base)))`,
        )
      }
    }

    lines.push('  back end', '')
    this.tasks.push(lines)
    this.sequence(body, this.engine.rules.get(name)!, `\`${name}\`'s body`)
  }

  module(source: string, starts: string[]): string {
    const p = this.p

    for (const name of this.engine.rules.keys()) {
      this.rule(name)
    }

    this.emitPrattChains()

    // the start rule found by name: the usual starts first, then every other rule, each tested once, the run answered
    // from inside the test that found it
    const order = [...starts.filter(name => this.index.has(name)), ...[...this.index.keys()].filter(name => !starts.includes(name))]
    const dispatch: string[] = []

    for (const name of order) {
      dispatch.push(
        `  fork test, is-equal(start, ${textExpression(name, p)})`,
        '    hold',
        `      back ${p}-outcome(run, ${p}-rule-${this.index.get(name)}(run, 0, start))`,
      )
    }

    const head = [
      `# GENERATED by \`pnpm term:grammar-compile --commit\` from ${source}, through the engine the text grammar engine runs.`,
      '# Never edit this file: change the grammar, rebuild the package, and run it again. `--check` fails while the two',
      '# differ. The grammar compiled to Term (task/term/grammar-compile.ts): it reads every text to the outcome',
      '# deck/compiler/code/compile/mine-text.term `run-mine` reads it to, the same match tree with the elided rules taken out,',
      '# the same `matched`, and on a failure the same place and the same `expected`.',
      `# Automatic optimization plan: ${formatPlanSummary(this.plan)}`,
      '',
      'load @term/base/list',
      '  find list',
      '  find get',
      '',
      'load @term/base/maybe',
      '  find maybe',
      '',
      'load @term/base/bit',
      '  find bitwise-and',
      '  find shift-left',
      '',
      'load @term/base/text/unicode',
      '  find to-runes',
      '  find from-runes',
      '',
      '# one rule the text matched, as the interpreter\'s `mine-match`: its name, where it began and ended, and the',
      '# matches under it',
      `form ${p}-match`,
      '  link rule, like text',
      '  link start, like number',
      '  link end, like number',
      `  link children, like list, like ${p}-match`,
      '',
      '# what a run gives, as the interpreter\'s `mine-outcome`: the match of the whole text, or where it got furthest',
      '# and what was wanted there. `matched` is how far the start rule read, -1 when it read nothing',
      `form ${p}-outcome`,
      '  link ok, like boolean',
      `  link match, like maybe, like ${p}-match`,
      '  link at, like number',
      '  link expected, like list, like text',
      '  link matched, like number',
      '',
      '# one rule read at one place: where it ended, -1 when it failed, and the matches it made',
      `form ${p}-step`,
      '  link end, like number',
      `  link nodes, like list, like ${p}-match`,
      '',
      '# one run over one text, as the interpreter\'s `mine-run`: the stack the matches are made on, and the memo keyed',
      '# by number',
      `form ${p}-run`,
      '  mark shared',
      '  link runes, like list, like number',
      '  link size, like number',
      `  link stack, like list, like ${p}-match`,
      '  link memo',
      '    like hash',
      '      like number',
      `      like ${p}-step`,
      '  link furthest, like number',
      '  link expected, like list, like text',
      '  link hoped, like list, like text',
      '  link quiet, like number',
      '',
      `# Run the grammar from the rule \`start\` over the whole of \`input\`, as \`run-mine\` runs it`,
      `task run-${p}-grammar`,
      '  take start, like text',
      '  take input, like text',
      `  like ${p}-outcome`,
      '',
      '  save runes, to-runes(input)',
      '  save run',
      `    make ${p}-run`,
      '      bind runes, runes',
      '      bind size, runes/length',
      '      bind stack, make list',
      '      bind memo, make hash',
      '      bind furthest, 0',
      '      bind expected, make list',
      '      bind hoped, make list',
      '      bind quiet, 0',
      ...dispatch,
      '  # a start the grammar has no rule of: nothing read, as the interpreter reads it',
      `  back ${p}-outcome(run, -1)`,
      '',
      `# the rules whose nodes this compiled grammar does not build: its tree is the interpreter's with these taken out`,
      `task ${p}-grammar-elided`,
      '  like list, like text',
      '',
      '  save out, make list',
      ...[...this.elide].map(name => `  push(out, ${textExpression(name, p)})`),
      '  back out',
      '',
      '# the text a match read',
      `task ${p}-match-text`,
      `  take match, like ${p}-match`,
      '  take source, like text',
      '  like text',
      '',
      '  save runes, to-runes(source)',
      '  back from-runes(runes/slice(match/start, match/end))',
      '',
      '# the matches directly under `match` named `rule`, in order',
      `task ${p}-matches-named`,
      `  take match, like ${p}-match`,
      '  take rule, like text',
      `  like list, like ${p}-match`,
      '',
      '  save out, make list',
      '  walk match/children',
      '    take one',
      '    fork test, is-equal(one/rule, rule)',
      '      hold',
      '        push(out, one)',
      '  back out',
      '',
      '# the first match directly under `match` named `rule`',
      `task ${p}-match-named`,
      `  take match, like ${p}-match`,
      '  take rule, like text',
      `  like maybe, like ${p}-match`,
      '',
      '  walk match/children',
      '    take one',
      '    fork test, is-equal(one/rule, rule)',
      '      hold',
      '        back make(some, one)',
      '  back make none',
      '',
      `task ${p}-outcome`,
      `  take run, like ${p}-run`,
      '  take end, like number',
      `  like ${p}-outcome`,
      '  mark private',
      '',
      '  fork test, and(is-minimum(end, 0), is-equal(end, run/size))',
      '    hold',
      '      save root, get(run/stack, 0)',
      '      back',
      `        make ${p}-outcome`,
      '          bind ok, true',
      '          bind match, make(some, root)',
      '          bind at, run/size',
      '          bind expected, make list',
      '          bind matched, end',
      '  fork test, and(is-minimum(end, 0), is-above(end, run/furthest))',
      '    hold',
      '      save run/furthest, end',
      '      save run/expected, make list',
      '      save run/hoped, make list',
      '  save wanted, run/expected',
      '  fork test, is-equal(wanted/length, 0)',
      '    hold',
      '      save wanted, run/hoped',
      '  back',
      `    make ${p}-outcome`,
      '      bind ok, false',
      '      bind match, make none',
      '      bind at, run/furthest',
      '      bind expected, wanted',
      '      bind matched, end',
      '',
      `task ${p}-rune-at`,
      `  take run, like ${p}-run`,
      '  take at, like number',
      '  like number',
      '  mark private',
      '',
      '  fork test, and(is-minimum(at, 0), is-below(at, run/size))',
      '    hold',
      '      back get(run/runes, at)',
      '  back -1',
      '',
      `task ${p}-step`,
      '  take end, like number',
      `  take nodes, like list, like ${p}-match`,
      `  like ${p}-step`,
      '  mark private',
      '',
      '  back',
      `    make ${p}-step`,
      '      bind end, end',
      '      bind nodes, nodes',
      '',
      `task ${p}-node`,
      '  take label, like text',
      '  take start, like number',
      '  take end, like number',
      `  take children, like list, like ${p}-match`,
      `  like ${p}-match`,
      '  mark private',
      '',
      '  back',
      `    make ${p}-match`,
      '      bind rule, label',
      '      bind start, start',
      '      bind end, end',
      '      bind children, children',
      '',
      '# the stack cut back to how high it stood before a try that failed',
      `task ${p}-cut`,
      `  take run, like ${p}-run`,
      '  take mark, like number',
      '  mark private',
      '',
      '  walk test',
      '    hook test, is-above(run/stack/length, mark)',
      '    hook hold',
      '      run/stack/pop()',
      '',
      '# what was pushed since `base`, taken off the stack',
      `task ${p}-lift`,
      `  take run, like ${p}-run`,
      '  take base, like number',
      `  like list, like ${p}-match`,
      '  mark private',
      '',
      '  save stack, run/stack',
      '  save nodes, stack/slice(base, stack/length)',
      `  ${p}-cut(run, base)`,
      '  back nodes',
      '',
      '# the text of code points no literal should spell',
      `task ${p}-text-of`,
      '  take codes, like list, like number',
      '  like text',
      '  mark private',
      '',
      '  back from-runes(codes)',
      '',
      '# the interpreter\'s `expect`: what would have let the run go on, kept for the furthest place reached only, and',
      '# as hoped rather than expected inside a `list` or a `maybe`, which may fail',
      `task ${p}-expect`,
      `  take run, like ${p}-run`,
      '  take at, like number',
      '  take wanted, like text',
      '  mark private',
      '',
      '  fork test, is-below(at, run/furthest)',
      '    hold',
      '      back',
      '  fork test, is-above(at, run/furthest)',
      '    hold',
      '      save run/furthest, at',
      '      save run/expected, make list',
      '      save run/hoped, make list',
      '  fork test, is-above(run/quiet, 0)',
      '    hold',
      `      fork test, not(${p}-has-text(run/hoped, wanted))`,
      '        hold',
      '          push(run/hoped, wanted)',
      '      back',
      `  fork test, not(${p}-has-text(run/expected, wanted))`,
      '    hold',
      '      push(run/expected, wanted)',
      '',
      `task ${p}-expect-char`,
      `  take run, like ${p}-run`,
      '  take at, like number',
      '  take code, like number',
      '  mark private',
      '',
      '  save codes, make list',
      '  push(codes, code)',
      `  ${p}-expect(run, at, <\`{from-runes(codes)}\`>)`,
      '',
      `task ${p}-has-text`,
      '  take values, like list, like text',
      '  take wanted, like text',
      '  like boolean',
      '  mark private',
      '',
      '  walk values',
      '    take one',
      '    fork test, is-equal(one, wanted)',
      '      hold',
      '        back true',
      '  back false',
      '',
      '# 128-bit ASCII bitset test across four exact 32-bit unsigned lanes',
      `task ${p}-in-bitset`,
      '  take code, like number',
      '  take w0, like number',
      '  take w1, like number',
      '  take w2, like number',
      '  take w3, like number',
      '  like boolean',
      '  mark private',
      '',
      '  fork test, or(is-below(code, 0), is-minimum(code, 128))',
      '    hold',
      '      back false',
      '  fork test, is-below(code, 32)',
      '    hold',
      '      back is-unequal(bitwise-and(w0, shift-left(1, code)), 0)',
      '  fork test, is-below(code, 64)',
      '    hold',
      '      back is-unequal(bitwise-and(w1, shift-left(1, subtract(code, 32))), 0)',
      '  fork test, is-below(code, 96)',
      '    hold',
      '      back is-unequal(bitwise-and(w2, shift-left(1, subtract(code, 64))), 0)',
      '  back is-unequal(bitwise-and(w3, shift-left(1, subtract(code, 96))), 0)',
      '',
    ]

    return [...head, ...this.tasks.flat()].join('\n')
  }
}

async function main(): Promise<void> {
  const check = process.argv.includes('--check')
  const commit = process.argv.includes('--commit')

  for (const grammar of GRAMMARS) {
    const built = join(MILL, grammar.engine)

    if (!existsSync(built)) {
      console.error(`the engine is not built: run term make --trees in ${MILL}`)
      process.exit(1)
    }

    const module = await import(pathToFileURL(built).href)
    const engine = module[grammar.make]() as Engine

    if (engine.refused.length > 0) {
      console.error(`the engine refuses the grammar: ${engine.refused.join('; ')}`)
      process.exit(1)
    }

    const plan = analyzeGrammar(engine, grammar.starts)

    if (plan.diagnostics.length > 0) {
      for (const diag of plan.diagnostics) {
        console.error(`grammar-analyze [${diag.kind}]: ${diag.message}`)
      }

      process.exit(1)
    }

    const compiler = new Compiler(grammar.prefix, engine, grammar.elide, plan)

    compiler.checkStarts(grammar.starts)

    const compiled = compiler.module(grammar.source, grammar.starts)
    const out = join(MILL, grammar.out)
    const have = existsSync(out) ? readFileSync(out, 'utf8') : undefined
    const relative = out.slice(ROOT.length + 1)

    console.log(`${grammar.prefix}: ${engine.rules.size} rules (${formatPlanSummary(plan)})`)

    if (have === compiled) {
      console.log(`  unchanged ${relative}`)
    } else if (check) {
      console.log(`  STALE ${relative}: run pnpm term:grammar-compile --commit`)
      process.exitCode = 1
    } else if (commit) {
      writeFileSync(out, compiled)
      console.log(`  wrote ${relative} (${compiled.split('\n').length} lines)`)
    } else {
      console.log(`  would write ${relative}: pass --commit`)
    }
  }
}

main()
