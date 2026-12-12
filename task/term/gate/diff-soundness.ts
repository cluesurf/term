// Pure differential-testing comparison and shard-validation helpers shared by
// task/term/separate-diff.ts, task/term/roll-fast.ts, and test/harness/soundness.test.ts.

import path from 'node:path'

export type RawDiagnostic = {
  message: string
  file?: string
  name?: string
  code?: string
  line?: number
  column?: number
  startLine?: number
  startCol?: number
  startColumn?: number
  endLine?: number
  endCol?: number
  endColumn?: number
}

export type Answer = {
  ok: boolean
  diagnostics?: RawDiagnostic[]
  warnings?: RawDiagnostic[]
}

export type ComparableDiagnostic = {
  kind: 'error' | 'warning'
  code: string
  file: string
  startLine: number
  startColumn: number
  endLine: number
  endColumn: number
  message: string
}

export type ComparableOutcome =
  | { kind: 'ok'; diagnostics: ComparableDiagnostic[] }
  | { kind: 'refused'; diagnostics: ComparableDiagnostic[] }
  | { kind: 'crash'; crash: string; diagnostics: ComparableDiagnostic[] }

export type FourWayComparison = {
  ok: boolean
  crashed: boolean
  reasons: string[]
}

export type RollOutcome =
  | { ok: true; value: unknown }
  | { ok: false; error: string }

export type RollComparison = {
  agreed: boolean
  reason?: string
  firstDiffLine?: number
  fullLine?: string
  fastLine?: string
}

export function parseShardSpecification(
  raw: string,
): { ok: true; shardAt: number; shardOf: number } | { ok: false; reason: string } {
  const trimmed = raw.trim()
  const parts = trimmed.split('/')
  if (parts.length !== 2 || parts[0] === '' || parts[1] === '') {
    return { ok: false, reason: `invalid shard specification "${raw}" (expected k/n)` }
  }
  const shardAt = Number(parts[0])
  const shardOf = Number(parts[1])
  if (!Number.isInteger(shardAt) || !Number.isInteger(shardOf) || shardOf < 1 || shardAt < 0 || shardAt >= shardOf) {
    return { ok: false, reason: `shard "${raw}" out of range (require 0 <= k < n and n >= 1)` }
  }
  return { ok: true, shardAt, shardOf }
}

function relativeDiagnosticFile(repositoryRoot: string, filePath?: string): string {
  if (!filePath) {
    return ''
  }
  const resolved = path.isAbsolute(filePath) ? filePath : path.resolve(repositoryRoot, filePath)
  return path.relative(repositoryRoot, resolved).replace(/\\/g, '/')
}

function diagnosticSortKey(item: ComparableDiagnostic): string {
  return JSON.stringify([
    item.kind,
    item.file,
    item.startLine,
    item.startColumn,
    item.endLine,
    item.endColumn,
    item.code,
    item.message,
  ])
}

export function normalizeDiagnostic(
  repositoryRoot: string,
  kind: 'error' | 'warning',
  item: RawDiagnostic,
): ComparableDiagnostic {
  const startLine = Number(item.startLine ?? item.line ?? 0)
  const startColumn = Number(item.startColumn ?? item.startCol ?? item.column ?? 0)
  const endLine = Number(item.endLine ?? startLine)
  const endColumn = Number(item.endColumn ?? item.endCol ?? startColumn)
  return {
    kind,
    code: String(item.code ?? item.name ?? ''),
    file: relativeDiagnosticFile(repositoryRoot, item.file),
    startLine,
    startColumn,
    endLine,
    endColumn,
    message: String(item.message ?? ''),
  }
}

export function captureOutcome(repositoryRoot: string, file: string, run: () => Answer): ComparableOutcome {
  try {
    const result = run()
    const diagnostics = result.ok
      ? (result.warnings ?? [])
          .filter(warning => warning.file === file)
          .map(warning => normalizeDiagnostic(repositoryRoot, 'warning', warning))
      : (result.diagnostics ?? []).map(diagnostic => normalizeDiagnostic(repositoryRoot, 'error', diagnostic))
    // Preserve duplicates as a sorted multiset (never deduplicate with Set)
    diagnostics.sort((left, right) => diagnosticSortKey(left).localeCompare(diagnosticSortKey(right)))
    return { kind: result.ok ? 'ok' : 'refused', diagnostics }
  } catch (error) {
    const stack = String((error as Error)?.stack ?? error)
    return {
      kind: 'crash',
      crash: stack,
      diagnostics: [],
    }
  }
}

export function canonicalOutcome(outcome: ComparableOutcome): string {
  return JSON.stringify(outcome)
}

export function compareFourWayOutcomes(
  mergedCold: ComparableOutcome,
  mergedWarm: ComparableOutcome,
  separateCold: ComparableOutcome,
  separateWarm: ComparableOutcome,
): FourWayComparison {
  const reasons: string[] = []
  let crashed = false

  if (mergedCold.kind === 'crash') {
    crashed = true
    reasons.push(`merged cold crashed: ${mergedCold.crash.split('\n')[0]}`)
  }
  if (mergedWarm.kind === 'crash') {
    crashed = true
    reasons.push(`merged warm crashed: ${mergedWarm.crash.split('\n')[0]}`)
  }
  if (separateCold.kind === 'crash') {
    crashed = true
    reasons.push(`separate cold crashed: ${separateCold.crash.split('\n')[0]}`)
  }
  if (separateWarm.kind === 'crash') {
    crashed = true
    reasons.push(`separate warm crashed: ${separateWarm.crash.split('\n')[0]}`)
  }

  const mc = canonicalOutcome(mergedCold)
  const mw = canonicalOutcome(mergedWarm)
  const sc = canonicalOutcome(separateCold)
  const sw = canonicalOutcome(separateWarm)

  if (mc !== sc) {
    reasons.push('merged cold differed from separate cold')
  }
  if (mc !== mw) {
    reasons.push('merged cold differed from merged warm')
  }
  if (sc !== sw) {
    reasons.push('separate cold differed from separate warm')
  }
  if (mw !== sw) {
    reasons.push('merged warm differed from separate warm')
  }

  return {
    ok: !crashed && reasons.length === 0,
    crashed,
    reasons,
  }
}

function formatDiagnosticLine(item: ComparableDiagnostic): string {
  const location = item.startLine > 0 ? `${item.file}:${item.startLine}:${item.startColumn}` : item.file
  const code = item.code ? `[${item.code}] ` : ''
  const preview = item.message.length > 240 ? `${item.message.slice(0, 240)}...` : item.message
  return `${item.kind} ${location} ${code}${preview}`.trim()
}

export function formatOutcomeLines(outcome: ComparableOutcome): string[] {
  if (outcome.kind === 'crash') {
    return [`CRASH ${outcome.crash.split('\n').slice(0, 3).join(' | ')}`]
  }
  if (outcome.diagnostics.length === 0) {
    return [outcome.kind]
  }
  return outcome.diagnostics.map(formatDiagnosticLine)
}

export function compareRollOutcomes(fullOutcome: RollOutcome, fastOutcome: RollOutcome): RollComparison {
  // Never treat matching failures or crashes as agreement
  if (!fullOutcome.ok) {
    return { agreed: false, reason: `full roll failed: ${fullOutcome.error}` }
  }
  if (!fastOutcome.ok) {
    return { agreed: false, reason: `fast roll failed: ${fastOutcome.error}` }
  }
  const compactFull = JSON.stringify(fullOutcome.value)
  const compactFast = JSON.stringify(fastOutcome.value)
  if (compactFull === compactFast) {
    return { agreed: true }
  }
  const fullLines = JSON.stringify(fullOutcome.value, null, 1).split('\n')
  const fastLines = JSON.stringify(fastOutcome.value, null, 1).split('\n')
  const maxLength = Math.max(fullLines.length, fastLines.length)
  for (let index = 0; index < maxLength; index++) {
    if (fullLines[index] !== fastLines[index]) {
      return {
        agreed: false,
        firstDiffLine: index + 1,
        fullLine: fullLines[index] ?? '(missing)',
        fastLine: fastLines[index] ?? '(missing)',
      }
    }
  }
  return { agreed: false, reason: 'canonical JSON differed' }
}
