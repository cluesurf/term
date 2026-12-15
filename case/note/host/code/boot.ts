import { buildApiServer, dispatchApi, filterFromQuery } from "./api"
import { trim as trimIn00 } from "../deck/term/base/code/text"
import { setStatus, setTitle } from "../deck/term/application/code/dom/native/node/page"
import { listProjects, listTodos, loadStore, storeStats } from "./store"
import { nextUpTitle } from "./model"
import { todoHomeView, todoNotFoundView } from "./view"
import { answerNothing } from "../deck/term/application/code/view/route-answer"
import { hasVariable, variable } from "../deck/term/base/code/environment"
import { log } from "../deck/term/base/code/console"
import { host } from "../deck/term/application/code/view/native/node/host"
import type { TodoStore } from "./store"
import type { Request, Response, Server } from "../deck/term/application/code/http/http"
import type { View } from "../deck/term/application/code/dom/native/node/view"
import type { Maybe } from "../deck/term/base/code/maybe"
import type { Todo, TodoFilter, TodoStats } from "./model"

export function routeWithStore(
  store: TodoStore,
  api: Server,
  mount: View,
  req: Request,
): Maybe<Response> {
  ;{
    const __at1 = dispatchApi(api, req)
    if (__at1.form === "some") {
    const answered = __at1.value
    return { form: "some", value: answered }
  } else {
    if (trimIn00(req.path) === "/") {
      setTitle("Todo")
      const filter: TodoFilter = filterFromQuery(req.query)
      const filtered: Todo[] = listTodos(store, filter)
      const stats: TodoStats = storeStats(store)
      const projects: string[] = listProjects(store)
      const nextUp: string = nextUpTitle(store.items)
      todoHomeView(mount, filtered, stats, projects, filter, nextUp)
      return answerNothing()
    }
    setStatus(404)
    setTitle("Not found")
    todoNotFoundView(mount, req.path)
    return answerNothing()
  }
  }
}

export async function boot(url: string, port: number): Promise<void> {
  let dataPath: string = "./data.json"
  if (hasVariable("NOTE_DATA")) {
    const rawData: string = trimIn00(variable("NOTE_DATA"))
    if (rawData !== "") {
      dataPath = rawData
    }
  }
  const store: TodoStore = loadStore(dataPath)
  const api: Server = buildApiServer(store)
  log(`note listening on http://127.0.0.1:${port} (${url})`)
  log(`data store: ${dataPath} (${store.items.length} items)`)
  await host(
    async (mount: View, req: Request) => (routeWithStore(store, api, mount, req)),
    port,
  )
}
