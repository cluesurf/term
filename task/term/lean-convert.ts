// Longhand Term to concise Term, mechanically (self-hosting-0012, note/project/term/self-host/03-lean.md H1).
//
// WHY. Concise syntax is Term 3.5.0's default. Every concise defect so far was found by a real file held against
// another implementation, so the way to harden and migrate it is a CORPUS: convert every longhand file that exists and
// require the two spellings to compile identically (`pnpm term:lean-equal`). This is the converter that produces the
// concise side.
//
// WHAT IT REWRITES, and nothing else. Each rule drops a head the POSITION already implies (note/project/term/mill/lean.md):
//
//   text   `text '...'` in a value position (plain, non-scoped, single-line)  ->  `'...'`
//   code   `code <lit>` in a value position (integer/decimal/radix/boolean)   ->  `<lit>`
//   read   `read x` or `read a.b` in a value position (unreserved root)       ->  `x` / `a.b`
//   back   `send back, V` / bare `send back`                                  ->  `back V` / `back`
//   call   `call f` (0-arg) or `call f, ...` (with args, unreserved head)     ->  `f()` / `f ...`
//   bind   `bind k, V` under a call (with `--labels`)                         ->  `k V`
//   arm    `hook hold` / `hook miss` under a `fork` or `sift`                 ->  `hold` / `miss`
//   walk   `walk list, S` / `hook next` / take, body                          ->  `walk S` / take, body
//
// It NEVER guesses. A rule fires only on the exact longhand shape it names, a group carrying comments is never
// unwrapped into a bare word (the comment would have nowhere to go), indented block `text` scopes stay intact, and
// whole subtrees whose heads are not code are left alone: imports, docks, signatures, templates and proofs. So the
// output is a SAFE concise form, sometimes a little longer than a person would write. Whether it is also a CORRECT
// concise form is not this file's claim: that is what the equivalence gate decides, file by file, against the compiler.
//
// The output is printed by the formatter (`formatTree`), which keeps every comment and lays a group on one line only
// when that line re-parses to the same tree.
//
//   pnpm term:lean-convert <file.term>                            print the concise form and the rule counts
//   pnpm term:lean-convert <file.term> --commit                   rewrite the file in place
//   pnpm term:lean-convert --dir <dir> [--skip a,b] [--commit]    convert every code `.term` file under <dir>

import { existsSync, lstatSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from '@term/compiler/host/port/code/parser/tree'
import type { Comment, Node, RootNode } from '@term/compiler/host/port/code/parser/tree'
import { formatTree } from '@term/compiler/host/port/code/format/layout'
import type { LayoutOptions } from '@term/compiler/host/port/code/format/layout'
import { isDataFile } from '@term/compiler/host/port/code/compile/host-data'

type GroupNode = Extract<Node, { kind: 'group' }>
type NameNode = Extract<Node, { kind: 'name' }>

export type Rule = 'text' | 'code' | 'read' | 'back' | 'call' | 'bind' | 'arm' | 'walk'

export type Converted = {
  ok: boolean
  text: string
  count: Record<Rule, number>
  reason?: string
}

// Every head the language reserves in any position, from `deck/compiler/code/format/layout.term` (`term-words`) and
// note/project/term/mill/lean.md "The vocabulary that stays", plus the arm, mode and literal words. A reserved word
// never becomes a bare call head, read root or label, because a bare one already means something else there.
const RESERVED = new Set(
  `load form task host hook bind bear deck dock note save test tell hold suit mask wear book kink lace cast tune view
   rule roll beam slot call head take like mark wait risk hide fold tag link case bond rein send back fork walk turn
   halt bust rest free move read make fuse loan code text term meet true false void list size miss next step fall
   else have must down show find name site base tree seed sift tick want calm cite seek melt seat role twin sure`
    .split(/\s+/)
    .filter(Boolean),
)

// Subtrees that are not ordinary code and are never touched: imports and native docks, the parts of a signature,
// templates (expanded before any mill runs), proofs, and metadata.
const OPAQUE = new Set([
  'load', 'dock', 'bear', 'deck', 'take', 'like', 'head', 'note', 'mark', 'tag', 'hide', 'fold', 'tree', 'fuse',
  'rule', 'hold', 'have', 'must', 'down', 'link', 'slot', 'beam', 'view', 'tell', 'kink', 'lace', 'risk', 'mask',
  'wear', 'suit', 'tune', 'book', 'cast', 'roll', 'term', 'meet', 'loan',
])

// heads whose children, after the head's own name, are STATEMENTS
const BODY = new Set(['task', 'test', 'hold', 'miss', 'case'])

// the `bind` rule is off by default, `--labels` turns it on (see the rule)
const LABELS = process.argv.includes('--labels')

// a call's own modifiers: present under a call, never an argument (lean-0030)
const MODIFIER = new Set(['wait', 'halt', 'like', 'link', 'hook'])

type Ctx = 'value' | 'call-arg' | 'statement' | 'other'

function isValueCtx(ctx: Ctx): boolean {
  return ctx === 'value' || ctx === 'call-arg'
}

const BLOCK_HEAD = new Set(['fork', 'sift', 'walk', 'task', 'hook', 'case', 'hold', 'miss', 'test'])

// whether a call's arguments can safely flatten into parenthesized `f(a, b)` form
function canParenCall(kids: readonly Node[]): boolean {
  for (const kid of kids) {
    const h = headOf(kid)
    if (h !== undefined && (MODIFIER.has(h) || h === 'bind' || h === 'note' || BLOCK_HEAD.has(h))) {
      return false
    }
    if (!canFlattenNode(kid)) {
      return false
    }
  }
  return true
}

function canFlattenNode(node: Node): boolean {
  if (node.kind === 'text') {
    return isPlainTextLiteral(node)
  }
  if (node.kind !== 'group') {
    return true
  }
  if (hasComments(node)) {
    return false
  }
  const h = headOf(node)
  if (h !== undefined && (BLOCK_HEAD.has(h) || MODIFIER.has(h) || h === 'note')) {
    return false
  }
  return node.nodes.every(canFlattenNode)
}

function commentsOf(node: Node | undefined): Comment[] {
  if (!node || !('comments' in node) || !node.comments) {
    return []
  }

  const raw = node.comments as unknown
  if (Array.isArray(raw)) {
    return raw as Comment[]
  }

  return typeof raw === 'object' && raw !== null && (raw as { form?: string }).form === 'some'
    ? ((raw as { value: Comment[] }).value ?? [])
    : []
}

function hasComments(node: Node | undefined): boolean {
  return commentsOf(node).length > 0
}

function firstCommentLine(node: Node | undefined): number | undefined {
  return commentsOf(node)[0]?.span.start.line
}

function isOptional(node: Node | undefined): boolean {
  if (node?.kind !== 'group') {
    return false
  }

  const raw = node.optional as unknown
  if (raw === true) {
    return true
  }

  return typeof raw === 'object' && raw !== null && (raw as { form?: string; value?: unknown }).form === 'some' && (raw as { value?: unknown }).value === true
}

// THE PARSE SHAPE THIS RESTS ON: a word after a head is not a bare name node but a GROUP holding one name, a leaf.
// `send back` is group(name send, group(name back)), and `call join` is group(name call, group(name join), ...). So a
// word is read through a leaf group, and a word promoted to a head is the name node INSIDE it.
function nameNode(node: Node | undefined): NameNode | undefined {
  if (!node) {
    return undefined
  }

  if (node.kind === 'name') {
    return node
  }

  if (node.kind === 'group' && node.nodes.length === 1 && node.nodes[0]!.kind === 'name') {
    return node.nodes[0] as NameNode
  }

  return undefined
}

function hasFollows(node: Node | undefined): boolean {
  const name = nameNode(node)

  if (!name || name.parts.length === 0) {
    return false
  }

  const last = name.parts[name.parts.length - 1]
  if (last?.kind !== 'chunk') {
    return false
  }

  const raw = last.follows as unknown
  if (typeof raw === 'string' && raw.length > 0) {
    return true
  }

  return typeof raw === 'object' && raw !== null && (raw as { form?: string }).form === 'some'
}

// a word spelled in plain chunks, as text, or undefined
function word(node: Node | undefined): string | undefined {
  const name = nameNode(node)

  if (!name || !name.parts.every(part => part.kind === 'chunk')) {
    return undefined
  }

  return name.parts.map(part => (part.kind === 'chunk' ? part.text : '')).join('')
}

function headOf(node: Node | undefined): string | undefined {
  return node && node.kind === 'group' ? word(node.nodes[0]) : undefined
}

// a word that can stand alone as a value or a label: lowercase kebab, and NOT a reserved head. `read term` keeps its
// `read`, because a bare `term` is the `term` keyword (found by lean-equal on home.term, where `is-unequal term, ''`
// became `"" != ""`)
function plainWord(text: string | undefined): boolean {
  return text !== undefined && /^[a-z][a-z0-9-]*$/.test(text) && !RESERVED.has(text)
}

// a callee or dotted read path (`out.push`, `crypto.create-hash`, `pair.0`): its FIRST segment decides whether it is
// reserved
function dottedPathOk(text: string | undefined): boolean {
  if (text === undefined || !/^[a-z][a-z0-9-]*(\.[a-z0-9-]+)*$/.test(text)) {
    return false
  }

  return !RESERVED.has(text.split('.')[0]!)
}

function calleeOk(text: string | undefined): boolean {
  return dottedPathOk(text)
}

// only unwrap ordinary quoted `text '...'`: never unwrap scoped or multiline indented `text` blocks
function isPlainTextLiteral(node: Node | undefined): boolean {
  if (!node || node.kind !== 'text') {
    return false
  }

  const rawScope = node.scope as unknown
  if (typeof rawScope === 'string' && rawScope.length > 0) {
    return false
  }

  if (typeof rawScope === 'object' && rawScope !== null && (rawScope as { form?: string }).form === 'some') {
    return false
  }

  return !node.parts.some(part => part.kind === 'chunk' && part.text.includes('\n'))
}

// numeric, radix, or boolean literal under `code <lit>`
function isCodeLiteral(node: Node | undefined): boolean {
  if (!node) {
    return false
  }

  if (node.kind === 'integer' || node.kind === 'decimal' || node.kind === 'radix') {
    return true
  }

  if (isOptional(node) || hasFollows(node) || hasComments(node)) {
    return false
  }

  const text = word(node)
  return text === 'true' || text === 'false'
}

// mark a name's final chunk with `empty-parens` so `formatTree` prints `f()` and `parse` reads a 0-arg call
function withEmptyParens(name: NameNode): NameNode {
  const parts = name.parts.map((part, index) =>
    index === name.parts.length - 1 && part.kind === 'chunk'
      ? ({ ...part, follows: 'empty-parens' } as unknown as typeof part)
      : part,
  )

  return { ...name, parts }
}

// mark a name's final chunk with `paren` so `formatTree` prints `f(a, b)` and nested calls are never read as bare labels
function withParen(name: NameNode): NameNode {
  const parts = name.parts.map((part, index) =>
    index === name.parts.length - 1 && part.kind === 'chunk'
      ? ({ ...part, follows: 'paren' } as unknown as typeof part)
      : part,
  )

  return { ...name, parts }
}

// the name node a word promotes to, as a group's head
function promoted(node: Node): NameNode {
  return nameNode(node)!
}

function group(from: GroupNode, nodes: GroupNode['nodes']): GroupNode {
  return { ...from, nodes }
}

class Converter {
  count: Record<Rule, number> = { text: 0, code: 0, read: 0, back: 0, call: 0, bind: 0, arm: 0, walk: 0 }

  readonly keepText: boolean
  readonly keepCode: boolean

  // keep `text <...>` / `code <...>`: set when dropping literals would turn a pure-`host` code file into a DATA file
  constructor(keepText = false, keepCode = false) {
    this.keepText = keepText
    this.keepCode = keepCode
  }

  node(node: Node, ctx: Ctx): GroupNode['nodes'][number] {
    if (node.kind !== 'group') {
      return node as GroupNode['nodes'][number]
    }

    return this.group(node, ctx)
  }

  group(g: GroupNode, ctx: Ctx): GroupNode['nodes'][number] {
    let head = headOf(g)

    if (head !== undefined && OPAQUE.has(head)) {
      return g
    }

    // top-level host `bind` definition (`bind name, take ..., case node, text '...'`): never rewrite host snippets
    if (head === 'bind' && g.nodes.slice(1).some(kid => headOf(kid) === 'case' || headOf(kid) === 'take')) {
      return g
    }

    const bare = !hasComments(g)

    // text: `text '...'` -> `'...'` (never unwrap block/grammar-scoped or multiline text literals)
    if (!this.keepText && isValueCtx(ctx) && head === 'text' && g.nodes.length === 2 && isPlainTextLiteral(g.nodes[1]) && bare) {
      this.count.text++
      return g.nodes[1]!
    }

    // code: `code <lit>` -> `<lit>` (integer, decimal, radix, boolean)
    if (!this.keepCode && isValueCtx(ctx) && head === 'code' && g.nodes.length === 2 && isCodeLiteral(g.nodes[1]) && bare) {
      this.count.code++
      return g.nodes[1]!
    }

    // read: `read x` or `read a.b` -> `x` or `a.b` (keeps `read` on dynamic `a.{k}`, optional `a.b?`, reserved roots)
    if (
      isValueCtx(ctx) &&
      head === 'read' &&
      g.nodes.length === 2 &&
      bare &&
      !isOptional(g.nodes[1]) &&
      !hasFollows(g.nodes[1]) &&
      !hasComments(g.nodes[1]) &&
      dottedPathOk(word(g.nodes[1]))
    ) {
      this.count.read++
      return g.nodes[1]!
    }

    // back: `send back, V` -> `back V`, and bare `send back` -> `back` (when `bare`)
    if (
      head === 'send' &&
      word(g.nodes[1]) === 'back' &&
      g.nodes.length >= 2 &&
      !hasComments(g.nodes[1]) &&
      (g.nodes.length > 2 || bare)
    ) {
      this.count.back++
      g = group(g, [promoted(g.nodes[1]!), ...g.nodes.slice(2)])
      head = 'back'
    }

    // call: 0-arg `call f` -> `f()` in value or statement position (skip modifiers, comments, optional, reserved)
    if (
      (isValueCtx(ctx) || ctx === 'statement') &&
      head === 'call' &&
      g.nodes.length === 2 &&
      !isOptional(g.nodes[1]) &&
      !hasComments(g.nodes[1]) &&
      calleeOk(word(g.nodes[1]))
    ) {
      this.count.call++
      return group(g, [withEmptyParens(promoted(g.nodes[1]!))])
    }

    // call: 2-node `call f(a, b)` or `call / f / a / b` -> `f(a, b)`
    if (
      head === 'call' &&
      g.nodes.length === 2 &&
      bare &&
      g.nodes[1]?.kind === 'group' &&
      g.nodes[1].nodes.length >= 2 &&
      !isOptional(g.nodes[1]) &&
      !hasComments(g.nodes[1]) &&
      !isOptional(g.nodes[1].nodes[0]) &&
      !hasComments(g.nodes[1].nodes[0]) &&
      calleeOk(word(g.nodes[1].nodes[0]))
    ) {
      const inner = g.nodes[1]
      const kids = inner.nodes.slice(1)
      const args = kids.filter(kid => !MODIFIER.has(headOf(kid) ?? '') && headOf(kid) !== 'bind')
      const noHookNote = !kids.some(kid => headOf(kid) === 'hook' || headOf(kid) === 'note')
      const parenOk = canParenCall(kids)

      if (args.length > 0 && noHookNote && (ctx !== 'call-arg' || parenOk)) {
        this.count.call++
        const callee = parenOk ? withParen(promoted(inner.nodes[0]!)) : promoted(inner.nodes[0]!)
        g = group(inner, [callee, ...kids])
        head = word(g.nodes[0])
      }
    }

    // call: `call f, a, b` with an argument -> `f(a, b)` (or `f ...` when carrying `bind`/modifiers outside call-arg)
    if (
      head === 'call' &&
      g.nodes.length > 2 &&
      !isOptional(g.nodes[1]) &&
      !hasComments(g.nodes[1]) &&
      calleeOk(word(g.nodes[1]))
    ) {
      // a `bind` is not an argument here: the mill reads a bare head as a call only with at least one PLAIN
      // argument, so `call is-minimum / bind a, x / bind b, y` keeps its `call` (log.term lost both, and its
      // task its return value, when it was dropped)
      const kids = g.nodes.slice(2)
      const args = kids.filter(kid => !MODIFIER.has(headOf(kid) ?? '') && headOf(kid) !== 'bind')
      const noHookNote = !kids.some(kid => headOf(kid) === 'hook' || headOf(kid) === 'note')
      const parenOk = canParenCall(kids)

      if (args.length > 0 && noHookNote && (ctx !== 'call-arg' || parenOk)) {
        this.count.call++
        const callee = parenOk ? withParen(promoted(g.nodes[1]!)) : promoted(g.nodes[1]!)
        g = group(g, [callee, ...kids])
        head = word(g.nodes[0])
      }
    }

    const callLike = head !== undefined && head !== 'call' && !RESERVED.has(head.split('.')[0]!)

    // bind: `bind k, V` under a call -> `k V`. OFF unless asked: whether a label is legal depends on the callee
    // having a signature, which a converter reading one file cannot know. On a receiver method (`call push /
    // bind list, xs / bind item, x`) a `bind` is documentation, and the same label as a property head is refused
    // by design, so converting it turned 9 of zone's files into errors.
    if (LABELS && (callLike || head === 'call')) {
      g = group(
        g,
        g.nodes.map((kid, i) => {
          if (i === 0 || kid.kind !== 'group' || headOf(kid) !== 'bind' || kid.nodes.length !== 3) {
            return kid
          }

          const label = word(kid.nodes[1])

          if (!plainWord(label) || RESERVED.has(label!)) {
            return kid
          }

          this.count.bind++
          return group(kid, [promoted(kid.nodes[1]!), kid.nodes[2]!])
        }),
      )
    }

    // walk: `walk list, S` / `hook next` / take + body -> `walk S` / take + body
    if (head === 'walk') {
      return this.walk(g)
    }

    // arm: `hook hold` / `hook miss` under a fork -> `hold` / `miss`
    if (head === 'fork') {
      return this.fork(g)
    }

    // sift: scrutinee is a value, `case` arms keep their variant name and convert their body, `hook hold`/`hook miss` -> `hold`/`miss`
    if (head === 'sift') {
      return this.sift(g)
    }

    // `back sift <v>` / `save x, sift <v>` carry `case` / `hook miss` arms directly under `back` / `save`
    if (head === 'back' && headOf(g.nodes[1]) === 'sift') {
      return this.matchCarrier(g, 1)
    }

    if (head === 'save' && headOf(g.nodes[2]) === 'sift') {
      return this.matchCarrier(g, 2)
    }

    return group(g, g.nodes.map((kid, i) => (i === 0 ? kid : this.node(kid, this.childCtx(head, g, i)))))
  }

  childCtx(head: string | undefined, g: GroupNode, i: number): Ctx {
    if (head === undefined) {
      return 'other'
    }

    if (BODY.has(head)) {
      return 'statement'
    }

    switch (head) {
      case 'hook': {
        const name = word(g.nodes[1])
        return name === 'test' ? 'value' : name === undefined ? 'other' : 'statement'
      }
      case 'save':
      case 'host':
      case 'bind':
      case 'want':
        return i >= 2 ? 'value' : 'other'
      case 'back':
      case 'send':
      case 'make':
        return 'value'
      case 'call':
        return 'call-arg'
      case 'form':
        return 'other'
    }

    return RESERVED.has(head.split('.')[0]!) ? 'other' : 'call-arg'
  }

  // convert one arm of a `fork` or `sift` (`hook hold`/`hook miss`, bare `hold`/`miss`, `case`)
  arm(kid: GroupNode): GroupNode {
    const head = headOf(kid)

    if (head === 'hook') {
      const name = word(kid.nodes[1])

      if ((name === 'hold' || name === 'miss') && !hasComments(kid) && !hasComments(kid.nodes[1])) {
        this.count.arm++
        return this.body(group(kid, [promoted(kid.nodes[1]!), ...kid.nodes.slice(2)]), 1)
      }

      return this.body(kid, 2, name === 'test')
    }

    if (head === 'case') {
      return this.body(kid, 2)
    }

    if (head === 'hold' || head === 'miss') {
      return this.body(kid, 1)
    }

    return this.node(kid, 'value') as GroupNode
  }

  // a fork's own children: its mode word, its condition (a value) and its arms (bodies)
  fork(g: GroupNode): GroupNode {
    return group(
      g,
      g.nodes.map((kid, i) => {
        if (i === 0 || kid.kind !== 'group') {
          return kid
        }

        const head = headOf(kid)

        if (head === 'hook' || head === 'case' || head === 'hold' || head === 'miss') {
          return this.arm(kid)
        }

        return this.node(kid, 'value')
      }),
    )
  }

  // a sift's own children: its scrutinee (i=1, a value) and its arms (`case`, `hook hold`/`hook miss`, bare `hold`/`miss`)
  sift(g: GroupNode): GroupNode {
    return group(
      g,
      g.nodes.map((kid, i) => {
        if (i === 0) {
          return kid
        }

        if (i === 1) {
          return this.node(kid, 'value')
        }

        if (kid.kind !== 'group') {
          return kid
        }

        const head = headOf(kid)

        if (head === 'hook' || head === 'case' || head === 'hold' || head === 'miss') {
          return this.arm(kid)
        }

        return this.node(kid, 'value')
      }),
    )
  }

  // `back sift <v>` / `save x, sift <v>`: convert the `sift` child at `siftAt` and any sibling match arms after it
  matchCarrier(g: GroupNode, siftAt: number): GroupNode {
    return group(
      g,
      g.nodes.map((kid, i) => {
        if (i < siftAt) {
          return kid
        }

        if (i === siftAt) {
          return this.node(kid, 'value')
        }

        if (kid.kind !== 'group') {
          return kid
        }

        const head = headOf(kid)

        if (head === 'hook' || head === 'case' || head === 'hold' || head === 'miss') {
          return this.arm(kid)
        }

        return this.node(kid, 'value')
      }),
    )
  }

  // a body: children from `from` on are statements, except a `hook test` whose first one is its condition
  body(g: GroupNode, from: number, test = false): GroupNode {
    return group(
      g,
      g.nodes.map((kid, i) => {
        if (i < from) {
          return kid
        }

        return this.node(kid, test && i === from ? 'value' : 'statement')
      }),
    )
  }

  walk(g: GroupNode): GroupNode {
    const [, mode, sequence, ...rest] = g.nodes
    const next = rest.length === 1 ? rest[0] : undefined

    if (
      word(mode) === 'list' &&
      sequence !== undefined &&
      next?.kind === 'group' &&
      headOf(next) === 'hook' &&
      word(next.nodes[1]) === 'next' &&
      !hasComments(next)
    ) {
      const seq = this.node(sequence, 'value')
      const seqWord = word(seq as Node)

      // a sequence spelled with a mode's own name keeps the mode, which is how lean-0023 tells the two apart
      if (seqWord !== 'list' && seqWord !== 'size' && seqWord !== 'test') {
        this.count.walk++

        return group(g, [
          g.nodes[0]!,
          seq,
          ...next.nodes.slice(2).map(kid => this.node(kid, headOf(kid) === 'take' ? 'other' : 'statement')),
        ])
      }
    }

    // any other walk: its bounds are values and its `hook` children are bodies
    return group(
      g,
      g.nodes.map((kid, i) => {
        if (i === 0 || kid.kind !== 'group') {
          return kid
        }

        if (headOf(kid) === 'hook') {
          return this.body(kid, 2, word(kid.nodes[1]) === 'test')
        }

        return this.node(kid, 'value')
      }),
    )
  }

  // one top-level group, and whether any rule fired inside it
  top(g: GroupNode): { node: GroupNode; changed: boolean } {
    const before = Object.values(this.count).reduce((sum, n) => sum + n, 0)
    const out = this.group(g, 'other')
    const after = Object.values(this.count).reduce((sum, n) => sum + n, 0)

    return { node: out.kind === 'group' ? out : g, changed: after > before }
  }
}

// heads whose children are a BODY and read badly collapsed onto one line, beyond the formatter's own set: a fork's
// arms once the `hook` is gone, and an exception handler. `halt take, take(error), log-fail(...)` is the same tree as
// the stacked form and nobody would write it.
const STACK = new Set(['hold', 'miss', 'halt'])

const LAYOUT_OPTIONS: LayoutOptions = {
  wrap: { form: 'some', value: false },
  stack: [...STACK],
  calls: { form: 'none' },
  lean: { form: 'some', value: true },
  role: { form: 'none' },
  dialect: { form: 'none' },
}

// the first source line (0-based) a top-level group occupies, its leading comments included
function startLine(g: GroupNode): number | undefined {
  const comment = firstCommentLine(g) ?? firstCommentLine(g.nodes[0])
  const head = g.nodes[0]
  const token =
    head?.kind === 'name'
      ? head.parts.find(part => part.kind === 'chunk')
      : head && 'span' in head
        ? head
        : undefined
  const line = token && 'span' in token ? token.span.start.line : undefined

  return comment ?? line
}

// THE OUTPUT KEEPS WHAT IT DID NOT CHANGE. A top-level group no rule fired in is copied from the source exactly as
// written, so a converted file's diff is the lines concise changed and nothing else: no formatter opinion on a `dock`
// block, a signature, or a comment. Only a group with a rewrite inside it is printed by the formatter, which is
// what guarantees that group re-reads as the tree the rules built.
//
// IT NEVER TURNS CODE INTO DATA. A file whose top level is only `host` constants is CODE while each value says
// `text '...'` or `code 10`, and becomes a DATA file (the content rule in compile/host-data.term, `isDataFile`) the
// moment those heads go, which compiles to a JSON module instead: the stdlib's eight `native/*/shared.term` files did
// exactly that (`pnpm term:lean-equal`, 2026-10-02). Where no role says otherwise the content rule is what a build
// applies, so the conversion runs again holding back `text` and `code` literals, and if the file would still flip it
// is left as it is.
export function toLean(source: { file: string; text: string }): Converted {
  const first = convert(source, false, false)

  if (!first.ok || isDataFile(source) || !isDataFile({ file: source.file, text: first.text })) {
    return first
  }

  const kept = convert(source, true, true)

  if (kept.ok && !isDataFile({ file: source.file, text: kept.text })) {
    return kept
  }

  return { ok: true, text: source.text, count: new Converter().count }
}

function convert(source: { file: string; text: string }, keepText: boolean, keepCode: boolean): Converted {
  const parsed = parse(source)
  const converter = new Converter(keepText, keepCode)

  if (!parsed.ok) {
    return { ok: false, text: source.text, count: converter.count, reason: 'does not parse' }
  }

  const lines = source.text.split('\n')
  const groups = parsed.tree.nodes.filter((n): n is GroupNode => n.kind === 'group')
  const starts = groups.map(startLine)

  // without a line for every group the source cannot be sliced, so the whole file goes through the formatter
  if (starts.some(line => line === undefined)) {
    const tree: RootNode = { ...parsed.tree, nodes: groups.map(g => converter.top(g).node) }
    return { ok: true, text: formatTree(tree, LAYOUT_OPTIONS), count: converter.count }
  }

  const parts: string[] = []

  groups.forEach((g, i) => {
    const { node, changed } = converter.top(g)
    // span lines are 0-based
    const from = starts[i]!
    const to = i + 1 < groups.length ? starts[i + 1]! : lines.length

    if (changed) {
      parts.push(formatTree({ kind: 'root', nodes: [node] }, LAYOUT_OPTIONS).trimEnd())
    } else {
      parts.push(lines.slice(from, to).join('\n').trimEnd())
    }
  })

  return { ok: true, text: `${parts.join('\n\n')}\n`, count: converter.count }
}

const SKIP_DIRS = new Set(['node_modules', 'host', '.base', 'tmp', 'link', 'target', '.build'])
const SKIP_FILES = new Set([
  'draft.term',
  'draft.tree',
  'role.term',
  'role.tree',
  'deck.term',
  'deck.tree',
  'mine.term',
  'mine.tree',
  'mint.term',
  'mint.tree',
])

function collectTermFiles(dir: string, out: string[]): void {
  if (!existsSync(dir)) {
    return
  }

  if (existsSync(join(dir, 'draft.term')) || existsSync(join(dir, 'draft.tree'))) {
    return
  }

  for (const name of readdirSync(dir).sort()) {
    if (SKIP_DIRS.has(name) || name.endsWith('-cache')) {
      continue
    }

    const full = join(dir, name)
    const stat = lstatSync(full)

    if (stat.isSymbolicLink()) {
      continue
    }

    if (stat.isDirectory()) {
      collectTermFiles(full, out)
    } else if (name.endsWith('.term') && !SKIP_FILES.has(name)) {
      out.push(full)
    }
  }
}

function formatCounts(count: Record<Rule, number>): string {
  return Object.entries(count)
    .filter(([, n]) => n > 0)
    .map(([rule, n]) => `${rule} ${n}`)
    .join(', ')
}

function main(): void {
  const argv = process.argv.slice(2)
  const commit = argv.includes('--commit')
  const dirs: string[] = []
  const positional: string[] = []
  const skipPatterns: string[] = []

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!

    if (arg === '--dir') {
      const value = argv[++i]

      if (!value) {
        console.error('term lean-convert: --dir requires a path')
        process.exit(2)
      }

      dirs.push(value)
    } else if (arg === '--skip') {
      const value = argv[++i]

      if (!value) {
        console.error('term lean-convert: --skip requires a comma-separated list')
        process.exit(2)
      }

      for (const item of value.split(',')) {
        const trimmed = item.trim()

        if (trimmed) {
          skipPatterns.push(trimmed)
        }
      }
    } else if (arg.startsWith('--')) {
      continue
    } else {
      positional.push(arg)
    }
  }

  if (dirs.length === 0 && positional.length === 0) {
    console.error('usage: pnpm term:lean-convert <file.term...> [--dir <dir>] [--skip a,b] [--commit] [--labels]')
    process.exit(2)
  }

  // single file mode: keep exact original stdout/stderr contract
  if (dirs.length === 0 && positional.length === 1 && existsSync(positional[0]!) && !lstatSync(positional[0]!).isDirectory()) {
    const file = positional[0]!

    if (skipPatterns.some(pattern => file.includes(pattern))) {
      console.error(`term lean-convert: skipped ${file}`)
      return
    }

    const text = readFileSync(file, 'utf8')
    const out = toLean({ file, text })

    if (!out.ok) {
      console.error(`term lean-convert: ${file} ${out.reason}`)
      process.exit(1)
    }

    const counts = formatCounts(out.count)

    if (commit) {
      writeFileSync(file, out.text)
      console.error(`term lean-convert: wrote ${file} (${counts || 'no change'})`)
      return
    }

    process.stdout.write(out.text)
    console.error(`term lean-convert: ${counts || 'no change'}, ${text.split('\n').length} -> ${out.text.split('\n').length} lines`)
    return
  }

  // batch mode: multiple files and/or directories
  const rawFiles: string[] = []

  for (const target of [...positional, ...dirs]) {
    if (!existsSync(target)) {
      console.error(`term lean-convert: missing path ${target}`)
      process.exit(2)
    }

    if (lstatSync(target).isDirectory()) {
      collectTermFiles(target, rawFiles)
    } else {
      rawFiles.push(target)
    }
  }

  const files = [...new Set(rawFiles)].filter(file => !skipPatterns.some(pattern => file.includes(pattern)))
  const total: Record<Rule, number> = { text: 0, code: 0, read: 0, back: 0, call: 0, bind: 0, arm: 0, walk: 0 }
  let changed = 0
  let unchanged = 0
  let skipped = 0
  let failed = 0

  for (const file of files) {
    const text = readFileSync(file, 'utf8')

    if (/^(mark|note) (draft|base)\s*$/m.test(text.slice(0, 2000)) || /^(mine|mint)\b/m.test(text.slice(0, 2000))) {
      skipped++
      continue
    }

    const out = toLean({ file, text })

    if (!out.ok) {
      failed++
      console.error(`term lean-convert: FAIL ${file} (${out.reason})`)
      continue
    }

    const rulesFired = Object.values(out.count).reduce((sum, n) => sum + n, 0)

    if (rulesFired === 0 || out.text === text) {
      unchanged++
      continue
    }

    changed++

    for (const [rule, n] of Object.entries(out.count) as [Rule, number][]) {
      total[rule] += n
    }

    const counts = formatCounts(out.count)

    if (commit) {
      writeFileSync(file, out.text)
      console.error(`term lean-convert: wrote ${file} (${counts})`)
    } else {
      console.error(`term lean-convert: would change ${file} (${counts})`)
    }
  }

  const summary = formatCounts(total)
  console.log(
    `term lean-convert: ${files.length} files, ${changed} ${commit ? 'written' : 'changed'}, ${unchanged} unchanged, ${skipped} skipped, ${failed} failed${summary ? ` (${summary})` : ''}`,
  )

  if (failed > 0) {
    process.exit(1)
  }
}

if (process.argv[1]?.endsWith('lean-convert.ts')) {
  main()
}
