import { padLeft, toLowerCase, trim } from "../deck/term/base/code/text"
import { now } from "../deck/term/base/code/time"
import { fromDayNumber, quotient } from "../deck/term/base/code/plain-date"
import { arrayItem, arraySize, asNumber, asText, fromNumber, fromText as fromTextIn01, getField, isArray, isObject, isText, jsonKind, makeArray, makeObject, parse, pushItem, setField, stringify } from "../deck/term/base/code/json"
import { cloneTags, computeStats, filterAndSortTodos, flipStatus, formatPriority, formatStatus, isDone, makeTodo, normalizeTitle, parsePriority, parseStatus } from "./model"
import { directory } from "../deck/term/base/code/path"
import { makeFolder } from "../deck/term/base/code/file/create"
import { stringifyIndented } from "../deck/term/base/code/json/indent"
import { exists, read, writePath } from "../deck/term/base/code/file/blocking"
import { sort } from "../deck/term/base/code/list"
import { fromTexts } from "../deck/term/base/code/ordering"
import type { Priority, Status, Todo, TodoFilter, TodoStats } from "./model"
import type { PlainDate } from "../deck/term/base/code/plain-date"
import type { Maybe } from "../deck/term/base/code/maybe"

import {
  __termCaught,
  __termInt,
  __TermStop,
  __termIntStop,
  __termShare,
} from "../deck/term/runtime"

const __termVariantMedium = Object.freeze({ form: "medium" as const })

const __termVariantOpen = Object.freeze({ form: "open" as const })

const __termVariantNone = Object.freeze({ form: "none" as const })

const __termVariantArchived = Object.freeze({ form: "archived" as const })

export interface TodoStore {
  path: string
  nextId: number
  items: Todo[]
}

export interface TodoPatch {
  hasTitle: boolean
  title: string
  hasNotes: boolean
  notes: string
  hasProject: boolean
  project: string
  hasPriority: boolean
  priority: Priority
  hasStatus: boolean
  status: Status
  hasDue: boolean
  due: string
  hasTags: boolean
  tags: string[]
}

export type JsonResult =
  | { form: "ok"; value: any }
  | { form: "bad"; error: string }

export function makeEmptyPatch(): TodoPatch {
  const emptyTags: string[] = ([] as string[])
  return __termShare({
    hasTitle: false,
    title: "",
    hasNotes: false,
    notes: "",
    hasProject: false,
    project: "",
    hasPriority: false,
    priority: __termVariantMedium,
    hasStatus: false,
    status: __termVariantOpen,
    hasDue: false,
    due: "",
    hasTags: false,
    tags: emptyTags,
  })
}

export function makeStatusPatch(itemStatus: Status): TodoPatch {
  const patch: TodoPatch = makeEmptyPatch()
  patch.hasStatus = true
  patch.status = itemStatus
  return patch
}

export function padTwo(n: number): string {
  return padLeft(`${n}`, 2, "0")
}

export function padFour(n: number): string {
  return padLeft(`${n}`, 4, "0")
}

export function nowIso(): string {
  const millis: number = now()
  const totalSeconds: number = quotient(millis, 1000)
  const dayNumber: number = quotient(totalSeconds, 86400)
  const __n0 = totalSeconds - __termInt(dayNumber * 86400); if (
    !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
  ) __termIntStop(__n0); const daySeconds: number = __n0
  const hour: number = quotient(daySeconds, 3600)
  const __n1 = daySeconds - __termInt(hour * 3600); if (
    !(__n1 <= 9007199254740991 && __n1 >= -9007199254740991)
  ) __termIntStop(__n1); const remainingSeconds: number = __n1
  const minute: number = quotient(remainingSeconds, 60)
  const __n2 = remainingSeconds - __termInt(minute * 60); if (
    !(__n2 <= 9007199254740991 && __n2 >= -9007199254740991)
  ) __termIntStop(__n2); const second: number = __n2
  const date: PlainDate = fromDayNumber(dayNumber)
  const yearText: string = padFour(date.year)
  const monthText: string = padTwo(date.month)
  const dayText: string = padTwo(date.day)
  const hourText: string = padTwo(hour)
  const minuteText: string = padTwo(minute)
  const secondText: string = padTwo(second)
  const datePart: string = `${yearText}-${monthText}-${dayText}`
  const timePart: string = `${hourText}:${minuteText}:${secondText}`
  return `${datePart}T${timePart}Z`
}

export function tryParseJson(raw: string): JsonResult {
  try {
    const value: any = parse(raw)
    return { form: "ok", value: value }
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    return { form: "bad", error: problem.note }
  }
}

export function safeAsText(val: any, fallback: string): string {
  if (isText(val)) {
    try {
      return asText(val)
    } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
      const msg: string = problem.note
      if (msg !== "") {
        return fallback
      }
    }
  }
  return fallback
}

export function safeAsInt(val: any, fallback: number): number {
  if (jsonKind(val) === "number") {
    try {
      return Math.trunc(asNumber(val))
    } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
      const msg: string = problem.note
      if (msg !== "") {
        return fallback
      }
    }
  }
  return fallback
}

export function readFieldText(obj: any, key: string, fallback: string): string {
  return safeAsText(getField(obj, key), fallback)
}

export function readFieldInt(obj: any, key: string, fallback: number): number {
  return safeAsInt(getField(obj, key), fallback)
}

export function readFieldTags(obj: any, key: string): string[] {
  const rawTags: string[] = ([] as string[])
  const field: any = getField(obj, key)
  if (isArray(field)) {
    const size: number = arraySize(field)
    let at: number = 0
    while (at < size) {
      const elem: any = arrayItem(field, at)
      if (isText(elem)) {
        const piece: string = safeAsText(elem, "")
        rawTags.push(piece)
      }
      at = at + 1
    }
  }
  return cloneTags(rawTags)
}

export function todoToJson(item: Todo): any {
  const record: any = makeObject()
  setField(record, "id", fromNumber(item.id))
  setField(record, "title", fromTextIn01(item.title))
  setField(record, "notes", fromTextIn01(item.notes))
  setField(record, "project", fromTextIn01(item.project))
  setField(record, "priority", fromTextIn01(formatPriority(item.priority)))
  setField(record, "status", fromTextIn01(formatStatus(item.status)))
  setField(record, "due", fromTextIn01(item.due))
  const tagsArray: any = makeArray()
  for (const tag of item.tags) {
    pushItem(tagsArray, fromTextIn01(tag))
  }
  setField(record, "tags", tagsArray)
  setField(record, "created_at", fromTextIn01(item.createdAt))
  setField(record, "updated_at", fromTextIn01(item.updatedAt))
  return record
}

export function todosToJson(items: Todo[]): any {
  const itemsArray: any = makeArray()
  for (const item of items) {
    pushItem(itemsArray, todoToJson(item))
  }
  return itemsArray
}

export function statsToJson(stats: TodoStats, nextUp: string): any {
  const record: any = makeObject()
  setField(record, "total", fromNumber(stats.total))
  setField(record, "open", fromNumber(stats.open))
  setField(record, "done", fromNumber(stats.done))
  setField(record, "archived", fromNumber(stats.archived))
  setField(record, "urgent_open", fromNumber(stats.urgentOpen))
  setField(record, "high_open", fromNumber(stats.highOpen))
  setField(record, "next_up", fromTextIn01(nextUp))
  return record
}

export function projectsToJson(projects: string[]): any {
  const projectArray: any = makeArray()
  for (const name of projects) {
    pushItem(projectArray, fromTextIn01(name))
  }
  return projectArray
}

export function jsonToTodo(val: any): Maybe<Todo> {
  if (!isObject(val)) {
    return __termVariantNone
  }
  const id: number = readFieldInt(val, "id", 0)
  const rawTitle: string = readFieldText(val, "title", "")
  const title: string = normalizeTitle(rawTitle)
  if (id <= 0 || title === "") {
    return __termVariantNone
  }
  const notes: string = readFieldText(val, "notes", "")
  const rawProject: string = readFieldText(val, "project", "")
  const project: string = trim(rawProject)
  const priorityRaw: string = readFieldText(val, "priority", "medium")
  const itemPriority: Priority = parsePriority(priorityRaw, __termVariantMedium)
  const statusRaw: string = readFieldText(val, "status", "open")
  const itemStatus: Status = parseStatus(statusRaw, __termVariantOpen)
  const rawDue: string = readFieldText(val, "due", "")
  const due: string = trim(rawDue)
  const tags: string[] = readFieldTags(val, "tags")
  let createdAt: string = readFieldText(val, "created_at", "")
  if (createdAt === "") {
    createdAt = readFieldText(val, "createdAt", "")
  }
  let updatedAt: string = readFieldText(val, "updated_at", "")
  if (updatedAt === "") {
    updatedAt = readFieldText(val, "updatedAt", createdAt)
  }
  const item: Todo = makeTodo(
    id,
    title,
    notes,
    project,
    itemPriority,
    itemStatus,
    due,
    tags,
    createdAt,
    updatedAt,
  )
  return { form: "some", value: item }
}

export function storeToJson(store: TodoStore): any {
  const root: any = makeObject()
  setField(root, "next_id", fromNumber(store.nextId))
  setField(root, "items", todosToJson(store.items))
  return root
}

export function ensureParentFolder(path: string): boolean {
  const dir: string = directory(path)
  if (dir !== "" && dir !== ".") {
    try {
      makeFolder(dir)
    } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
      const msg: string = problem.note
      if (msg !== "") {
        return false
      }
    }
  }
  return true
}

export function formatStoreJson(doc: any): string {
  try {
    return stringifyIndented(doc, 2)
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    const msg: string = problem.note
    if (msg !== "") {
      return stringify(doc)
    }
  }
  return stringify(doc)
}

export function saveStore(store: TodoStore): boolean {
  if (!ensureParentFolder(store.path)) {
    return false
  }
  const formatted: string = formatStoreJson(storeToJson(store))
  return writePath(store.path, `${formatted}
`)
}

export function readFileSafe(path: string): string {
  try {
    return read(path)
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    const msg: string = problem.note
    if (msg !== "") {
      return ""
    }
  }
  return ""
}

export function pushParsedTodo(items: Todo[], elem: any, minNext: number): number {
  ;{
    const __at1 = jsonToTodo(elem)
    if (__at1.form === "some") {
    const item = __at1.value
    items.push(item)
    if (item.id >= minNext) {
      const __n3 = item.id + 1; if (
        !(__n3 <= 9007199254740991 && __n3 >= -9007199254740991)
      ) __termIntStop(__n3); return __n3
    }
    return minNext
  } else {
    return minNext
  }
  }
}

export function parseStoreContents(raw: string, items: Todo[]): number {
  let nextId: number = 1
  ;{
    const __at1 = tryParseJson(raw)
    if (__at1.form === "ok") {
    const value = __at1.value
    if (isObject(value)) {
      const savedNext: number = readFieldInt(value, "next_id", 1)
      if (savedNext > nextId) {
        nextId = savedNext
      }
      const arr: any = getField(value, "items")
      if (isArray(arr)) {
        const size: number = arraySize(arr)
        let at: number = 0
        while (at < size) {
          const elem: any = arrayItem(arr, at)
          nextId = pushParsedTodo(items, elem, nextId)
          at = at + 1
        }
      }
    }
    return nextId
  } else {
    const error = __at1.error
    if (error !== "") {
      return nextId
    }
    return nextId
  }
  }
}

export function loadStore(path: string): TodoStore {
  const items: Todo[] = ([] as Todo[])
  let nextId: number = 1
  if (exists(path)) {
    const raw: string = readFileSafe(path)
    if (trim(raw) !== "") {
      nextId = parseStoreContents(raw, items)
    }
  }
  return __termShare({ path: path, nextId: nextId, items: items })
}

export function createTodo(
  store: TodoStore,
  title: string,
  notes: string,
  project: string,
  itemPriority: Priority,
  due: string,
  tags: string[],
): Todo {
  const stamp: string = nowIso()
  const id: number = store.nextId
  store.nextId = __termInt(id + 1)
  const item: Todo = makeTodo(
    id,
    normalizeTitle(title),
    trim(notes),
    trim(project),
    itemPriority,
    __termVariantOpen,
    trim(due),
    cloneTags(tags),
    stamp,
    stamp,
  )
  store.items.push(item)
  saveStore(store)
  return item
}

export function getTodo(store: TodoStore, id: number): Maybe<Todo> {
  for (const item of store.items) {
    if (item.id === id) {
      return { form: "some", value: item }
    }
  }
  return __termVariantNone
}

export function listTodos(store: TodoStore, filter: TodoFilter): Todo[] {
  return filterAndSortTodos(store.items, filter)
}

export function applyTodoPatch(existing: Todo, patch: TodoPatch, stamp: string): Todo {
  let nextTitle: string = existing.title
  if (patch.hasTitle) {
    nextTitle = normalizeTitle(patch.title)
  }
  let nextNotes: string = existing.notes
  if (patch.hasNotes) {
    nextNotes = trim(patch.notes)
  }
  let nextProject: string = existing.project
  if (patch.hasProject) {
    nextProject = trim(patch.project)
  }
  let nextPriority: Priority = existing.priority
  if (patch.hasPriority) {
    nextPriority = patch.priority
  }
  let nextStatus: Status = existing.status
  if (patch.hasStatus) {
    nextStatus = patch.status
  }
  let nextDue: string = existing.due
  if (patch.hasDue) {
    nextDue = trim(patch.due)
  }
  let nextTags: string[] = existing.tags
  if (patch.hasTags) {
    nextTags = cloneTags(patch.tags)
  }
  return makeTodo(
    existing.id,
    nextTitle,
    nextNotes,
    nextProject,
    nextPriority,
    nextStatus,
    nextDue,
    nextTags,
    existing.createdAt,
    stamp,
  )
}

export function updateTodo(store: TodoStore, id: number, patch: TodoPatch): Maybe<Todo> {
  const out: Todo[] = ([] as Todo[])
  let updated: Maybe<Todo> = __termVariantNone
  const stamp: string = nowIso()
  for (const item of store.items) {
    if (item.id === id) {
      const next: Todo = applyTodoPatch(item, patch, stamp)
      out.push(next)
      updated = { form: "some", value: next }
    } else {
      out.push(item)
    }
  }
  if (updated.form === "some") {
    const value = updated.value
    store.items = out
    saveStore(store)
    return { form: "some", value: value }
  } else {
    return __termVariantNone
  }
}

export function toggleTodo(store: TodoStore, id: number): Maybe<Todo> {
  const out: Todo[] = ([] as Todo[])
  let toggled: Maybe<Todo> = __termVariantNone
  const stamp: string = nowIso()
  for (const item of store.items) {
    if (item.id === id) {
      const next: Todo = makeTodo(
        item.id,
        item.title,
        item.notes,
        item.project,
        item.priority,
        flipStatus(item.status),
        item.due,
        item.tags,
        item.createdAt,
        stamp,
      )
      out.push(next)
      toggled = { form: "some", value: next }
    } else {
      out.push(item)
    }
  }
  if (toggled.form === "some") {
    const value = toggled.value
    store.items = out
    saveStore(store)
    return { form: "some", value: value }
  } else {
    return __termVariantNone
  }
}

export function archiveTodo(store: TodoStore, id: number): Maybe<Todo> {
  return updateTodo(store, id, makeStatusPatch(__termVariantArchived))
}

export function deleteTodo(store: TodoStore, id: number): boolean {
  const out: Todo[] = ([] as Todo[])
  let removed: boolean = false
  for (const item of store.items) {
    if (item.id === id) {
      removed = true
    } else {
      out.push(item)
    }
  }
  if (removed) {
    store.items = out
    saveStore(store)
  }
  return removed
}

export function clearCompleted(store: TodoStore): number {
  const out: Todo[] = ([] as Todo[])
  let removed: number = 0
  for (const item of store.items) {
    if (isDone(item)) {
      const __n4 = removed + 1; if (
        !(__n4 <= 9007199254740991 && __n4 >= -9007199254740991)
      ) __termIntStop(__n4); removed = __n4
    } else {
      out.push(item)
    }
  }
  if (removed > 0) {
    store.items = out
    saveStore(store)
  }
  return removed
}

export function listProjects(store: TodoStore): string[] {
  const out: string[] = ([] as string[])
  for (const item of store.items) {
    const clean: string = trim(item.project)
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
  }
  return sort(out, fromTexts)
}

export function storeStats(store: TodoStore): TodoStats {
  return computeStats(store.items)
}
