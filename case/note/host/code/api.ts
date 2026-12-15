import { hashEntries, hashGetOrDefault } from "../deck/term/base/code/hash"
import { fromBoolean, fromNumber, fromText as fromTextIn02, getField, isArray, isNull, isObject, isText, makeObject, setField, stringify } from "../deck/term/base/code/json"
import { charCount, indexOf, replaceAll, split, startsWith as startsWithIn00, substring, toLowerCase, toUpperCase, trim as trimIn00 } from "../deck/term/base/code/text"
import { percentDecode, utf8Decode } from "../deck/term/base/code/url/percent"
import { fromRunes } from "../deck/term/base/code/text/unicode"
import { listPush, sortBy } from "../deck/term/base/code/list"
import { archiveTodo, clearCompleted, createTodo, deleteTodo, getTodo, listProjects, listTodos, makeEmptyPatch, projectsToJson, readFieldTags, safeAsText, statsToJson, storeStats, todoToJson, todosToJson, toggleTodo, tryParseJson, updateTodo } from "./store"
import { nextUpTitle, parseTags, tryParsePriority, tryParseStatus, validateTitle } from "./model"
import { renderHomePage, safeEscape } from "./view"
import { error } from "../deck/term/base/code/log"
import { redirect } from "../deck/term/application/code/http/body"
import { bindParams, findNode, routeServer } from "../deck/term/application/code/http/http"
import type { HandlerData, Request, Response, Route, Server } from "../deck/term/application/code/http/http"
import type { Priority, Todo, TodoFilter, TodoStats } from "./model"
import type { Maybe } from "../deck/term/base/code/maybe"
import type { TodoPatch, TodoStore } from "./store"

import { __termInt, __termIntStop } from "../deck/term/runtime"

const __termVariantNone = Object.freeze({ form: "none" as const })

const __termVariantMedium = Object.freeze({ form: "medium" as const })

export function attachHeaders(res: Response): Response {
  const out: Map<string, string> = new Map<string, string>([])
  for (const entry of hashEntries(res.headers)) {
    out.set(entry.first, entry.second)
  }
  out.set("x-content-type-options", "nosniff")
  out.set("access-control-allow-origin", "*")
  out.set("access-control-allow-methods", "GET, POST, PATCH, DELETE, OPTIONS")
  out.set("access-control-allow-headers", "Content-Type")
  return { status: res.status, body: res.body, headers: out }
}

export function jsonResponse(code: number, payload: any): Response {
  const body: string = stringify(payload)
  const headers: Map<string, string> = new Map<string, string>([])
  headers.set("content-type", "application/json; charset=utf-8")
  headers.set("cache-control", "no-store")
  return attachHeaders({ status: code, body: body, headers: headers })
}

export function jsonError(code: number, message: string): Response {
  const obj: any = makeObject()
  setField(obj, "error", fromTextIn02(message))
  return jsonResponse(code, obj)
}

export function htmlResponse(code: number, body: string): Response {
  const headers: Map<string, string> = new Map<string, string>([])
  headers.set("content-type", "text/html; charset=utf-8")
  return attachHeaders({ status: code, body: body, headers: headers })
}

export function decodeComponent(raw: string): string {
  const spaced: string = replaceAll(raw, "+", " ")
  const bytes: number[] = percentDecode(Array.from(
    spaced,
    function (rune) { return rune.codePointAt(0) ?? 0 },
  ))
  return fromRunes(utf8Decode(bytes))
}

export function parseParams(raw: string): Map<string, string> {
  const map: Map<string, string> = new Map<string, string>([])
  const cleaned: string = trimIn00(raw)
  if (cleaned === "") {
    return map
  }
  const sizeCheck: number = charCount(cleaned)
  if (sizeCheck > 0) {
    for (const pair of split(cleaned, "&")) {
      if (pair !== "") {
        const equalsIndex: number = indexOf(pair, "=", 0)
        if (equalsIndex > -1) {
          const rawKey: string = substring(pair, 0, equalsIndex)
          const paramKey: string = decodeComponent(rawKey)
          const pairLength: number = charCount(pair)
          const rawValue: string = substring(pair, __termInt(equalsIndex + 1), pairLength)
          const paramValue: string = decodeComponent(rawValue)
          map.set(paramKey, paramValue)
        } else {
          const paramKey: string = decodeComponent(pair)
          map.set(paramKey, "")
        }
      }
    }
  }
  return map
}

export function paramOr(map: Map<string, string>, key: string, fallback: string): string {
  return hashGetOrDefault(map, key, fallback)
}

export function filterFromQuery(map: Map<string, string>): TodoFilter {
  const rawStatus: string = paramOr(map, "status", "all")
  let statusFilter: string = toLowerCase(trimIn00(rawStatus))
  if (statusFilter === "") {
    statusFilter = "all"
  }
  const projectFilter: string = paramOr(map, "project", "")
  const rawPriority: string = paramOr(map, "priority", "")
  const priorityFilter: string = toLowerCase(trimIn00(rawPriority))
  const tagFilter: string = paramOr(map, "tag", "")
  let searchQuery: string = paramOr(map, "q", "")
  if (searchQuery === "") {
    searchQuery = paramOr(map, "query", "")
  }
  const rawSort: string = paramOr(map, "sort", "priority")
  let sortBy: string = toLowerCase(trimIn00(rawSort))
  if (sortBy === "") {
    sortBy = "priority"
  }
  return {
    status: statusFilter,
    project: projectFilter,
    priority: priorityFilter,
    tag: tagFilter,
    query: searchQuery,
    sort: sortBy,
  }
}

export function parsePositiveId(raw: string): Maybe<number> {
  const clean: string = trimIn00(raw)
  const runes: number[] = Array.from(clean, function (rune) { return rune.codePointAt(0) ?? 0 })
  if (runes.length === 0 || runes.length > 12) {
    return __termVariantNone
  }
  let total: number = 0
  for (const code of runes) {
    if (code < 48 || code > 57) {
      return __termVariantNone
    }
    const __n0 = __termInt(total * 10) + __termInt(code - 48); if (
      !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
    ) __termIntStop(__n0); total = __n0
  }
  if (total > 0) {
    return { form: "some", value: total }
  }
  return __termVariantNone
}

export function handleHealth(store: TodoStore): Response {
  const obj: any = makeObject()
  setField(obj, "ok", fromBoolean(true))
  setField(obj, "count", fromNumber(store.items.length))
  return jsonResponse(200, obj)
}

export function handleHome(store: TodoStore, req: Request): Response {
  const filter: TodoFilter = filterFromQuery(req.query)
  const filtered: Todo[] = listTodos(store, filter)
  const stats: TodoStats = storeStats(store)
  const projects: string[] = listProjects(store)
  const nextUp: string = nextUpTitle(store.items)
  const html: string = renderHomePage(filtered, stats, projects, filter, nextUp)
  return htmlResponse(200, html)
}

export function handleListTodos(store: TodoStore, req: Request): Response {
  const filter: TodoFilter = filterFromQuery(req.query)
  const filtered: Todo[] = listTodos(store, filter)
  const stats: TodoStats = storeStats(store)
  const projects: string[] = listProjects(store)
  const nextUp: string = nextUpTitle(store.items)
  const obj: any = makeObject()
  setField(obj, "items", todosToJson(filtered))
  setField(obj, "stats", statsToJson(stats, nextUp))
  setField(obj, "projects", projectsToJson(projects))
  return jsonResponse(200, obj)
}

export function handleStats(store: TodoStore): Response {
  const stats: TodoStats = storeStats(store)
  const nextUp: string = nextUpTitle(store.items)
  const obj: any = statsToJson(stats, nextUp)
  setField(obj, "projects", projectsToJson(listProjects(store)))
  return jsonResponse(200, obj)
}

export function tryReadTagsField(val: any, tagsField: any): Maybe<string[]> {
  if (isArray(tagsField)) {
    return { form: "some", value: readFieldTags(val, "tags") }
  }
  if (isText(tagsField)) {
    const rawTags: string = safeAsText(tagsField, "")
    return { form: "some", value: parseTags(rawTags) }
  }
  return __termVariantNone
}

export function handleCreateTodo(store: TodoStore, body: string): Response {
  ;{
    const __at1 = tryParseJson(body)
    if (__at1.form === "bad") {
    const error = __at1.error
    return jsonError(400, `invalid json: ${error}`)
  } else {
    const payload = __at1.value
    if (!isObject(payload)) {
      return jsonError(400, "json object required")
    }
    const titleField: any = getField(payload, "title")
    if (isNull(titleField) || !isText(titleField)) {
      return jsonError(400, "title is required")
    }
    const titleRaw: string = safeAsText(titleField, "")
    if (!validateTitle(titleRaw)) {
      return jsonError(400, "title must be 1 to 240 characters")
    }
    let chosenPriority: Priority = __termVariantMedium
    const priorityField: any = getField(payload, "priority")
    if (!isNull(priorityField)) {
      if (!isText(priorityField)) {
        return jsonError(400, "invalid priority")
      }
      const priorityRaw: string = safeAsText(priorityField, "")
      ;{
        const __at3 = tryParsePriority(priorityRaw)
        if (__at3.form === "some") {
        const value = __at3.value
        chosenPriority = value
      } else {
        return jsonError(400, "invalid priority")
      }
      }
    }
    let notes: string = ""
    const notesField: any = getField(payload, "notes")
    if (!isNull(notesField)) {
      if (!isText(notesField)) {
        return jsonError(400, "notes must be text")
      }
      notes = safeAsText(notesField, "")
    }
    let project: string = ""
    const projectField: any = getField(payload, "project")
    if (!isNull(projectField)) {
      if (!isText(projectField)) {
        return jsonError(400, "project must be text")
      }
      project = safeAsText(projectField, "")
    }
    let due: string = ""
    const dueField: any = getField(payload, "due")
    if (!isNull(dueField)) {
      if (!isText(dueField)) {
        return jsonError(400, "due must be text")
      }
      due = safeAsText(dueField, "")
    }
    let tags: string[] = ([] as string[])
    const tagsField: any = getField(payload, "tags")
    if (!isNull(tagsField)) {
      ;{
        const __at3 = tryReadTagsField(payload, tagsField)
        if (__at3.form === "some") {
        const parsed = __at3.value
        tags = parsed
      } else {
        return jsonError(400, "tags must be list or text")
      }
      }
    }
    const created: Todo = createTodo(store, titleRaw, notes, project, chosenPriority, due, tags)
    return jsonResponse(201, todoToJson(created))
  }
  }
}

export function handleFormCreate(store: TodoStore, body: string): Response {
  const formData: Map<string, string> = parseParams(body)
  const titleRaw: string = paramOr(formData, "title", "")
  if (!validateTitle(titleRaw)) {
    return htmlResponse(400, "title is required")
  }
  const notes: string = paramOr(formData, "notes", "")
  const project: string = paramOr(formData, "project", "")
  const rawPriority: string = paramOr(formData, "priority", "medium")
  let priorityRaw: string = trimIn00(rawPriority)
  if (priorityRaw === "") {
    priorityRaw = "medium"
  }
  let chosenPriority: Priority = __termVariantMedium
  ;{
    const __at1 = tryParsePriority(priorityRaw)
    if (__at1.form === "some") {
    const value = __at1.value
    chosenPriority = value
  } else {
    return htmlResponse(400, "invalid priority")
  }
  }
  const due: string = paramOr(formData, "due", "")
  const rawTags: string = paramOr(formData, "tags", "")
  const tags: string[] = parseTags(rawTags)
  createTodo(store, titleRaw, notes, project, chosenPriority, due, tags)
  return attachHeaders(redirect("/"))
}

export function handleGetTodo(store: TodoStore, id: number): Response {
  ;{
    const __at1 = getTodo(store, id)
    if (__at1.form === "some") {
    const item = __at1.value
    return jsonResponse(200, todoToJson(item))
  } else {
    return jsonError(404, "todo not found")
  }
  }
}

export function handleUpdateTodo(store: TodoStore, id: number, body: string): Response {
  ;{
    const __at1 = getTodo(store, id)
    if (__at1.form === "none") {
    return jsonError(404, "todo not found")
  } else {
    const existing = __at1.value
    if (existing.id === 0) {
      return jsonError(404, "todo not found")
    }
  }
  }
  ;{
    const __at1 = tryParseJson(body)
    if (__at1.form === "bad") {
    const error = __at1.error
    return jsonError(400, `invalid json: ${error}`)
  } else {
    const payload = __at1.value
    if (!isObject(payload)) {
      return jsonError(400, "json object required")
    }
    const patch: TodoPatch = makeEmptyPatch()
    const titleField: any = getField(payload, "title")
    if (!isNull(titleField)) {
      if (!isText(titleField)) {
        return jsonError(400, "title must be text")
      }
      const titleRaw: string = safeAsText(titleField, "")
      if (!validateTitle(titleRaw)) {
        return jsonError(400, "title must be 1 to 240 characters")
      }
      patch.hasTitle = true
      patch.title = titleRaw
    }
    const notesField: any = getField(payload, "notes")
    if (!isNull(notesField)) {
      if (!isText(notesField)) {
        return jsonError(400, "notes must be text")
      }
      patch.hasNotes = true
      patch.notes = safeAsText(notesField, "")
    }
    const projectField: any = getField(payload, "project")
    if (!isNull(projectField)) {
      if (!isText(projectField)) {
        return jsonError(400, "project must be text")
      }
      patch.hasProject = true
      patch.project = safeAsText(projectField, "")
    }
    const dueField: any = getField(payload, "due")
    if (!isNull(dueField)) {
      if (!isText(dueField)) {
        return jsonError(400, "due must be text")
      }
      patch.hasDue = true
      patch.due = safeAsText(dueField, "")
    }
    const priorityField: any = getField(payload, "priority")
    if (!isNull(priorityField)) {
      if (!isText(priorityField)) {
        return jsonError(400, "invalid priority")
      }
      const priorityRaw: string = safeAsText(priorityField, "")
      ;{
        const __at3 = tryParsePriority(priorityRaw)
        if (__at3.form === "some") {
        const value = __at3.value
        patch.hasPriority = true
        patch.priority = value
      } else {
        return jsonError(400, "invalid priority")
      }
      }
    }
    const statusField: any = getField(payload, "status")
    if (!isNull(statusField)) {
      if (!isText(statusField)) {
        return jsonError(400, "invalid status")
      }
      const statusRaw: string = safeAsText(statusField, "")
      ;{
        const __at3 = tryParseStatus(statusRaw)
        if (__at3.form === "some") {
        const value = __at3.value
        patch.hasStatus = true
        patch.status = value
      } else {
        return jsonError(400, "invalid status")
      }
      }
    }
    const tagsField: any = getField(payload, "tags")
    if (!isNull(tagsField)) {
      ;{
        const __at3 = tryReadTagsField(payload, tagsField)
        if (__at3.form === "some") {
        const parsed = __at3.value
        patch.hasTags = true
        patch.tags = parsed
      } else {
        return jsonError(400, "tags must be list or text")
      }
      }
    }
    const updatedResult: Maybe<Todo> = updateTodo(store, id, patch)
    if (updatedResult.form === "some") {
      const item = updatedResult.value
      return jsonResponse(200, todoToJson(item))
    } else {
      return jsonError(404, "todo not found")
    }
  }
  }
}

export function handleToggleTodo(store: TodoStore, id: number): Response {
  ;{
    const __at1 = toggleTodo(store, id)
    if (__at1.form === "some") {
    const item = __at1.value
    return jsonResponse(200, todoToJson(item))
  } else {
    return jsonError(404, "todo not found")
  }
  }
}

export function handleArchiveTodo(store: TodoStore, id: number): Response {
  ;{
    const __at1 = archiveTodo(store, id)
    if (__at1.form === "some") {
    const item = __at1.value
    return jsonResponse(200, todoToJson(item))
  } else {
    return jsonError(404, "todo not found")
  }
  }
}

export function handleDeleteTodo(store: TodoStore, id: number): Response {
  if (deleteTodo(store, id)) {
    const obj: any = makeObject()
    setField(obj, "deleted", fromNumber(id))
    return jsonResponse(200, obj)
  }
  return jsonError(404, "todo not found")
}

export function handleClearCompleted(store: TodoStore): Response {
  const removed: number = clearCompleted(store)
  const obj: any = makeObject()
  setField(obj, "removed", fromNumber(removed))
  return jsonResponse(200, obj)
}

export function idFromParams(params: Map<string, string>): Maybe<number> {
  const rawId: string = paramOr(params, "id", "")
  return parsePositiveId(rawId)
}

export function applyFormAction(
  store: TodoStore,
  params: Map<string,
  string>,
  kind: string,
): Response {
  ;{
    const __at1 = idFromParams(params)
    if (__at1.form === "some") {
    const id = __at1.value
    if (kind === "toggle") {
      toggleTodo(store, id)
    }
    if (kind === "archive") {
      archiveTodo(store, id)
    }
    if (kind === "delete") {
      deleteTodo(store, id)
    }
  } else {
    return attachHeaders(redirect("/"))
  }
  }
  return attachHeaders(redirect("/"))
}

export function handleTodoIdRoute(
  store: TodoStore,
  params: Map<string,
  string>,
  body: string,
  action: string,
): Response {
  ;{
    const __at1 = idFromParams(params)
    if (__at1.form === "some") {
    const id = __at1.value
    if (action === "get") {
      return handleGetTodo(store, id)
    }
    if (action === "update") {
      return handleUpdateTodo(store, id, body)
    }
    if (action === "delete") {
      return handleDeleteTodo(store, id)
    }
    if (action === "toggle") {
      return handleToggleTodo(store, id)
    }
    return handleArchiveTodo(store, id)
  } else {
    return jsonError(404, "todo not found")
  }
  }
  return jsonError(404, "todo not found")
}

export function apiRouteList(store: TodoStore): Route[] {
  const routes: Route[] = ([] as Route[])
  routes.push({
    method: "GET",
    path: "/health",
    handle: (req: Request, params: Map<string, string>) => (handleHealth(store)),
  })
  routes.push({
    method: "GET",
    path: "/api/stats",
    handle: (req: Request, params: Map<string, string>) => (handleStats(store)),
  })
  routes.push({
    method: "DELETE",
    path: "/api/todos/completed",
    handle: (req: Request, params: Map<string, string>) => (handleClearCompleted(store)),
  })
  routes.push({
    method: "GET",
    path: "/api/todos",
    handle: (req: Request, params: Map<string, string>) => (handleListTodos(store, req)),
  })
  routes.push({
    method: "POST",
    path: "/api/todos",
    handle: (req: Request, params: Map<string, string>) => (handleCreateTodo(store, req.body)),
  })
  routes.push({
    method: "GET",
    path: "/api/todos/:id",
    handle: (
      req: Request,
      params: Map<string,
      string>
    ) => (handleTodoIdRoute(store, params, req.body, "get")),
  })
  routes.push({
    method: "PATCH",
    path: "/api/todos/:id",
    handle: (
      req: Request,
      params: Map<string,
      string>
    ) => (handleTodoIdRoute(store, params, req.body, "update")),
  })
  routes.push({
    method: "DELETE",
    path: "/api/todos/:id",
    handle: (
      req: Request,
      params: Map<string,
      string>
    ) => (handleTodoIdRoute(store, params, req.body, "delete")),
  })
  routes.push({
    method: "POST",
    path: "/api/todos/:id/toggle",
    handle: (
      req: Request,
      params: Map<string,
      string>
    ) => (handleTodoIdRoute(store, params, req.body, "toggle")),
  })
  routes.push({
    method: "POST",
    path: "/api/todos/:id/archive",
    handle: (
      req: Request,
      params: Map<string,
      string>
    ) => (handleTodoIdRoute(store, params, req.body, "archive")),
  })
  routes.push({
    method: "POST",
    path: "/todos",
    handle: (req: Request, params: Map<string, string>) => (handleFormCreate(store, req.body)),
  })
  routes.push({ method: "POST", path: "/todos/completed/delete", handle: (
    req: Request,
    params: Map<string,
    string>
  ) => {
  clearCompleted(store)
  return attachHeaders(redirect("/"))
} })
  routes.push({
    method: "POST",
    path: "/todos/:id/toggle",
    handle: (
      req: Request,
      params: Map<string,
      string>
    ) => (applyFormAction(store, params, "toggle")),
  })
  routes.push({
    method: "POST",
    path: "/todos/:id/archive",
    handle: (
      req: Request,
      params: Map<string,
      string>
    ) => (applyFormAction(store, params, "archive")),
  })
  routes.push({
    method: "POST",
    path: "/todos/:id/delete",
    handle: (
      req: Request,
      params: Map<string,
      string>
    ) => (applyFormAction(store, params, "delete")),
  })
  return routes
}

export function buildApiServer(store: TodoStore): Server {
  return routeServer(apiRouteList(store))
}

export function buildWebServer(store: TodoStore): Server {
  const routes: Route[] = apiRouteList(store)
  routes.push({
    method: "GET",
    path: "/",
    handle: (req: Request, params: Map<string, string>) => (handleHome(store, req)),
  })
  return routeServer(routes)
}

export function hasOtherMethod(api: Server, segments: string[]): boolean {
  const verbs: string[] = ["GET", "POST", "PATCH", "DELETE", "PUT"]
  for (const verb of verbs) {
    const matchResult: Maybe<HandlerData> = findNode(api.root, verb, segments, 0)
    if (matchResult.form === "some") {
      const matched = matchResult.value
      if (matched.params.length >= 0) {
        return true
      }
    } else {
      continue
    }
  }
  return false
}

export function dispatchApi(api: Server, req: Request): Maybe<Response> {
  const method: string = toUpperCase(trimIn00(req.method))
  if (method === "OPTIONS") {
    const emptyHeaders: Map<string, string> = new Map<string, string>([])
    const preflight: Response = attachHeaders({ status: 204, body: "", headers: emptyHeaders })
    return { form: "some", value: preflight }
  }
  const segments: string[] = split(trimIn00(req.path), "/")
  const routeMatch: Maybe<HandlerData> = findNode(api.root, method, segments, 0)
  if (routeMatch.form === "some") {
    const found = routeMatch.value
    const params: Map<string, string> = bindParams(
      found.params,
      segments,
      new Map<string,
      string>([]),
    )
    const reply: Response = found.handle(req, params)
    return { form: "some", value: reply }
  } else {
    if (hasOtherMethod(api, segments)) {
      return { form: "some", value: jsonError(405, "method not allowed") }
    }
    if (startsWithIn00(trimIn00(req.path), "/api/")) {
      return { form: "some", value: jsonError(404, "not found") }
    }
    return __termVariantNone
  }
}

export function serveTodoRequest(store: TodoStore, srv: Server, req: Request): Response {
  ;{
    const __at1 = dispatchApi(srv, req)
    if (__at1.form === "some") {
    const res = __at1.value
    return res
  } else {
    const escaped: string = safeEscape(req.path)
    return jsonError(404, `not found: ${escaped}`)
  }
  }
}
