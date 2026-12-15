import { cellAt, computeStats, makeWorld, parseRule, ruleCodeText, seedPreset, stepWorld, toggleCell, withWrap } from "./grid"
import { closeScope, disposeScope, makeSignal, openScope, readSignal, writeSignal } from "../deck/term/application/code/view/reactive"
import { append, createElement, getValue, remove, serialize } from "../deck/term/application/code/dom/native/node/dom"
import { pageShell, setTitle } from "../deck/term/application/code/dom/native/node/page"
import { attachEvent, bindAttribute, makeDynamicText, makeElement, makeText, renderEach, show, writeAttribute } from "../deck/term/application/code/view/render"
import type { RuleSet, World, WorldStats } from "./grid"
import type { Signal } from "../deck/term/application/code/view/reactive"
import type { View } from "../deck/term/application/code/dom/native/node/view"

const hot = typeof __seedHot !== "undefined" ? __seedHot(import.meta.url) : undefined

export interface ViewCell {
  x: number
  y: number
  alive: boolean
}

export interface ViewRow {
  y: number
  cells: ViewCell[]
}

export function buildViewRows(grid: World): ViewRow[] {
  const rows: ViewRow[] = ([] as ViewRow[])
  let y: number = 0
  while (y < grid.height) {
    const line: ViewCell[] = ([] as ViewCell[])
    let x: number = 0
    while (x < grid.width) {
      const cellState: number = cellAt(grid, x, y)
      const isAlive: boolean = cellState === 1
      line.push({ x: x, y: y, alive: isAlive })
      x = x + 1
    }
    rows.push({ y: y, cells: line })
    y = y + 1
  }
  return rows
}

export function cellStateText(alive: boolean): string {
  if (alive) {
    return "active"
  }
  return "inactive"
}

export function presetFlagState(current: string, name: string): string {
  if (current === name) {
    return "active"
  }
  return "inactive"
}

export function wrapStateText(rules: RuleSet): string {
  if (rules.wrap) {
    return "active"
  }
  return "inactive"
}

export function wrapModeLabel(rules: RuleSet): string {
  if (rules.wrap) {
    return "Wrap: On"
  }
  return "Wrap: Off"
}

export function wrapWord(rules: RuleSet): string {
  if (rules.wrap) {
    return "toroidal"
  }
  return "bounded"
}

export function statsSummaryText(grid: World, rules: RuleSet): string {
  const stats: WorldStats = computeStats(grid)
  const ruleCode: string = ruleCodeText(rules)
  const edge: string = wrapWord(rules)
  const head: string = `gen ${stats.generation} | alive ${stats.alive}/${stats.total}`
  const tail: string = `dead ${stats.dead} | +${stats.bornLast} -${stats.diedLast}`
  return `${head} | ${tail} | ${ruleCode} ${edge}`
}

export function stepWorldSig(worldSig: Signal<World>, rulesSig: Signal<RuleSet>): void {
  const next: World = stepWorld(readSignal(worldSig), readSignal(rulesSig))
  writeSignal(worldSig, next)
}

export function resetWorldSig(worldSig: Signal<World>, initial: World): void {
  writeSignal(worldSig, initial)
}

export function clearWorldSig(worldSig: Signal<World>): void {
  const current: World = readSignal(worldSig)
  writeSignal(worldSig, makeWorld(current.width, current.height))
}

export function toggleWorldCell(worldSig: Signal<World>, x: number, y: number): void {
  const current: World = readSignal(worldSig)
  const toggled: World = toggleCell(current, x, y)
  writeSignal(worldSig, toggled)
}

export function flipWorldWrap(rulesSig: Signal<RuleSet>): void {
  const rules: RuleSet = readSignal(rulesSig)
  writeSignal(rulesSig, withWrap(rules, !rules.wrap))
}

export function selectWorldPreset(
  worldSig: Signal<World>,
  presetSig: Signal<string>,
  name: string,
): void {
  const current: World = readSignal(worldSig)
  writeSignal(presetSig, name)
  const seeded: World = seedPreset(name, current.width, current.height)
  writeSignal(worldSig, seeded)
}

export function applyRuleInput(field: View, rulesSig: Signal<RuleSet>): void {
  const current: RuleSet = readSignal(rulesSig)
  const raw: string = getValue(field)
  const parsed: RuleSet = parseRule(raw)
  writeSignal(rulesSig, withWrap(parsed, current.wrap))
}

export function activeStateText(current: string, slug: string): string {
  return presetFlagState(current, slug)
}

export function fluxApp(
  host: View,
  initial: World,
  initialRules: RuleSet,
  initialPreset: string,
) {
  const __seed = (hot && hot.data.signals && hot.data.signals["fluxApp"]) || {}
  const __scope = openScope()
  const worldSig = makeSignal("world-sig" in __seed ? __seed["world-sig"] : initial)
  const rulesSig = makeSignal("rules-sig" in __seed ? __seed["rules-sig"] : initialRules)
  const presetSig = makeSignal("preset-sig" in __seed ? __seed["preset-sig"] : initialPreset)
  const view0 = makeElement("div")
  writeAttribute(view0, "class", "wrap")
  const view1 = makeElement("div")
  writeAttribute(view1, "class", "top")
  const view2 = makeElement("h1")
  writeAttribute(view2, "class", "title")
  const view3 = makeText("Flux")
  append(view2, view3)
  append(view1, view2)
  const view4 = makeElement("div")
  writeAttribute(view4, "class", "stats")
  const view5 = makeDynamicText(() =>
    statsSummaryText(readSignal(worldSig), readSignal(rulesSig))
  )
  append(view4, view5)
  append(view1, view4)
  append(view0, view1)
  const view6 = makeElement("div")
  writeAttribute(view6, "class", "bar")
  const view7 = makeElement("button")
  attachEvent(view7, "click", () => stepWorldSig(worldSig, rulesSig))
  writeAttribute(view7, "class", "btn")
  const view8 = makeText("Step")
  append(view7, view8)
  append(view6, view7)
  const view9 = makeElement("button")
  attachEvent(view9, "click", () => resetWorldSig(worldSig, initial))
  writeAttribute(view9, "class", "btn")
  const view10 = makeText("Reset")
  append(view9, view10)
  append(view6, view9)
  const view11 = makeElement("button")
  attachEvent(view11, "click", () => clearWorldSig(worldSig))
  writeAttribute(view11, "class", "btn")
  const view12 = makeText("Clear")
  append(view11, view12)
  append(view6, view11)
  const view13 = makeElement("button")
  attachEvent(view13, "click", () => flipWorldWrap(rulesSig))
  writeAttribute(view13, "class", "btn")
  bindAttribute(view13, "data-state", () => wrapStateText(readSignal(rulesSig)))
  const view14 = makeDynamicText(() => wrapModeLabel(readSignal(rulesSig)))
  append(view13, view14)
  append(view6, view13)
  const view15 = makeElement("button")
  attachEvent(view15, "click", () => selectWorldPreset(worldSig, presetSig, "glider"))
  writeAttribute(view15, "class", "btn")
  bindAttribute(view15, "data-state", () => activeStateText(readSignal(presetSig), "glider"))
  const view16 = makeText("Glider")
  append(view15, view16)
  append(view6, view15)
  const view17 = makeElement("button")
  attachEvent(view17, "click", () => selectWorldPreset(worldSig, presetSig, "blinker"))
  writeAttribute(view17, "class", "btn")
  bindAttribute(view17, "data-state", () => activeStateText(readSignal(presetSig), "blinker"))
  const view18 = makeText("Blinker")
  append(view17, view18)
  append(view6, view17)
  const view19 = makeElement("button")
  attachEvent(view19, "click", () => selectWorldPreset(worldSig, presetSig, "toad"))
  writeAttribute(view19, "class", "btn")
  bindAttribute(view19, "data-state", () => activeStateText(readSignal(presetSig), "toad"))
  const view20 = makeText("Toad")
  append(view19, view20)
  append(view6, view19)
  const view21 = makeElement("button")
  attachEvent(view21, "click", () => selectWorldPreset(worldSig, presetSig, "pulsar"))
  writeAttribute(view21, "class", "btn")
  bindAttribute(view21, "data-state", () => activeStateText(readSignal(presetSig), "pulsar"))
  const view22 = makeText("Pulsar")
  append(view21, view22)
  append(view6, view21)
  const view23 = makeElement("button")
  attachEvent(view23, "click", () => selectWorldPreset(worldSig, presetSig, "r-pentomino"))
  writeAttribute(view23, "class", "btn")
  bindAttribute(
    view23,
    "data-state",
    () => activeStateText(readSignal(presetSig), "r-pentomino"),
  )
  const view24 = makeText("R-pentomino")
  append(view23, view24)
  append(view6, view23)
  const view25 = makeElement("button")
  attachEvent(view25, "click", () => selectWorldPreset(worldSig, presetSig, "gosper"))
  writeAttribute(view25, "class", "btn")
  bindAttribute(view25, "data-state", () => activeStateText(readSignal(presetSig), "gosper"))
  const view26 = makeText("Gosper")
  append(view25, view26)
  append(view6, view25)
  const ruleField = makeElement("input")
  writeAttribute(ruleField, "class", "field")
  writeAttribute(ruleField, "placeholder", "B3/S23")
  bindAttribute(ruleField, "value", () => ruleCodeText(readSignal(rulesSig)))
  append(view6, ruleField)
  const view27 = makeElement("button")
  attachEvent(view27, "click", () => applyRuleInput(ruleField, rulesSig))
  writeAttribute(view27, "class", "btn")
  const view28 = makeText("Apply Rule")
  append(view27, view28)
  append(view6, view27)
  append(view0, view6)
  const view29 = makeElement("div")
  writeAttribute(view29, "class", "board")
  renderEach(
    view29,
    () => buildViewRows(readSignal(worldSig)),
    (line) => {
      const view30 = makeElement("div")
      writeAttribute(view30, "class", "row")
      renderEach(
        view30,
        () => line.cells,
        (cell) => {
          const view31 = makeElement("button")
          attachEvent(view31, "click", () => toggleWorldCell(worldSig, cell.x, cell.y))
          writeAttribute(view31, "class", "cell")
          bindAttribute(view31, "data-state", () => cellStateText(cell.alive))
          return view31
        },
      )
      return view30
    },
  )
  append(view0, view29)
  append(host, view0)
  closeScope()
  if (hot) (hot.data.instances || (hot.data.instances = [])).push({
    zone: "fluxApp",
    host: host,
    signals: { "world-sig": worldSig, "rules-sig": rulesSig, "preset-sig": presetSig },
    scope: __scope,
    nodes: [view0],
  })
}

export function renderViewHtml(grid: World, rules: RuleSet, preset: string): string {
  setTitle(`Flux - ${rules.name}`)
  const root: View = createElement("div")
  fluxApp(root, grid, rules, preset)
  return pageShell(serialize(root))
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