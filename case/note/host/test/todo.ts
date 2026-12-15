import { tempFolder } from "../deck/term/base/code/test/temp"
import { maybeUnwrapOr } from "../deck/term/base/code/maybe"
import { hashEntries, hashGet } from "../deck/term/base/code/hash"
import { request } from "../deck/term/base/code/network/http"
import { arrayItem, arraySize, asBoolean, asNumber, asText, getField, parse } from "../deck/term/base/code/json"
import { charCount, contains as containsIn00, startsWith as startsWithIn00, substring } from "../deck/term/base/code/text"
import { start, stop } from "../deck/term/base/code/network/server"
import { buildWebServer, parseParams, serveTodoRequest } from "../code/api"
import { make, withHeader } from "../deck/term/base/code/network/server/response"
import { archiveTodo, clearCompleted, createTodo, deleteTodo, listProjects, loadStore, makeEmptyPatch, toggleTodo, updateTodo } from "../code/store"
import { computeStats, filterAndSortTodos, formatPriority, formatStatus, isArchived, isDone, isOpen, makeEmptyFilter, makeTodo, newTodo, nextUpTitle, parsePriority, parseStatus, parseTags, priorityRank, renderList, validateTitle } from "../code/model"
import { exceptionCode, exceptionTime } from "../deck/term/base/code/exception"
import { appendTodo, countDone, countOpen, dropTodo, firstOpenTitle, flipTodo } from "../code/todo"
import { renderHomePage, safeEscape } from "../code/view"
import { pageBody, serialize } from "../deck/term/application/code/dom/native/node/dom"
import { renderTodoScreen } from "../code/screen"
import type { Maybe } from "../deck/term/base/code/maybe"
import type { HttpResponse } from "../deck/term/base/code/network/response"
import type { Request as RequestIn01 } from "../deck/term/base/code/network/server/request"
import type { Response as ResponseIn02 } from "../deck/term/base/code/network/server/response"
import type { Server as ServerIn01 } from "../deck/term/base/code/network/server"
import type { TodoPatch, TodoStore } from "../code/store"
import type { Request as RequestIn00, Response as ResponseIn00, Server as ServerIn00 } from "../deck/term/application/code/http/http"
import type { Todo, TodoFilter, TodoStats } from "../code/model"
import type { View } from "../deck/term/application/code/dom/native/node/view"

import {
  TermException,
  __termRaised,
  __termCaught,
  __TermStop,
  __termReadPast,
} from "../deck/term/runtime"

const __termVariantUrgent = Object.freeze({ form: "urgent" as const })

const __termVariantLow = Object.freeze({ form: "low" as const })

const __termVariantStatusOpen = Object.freeze({ form: "open" as const })

const __termVariantHigh = Object.freeze({ form: "high" as const })

const __termVariantDone = Object.freeze({ form: "done" as const })

export interface WantMissed {
  host: string
  form: string
  note: string
  code: string
  time: number
  link: WantMissedLink
  base: Maybe
  site: Maybe
  flow: any[]
}

export function sampleStoreFile(): string {
  try {
    const dir: string = tempFolder("note-test-")
    return `${dir}/data.json`
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    const msg: string = problem.note
    if (msg !== "") {
      return "./tmp-fallback.json"
    }
  }
  return "./tmp-fallback.json"
}

export function headerOf(res: HttpResponse, name: string): string {
  return maybeUnwrapOr(hashGet(res.headers, name), "")
}

export async function httpSend(
  method: string,
  url: string,
  body: string,
): Promise<HttpResponse> {
  try {
    return await request(method, url, body, new Map<string, string>([]), 30000)
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    const msg: string = problem.note
    const emptyHeaders: Map<string, string> = new Map<string, string>([])
    return { status: 0, body: msg, headers: emptyHeaders }
  }
}

export function jsonReadDoc(raw: string): any {
  try {
    return parse(raw)
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    const msg: string = problem.note
    try {
      return parse("{\"parse_error\":\"bad\"}")
    } catch (inner: any) { if (inner?.name === "__TermStop") throw inner; inner = __termCaught(inner);
      const fallback: string = inner.note
      if (fallback !== msg) {
        return parse("{}")
      }
      return parse("{}")
    }
  }
  return parse("{}")
}

export function jsonInt(val: any, key: string): number {
  try {
    return Math.trunc(asNumber(getField(val, key)))
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    const msg: string = problem.note
    if (msg !== "") {
      return -1
    }
  }
  return -1
}

export function jsonStr(val: any, key: string): string {
  try {
    return asText(getField(val, key))
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    const msg: string = problem.note
    if (msg !== "") {
      return ""
    }
  }
  return ""
}

export function jsonBool(val: any, key: string): boolean {
  try {
    return asBoolean(getField(val, key))
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    const msg: string = problem.note
    if (msg !== "") {
      return false
    }
  }
  return false
}

export function normalizeRawQuery(raw: string): string {
  if (startsWithIn00(raw, "?")) {
    return substring(raw, 1, charCount(raw))
  }
  return raw
}

export async function startTestServer(
  handler: (a0: RequestIn01) => ResponseIn02
): Promise<ServerIn01> {
  try {
    return await start(0, "127.0.0.1", handler, false, "", "")
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    const fallback: string = problem.note
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: `server failed to start: ${fallback}`,
        code: "",
        time: Date.now(),
        link: {},
      }),
      "start-test-server note/test/todo.tree:280",
    )
  }
}

export async function stopTestServer(srv: ServerIn01): Promise<string> {
  try {
    await stop(srv)
    return ""
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    return problem.note
  }
}

export function bridgeHandler(
  store: TodoStore,
  apiServer: ServerIn00,
): (a0: RequestIn01) => ResponseIn02 {
  return (incoming: RequestIn01) => {
  try {
    const queryParams: Map<string, string> = parseParams(normalizeRawQuery(incoming.query))
    const appReq: RequestIn00 = {
      method: incoming.method,
      path: incoming.path,
      body: incoming.body,
      headers: incoming.headers,
      query: queryParams,
    }
    const appReply: ResponseIn00 = serveTodoRequest(store, apiServer, appReq)
    let outgoing: ResponseIn02 = make(appReply.status, appReply.body)
    for (const entry of hashEntries(appReply.headers)) {
      outgoing = withHeader(outgoing, entry.first, entry.second)
    }
    return outgoing
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    return make(500, problem.note)
  }
}
}

export interface LiveServer {
  path: string
  handle: ServerIn01
  baseURL: string
}

export async function openLiveServer(): Promise<LiveServer> {
  const storePath: string = sampleStoreFile()
  const store: TodoStore = loadStore(storePath)
  const webServer: ServerIn00 = buildWebServer(store)
  const handler: (a0: RequestIn01) => ResponseIn02 = bridgeHandler(store, webServer)
  const handle: ServerIn01 = await startTestServer(handler)
  return { path: storePath, handle: handle, baseURL: `http://127.0.0.1:${handle.port}` }
}

export async function closeLiveServer(live: LiveServer): Promise<string> {
  return await stopTestServer(live.handle)
}

export function docsTodoPayload(): string {
  const head: string = "{\"title\":\"Write docs\",\"notes\":\"Add curl guide\","
  const middle: string = "\"project\":\"Core\",\"priority\":\"urgent\","
  const tail: string = "\"due\":\"2026-12-10\",\"tags\":[\"api\",\"docs\"]}"
  return `${head}${middle}${tail}`
}

export function scriptTodoPayload(): string {
  const head: string = "{\"title\":\"Audit <script>alert(1)</script>\","
  const tail: string = "\"project\":\"Sec\",\"priority\":\"low\"}"
  return `${head}${tail}`
}

export async function modelValidatesTitlesParsesEnumsTagsAndComputesStats(): Promise<boolean> {
  if (validateTitle("  Ship v3  ")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:372",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "model-validates-titles-parses-enums-tags-and-computes-stats note/test/todo.tree:386",
    )
  }
  if (!validateTitle("   ")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:373",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "model-validates-titles-parses-enums-tags-and-computes-stats note/test/todo.tree:391",
    )
  }
  const wantLeft374: number = priorityRank(__termVariantUrgent)
  const wantRight374: number = 4
  if (wantLeft374 === wantRight374) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:374", left: wantLeft374, right: wantRight374 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "model-validates-titles-parses-enums-tags-and-computes-stats note/test/todo.tree:400",
    )
  }
  const parsedPriority: string = formatPriority(parsePriority("URGENT", __termVariantLow))
  const wantLeft376: string = parsedPriority
  const wantRight376: string = "urgent"
  if (wantLeft376 === wantRight376) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:376", left: wantLeft376, right: wantRight376 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "model-validates-titles-parses-enums-tags-and-computes-stats note/test/todo.tree:413",
    )
  }
  const parsedStatus: string = formatStatus(parseStatus("ARCHIVED", __termVariantStatusOpen))
  const wantLeft378: string = parsedStatus
  const wantRight378: string = "archived"
  if (wantLeft378 === wantRight378) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:378", left: wantLeft378, right: wantRight378 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "model-validates-titles-parses-enums-tags-and-computes-stats note/test/todo.tree:426",
    )
  }
  const tags: string[] = parseTags(" api , Api, core , ")
  const wantLeft380: number = tags.length
  const wantRight380: number = 2
  if (wantLeft380 === wantRight380) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:380", left: wantLeft380, right: wantRight380 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "model-validates-titles-parses-enums-tags-and-computes-stats note/test/todo.tree:439",
    )
  }
  const wantLeft381: string = (0 < tags.length ? tags[0]! : __termReadPast(tags, 0))
  const wantRight381: string = "api"
  if (wantLeft381 === wantRight381) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:381", left: wantLeft381, right: wantRight381 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "model-validates-titles-parses-enums-tags-and-computes-stats note/test/todo.tree:451",
    )
  }
  const wantLeft382: string = (1 < tags.length ? tags[1]! : __termReadPast(tags, 1))
  const wantRight382: string = "core"
  if (wantLeft382 === wantRight382) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:382", left: wantLeft382, right: wantRight382 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "model-validates-titles-parses-enums-tags-and-computes-stats note/test/todo.tree:463",
    )
  }
  const items: Todo[] = ([] as Todo[])
  const lowTags: string[] = ([] as string[])
  const highTags: string[] = parseTags("release,api")
  items.push(newTodo(1, "Low task", "2026-12-01T00:00:00Z"))
  items.push(makeTodo(
    2,
    "Urgent task",
    "Need verification",
    "Core",
    __termVariantUrgent,
    __termVariantStatusOpen,
    "2026-12-08",
    highTags,
    "2026-12-01T00:00:00Z",
    "2026-12-01T00:00:00Z",
  ))
  items.push(makeTodo(
    3,
    "Finished item",
    "",
    "Docs",
    __termVariantHigh,
    __termVariantDone,
    "2026-12-05",
    lowTags,
    "2026-12-01T00:00:00Z",
    "2026-12-01T00:00:00Z",
  ))
  if (isOpen((0 < items.length ? items[0]! : __termReadPast(items, 0)))) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:417",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "model-validates-titles-parses-enums-tags-and-computes-stats note/test/todo.tree:505",
    )
  }
  if (isDone((2 < items.length ? items[2]! : __termReadPast(items, 2)))) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:418",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "model-validates-titles-parses-enums-tags-and-computes-stats note/test/todo.tree:510",
    )
  }
  if (!isArchived((0 < items.length ? items[0]! : __termReadPast(items, 0)))) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:419",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "model-validates-titles-parses-enums-tags-and-computes-stats note/test/todo.tree:515",
    )
  }
  const stats: TodoStats = computeStats(items)
  const wantLeft421: number = stats.total
  const wantRight421: number = 3
  if (wantLeft421 === wantRight421) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:421", left: wantLeft421, right: wantRight421 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "model-validates-titles-parses-enums-tags-and-computes-stats note/test/todo.tree:525",
    )
  }
  const wantLeft422: number = stats.open
  const wantRight422: number = 2
  if (wantLeft422 === wantRight422) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:422", left: wantLeft422, right: wantRight422 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "model-validates-titles-parses-enums-tags-and-computes-stats note/test/todo.tree:537",
    )
  }
  const wantLeft423: number = stats.done
  const wantRight423: number = 1
  if (wantLeft423 === wantRight423) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:423", left: wantLeft423, right: wantRight423 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "model-validates-titles-parses-enums-tags-and-computes-stats note/test/todo.tree:549",
    )
  }
  const wantLeft424: number = stats.urgentOpen
  const wantRight424: number = 1
  if (wantLeft424 === wantRight424) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:424", left: wantLeft424, right: wantRight424 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "model-validates-titles-parses-enums-tags-and-computes-stats note/test/todo.tree:561",
    )
  }
  const wantLeft425: string = nextUpTitle(items)
  const wantRight425: string = "Urgent task"
  if (wantLeft425 === wantRight425) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:425", left: wantLeft425, right: wantRight425 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "model-validates-titles-parses-enums-tags-and-computes-stats note/test/todo.tree:573",
    )
  }
  const defaultFilter: TodoFilter = makeEmptyFilter()
  const sorted: Todo[] = filterAndSortTodos(items, defaultFilter)
  const wantLeft428: number = sorted.length
  const wantRight428: number = 3
  if (wantLeft428 === wantRight428) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:428", left: wantLeft428, right: wantRight428 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "model-validates-titles-parses-enums-tags-and-computes-stats note/test/todo.tree:587",
    )
  }
  const wantLeft429: number = (0 < sorted.length ? sorted[0]! : __termReadPast(sorted, 0)).id
  const wantRight429: number = 2
  if (wantLeft429 === wantRight429) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:429", left: wantLeft429, right: wantRight429 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "model-validates-titles-parses-enums-tags-and-computes-stats note/test/todo.tree:599",
    )
  }
  const wantLeft430: number = (1 < sorted.length ? sorted[1]! : __termReadPast(sorted, 1)).id
  const wantRight430: number = 1
  if (wantLeft430 === wantRight430) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:430", left: wantLeft430, right: wantRight430 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "model-validates-titles-parses-enums-tags-and-computes-stats note/test/todo.tree:611",
    )
  }
  const wantLeft431: number = (2 < sorted.length ? sorted[2]! : __termReadPast(sorted, 2)).id
  const wantRight431: number = 3
  if (wantLeft431 === wantRight431) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:431", left: wantLeft431, right: wantRight431 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "model-validates-titles-parses-enums-tags-and-computes-stats note/test/todo.tree:623",
    )
  }
  const queryFilter: TodoFilter = {
    status: "open",
    project: "core",
    priority: "urgent",
    tag: "RELEASE",
    query: "verification",
    sort: "priority",
  }
  const matched: Todo[] = filterAndSortTodos(items, queryFilter)
  const wantLeft441: number = matched.length
  const wantRight441: number = 1
  if (wantLeft441 === wantRight441) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:441", left: wantLeft441, right: wantRight441 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "model-validates-titles-parses-enums-tags-and-computes-stats note/test/todo.tree:644",
    )
  }
  const wantLeft442: number = (0 < matched.length ? matched[0]! : __termReadPast(matched, 0)).id
  const wantRight442: number = 2
  if (wantLeft442 === wantRight442) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:442", left: wantLeft442, right: wantRight442 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "model-validates-titles-parses-enums-tags-and-computes-stats note/test/todo.tree:656",
    )
  }
  return true
}

export async function todoListFacadeHelpersPreserveBoundsAndFormatting(): Promise<boolean> {
  let items: Todo[] = ([] as Todo[])
  items = appendTodo(items, 1, "Draft spec")
  items = appendTodo(items, 2, "Check proofs")
  const wantLeft457: number = countOpen(items)
  const wantRight457: number = 2
  if (wantLeft457 === wantRight457) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:457", left: wantLeft457, right: wantRight457 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "todo-list-facade-helpers-preserve-bounds-and-formatting note/test/todo.tree:685",
    )
  }
  const wantLeft458: string = firstOpenTitle(items)
  const wantRight458: string = "Draft spec"
  if (wantLeft458 === wantRight458) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:458", left: wantLeft458, right: wantRight458 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "todo-list-facade-helpers-preserve-bounds-and-formatting note/test/todo.tree:697",
    )
  }
  items = flipTodo(items, 1)
  const wantLeft460: number = countOpen(items)
  const wantRight460: number = 1
  if (wantLeft460 === wantRight460) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:460", left: wantLeft460, right: wantRight460 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "todo-list-facade-helpers-preserve-bounds-and-formatting note/test/todo.tree:710",
    )
  }
  const wantLeft461: number = countDone(items)
  const wantRight461: number = 1
  if (wantLeft461 === wantRight461) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:461", left: wantLeft461, right: wantRight461 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "todo-list-facade-helpers-preserve-bounds-and-formatting note/test/todo.tree:722",
    )
  }
  const wantLeft462: string = firstOpenTitle(items)
  const wantRight462: string = "Check proofs"
  if (wantLeft462 === wantRight462) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:462", left: wantLeft462, right: wantRight462 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "todo-list-facade-helpers-preserve-bounds-and-formatting note/test/todo.tree:734",
    )
  }
  items = dropTodo(items, 1)
  const wantLeft464: number = items.length
  const wantRight464: number = 1
  if (wantLeft464 === wantRight464) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:464", left: wantLeft464, right: wantRight464 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "todo-list-facade-helpers-preserve-bounds-and-formatting note/test/todo.tree:747",
    )
  }
  if (containsIn00(renderList(items), "#2 [medium] Check proofs")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:465",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "todo-list-facade-helpers-preserve-bounds-and-formatting note/test/todo.tree:755",
    )
  }
  return true
}

export async function declarativeViewEscapesXssPayloadsAndLinksLookStyles(): Promise<boolean> {
  const escaped: string = safeEscape("a & \"<script>alert('x')</script>\"")
  if (containsIn00(escaped, "&lt;script&gt;")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:469",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "declarative-view-escapes-xss-payloads-and-links-look-styles note/test/todo.tree:766",
    )
  }
  if (!containsIn00(escaped, "<script>")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:470",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "declarative-view-escapes-xss-payloads-and-links-look-styles note/test/todo.tree:771",
    )
  }
  const items: Todo[] = ([] as Todo[])
  items.push(makeTodo(
    1,
    "<img src=x onerror=alert(1)>",
    "Check escaping",
    "Security",
    __termVariantHigh,
    __termVariantStatusOpen,
    "2026-12-09",
    parseTags("xss,ssr"),
    "2026-12-06T00:00:00Z",
    "2026-12-06T00:00:00Z",
  ))
  const projects: string[] = parseTags("Security")
  const html: string = renderHomePage(
    items,
    computeStats(items),
    projects,
    makeEmptyFilter(),
    "Audit",
  )
  if (containsIn00(html, "<title>Todo</title>")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:493",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "declarative-view-escapes-xss-payloads-and-links-look-styles note/test/todo.tree:798",
    )
  }
  if (containsIn00(html, "/base/style/look.css")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:494",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "declarative-view-escapes-xss-payloads-and-links-look-styles note/test/todo.tree:803",
    )
  }
  if (containsIn00(html, "&lt;img src=x onerror=alert(1)&gt;")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:495",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "declarative-view-escapes-xss-payloads-and-links-look-styles note/test/todo.tree:808",
    )
  }
  if (!containsIn00(html, "<img src=x")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:496",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "declarative-view-escapes-xss-payloads-and-links-look-styles note/test/todo.tree:813",
    )
  }
  if (containsIn00(html, "action=\"/todos\"")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:497",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "declarative-view-escapes-xss-payloads-and-links-look-styles note/test/todo.tree:818",
    )
  }
  if (containsIn00(html, "data-state=\"open\"")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:498",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "declarative-view-escapes-xss-payloads-and-links-look-styles note/test/todo.tree:823",
    )
  }
  if (containsIn00(html, "badge-high")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:499",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "declarative-view-escapes-xss-payloads-and-links-look-styles note/test/todo.tree:828",
    )
  }
  if (containsIn00(html, "due 2026-12-09")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:500",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "declarative-view-escapes-xss-payloads-and-links-look-styles note/test/todo.tree:833",
    )
  }
  if (containsIn00(html, "#xss")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:501",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "declarative-view-escapes-xss-payloads-and-links-look-styles note/test/todo.tree:838",
    )
  }
  if (containsIn00(html, "Archive")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:502",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "declarative-view-escapes-xss-payloads-and-links-look-styles note/test/todo.tree:843",
    )
  }
  if (containsIn00(html, "Delete")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:503",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "declarative-view-escapes-xss-payloads-and-links-look-styles note/test/todo.tree:848",
    )
  }
  return true
}

export async function crossPlatformReactiveScreenRendersDeclarativeDomTree(): Promise<boolean> {
  const body: View = pageBody()
  const items: Todo[] = ([] as Todo[])
  items.push(newTodo(1, "Build UIKit", ""))
  renderTodoScreen(body, items)
  const markup: string = serialize(body)
  if (containsIn00(markup, "Build UIKit")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:516",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "cross-platform-reactive-screen-renders-declarative-dom-tree note/test/todo.tree:868",
    )
  }
  if (containsIn00(markup, "1 open, 0 done, next up: Build UIKit")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:517",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "cross-platform-reactive-screen-renders-declarative-dom-tree note/test/todo.tree:873",
    )
  }
  if (containsIn00(markup, "medium")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:518",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "cross-platform-reactive-screen-renders-declarative-dom-tree note/test/todo.tree:878",
    )
  }
  if (containsIn00(markup, "Archive")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:519",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "cross-platform-reactive-screen-renders-declarative-dom-tree note/test/todo.tree:883",
    )
  }
  if (containsIn00(markup, "Delete")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:520",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "cross-platform-reactive-screen-renders-declarative-dom-tree note/test/todo.tree:888",
    )
  }
  if (containsIn00(markup, "Add")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:521",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "cross-platform-reactive-screen-renders-declarative-dom-tree note/test/todo.tree:893",
    )
  }
  return true
}

export async function storePersistsFullCrudRoundtripOnDisk(): Promise<boolean> {
  const storePath: string = sampleStoreFile()
  const store: TodoStore = loadStore(storePath)
  const wantLeft526: number = store.items.length
  const wantRight526: number = 0
  if (wantLeft526 === wantRight526) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:526", left: wantLeft526, right: wantRight526 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "store-persists-full-crud-roundtrip-on-disk note/test/todo.tree:909",
    )
  }
  const firstTags: string[] = parseTags("a,b")
  const secondTags: string[] = parseTags("c")
  const firstTodo: Todo = createTodo(
    store,
    "Task A",
    "Notes A",
    "Work",
    __termVariantHigh,
    "2026-12-10",
    firstTags,
  )
  const secondTodo: Todo = createTodo(
    store,
    "Task B",
    "",
    "Home",
    __termVariantLow,
    "",
    secondTags,
  )
  const wantLeft547: number = firstTodo.id
  const wantRight547: number = 1
  if (wantLeft547 === wantRight547) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:547", left: wantLeft547, right: wantRight547 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "store-persists-full-crud-roundtrip-on-disk note/test/todo.tree:941",
    )
  }
  const wantLeft548: number = secondTodo.id
  const wantRight548: number = 2
  if (wantLeft548 === wantRight548) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:548", left: wantLeft548, right: wantRight548 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "store-persists-full-crud-roundtrip-on-disk note/test/todo.tree:953",
    )
  }
  const patch: TodoPatch = makeEmptyPatch()
  patch.hasNotes = true
  patch.notes = "Updated A"
  patch.hasPriority = true
  patch.priority = __termVariantUrgent
  updateTodo(store, 1, patch)
  toggleTodo(store, 2)
  archiveTodo(store, 1)
  const reloaded: TodoStore = loadStore(storePath)
  const wantLeft561: number = reloaded.nextId
  const wantRight561: number = 3
  if (wantLeft561 === wantRight561) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:561", left: wantLeft561, right: wantRight561 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "store-persists-full-crud-roundtrip-on-disk note/test/todo.tree:977",
    )
  }
  const wantLeft562: number = reloaded.items.length
  const wantRight562: number = 2
  if (wantLeft562 === wantRight562) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:562", left: wantLeft562, right: wantRight562 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "store-persists-full-crud-roundtrip-on-disk note/test/todo.tree:989",
    )
  }
  const projects: string[] = listProjects(reloaded)
  const wantLeft564: number = projects.length
  const wantRight564: number = 2
  if (wantLeft564 === wantRight564) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:564", left: wantLeft564, right: wantRight564 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "store-persists-full-crud-roundtrip-on-disk note/test/todo.tree:1002",
    )
  }
  const wantLeft565: number = clearCompleted(reloaded)
  const wantRight565: number = 1
  if (wantLeft565 === wantRight565) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:565", left: wantLeft565, right: wantRight565 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "store-persists-full-crud-roundtrip-on-disk note/test/todo.tree:1014",
    )
  }
  if (deleteTodo(reloaded, 1)) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:566",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "store-persists-full-crud-roundtrip-on-disk note/test/todo.tree:1022",
    )
  }
  const finalStore: TodoStore = loadStore(storePath)
  const wantLeft568: number = finalStore.items.length
  const wantRight568: number = 0
  if (wantLeft568 === wantRight568) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:568", left: wantLeft568, right: wantRight568 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "store-persists-full-crud-roundtrip-on-disk note/test/todo.tree:1032",
    )
  }
  return true
}

export async function healthEndpointAndInputValidationRejectMalformedPayloads(): Promise<boolean> {
  const live: LiveServer = await openLiveServer()
  const healthResponse: HttpResponse = await httpSend("GET", `${live.baseURL}/health`, "")
  const healthBody: any = jsonReadDoc(healthResponse.body)
  const contentType: string = headerOf(healthResponse, "content-type")
  const contentOptions: string = headerOf(healthResponse, "x-content-type-options")
  const wantLeft580: number = healthResponse.status
  const wantRight580: number = 200
  if (wantLeft580 === wantRight580) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:580", left: wantLeft580, right: wantRight580 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "health-endpoint-and-input-validation-reject-malformed-payloads note/test/todo.tree:1058",
    )
  }
  if (containsIn00(contentType, "application/json")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:581",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "health-endpoint-and-input-validation-reject-malformed-payloads note/test/todo.tree:1066",
    )
  }
  const wantLeft582: string = contentOptions
  const wantRight582: string = "nosniff"
  if (wantLeft582 === wantRight582) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:582", left: wantLeft582, right: wantRight582 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "health-endpoint-and-input-validation-reject-malformed-payloads note/test/todo.tree:1075",
    )
  }
  if (jsonBool(healthBody, "ok")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:583",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "health-endpoint-and-input-validation-reject-malformed-payloads note/test/todo.tree:1083",
    )
  }
  const wantLeft584: number = jsonInt(healthBody, "count")
  const wantRight584: number = 0
  if (wantLeft584 === wantRight584) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:584", left: wantLeft584, right: wantRight584 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "health-endpoint-and-input-validation-reject-malformed-payloads note/test/todo.tree:1092",
    )
  }
  const todosUrl: string = `${live.baseURL}/api/todos`
  const badJsonResponse: HttpResponse = await httpSend("POST", todosUrl, "not-json")
  const wantLeft591: number = badJsonResponse.status
  const wantRight591: number = 400
  if (wantLeft591 === wantRight591) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:591", left: wantLeft591, right: wantRight591 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "health-endpoint-and-input-validation-reject-malformed-payloads note/test/todo.tree:1110",
    )
  }
  const blankTitleResponse: HttpResponse = await httpSend(
    "POST",
    todosUrl,
    "{\"title\":\"   \"}",
  )
  const wantLeft597: number = blankTitleResponse.status
  const wantRight597: number = 400
  if (wantLeft597 === wantRight597) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:597", left: wantLeft597, right: wantRight597 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "health-endpoint-and-input-validation-reject-malformed-payloads note/test/todo.tree:1127",
    )
  }
  const badPriorityResponse: HttpResponse = await httpSend(
    "POST",
    todosUrl,
    "{\"title\":\"Check\",\"priority\":\"extreme\"}",
  )
  const wantLeft603: number = badPriorityResponse.status
  const wantRight603: number = 400
  if (wantLeft603 === wantRight603) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:603", left: wantLeft603, right: wantRight603 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "health-endpoint-and-input-validation-reject-malformed-payloads note/test/todo.tree:1144",
    )
  }
  const wantLeft604: string = await closeLiveServer(live)
  const wantRight604: string = ""
  if (wantLeft604 === wantRight604) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:604", left: wantLeft604, right: wantRight604 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "health-endpoint-and-input-validation-reject-malformed-payloads note/test/todo.tree:1156",
    )
  }
  return true
}

export async function restApiCreatesListsFiltersAndEscapesSsrOutput(): Promise<boolean> {
  const live: LiveServer = await openLiveServer()
  const todosUrl: string = `${live.baseURL}/api/todos`
  const firstResponse: HttpResponse = await httpSend("POST", todosUrl, docsTodoPayload())
  const firstBody: any = jsonReadDoc(firstResponse.body)
  const wantLeft615: number = firstResponse.status
  const wantRight615: number = 201
  if (wantLeft615 === wantRight615) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:615", left: wantLeft615, right: wantRight615 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-creates-lists-filters-and-escapes-ssr-output note/test/todo.tree:1181",
    )
  }
  const wantLeft616: number = jsonInt(firstBody, "id")
  const wantRight616: number = 1
  if (wantLeft616 === wantRight616) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:616", left: wantLeft616, right: wantRight616 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-creates-lists-filters-and-escapes-ssr-output note/test/todo.tree:1193",
    )
  }
  const wantLeft617: string = jsonStr(firstBody, "priority")
  const wantRight617: string = "urgent"
  if (wantLeft617 === wantRight617) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:617", left: wantLeft617, right: wantRight617 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-creates-lists-filters-and-escapes-ssr-output note/test/todo.tree:1205",
    )
  }
  const secondResponse: HttpResponse = await httpSend("POST", todosUrl, scriptTodoPayload())
  const wantLeft623: number = secondResponse.status
  const wantRight623: number = 201
  if (wantLeft623 === wantRight623) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:623", left: wantLeft623, right: wantRight623 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-creates-lists-filters-and-escapes-ssr-output note/test/todo.tree:1222",
    )
  }
  const listResponse: HttpResponse = await httpSend("GET", todosUrl, "")
  const listBody: any = jsonReadDoc(listResponse.body)
  const listedItems: any = getField(listBody, "items")
  const wantLeft631: number = listResponse.status
  const wantRight631: number = 200
  if (wantLeft631 === wantRight631) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:631", left: wantLeft631, right: wantRight631 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-creates-lists-filters-and-escapes-ssr-output note/test/todo.tree:1241",
    )
  }
  const wantLeft632: number = arraySize(listedItems)
  const wantRight632: number = 2
  if (wantLeft632 === wantRight632) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:632", left: wantLeft632, right: wantRight632 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-creates-lists-filters-and-escapes-ssr-output note/test/todo.tree:1253",
    )
  }
  const wantLeft633: number = jsonInt(arrayItem(listedItems, 0), "id")
  const wantRight633: number = 1
  if (wantLeft633 === wantRight633) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:633", left: wantLeft633, right: wantRight633 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-creates-lists-filters-and-escapes-ssr-output note/test/todo.tree:1265",
    )
  }
  const filterUrl: string = `${todosUrl}?status=open&priority=urgent&q=curl`
  const filteredResponse: HttpResponse = await httpSend("GET", filterUrl, "")
  const filteredBody: any = jsonReadDoc(filteredResponse.body)
  const wantLeft641: number = filteredResponse.status
  const wantRight641: number = 200
  if (wantLeft641 === wantRight641) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:641", left: wantLeft641, right: wantRight641 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-creates-lists-filters-and-escapes-ssr-output note/test/todo.tree:1284",
    )
  }
  const wantLeft642: number = arraySize(getField(filteredBody, "items"))
  const wantRight642: number = 1
  if (wantLeft642 === wantRight642) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:642", left: wantLeft642, right: wantRight642 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-creates-lists-filters-and-escapes-ssr-output note/test/todo.tree:1296",
    )
  }
  const homeResponse: HttpResponse = await httpSend("GET", `${live.baseURL}/`, "")
  const escapedScript: string = "&lt;script&gt;alert(1)&lt;/script&gt;"
  const wantLeft649: number = homeResponse.status
  const wantRight649: number = 200
  if (wantLeft649 === wantRight649) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:649", left: wantLeft649, right: wantRight649 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-creates-lists-filters-and-escapes-ssr-output note/test/todo.tree:1314",
    )
  }
  if (containsIn00(headerOf(homeResponse, "content-type"), "text/html")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:650",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "rest-api-creates-lists-filters-and-escapes-ssr-output note/test/todo.tree:1322",
    )
  }
  if (containsIn00(homeResponse.body, "/base/style/look.css")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:651",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "rest-api-creates-lists-filters-and-escapes-ssr-output note/test/todo.tree:1327",
    )
  }
  if (containsIn00(homeResponse.body, escapedScript)) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:652",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "rest-api-creates-lists-filters-and-escapes-ssr-output note/test/todo.tree:1332",
    )
  }
  if (!containsIn00(homeResponse.body, "<script>alert(1)")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:653",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "rest-api-creates-lists-filters-and-escapes-ssr-output note/test/todo.tree:1337",
    )
  }
  const wantLeft654: string = await closeLiveServer(live)
  const wantRight654: string = ""
  if (wantLeft654 === wantRight654) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:654", left: wantLeft654, right: wantRight654 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-creates-lists-filters-and-escapes-ssr-output note/test/todo.tree:1346",
    )
  }
  return true
}

export async function restApiGetsPatchesTogglesArchivesReportsStatsAndDeletes(): Promise<boolean> {
  const live: LiveServer = await openLiveServer()
  const todosUrl: string = `${live.baseURL}/api/todos`
  const createdFirst: HttpResponse = await httpSend("POST", todosUrl, docsTodoPayload())
  const createdSecond: HttpResponse = await httpSend("POST", todosUrl, scriptTodoPayload())
  const wantLeft669: number = createdFirst.status
  const wantRight669: number = 201
  if (wantLeft669 === wantRight669) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:669", left: wantLeft669, right: wantRight669 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-gets-patches-toggles-archives-reports-stats-and-deletes note/test/todo.tree:1375",
    )
  }
  const wantLeft670: number = createdSecond.status
  const wantRight670: number = 201
  if (wantLeft670 === wantRight670) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:670", left: wantLeft670, right: wantRight670 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-gets-patches-toggles-archives-reports-stats-and-deletes note/test/todo.tree:1387",
    )
  }
  const singleResponse: HttpResponse = await httpSend("GET", `${todosUrl}/1`, "")
  const missingResponse: HttpResponse = await httpSend("GET", `${todosUrl}/999`, "")
  const wantLeft681: number = singleResponse.status
  const wantRight681: number = 200
  if (wantLeft681 === wantRight681) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:681", left: wantLeft681, right: wantRight681 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-gets-patches-toggles-archives-reports-stats-and-deletes note/test/todo.tree:1409",
    )
  }
  const wantLeft682: number = missingResponse.status
  const wantRight682: number = 404
  if (wantLeft682 === wantRight682) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:682", left: wantLeft682, right: wantRight682 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-gets-patches-toggles-archives-reports-stats-and-deletes note/test/todo.tree:1421",
    )
  }
  const patchResponse: HttpResponse = await httpSend(
    "PATCH",
    `${todosUrl}/2`,
    "{\"priority\":\"high\",\"notes\":\"Escaped safely\"}",
  )
  const patchBody: any = jsonReadDoc(patchResponse.body)
  const wantLeft689: number = patchResponse.status
  const wantRight689: number = 200
  if (wantLeft689 === wantRight689) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:689", left: wantLeft689, right: wantRight689 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-gets-patches-toggles-archives-reports-stats-and-deletes note/test/todo.tree:1439",
    )
  }
  const wantLeft690: string = jsonStr(patchBody, "priority")
  const wantRight690: string = "high"
  if (wantLeft690 === wantRight690) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:690", left: wantLeft690, right: wantRight690 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-gets-patches-toggles-archives-reports-stats-and-deletes note/test/todo.tree:1451",
    )
  }
  const wantLeft691: string = jsonStr(patchBody, "notes")
  const wantRight691: string = "Escaped safely"
  if (wantLeft691 === wantRight691) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:691", left: wantLeft691, right: wantRight691 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-gets-patches-toggles-archives-reports-stats-and-deletes note/test/todo.tree:1463",
    )
  }
  const toggleResponse: HttpResponse = await httpSend("POST", `${todosUrl}/1/toggle`, "")
  const toggleBody: any = jsonReadDoc(toggleResponse.body)
  const wantLeft698: number = toggleResponse.status
  const wantRight698: number = 200
  if (wantLeft698 === wantRight698) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:698", left: wantLeft698, right: wantRight698 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-gets-patches-toggles-archives-reports-stats-and-deletes note/test/todo.tree:1481",
    )
  }
  const wantLeft699: string = jsonStr(toggleBody, "status")
  const wantRight699: string = "done"
  if (wantLeft699 === wantRight699) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:699", left: wantLeft699, right: wantRight699 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-gets-patches-toggles-archives-reports-stats-and-deletes note/test/todo.tree:1493",
    )
  }
  const archiveResponse: HttpResponse = await httpSend("POST", `${todosUrl}/2/archive`, "")
  const archiveBody: any = jsonReadDoc(archiveResponse.body)
  const wantLeft706: number = archiveResponse.status
  const wantRight706: number = 200
  if (wantLeft706 === wantRight706) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:706", left: wantLeft706, right: wantRight706 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-gets-patches-toggles-archives-reports-stats-and-deletes note/test/todo.tree:1511",
    )
  }
  const wantLeft707: string = jsonStr(archiveBody, "status")
  const wantRight707: string = "archived"
  if (wantLeft707 === wantRight707) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:707", left: wantLeft707, right: wantRight707 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-gets-patches-toggles-archives-reports-stats-and-deletes note/test/todo.tree:1523",
    )
  }
  const statsResponse: HttpResponse = await httpSend("GET", `${live.baseURL}/api/stats`, "")
  const statsBody: any = jsonReadDoc(statsResponse.body)
  const wantLeft714: number = statsResponse.status
  const wantRight714: number = 200
  if (wantLeft714 === wantRight714) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:714", left: wantLeft714, right: wantRight714 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-gets-patches-toggles-archives-reports-stats-and-deletes note/test/todo.tree:1541",
    )
  }
  const wantLeft715: number = jsonInt(statsBody, "done")
  const wantRight715: number = 1
  if (wantLeft715 === wantRight715) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:715", left: wantLeft715, right: wantRight715 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-gets-patches-toggles-archives-reports-stats-and-deletes note/test/todo.tree:1553",
    )
  }
  const wantLeft716: number = jsonInt(statsBody, "archived")
  const wantRight716: number = 1
  if (wantLeft716 === wantRight716) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:716", left: wantLeft716, right: wantRight716 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-gets-patches-toggles-archives-reports-stats-and-deletes note/test/todo.tree:1565",
    )
  }
  const clearResponse: HttpResponse = await httpSend("DELETE", `${todosUrl}/completed`, "")
  const clearBody: any = jsonReadDoc(clearResponse.body)
  const wantLeft723: number = clearResponse.status
  const wantRight723: number = 200
  if (wantLeft723 === wantRight723) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:723", left: wantLeft723, right: wantRight723 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-gets-patches-toggles-archives-reports-stats-and-deletes note/test/todo.tree:1583",
    )
  }
  const wantLeft724: number = jsonInt(clearBody, "removed")
  const wantRight724: number = 1
  if (wantLeft724 === wantRight724) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:724", left: wantLeft724, right: wantRight724 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-gets-patches-toggles-archives-reports-stats-and-deletes note/test/todo.tree:1595",
    )
  }
  const deleteResponse: HttpResponse = await httpSend("DELETE", `${todosUrl}/2`, "")
  const deleteBody: any = jsonReadDoc(deleteResponse.body)
  const wantLeft731: number = deleteResponse.status
  const wantRight731: number = 200
  if (wantLeft731 === wantRight731) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:731", left: wantLeft731, right: wantRight731 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-gets-patches-toggles-archives-reports-stats-and-deletes note/test/todo.tree:1613",
    )
  }
  const wantLeft732: number = jsonInt(deleteBody, "deleted")
  const wantRight732: number = 2
  if (wantLeft732 === wantRight732) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:732", left: wantLeft732, right: wantRight732 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-gets-patches-toggles-archives-reports-stats-and-deletes note/test/todo.tree:1625",
    )
  }
  const repeatDeleteResponse: HttpResponse = await httpSend("DELETE", `${todosUrl}/2`, "")
  const wantLeft738: number = repeatDeleteResponse.status
  const wantRight738: number = 404
  if (wantLeft738 === wantRight738) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:738", left: wantLeft738, right: wantRight738 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-gets-patches-toggles-archives-reports-stats-and-deletes note/test/todo.tree:1642",
    )
  }
  const wantLeft739: string = await closeLiveServer(live)
  const wantRight739: string = ""
  if (wantLeft739 === wantRight739) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:739", left: wantLeft739, right: wantRight739 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-gets-patches-toggles-archives-reports-stats-and-deletes note/test/todo.tree:1654",
    )
  }
  const reloaded: TodoStore = loadStore(live.path)
  const wantLeft741: number = reloaded.items.length
  const wantRight741: number = 0
  if (wantLeft741 === wantRight741) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:741", left: wantLeft741, right: wantRight741 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "rest-api-gets-patches-toggles-archives-reports-stats-and-deletes note/test/todo.tree:1667",
    )
  }
  return true
}

export async function progressiveHtmlFormsCreateAndDeleteTasks(): Promise<boolean> {
  const live: LiveServer = await openLiveServer()
  const createFormResponse: HttpResponse = await httpSend(
    "POST",
    `${live.baseURL}/todos`,
    "title=Form+Item&project=Docs&priority=high&tags=ui,form",
  )
  const wantLeft750: number = createFormResponse.status
  const wantRight750: number = 200
  if (wantLeft750 === wantRight750) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:750", left: wantLeft750, right: wantRight750 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "progressive-html-forms-create-and-delete-tasks note/test/todo.tree:1690",
    )
  }
  if (containsIn00(createFormResponse.body, "Form Item")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:751",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "progressive-html-forms-create-and-delete-tasks note/test/todo.tree:1698",
    )
  }
  if (containsIn00(createFormResponse.body, "#form")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:752",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "progressive-html-forms-create-and-delete-tasks note/test/todo.tree:1703",
    )
  }
  const deleteFormResponse: HttpResponse = await httpSend(
    "POST",
    `${live.baseURL}/todos/1/delete`,
    "",
  )
  const wantLeft758: number = deleteFormResponse.status
  const wantRight758: number = 200
  if (wantLeft758 === wantRight758) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:758", left: wantLeft758, right: wantRight758 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "progressive-html-forms-create-and-delete-tasks note/test/todo.tree:1717",
    )
  }
  if (!containsIn00(deleteFormResponse.body, "Form Item")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:759",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "progressive-html-forms-create-and-delete-tasks note/test/todo.tree:1725",
    )
  }
  const wantLeft760: string = await closeLiveServer(live)
  const wantRight760: string = ""
  if (wantLeft760 === wantRight760) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:760", left: wantLeft760, right: wantRight760 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "progressive-html-forms-create-and-delete-tasks note/test/todo.tree:1734",
    )
  }
  const reloaded: TodoStore = loadStore(live.path)
  const wantLeft762: number = reloaded.items.length
  const wantRight762: number = 0
  if (wantLeft762 === wantRight762) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:762", left: wantLeft762, right: wantRight762 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "progressive-html-forms-create-and-delete-tasks note/test/todo.tree:1747",
    )
  }
  return true
}

export async function corsPreflightAndUnknownRoutesReturnStandardStatusCodes(): Promise<boolean> {
  const live: LiveServer = await openLiveServer()
  const optionsResponse: HttpResponse = await httpSend(
    "OPTIONS",
    `${live.baseURL}/api/todos`,
    "",
  )
  const wantLeft771: number = optionsResponse.status
  const wantRight771: number = 204
  if (wantLeft771 === wantRight771) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:771", left: wantLeft771, right: wantRight771 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "cors-preflight-and-unknown-routes-return-standard-status-codes note/test/todo.tree:1770",
    )
  }
  const methodResponse: HttpResponse = await httpSend("DELETE", `${live.baseURL}/health`, "")
  const wantLeft777: number = methodResponse.status
  const wantRight777: number = 405
  if (wantLeft777 === wantRight777) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:777", left: wantLeft777, right: wantRight777 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "cors-preflight-and-unknown-routes-return-standard-status-codes note/test/todo.tree:1787",
    )
  }
  const missingResponse: HttpResponse = await httpSend(
    "GET",
    `${live.baseURL}/missing-path`,
    "",
  )
  const wantLeft783: number = missingResponse.status
  const wantRight783: number = 404
  if (wantLeft783 === wantRight783) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:783", left: wantLeft783, right: wantRight783 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "cors-preflight-and-unknown-routes-return-standard-status-codes note/test/todo.tree:1804",
    )
  }
  const wantLeft784: string = await closeLiveServer(live)
  const wantRight784: string = ""
  if (wantLeft784 === wantRight784) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "note",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:784", left: wantLeft784, right: wantRight784 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "note/test/todo.tree#want-missed",
      ),
      "cors-preflight-and-unknown-routes-return-standard-status-codes note/test/todo.tree:1816",
    )
  }
  return true
}

export interface WantMissedLink {
  thing: string
  left: any
  right: any
}
