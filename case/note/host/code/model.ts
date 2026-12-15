import { charCount, contains, split, toLowerCase, trim } from "../deck/term/base/code/text"
import { fromNumbers, fromTexts, orderingIsEqual } from "../deck/term/base/code/ordering"
import { listJoin, sort } from "../deck/term/base/code/list"
import type { Maybe } from "../deck/term/base/code/maybe"
import type { Ordering } from "../deck/term/base/code/ordering"

import { __termIntStop, __termReadPast } from "../deck/term/runtime"

const __termVariantMedium = Object.freeze({ form: "medium" as const })

const __termVariantOpen = Object.freeze({ form: "open" as const })

const __termVariantLow = Object.freeze({ form: "low" as const })

const __termVariantHigh = Object.freeze({ form: "high" as const })

const __termVariantUrgent = Object.freeze({ form: "urgent" as const })

const __termVariantNone = Object.freeze({ form: "none" as const })

const __termVariantDone = Object.freeze({ form: "done" as const })

const __termVariantArchived = Object.freeze({ form: "archived" as const })

const __termVariantGreater = Object.freeze({ form: "greater" as const })

const __termVariantLess = Object.freeze({ form: "less" as const })

export type Priority =
  | { form: "low" }
  | { form: "medium" }
  | { form: "high" }
  | { form: "urgent" }

export type Status =
  | { form: "open" }
  | { form: "done" }
  | { form: "archived" }

export interface Todo {
  id: number
  title: string
  notes: string
  project: string
  priority: Priority
  status: Status
  due: string
  tags: string[]
  createdAt: string
  updatedAt: string
}

export interface TodoFilter {
  status: string
  project: string
  priority: string
  tag: string
  query: string
  sort: string
}

export interface TodoStats {
  total: number
  open: number
  done: number
  archived: number
  urgentOpen: number
  highOpen: number
}

export function isOpen(item: Todo): boolean {
  if (item.status.form === "open") {
    return true
  } else {
    return false
  }
}

export function isDone(item: Todo): boolean {
  if (item.status.form === "done") {
    return true
  } else {
    return false
  }
}

export function isArchived(item: Todo): boolean {
  if (item.status.form === "archived") {
    return true
  } else {
    return false
  }
}

export function makeTodo(
  id: number,
  title: string,
  notes: string,
  project: string,
  itemPriority: Priority,
  itemStatus: Status,
  due: string,
  tags: string[],
  createdAt: string,
  updatedAt: string,
): Todo {
  return {
    id: id,
    title: title,
    notes: notes,
    project: project,
    priority: itemPriority,
    status: itemStatus,
    due: due,
    tags: tags,
    createdAt: createdAt,
    updatedAt: updatedAt,
  }
}

export function newTodo(id: number, title: string, stamp: string): Todo {
  const emptyTags: string[] = ([] as string[])
  return makeTodo(
    id,
    title,
    "",
    "",
    __termVariantMedium,
    __termVariantOpen,
    "",
    emptyTags,
    stamp,
    stamp,
  )
}

export function makeEmptyFilter(): TodoFilter {
  return { status: "all", project: "", priority: "", tag: "", query: "", sort: "priority" }
}

export function priorityRank(value: Priority): number {
  if (value.form === "urgent") {
    return 4
  } else if (value.form === "high") {
    return 3
  } else if (value.form === "medium") {
    return 2
  } else {
    return 1
  }
}

export function statusRank(value: Status): number {
  if (value.form === "open") {
    return 0
  } else if (value.form === "done") {
    return 1
  } else {
    return 2
  }
}

export function formatPriority(value: Priority): string {
  if (value.form === "low") {
    return "low"
  } else if (value.form === "medium") {
    return "medium"
  } else if (value.form === "high") {
    return "high"
  } else {
    return "urgent"
  }
}

export function tryParsePriority(raw: string): Maybe<Priority> {
  const clean: string = toLowerCase(trim(raw))
  if (clean === "low") {
    return { form: "some", value: __termVariantLow }
  }
  if (clean === "medium") {
    return { form: "some", value: __termVariantMedium }
  }
  if (clean === "high") {
    return { form: "some", value: __termVariantHigh }
  }
  if (clean === "urgent") {
    return { form: "some", value: __termVariantUrgent }
  }
  return __termVariantNone
}

export function parsePriority(raw: string, fallback: Priority): Priority {
  ;{
    const __at1 = tryParsePriority(raw)
    if (__at1.form === "some") {
    const value = __at1.value
    return value
  } else {
    return fallback
  }
  }
}

export function formatStatus(value: Status): string {
  if (value.form === "open") {
    return "open"
  } else if (value.form === "done") {
    return "done"
  } else {
    return "archived"
  }
}

export function tryParseStatus(raw: string): Maybe<Status> {
  const clean: string = toLowerCase(trim(raw))
  if (clean === "open") {
    return { form: "some", value: __termVariantOpen }
  }
  if (clean === "done") {
    return { form: "some", value: __termVariantDone }
  }
  if (clean === "archived") {
    return { form: "some", value: __termVariantArchived }
  }
  return __termVariantNone
}

export function parseStatus(raw: string, fallback: Status): Status {
  ;{
    const __at1 = tryParseStatus(raw)
    if (__at1.form === "some") {
    const value = __at1.value
    return value
  } else {
    return fallback
  }
  }
}

export function flipStatus(value: Status): Status {
  if (value.form === "open") {
    return __termVariantDone
  } else if (value.form === "done") {
    return __termVariantOpen
  } else {
    return __termVariantOpen
  }
}

export function normalizeTitle(raw: string): string {
  return trim(raw)
}

export function validateTitle(raw: string): boolean {
  const clean: string = trim(raw)
  const count: number = charCount(clean)
  return count > 0 && count <= 240
}

export function pushUniqueTag(out: string[], raw: string): string[] {
  const clean: string = trim(raw)
  if (clean !== "") {
    let seen: boolean = false
    for (const kept of out) {
      if (toLowerCase(kept) === toLowerCase(clean)) {
        seen = true
      }
    }
    if (!seen) {
      out.push(clean)
    }
  }
  return out
}

export function cloneTags(source: string[]): string[] {
  let out: string[] = ([] as string[])
  for (const tag of source) {
    out = pushUniqueTag(out, tag)
  }
  return out
}

export function parseTags(raw: string): string[] {
  let out: string[] = ([] as string[])
  for (const piece of split(raw, ",")) {
    out = pushUniqueTag(out, piece)
  }
  return out
}

export function hasTag(item: Todo, wanted: string): boolean {
  const needle: string = toLowerCase(trim(wanted))
  if (needle === "") {
    return true
  }
  for (const tag of item.tags) {
    if (toLowerCase(trim(tag)) === needle) {
      return true
    }
  }
  return false
}

export function matchesQuery(item: Todo, rawQuery: string): boolean {
  const needle: string = toLowerCase(trim(rawQuery))
  if (needle === "") {
    return true
  }
  if (contains(toLowerCase(item.title), needle)) {
    return true
  }
  if (contains(toLowerCase(item.notes), needle)) {
    return true
  }
  if (contains(toLowerCase(item.project), needle)) {
    return true
  }
  for (const tag of item.tags) {
    if (contains(toLowerCase(tag), needle)) {
      return true
    }
  }
  return false
}

export function matchesFilter(item: Todo, filter: TodoFilter): boolean {
  const wantStatus: string = toLowerCase(trim(filter.status))
  if (wantStatus !== "" && wantStatus !== "all") {
    if (formatStatus(item.status) !== wantStatus) {
      return false
    }
  }
  const wantProject: string = trim(filter.project)
  if (wantProject !== "") {
    const itemProject: string = toLowerCase(trim(item.project))
    if (itemProject !== toLowerCase(wantProject)) {
      return false
    }
  }
  const wantPriority: string = toLowerCase(trim(filter.priority))
  if (wantPriority !== "") {
    if (formatPriority(item.priority) !== wantPriority) {
      return false
    }
  }
  if (!hasTag(item, filter.tag)) {
    return false
  }
  return matchesQuery(item, filter.query)
}

export function compareByPriority(left: Todo, right: Todo): Ordering {
  const statusOrder: Ordering = fromNumbers(statusRank(left.status), statusRank(right.status))
  if (!orderingIsEqual(statusOrder)) {
    return statusOrder
  }
  const priorityOrder: Ordering = fromNumbers(
    priorityRank(right.priority),
    priorityRank(left.priority),
  )
  if (!orderingIsEqual(priorityOrder)) {
    return priorityOrder
  }
  return fromNumbers(left.id, right.id)
}

export function compareByDue(left: Todo, right: Todo): Ordering {
  const leftDue: string = trim(left.due)
  const rightDue: string = trim(right.due)
  if (leftDue === "" && rightDue !== "") {
    return __termVariantGreater
  }
  if (leftDue !== "" && rightDue === "") {
    return __termVariantLess
  }
  if (leftDue !== rightDue) {
    return fromTexts(leftDue, rightDue)
  }
  return compareByPriority(left, right)
}

export function compareByTitle(left: Todo, right: Todo): Ordering {
  const leftTitle: string = toLowerCase(left.title)
  const rightTitle: string = toLowerCase(right.title)
  const titleOrder: Ordering = fromTexts(leftTitle, rightTitle)
  if (!orderingIsEqual(titleOrder)) {
    return titleOrder
  }
  return fromNumbers(left.id, right.id)
}

export function compareByNewest(left: Todo, right: Todo): Ordering {
  return fromNumbers(right.id, left.id)
}

export function compareById(left: Todo, right: Todo): Ordering {
  return fromNumbers(left.id, right.id)
}

export function filterAndSortTodos(items: Todo[], filter: TodoFilter): Todo[] {
  const matched: Todo[] = ([] as Todo[])
  for (const item of items) {
    if (matchesFilter(item, filter)) {
      matched.push(item)
    }
  }
  const sortMode: string = toLowerCase(trim(filter.sort))
  if (sortMode === "due") {
    return sort(matched, compareByDue)
  }
  if (sortMode === "title") {
    return sort(matched, compareByTitle)
  }
  if (sortMode === "newest") {
    return sort(matched, compareByNewest)
  }
  if (sortMode === "id") {
    return sort(matched, compareById)
  }
  return sort(matched, compareByPriority)
}

export function computeStats(items: Todo[]): TodoStats {
  const total: number = items.length
  let openCount: number = 0
  let doneCount: number = 0
  let archivedCount: number = 0
  let urgentOpen: number = 0
  let highOpen: number = 0
  for (const item of items) {
    if (item.status.form === "open") {
      const __n0 = openCount + 1; if (
        !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
      ) __termIntStop(__n0); openCount = __n0
      const rank: number = priorityRank(item.priority)
      if (rank === 4) {
        const __n1 = urgentOpen + 1; if (
          !(__n1 <= 9007199254740991 && __n1 >= -9007199254740991)
        ) __termIntStop(__n1); urgentOpen = __n1
      }
      if (rank === 3) {
        const __n2 = highOpen + 1; if (
          !(__n2 <= 9007199254740991 && __n2 >= -9007199254740991)
        ) __termIntStop(__n2); highOpen = __n2
      }
    } else if (item.status.form === "done") {
      const __n3 = doneCount + 1; if (
        !(__n3 <= 9007199254740991 && __n3 >= -9007199254740991)
      ) __termIntStop(__n3); doneCount = __n3
    } else {
      const __n4 = archivedCount + 1; if (
        !(__n4 <= 9007199254740991 && __n4 >= -9007199254740991)
      ) __termIntStop(__n4); archivedCount = __n4
    }
  }
  return {
    total: total,
    open: openCount,
    done: doneCount,
    archived: archivedCount,
    urgentOpen: urgentOpen,
    highOpen: highOpen,
  }
}

export function nextUpTitle(items: Todo[]): string {
  if (items.length > 0) {
    let bestRank: number = 0
    let bestTitle: string = "none"
    let at: number = 0
    while (at < items.length) {
      const item: Todo = (at >= 0 && at < items.length ? items[at]! : __termReadPast(items, at))
      if (isOpen(item)) {
        const rank: number = priorityRank(item.priority)
        if (rank > bestRank) {
          bestRank = rank
          bestTitle = item.title
        }
      }
      at = at + 1
    }
    return bestTitle
  }
  return "none"
}

export function formatTodo(item: Todo): string {
  let badge: string = ""
  if (item.status.form === "open") {
    badge = " "
  } else if (item.status.form === "done") {
    badge = "x"
  } else {
    badge = "~"
  }
  const priorityLabel: string = formatPriority(item.priority)
  return `[${badge}] #${item.id} [${priorityLabel}] ${item.title}`
}

export function renderList(items: Todo[]): string {
  if (items.length === 0) {
    return "(empty)"
  }
  const lines: string[] = ([] as string[])
  for (const item of items) {
    lines.push(formatTodo(item))
  }
  return listJoin(lines, "\n")
}

export function todoPartitionCount(open: number, done: number, archived: number): number {
  if (open >= 0) {
    if (done >= 0) {
      if (archived >= 0) {
        // hold: verified at compile time
      }
    }
  }
  return open
}

export function addingGrowsList(total: number): number {
  if (total >= 0) {
    // hold: verified at compile time
  }
  return total
}

export function urgentBoundedByOpen(open: number, urgent: number): number {
  if (open >= 0) {
    if (urgent >= 0) {
      if (urgent <= open) {
        // hold: verified at compile time
      }
    }
  }
  return open
}

export function priorityRankBounds(rank: number): number {
  if (rank >= 1) {
    if (rank <= 4) {
      // hold: verified at compile time
    }
  }
  return rank
}
