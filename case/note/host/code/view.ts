import { toLowerCase, trim } from "../deck/term/base/code/text"
import { computeStats, filterAndSortTodos, flipStatus, formatPriority, formatStatus, isArchived, isDone, makeTodo, nextUpTitle, validateTitle } from "./model"
import { closeScope, disposeScope, makeSignal, openScope, readSignal, writeSignal } from "../deck/term/application/code/view/reactive"
import { append, createElement, getValue, remove, serialize, setValue } from "../deck/term/application/code/dom/native/node/dom"
import { pageShell, setTitle } from "../deck/term/application/code/dom/native/node/page"
import { escapeHtml } from "../deck/term/application/code/http/escape"
import { attachEvent, bindAttribute, makeDynamicText, makeElement, makeText, renderEach, show, writeAttribute } from "../deck/term/application/code/view/render"
import type { Priority, Status, Todo, TodoFilter, TodoStats } from "./model"
import type { Signal } from "../deck/term/application/code/view/reactive"
import type { View } from "../deck/term/application/code/dom/native/node/view"

const hot = typeof __seedHot !== "undefined" ? __seedHot(import.meta.url) : undefined

import { __termInt } from "../deck/term/runtime"

const __termVariantMedium = Object.freeze({ form: "medium" as const })

const __termVariantHigh = Object.freeze({ form: "high" as const })

const __termVariantUrgent = Object.freeze({ form: "urgent" as const })

const __termVariantLow = Object.freeze({ form: "low" as const })

const __termVariantOpen = Object.freeze({ form: "open" as const })

const __termVariantArchived = Object.freeze({ form: "archived" as const })

export function priorityChipClass(itemPriority: Priority): string {
  if (itemPriority.form === "urgent") {
    return "badge badge-urgent"
  } else if (itemPriority.form === "high") {
    return "badge badge-high"
  } else if (itemPriority.form === "medium") {
    return "badge badge-medium"
  } else {
    return "badge badge-low"
  }
}

export function activeTabOf(activeFilter: TodoFilter): string {
  const chosen: string = toLowerCase(trim(activeFilter.status))
  if (chosen === "") {
    return "all"
  }
  return chosen
}

export function tabQuerySuffix(activeFilter: TodoFilter): string {
  const searchQuery: string = trim(activeFilter.query)
  if (searchQuery !== "") {
    return `&q=${searchQuery}`
  }
  return ""
}

export function toggleButtonLabel(item: Todo): string {
  if (isDone(item)) {
    return "Reopen"
  }
  return "Done"
}

export function formatTagLabel(tag: string): string {
  return `#${tag}`
}

export function formatDueLabel(due: string): string {
  return `due ${due}`
}

export function formatStatNumber(value: number): string {
  return `${value}`
}

export function formatNextLine(nextUp: string): string {
  return `Next up: ${nextUp}`
}

export function formatStatusSummary(items: Todo[]): string {
  const stats: TodoStats = computeStats(items)
  const nextTitle: string = nextUpTitle(items)
  return `${stats.open} open, ${stats.done} done, next up: ${nextTitle}`
}

export function renderStatusText(itemStatus: Status): string {
  return formatStatus(itemStatus)
}

export function renderPriorityText(itemPriority: Priority): string {
  return formatPriority(itemPriority)
}

export function canArchiveItem(item: Todo): boolean {
  return !isArchived(item)
}

export function screenFilteredItems(items: Signal<Todo[]>, activeTab: Signal<string>): Todo[] {
  const filter: TodoFilter = {
    status: readSignal(activeTab),
    project: "",
    priority: "",
    tag: "",
    query: "",
    sort: "priority",
  }
  return filterAndSortTodos(readSignal(items), filter)
}

export function cycleScreenPriority(chosenPriority: Signal<Priority>): void {
  writeSignal(chosenPriority, nextChosenPriority(readSignal(chosenPriority)))
}

export function setScreenTab(activeTab: Signal<string>, tabName: string): void {
  writeSignal(activeTab, tabName)
}

export function defaultScreenPriority(): Priority {
  return __termVariantMedium
}

export function nextChosenPriority(current: Priority): Priority {
  if (current.form === "low") {
    return __termVariantMedium
  } else if (current.form === "medium") {
    return __termVariantHigh
  } else if (current.form === "high") {
    return __termVariantUrgent
  } else {
    return __termVariantLow
  }
}

export function cyclePriorityLabel(chosen: Signal<Priority>): string {
  const label: string = formatPriority(readSignal(chosen))
  return `Priority: ${label}`
}

export function addScreenTodo(
  titleField: View,
  items: Signal<Todo[]>,
  nextId: Signal<number>,
  chosenPriority: Signal<Priority>,
): void {
  const raw: string = trim(getValue(titleField))
  if (validateTitle(raw)) {
    const currentItems: Todo[] = readSignal(items)
    const id: number = readSignal(nextId)
    const updated: Todo[] = ([] as Todo[])
    for (const existing of currentItems) {
      updated.push(existing)
    }
    const emptyTags: string[] = ([] as string[])
    updated.push(makeTodo(
      id,
      raw,
      "",
      "",
      readSignal(chosenPriority),
      __termVariantOpen,
      "",
      emptyTags,
      "",
      "",
    ))
    writeSignal(nextId, __termInt(id + 1))
    writeSignal(items, updated)
    setValue(titleField, "")
  }
}

export function toggleScreenTodo(items: Signal<Todo[]>, targetId: number): void {
  const out: Todo[] = ([] as Todo[])
  for (const item of readSignal(items)) {
    if (item.id === targetId) {
      out.push(makeTodo(
        item.id,
        item.title,
        item.notes,
        item.project,
        item.priority,
        flipStatus(item.status),
        item.due,
        item.tags,
        item.createdAt,
        item.updatedAt,
      ))
    } else {
      out.push(item)
    }
  }
  writeSignal(items, out)
}

export function archiveScreenTodo(items: Signal<Todo[]>, targetId: number): void {
  const out: Todo[] = ([] as Todo[])
  for (const item of readSignal(items)) {
    if (item.id === targetId) {
      out.push(makeTodo(
        item.id,
        item.title,
        item.notes,
        item.project,
        item.priority,
        __termVariantArchived,
        item.due,
        item.tags,
        item.createdAt,
        item.updatedAt,
      ))
    } else {
      out.push(item)
    }
  }
  writeSignal(items, out)
}

export function removeScreenTodo(items: Signal<Todo[]>, targetId: number): void {
  const out: Todo[] = ([] as Todo[])
  for (const item of readSignal(items)) {
    if (item.id !== targetId) {
      out.push(item)
    }
  }
  writeSignal(items, out)
}

export function todoHero(host: View) {
  const __seed = (hot && hot.data.signals && hot.data.signals["todoHero"]) || {}
  const __scope = openScope()
  const view0 = makeElement("header")
  writeAttribute(view0, "class", "hero")
  const view1 = makeElement("h1")
  writeAttribute(view1, "class", "hero-title")
  const view2 = makeText("Todo")
  append(view1, view2)
  append(view0, view1)
  const view3 = makeElement("p")
  writeAttribute(view3, "class", "hero-sub")
  const view4 = makeText("Typed tasks across web REST, SSR, Rust, iOS, and Android.")
  append(view3, view4)
  append(view0, view3)
  append(host, view0)
  closeScope()
  if (hot) (hot.data.instances || (hot.data.instances = [])).push({
    zone: "todoHero",
    host: host,
    signals: {  },
    scope: __scope,
    nodes: [view0],
  })
}

export function todoStatsBar(host: View, stats: TodoStats, nextUp: string) {
  const __seed = (hot && hot.data.signals && hot.data.signals["todoStatsBar"]) || {}
  const __scope = openScope()
  const view0 = makeElement("section")
  const view1 = makeElement("div")
  writeAttribute(view1, "class", "stats-grid")
  const view2 = makeElement("div")
  writeAttribute(view2, "class", "stat-card")
  const view3 = makeElement("span")
  writeAttribute(view3, "class", "stat-label")
  const view4 = makeText("Total")
  append(view3, view4)
  append(view2, view3)
  const view5 = makeElement("strong")
  writeAttribute(view5, "class", "stat-value")
  const view6 = makeDynamicText(() => formatStatNumber(stats.total))
  append(view5, view6)
  append(view2, view5)
  append(view1, view2)
  const view7 = makeElement("div")
  writeAttribute(view7, "class", "stat-card")
  const view8 = makeElement("span")
  writeAttribute(view8, "class", "stat-label")
  const view9 = makeText("Open")
  append(view8, view9)
  append(view7, view8)
  const view10 = makeElement("strong")
  writeAttribute(view10, "class", "stat-value")
  const view11 = makeDynamicText(() => formatStatNumber(stats.open))
  append(view10, view11)
  append(view7, view10)
  append(view1, view7)
  const view12 = makeElement("div")
  writeAttribute(view12, "class", "stat-card")
  const view13 = makeElement("span")
  writeAttribute(view13, "class", "stat-label")
  const view14 = makeText("Done")
  append(view13, view14)
  append(view12, view13)
  const view15 = makeElement("strong")
  writeAttribute(view15, "class", "stat-value")
  const view16 = makeDynamicText(() => formatStatNumber(stats.done))
  append(view15, view16)
  append(view12, view15)
  append(view1, view12)
  const view17 = makeElement("div")
  writeAttribute(view17, "class", "stat-card")
  const view18 = makeElement("span")
  writeAttribute(view18, "class", "stat-label")
  const view19 = makeText("Urgent")
  append(view18, view19)
  append(view17, view18)
  const view20 = makeElement("strong")
  writeAttribute(view20, "class", "stat-value")
  const view21 = makeDynamicText(() => formatStatNumber(stats.urgentOpen))
  append(view20, view21)
  append(view17, view20)
  append(view1, view17)
  append(view0, view1)
  const view22 = makeElement("div")
  writeAttribute(view22, "class", "next-banner")
  const view23 = makeElement("span")
  const view24 = makeDynamicText(() => formatNextLine(nextUp))
  append(view23, view24)
  append(view22, view23)
  append(view0, view22)
  append(host, view0)
  closeScope()
  if (hot) (hot.data.instances || (hot.data.instances = [])).push({
    zone: "todoStatsBar",
    host: host,
    signals: {  },
    scope: __scope,
    nodes: [view0],
  })
}

export function todoQuickAdd(host: View) {
  const __seed = (hot && hot.data.signals && hot.data.signals["todoQuickAdd"]) || {}
  const __scope = openScope()
  const view0 = makeElement("section")
  writeAttribute(view0, "class", "add-panel")
  const view1 = makeElement("form")
  writeAttribute(view1, "method", "post")
  writeAttribute(view1, "action", "/todos")
  const view2 = makeElement("div")
  writeAttribute(view2, "class", "form-row")
  const view3 = makeElement("input")
  writeAttribute(view3, "class", "field")
  writeAttribute(view3, "name", "title")
  writeAttribute(view3, "placeholder", "What needs doing?")
  append(view2, view3)
  const view4 = makeElement("input")
  writeAttribute(view4, "class", "field")
  writeAttribute(view4, "name", "project")
  writeAttribute(view4, "placeholder", "Project")
  append(view2, view4)
  const view5 = makeElement("input")
  writeAttribute(view5, "class", "field")
  writeAttribute(view5, "name", "priority")
  writeAttribute(view5, "placeholder", "Priority (low|medium|high|urgent)")
  append(view2, view5)
  append(view1, view2)
  const view6 = makeElement("div")
  writeAttribute(view6, "class", "form-row")
  const view7 = makeElement("input")
  writeAttribute(view7, "class", "field")
  writeAttribute(view7, "type", "date")
  writeAttribute(view7, "name", "due")
  append(view6, view7)
  const view8 = makeElement("input")
  writeAttribute(view8, "class", "field")
  writeAttribute(view8, "name", "tags")
  writeAttribute(view8, "placeholder", "Tags (comma separated)")
  append(view6, view8)
  const view9 = makeElement("input")
  writeAttribute(view9, "class", "field")
  writeAttribute(view9, "name", "notes")
  writeAttribute(view9, "placeholder", "Optional notes")
  append(view6, view9)
  const view10 = makeElement("button")
  writeAttribute(view10, "class", "btn-primary")
  writeAttribute(view10, "type", "submit")
  const view11 = makeText("Add task")
  append(view10, view11)
  append(view6, view10)
  append(view1, view6)
  append(view0, view1)
  append(host, view0)
  closeScope()
  if (hot) (hot.data.instances || (hot.data.instances = [])).push({
    zone: "todoQuickAdd",
    host: host,
    signals: {  },
    scope: __scope,
    nodes: [view0],
  })
}

export function todoFilterBar(host: View, activeFilter: TodoFilter, projects: string[]) {
  const __seed = (hot && hot.data.signals && hot.data.signals["todoFilterBar"]) || {}
  const __scope = openScope()
  const view0 = makeElement("section")
  writeAttribute(view0, "class", "filter-panel")
  const view1 = makeElement("nav")
  writeAttribute(view1, "class", "filter-tabs")
  show(
    view1,
    () => activeTabOf(activeFilter) === "all",
    () => {
      const view2 = makeElement("a")
      writeAttribute(view2, "class", "tab")
      bindAttribute(view2, "href", () => `/?status=all${tabQuerySuffix(activeFilter)}`)
      writeAttribute(view2, "data-state", "active")
      const view3 = makeText("All")
      append(view2, view3)
      return view2
    },
    () => {
      const view4 = makeElement("a")
      writeAttribute(view4, "class", "tab")
      bindAttribute(view4, "href", () => `/?status=all${tabQuerySuffix(activeFilter)}`)
      writeAttribute(view4, "data-state", "inactive")
      const view5 = makeText("All")
      append(view4, view5)
      return view4
    },
  )
  show(
    view1,
    () => activeTabOf(activeFilter) === "open",
    () => {
      const view6 = makeElement("a")
      writeAttribute(view6, "class", "tab")
      bindAttribute(view6, "href", () => `/?status=open${tabQuerySuffix(activeFilter)}`)
      writeAttribute(view6, "data-state", "active")
      const view7 = makeText("Open")
      append(view6, view7)
      return view6
    },
    () => {
      const view8 = makeElement("a")
      writeAttribute(view8, "class", "tab")
      bindAttribute(view8, "href", () => `/?status=open${tabQuerySuffix(activeFilter)}`)
      writeAttribute(view8, "data-state", "inactive")
      const view9 = makeText("Open")
      append(view8, view9)
      return view8
    },
  )
  show(
    view1,
    () => activeTabOf(activeFilter) === "done",
    () => {
      const view10 = makeElement("a")
      writeAttribute(view10, "class", "tab")
      bindAttribute(view10, "href", () => `/?status=done${tabQuerySuffix(activeFilter)}`)
      writeAttribute(view10, "data-state", "active")
      const view11 = makeText("Done")
      append(view10, view11)
      return view10
    },
    () => {
      const view12 = makeElement("a")
      writeAttribute(view12, "class", "tab")
      bindAttribute(view12, "href", () => `/?status=done${tabQuerySuffix(activeFilter)}`)
      writeAttribute(view12, "data-state", "inactive")
      const view13 = makeText("Done")
      append(view12, view13)
      return view12
    },
  )
  show(
    view1,
    () => activeTabOf(activeFilter) === "archived",
    () => {
      const view14 = makeElement("a")
      writeAttribute(view14, "class", "tab")
      bindAttribute(view14, "href", () => `/?status=archived${tabQuerySuffix(activeFilter)}`)
      writeAttribute(view14, "data-state", "active")
      const view15 = makeText("Archived")
      append(view14, view15)
      return view14
    },
    () => {
      const view16 = makeElement("a")
      writeAttribute(view16, "class", "tab")
      bindAttribute(view16, "href", () => `/?status=archived${tabQuerySuffix(activeFilter)}`)
      writeAttribute(view16, "data-state", "inactive")
      const view17 = makeText("Archived")
      append(view16, view17)
      return view16
    },
  )
  renderEach(
    view1,
    () => projects,
    (projectName) => {
      const view18 = makeElement("a")
      writeAttribute(view18, "class", "chip")
      bindAttribute(view18, "href", () => `/?project=${projectName}`)
      const view19 = makeDynamicText(() => projectName)
      append(view18, view19)
      return view18
    },
  )
  append(view0, view1)
  const view20 = makeElement("div")
  writeAttribute(view20, "class", "form-row")
  const view21 = makeElement("form")
  writeAttribute(view21, "class", "search-form")
  writeAttribute(view21, "method", "get")
  writeAttribute(view21, "action", "/")
  const view22 = makeElement("input")
  writeAttribute(view22, "class", "field")
  writeAttribute(view22, "name", "q")
  writeAttribute(view22, "placeholder", "Search todos...")
  bindAttribute(view22, "value", () => activeFilter.query)
  append(view21, view22)
  const view23 = makeElement("button")
  writeAttribute(view23, "class", "btn-ghost")
  writeAttribute(view23, "type", "submit")
  const view24 = makeText("Filter")
  append(view23, view24)
  append(view21, view23)
  append(view20, view21)
  const view25 = makeElement("form")
  writeAttribute(view25, "method", "post")
  writeAttribute(view25, "action", "/todos/completed/delete")
  const view26 = makeElement("button")
  writeAttribute(view26, "class", "btn-ghost")
  writeAttribute(view26, "type", "submit")
  const view27 = makeText("Clear done")
  append(view26, view27)
  append(view25, view26)
  append(view20, view25)
  append(view0, view20)
  append(host, view0)
  closeScope()
  if (hot) (hot.data.instances || (hot.data.instances = [])).push({
    zone: "todoFilterBar",
    host: host,
    signals: {  },
    scope: __scope,
    nodes: [view0],
  })
}

export function todoListView(host: View, todos: Todo[]) {
  const __seed = (hot && hot.data.signals && hot.data.signals["todoListView"]) || {}
  const __scope = openScope()
  const view0 = makeElement("section")
  show(
    view0,
    () => todos.length === 0,
    () => {
      const view1 = makeElement("div")
      writeAttribute(view1, "class", "empty-box")
      const view2 = makeText("No todos match this filter.")
      append(view1, view2)
      return view1
    },
    () => {
      const view3 = makeElement("ul")
      writeAttribute(view3, "class", "todo-list")
      renderEach(
        view3,
        () => todos,
        (item) => {
          const view4 = makeElement("li")
          writeAttribute(view4, "class", "card")
          bindAttribute(view4, "data-state", () => `${renderStatusText(item.status)}`)
          const view5 = makeElement("div")
          writeAttribute(view5, "class", "card-head")
          const view6 = makeElement("div")
          writeAttribute(view6, "class", "card-title-wrap")
          const view7 = makeElement("span")
          bindAttribute(view7, "class", () => `${priorityChipClass(item.priority)}`)
          const view8 = makeDynamicText(() => renderPriorityText(item.priority))
          append(view7, view8)
          append(view6, view7)
          const view9 = makeElement("strong")
          writeAttribute(view9, "class", "card-title")
          const view10 = makeDynamicText(() => item.title)
          append(view9, view10)
          append(view6, view9)
          show(
            view6,
            () => item.project !== "",
            () => {
              const view11 = makeElement("span")
              writeAttribute(view11, "class", "chip")
              const view12 = makeDynamicText(() => item.project)
              append(view11, view12)
              return view11
            },
            () => { const frag = makeElement("seed-fragment"); return frag },
          )
          show(
            view6,
            () => item.due !== "",
            () => {
              const view13 = makeElement("span")
              writeAttribute(view13, "class", "chip")
              const view14 = makeDynamicText(() => formatDueLabel(item.due))
              append(view13, view14)
              return view13
            },
            () => { const frag = makeElement("seed-fragment"); return frag },
          )
          append(view5, view6)
          const view15 = makeElement("div")
          writeAttribute(view15, "class", "card-actions")
          const view16 = makeElement("form")
          writeAttribute(view16, "method", "post")
          bindAttribute(view16, "action", () => `/todos/${item.id}/toggle`)
          const view17 = makeElement("button")
          writeAttribute(view17, "class", "btn-ghost")
          writeAttribute(view17, "type", "submit")
          const view18 = makeDynamicText(() => toggleButtonLabel(item))
          append(view17, view18)
          append(view16, view17)
          append(view15, view16)
          show(
            view15,
            () => canArchiveItem(item),
            () => {
              const view19 = makeElement("form")
              writeAttribute(view19, "method", "post")
              bindAttribute(view19, "action", () => `/todos/${item.id}/archive`)
              const view20 = makeElement("button")
              writeAttribute(view20, "class", "btn-ghost")
              writeAttribute(view20, "type", "submit")
              const view21 = makeText("Archive")
              append(view20, view21)
              append(view19, view20)
              return view19
            },
            () => { const frag = makeElement("seed-fragment"); return frag },
          )
          const view22 = makeElement("form")
          writeAttribute(view22, "method", "post")
          bindAttribute(view22, "action", () => `/todos/${item.id}/delete`)
          const view23 = makeElement("button")
          writeAttribute(view23, "class", "btn-danger")
          writeAttribute(view23, "type", "submit")
          const view24 = makeText("Delete")
          append(view23, view24)
          append(view22, view23)
          append(view15, view22)
          append(view5, view15)
          append(view4, view5)
          show(
            view4,
            () => item.notes !== "",
            () => {
              const view25 = makeElement("p")
              writeAttribute(view25, "class", "card-notes")
              const view26 = makeDynamicText(() => item.notes)
              append(view25, view26)
              return view25
            },
            () => { const frag = makeElement("seed-fragment"); return frag },
          )
          const view27 = makeElement("div")
          writeAttribute(view27, "class", "card-meta")
          const view28 = makeElement("span")
          const view29 = makeDynamicText(() => renderStatusText(item.status))
          append(view28, view29)
          append(view27, view28)
          renderEach(
            view27,
            () => item.tags,
            (tag) => {
              const view30 = makeElement("span")
              writeAttribute(view30, "class", "chip")
              const view31 = makeDynamicText(() => formatTagLabel(tag))
              append(view30, view31)
              return view30
            },
          )
          append(view4, view27)
          return view4
        },
      )
      return view3
    },
  )
  append(host, view0)
  closeScope()
  if (hot) (hot.data.instances || (hot.data.instances = [])).push({
    zone: "todoListView",
    host: host,
    signals: {  },
    scope: __scope,
    nodes: [view0],
  })
}

export function todoHomeView(
  host: View,
  todos: Todo[],
  stats: TodoStats,
  projects: string[],
  activeFilter: TodoFilter,
  nextUp: string,
) {
  const __seed = (hot && hot.data.signals && hot.data.signals["todoHomeView"]) || {}
  const __scope = openScope()
  const shell = makeElement("main")
  writeAttribute(shell, "class", "shell")
  append(host, shell)
  todoHero(shell)
  todoStatsBar(shell, stats, nextUp)
  todoQuickAdd(shell)
  todoFilterBar(shell, activeFilter, projects)
  todoListView(shell, todos)
  closeScope()
  if (hot) (hot.data.instances || (hot.data.instances = [])).push({
    zone: "todoHomeView",
    host: host,
    signals: {  },
    scope: __scope,
    nodes: [shell],
  })
}

export function todoNotFoundView(host: View, path: string) {
  const __seed = (hot && hot.data.signals && hot.data.signals["todoNotFoundView"]) || {}
  const __scope = openScope()
  const view0 = makeElement("main")
  writeAttribute(view0, "class", "shell")
  const view1 = makeElement("h1")
  writeAttribute(view1, "class", "hero-title")
  const view2 = makeText("Not found")
  append(view1, view2)
  append(view0, view1)
  const view3 = makeElement("p")
  writeAttribute(view3, "class", "hero-sub")
  const view4 = makeDynamicText(() => path)
  append(view3, view4)
  append(view0, view3)
  append(host, view0)
  closeScope()
  if (hot) (hot.data.instances || (hot.data.instances = [])).push({
    zone: "todoNotFoundView",
    host: host,
    signals: {  },
    scope: __scope,
    nodes: [view0],
  })
}

export function todoAppScreen(host: View, initial: Todo[]) {
  const __seed = (hot && hot.data.signals && hot.data.signals["todoAppScreen"]) || {}
  const __scope = openScope()
  const items = makeSignal("items" in __seed ? __seed["items"] : initial)
  const nextId = makeSignal(
    "next-id" in __seed ? __seed["next-id"] : __termInt(initial.length + 1)
  )
  const activeTab = makeSignal("active-tab" in __seed ? __seed["active-tab"] : "all")
  const chosenPriority = makeSignal(
    "chosen-priority" in __seed ? __seed["chosen-priority"] : defaultScreenPriority()
  )
  const view0 = makeElement("main")
  writeAttribute(view0, "class", "shell")
  const view1 = makeElement("h1")
  writeAttribute(view1, "class", "hero-title")
  const view2 = makeText("Todo")
  append(view1, view2)
  append(view0, view1)
  const view3 = makeElement("p")
  writeAttribute(view3, "class", "hero-sub")
  const view4 = makeDynamicText(() => formatStatusSummary(readSignal(items)))
  append(view3, view4)
  append(view0, view3)
  const view5 = makeElement("div")
  writeAttribute(view5, "class", "form-row")
  const titleField = makeElement("input")
  writeAttribute(titleField, "class", "field")
  writeAttribute(titleField, "placeholder", "Add a todo...")
  append(view5, titleField)
  const view6 = makeElement("button")
  attachEvent(view6, "click", () => cycleScreenPriority(chosenPriority))
  writeAttribute(view6, "class", "btn-ghost")
  const view7 = makeDynamicText(() => cyclePriorityLabel(chosenPriority))
  append(view6, view7)
  append(view5, view6)
  const view8 = makeElement("button")
  attachEvent(view8, "click", () => addScreenTodo(titleField, items, nextId, chosenPriority))
  writeAttribute(view8, "class", "btn-primary")
  const view9 = makeText("Add")
  append(view8, view9)
  append(view5, view8)
  append(view0, view5)
  const view10 = makeElement("nav")
  writeAttribute(view10, "class", "filter-tabs")
  const view11 = makeElement("button")
  attachEvent(view11, "click", () => setScreenTab(activeTab, "all"))
  writeAttribute(view11, "class", "tab")
  const view12 = makeText("All")
  append(view11, view12)
  append(view10, view11)
  const view13 = makeElement("button")
  attachEvent(view13, "click", () => setScreenTab(activeTab, "open"))
  writeAttribute(view13, "class", "tab")
  const view14 = makeText("Open")
  append(view13, view14)
  append(view10, view13)
  const view15 = makeElement("button")
  attachEvent(view15, "click", () => setScreenTab(activeTab, "done"))
  writeAttribute(view15, "class", "tab")
  const view16 = makeText("Done")
  append(view15, view16)
  append(view10, view15)
  const view17 = makeElement("button")
  attachEvent(view17, "click", () => setScreenTab(activeTab, "archived"))
  writeAttribute(view17, "class", "tab")
  const view18 = makeText("Archived")
  append(view17, view18)
  append(view10, view17)
  append(view0, view10)
  const view19 = makeElement("div")
  writeAttribute(view19, "class", "todo-list")
  renderEach(
    view19,
    () => screenFilteredItems(items, activeTab),
    (item) => {
      const view20 = makeElement("div")
      writeAttribute(view20, "class", "card")
      const view21 = makeElement("div")
      writeAttribute(view21, "class", "card-title-wrap")
      const view22 = makeElement("span")
      bindAttribute(view22, "class", () => `${priorityChipClass(item.priority)}`)
      const view23 = makeDynamicText(() => renderPriorityText(item.priority))
      append(view22, view23)
      append(view21, view22)
      const view24 = makeElement("strong")
      writeAttribute(view24, "class", "card-title")
      const view25 = makeDynamicText(() => item.title)
      append(view24, view25)
      append(view21, view24)
      append(view20, view21)
      const view26 = makeElement("div")
      writeAttribute(view26, "class", "card-actions")
      const view27 = makeElement("button")
      attachEvent(view27, "click", () => toggleScreenTodo(items, item.id))
      writeAttribute(view27, "class", "btn-ghost")
      const view28 = makeDynamicText(() => toggleButtonLabel(item))
      append(view27, view28)
      append(view26, view27)
      show(
        view26,
        () => canArchiveItem(item),
        () => {
          const view29 = makeElement("button")
          attachEvent(view29, "click", () => archiveScreenTodo(items, item.id))
          writeAttribute(view29, "class", "btn-ghost")
          const view30 = makeText("Archive")
          append(view29, view30)
          return view29
        },
        () => { const frag = makeElement("seed-fragment"); return frag },
      )
      const view31 = makeElement("button")
      attachEvent(view31, "click", () => removeScreenTodo(items, item.id))
      writeAttribute(view31, "class", "btn-danger")
      const view32 = makeText("Delete")
      append(view31, view32)
      append(view26, view31)
      append(view20, view26)
      return view20
    },
  )
  append(view0, view19)
  append(host, view0)
  closeScope()
  if (hot) (hot.data.instances || (hot.data.instances = [])).push({
    zone: "todoAppScreen",
    host: host,
    signals: {
      "items": items,
      "next-id": nextId,
      "active-tab": activeTab,
      "chosen-priority": chosenPriority,
    },
    scope: __scope,
    nodes: [view0],
  })
}

export function renderHomePage(
  todos: Todo[],
  stats: TodoStats,
  projects: string[],
  activeFilter: TodoFilter,
  nextUp: string,
): string {
  const root: View = createElement("div")
  todoHomeView(root, todos, stats, projects, activeFilter, nextUp)
  setTitle("Todo")
  return pageShell(serialize(root))
}

export function safeEscape(raw: string): string {
  return escapeHtml(raw)
}


if (hot) {
  hot.dispose((data) => {
    data.signals = {}
    data.remount = []
    for (const inst of (data.instances || [])) {
      const snapshot = {}
      for (const key in inst.signals) snapshot[key] = readSignal(inst.signals[key])
      data.signals[inst.zone] = snapshot
      disposeScope(inst.scope)
      for (const node of inst.nodes) remove(node)
      data.remount.push({ zone: inst.zone, host: inst.host })
    }
    data.instances = []
  })
  hot.accept((mod) => {
    for (const entry of (hot.data.remount || [])) mod[entry.zone](entry.host)
    hot.data.remount = []
  })
}