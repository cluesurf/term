import { listGet, listPush } from "../deck/term/base/code/list"
import { charAt, charCount, toLowerCase, toUpperCase, trim } from "../deck/term/base/code/text"

import { __termInt, __termIntStop, __termShare } from "../deck/term/runtime"

export interface RuleSet {
  name: string
  born: number[]
  survive: number[]
  wrap: boolean
}

export interface World {
  width: number
  height: number
  generation: number
  cells: number[]
  bornLast: number
  diedLast: number
}

export interface WorldStats {
  generation: number
  alive: number
  dead: number
  total: number
  bornLast: number
  diedLast: number
}

export function makeRule(
  name: string,
  born: number[],
  survive: number[],
  wrap: boolean,
): RuleSet {
  return { name: name, born: born, survive: survive, wrap: wrap }
}

export function withWrap(rules: RuleSet, wrap: boolean): RuleSet {
  return makeRule(rules.name, rules.born, rules.survive, wrap)
}

export function maxNumber(first: number, second: number): number {
  if (first > second) {
    return first
  }
  return second
}

export function halfFloor(value: number): number {
  return Math.trunc(__termInt(value - value % 2) / 2)
}

export function originCoord(size: number, centered: boolean, offset: number): number {
  if (centered) {
    const __n0 = halfFloor(size) - offset; if (
      !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
    ) __termIntStop(__n0); return __n0
  }
  return offset
}

export function wrapCoord(coord: number, limit: number): number {
  const __n1 = coord % limit; if (
    !(__n1 <= 9007199254740991 && __n1 >= -9007199254740991)
  ) __termIntStop(__n1); const remainder: number = __n1
  if (remainder < 0) {
    const __n2 = remainder + limit; if (
      !(__n2 <= 9007199254740991 && __n2 >= -9007199254740991)
    ) __termIntStop(__n2); return __n2
  }
  if (remainder === 0) {
    return 0
  }
  return remainder
}

export function clampCoord(coord: number, limit: number): number {
  if (coord < 0) {
    return 0
  }
  if (coord >= limit) {
    const __n3 = limit - 1; if (
      !(__n3 <= 9007199254740991 && __n3 >= -9007199254740991)
    ) __termIntStop(__n3); return __n3
  }
  return coord
}

export function cellIndex(width: number, x: number, y: number): number {
  const __n4 = __termInt(y * width) + x; if (
    !(__n4 <= 9007199254740991 && __n4 >= -9007199254740991)
  ) __termIntStop(__n4); return __n4
}

export function makeWorld(width: number, height: number): World {
  const safeWidth: number = maxNumber(width, 1)
  const safeHeight: number = maxNumber(height, 1)
  const __n5 = safeWidth * safeHeight; if (
    !(__n5 <= 9007199254740991 && __n5 >= -9007199254740991)
  ) __termIntStop(__n5); const total: number = __n5
  const cells: number[] = ([] as number[])
  let index: number = 0
  while (index < total) {
    cells.push(0)
    index = index + 1
  }
  return {
    width: safeWidth,
    height: safeHeight,
    generation: 0,
    cells: cells,
    bornLast: 0,
    diedLast: 0,
  }
}

export function cellAt(grid: World, x: number, y: number): number {
  if (grid.width <= 0 || grid.height <= 0) {
    return 0
  }
  if (x < 0 || x >= grid.width) {
    return 0
  }
  if (y < 0 || y >= grid.height) {
    return 0
  }
  const index: number = cellIndex(grid.width, x, y)
  if (index >= 0 && index < grid.cells.length) {
    return listGet(grid.cells, index)
  }
  return 0
}

export function cellAtMode(grid: World, x: number, y: number, wrap: boolean): number {
  if (grid.width <= 0 || grid.height <= 0) {
    return 0
  }
  if (wrap) {
    const wrappedX: number = wrapCoord(x, grid.width)
    const wrappedY: number = wrapCoord(y, grid.height)
    return cellAt(grid, wrappedX, wrappedY)
  }
  return cellAt(grid, x, y)
}

export function forkBit(value: number): number {
  if (value !== 0) {
    return 1
  }
  return 0
}

export function setCell(grid: World, x: number, y: number, value: number): World {
  if (grid.width <= 0 || grid.height <= 0) {
    return grid
  }
  if (x < 0 || x >= grid.width) {
    return grid
  }
  if (y < 0 || y >= grid.height) {
    return grid
  }
  const target: number = cellIndex(grid.width, x, y)
  const bit: number = forkBit(value)
  const nextCells: number[] = ([] as number[])
  ;{ const __walked1 = grid.cells; for (let index = 0; index < __walked1.length; index++) {
    const cell = __walked1[index]!
    if (index === target) {
      nextCells.push(bit)
    } else {
      nextCells.push(cell)
    }
  } }
  return {
    width: grid.width,
    height: grid.height,
    generation: grid.generation,
    cells: nextCells,
    bornLast: grid.bornLast,
    diedLast: grid.diedLast,
  }
}

export function toggleCell(grid: World, x: number, y: number): World {
  const currentState: number = cellAt(grid, x, y)
  if (currentState === 1) {
    return setCell(grid, x, y, 0)
  }
  return setCell(grid, x, y, 1)
}

export function countNeighbors(grid: World, x: number, y: number, wrap: boolean): number {
  let total: number = 0
  let dy: number = -1
  while (dy <= 1) {
    let dx: number = -1
    while (dx <= 1) {
      if (dx !== 0 || dy !== 0) {
        const __n6 = x + dx; if (
          !(__n6 <= 9007199254740991 && __n6 >= -9007199254740991)
        ) __termIntStop(__n6); const neighborX: number = __n6
        const __n7 = y + dy; if (
          !(__n7 <= 9007199254740991 && __n7 >= -9007199254740991)
        ) __termIntStop(__n7); const neighborY: number = __n7
        const neighborCell: number = cellAtMode(grid, neighborX, neighborY, wrap)
        const __n8 = total + neighborCell; if (
          !(__n8 <= 9007199254740991 && __n8 >= -9007199254740991)
        ) __termIntStop(__n8); total = __n8
      }
      dx = dx + 1
    }
    dy = dy + 1
  }
  return total
}

export function digitValue(character: string): number {
  if (character === "0") {
    return 0
  }
  if (character === "1") {
    return 1
  }
  if (character === "2") {
    return 2
  }
  if (character === "3") {
    return 3
  }
  if (character === "4") {
    return 4
  }
  if (character === "5") {
    return 5
  }
  if (character === "6") {
    return 6
  }
  if (character === "7") {
    return 7
  }
  if (character === "8") {
    return 8
  }
  return -1
}

export function containsNumber(numbers: number[], needle: number): boolean {
  for (const item of numbers) {
    if (item === needle) {
      return true
    }
  }
  return false
}

export function pushUniqueNumber(numbers: number[], value: number): number[] {
  if (!containsNumber(numbers, value)) {
    numbers.push(value)
  }
  return numbers
}

export function formatDigits(numbers: number[]): string {
  let result: string = ""
  for (const digit of numbers) {
    result = `${result}${digit}`
  }
  return result
}

export function ruleCodeText(rules: RuleSet): string {
  const bornText: string = formatDigits(rules.born)
  const surviveText: string = formatDigits(rules.survive)
  return `B${bornText}/S${surviveText}`
}

export function conwayRule(): RuleSet {
  const born: number[] = ([] as number[])
  born.push(3)
  const survive: number[] = ([] as number[])
  survive.push(2)
  survive.push(3)
  return makeRule("Conway Life (B3/S23)", born, survive, true)
}

export function parseRuleSpec(raw: string): RuleSet {
  const upper: string = toUpperCase(trim(raw))
  const length: number = charCount(upper)
  let born: number[] = ([] as number[])
  let survive: number[] = ([] as number[])
  let mode: number = 0
  let hasMarker: boolean = false
  let index: number = 0
  while (index < length) {
    const character: string = charAt(upper, index)
    if (character === "B") {
      mode = 1
      hasMarker = true
    } else if (character === "S") {
      mode = 2
      hasMarker = true
    } else {
      const digit: number = digitValue(character)
      if (digit >= 0) {
        if (mode === 1) {
          born = pushUniqueNumber(born, digit)
        }
        if (mode === 2) {
          survive = pushUniqueNumber(survive, digit)
        }
      }
    }
    index = index + 1
  }
  if (!hasMarker) {
    return conwayRule()
  }
  const code: string = `B${formatDigits(born)}/S${formatDigits(survive)}`
  if (code === "B3/S23") {
    return makeRule("Conway Life (B3/S23)", born, survive, true)
  }
  if (code === "B36/S23") {
    return makeRule("HighLife (B36/S23)", born, survive, true)
  }
  if (code === "B2/S") {
    return makeRule("Seeds (B2/S)", born, survive, true)
  }
  if (code === "B3678/S34678") {
    return makeRule("Day & Night (B3678/S34678)", born, survive, true)
  }
  return makeRule(code, born, survive, true)
}

export function parseRule(raw: string): RuleSet {
  const clean: string = toLowerCase(trim(raw))
  if (clean === "" || clean === "life") {
    return conwayRule()
  }
  if (clean === "conway") {
    return conwayRule()
  }
  if (clean === "highlife") {
    return parseRuleSpec("B36/S23")
  }
  if (clean === "seeds") {
    return parseRuleSpec("B2/S")
  }
  if (clean === "day-and-night" || clean === "day&night") {
    return parseRuleSpec("B3678/S34678")
  }
  return parseRuleSpec(raw)
}

export function ruleConway(wrap: boolean = true): RuleSet {
  return withWrap(parseRule("B3/S23"), wrap)
}

export function ruleHighlife(wrap: boolean = true): RuleSet {
  return withWrap(parseRule("B36/S23"), wrap)
}

export function ruleSeeds(wrap: boolean = true): RuleSet {
  return withWrap(parseRule("B2/S"), wrap)
}

export function ruleDayNight(wrap: boolean = true): RuleSet {
  return withWrap(parseRule("B3678/S34678"), wrap)
}

export function stepWorld(grid: World, rules: RuleSet): World {
  const nextCells: number[] = ([] as number[])
  let bornCount: number = 0
  let diedCount: number = 0
  let y: number = 0
  while (y < grid.height) {
    let x: number = 0
    while (x < grid.width) {
      const current: number = cellAt(grid, x, y)
      const neighbors: number = countNeighbors(grid, x, y, rules.wrap)
      const canStay: boolean = containsNumber(rules.survive, neighbors)
      const canBirth: boolean = containsNumber(rules.born, neighbors)
      let nextState: number = 0
      if (current === 1 && canStay) {
        nextState = 1
      } else if (current === 1) {
        const __n9 = diedCount + 1; if (
          !(__n9 <= 9007199254740991 && __n9 >= -9007199254740991)
        ) __termIntStop(__n9); diedCount = __n9
      } else if (canBirth) {
        nextState = 1
        const __n10 = bornCount + 1; if (
          !(__n10 <= 9007199254740991 && __n10 >= -9007199254740991)
        ) __termIntStop(__n10); bornCount = __n10
      }
      nextCells.push(nextState)
      x = x + 1
    }
    y = y + 1
  }
  return {
    width: grid.width,
    height: grid.height,
    generation: __termInt(grid.generation + 1),
    cells: nextCells,
    bornLast: bornCount,
    diedLast: diedCount,
  }
}

export function runSteps(grid: World, rules: RuleSet, steps: number): World {
  let current: World = grid
  let step: number = 0
  while (step < steps) {
    current = stepWorld(current, rules)
    step = step + 1
  }
  return current
}

export function computeStats(grid: World): WorldStats {
  const total: number = grid.cells.length
  let alive: number = 0
  let index: number = 0
  while (index < total) {
    if (listGet(grid.cells, index) === 1) {
      const __n11 = alive + 1; if (
        !(__n11 <= 9007199254740991 && __n11 >= -9007199254740991)
      ) __termIntStop(__n11); alive = __n11
    }
    index = index + 1
  }
  return {
    generation: grid.generation,
    alive: alive,
    dead: __termInt(total - alive),
    total: total,
    bornLast: grid.bornLast,
    diedLast: grid.diedLast,
  }
}

export function worldsEqual(left: World, right: World): boolean {
  if (left.width !== right.width || left.height !== right.height) {
    return false
  }
  if (left.cells.length !== right.cells.length) {
    return false
  }
  let index: number = 0
  while (index < left.cells.length && index < right.cells.length) {
    if (listGet(left.cells, index) !== listGet(right.cells, index)) {
      return false
    }
    const __n12 = index + 1; if (
      !(__n12 <= 9007199254740991 && __n12 >= -9007199254740991)
    ) __termIntStop(__n12); index = __n12
  }
  return true
}

export interface CoordBag {
  xs: number[]
  ys: number[]
}

export function coordBagAddPoint(self: CoordBag, x: number, y: number): void {
  self.xs.push(x)
  self.ys.push(y)
}

export function coordBagAddPulsarQuad(self: CoordBag, x: number, y: number): void {
  coordBagAddPoint(self, x, y)
  coordBagAddPoint(self, __termInt(12 - x), y)
  coordBagAddPoint(self, x, __termInt(12 - y))
  coordBagAddPoint(self, __termInt(12 - x), __termInt(12 - y))
}

export function makeCoordBag(): CoordBag {
  const xs: number[] = ([] as number[])
  const ys: number[] = ([] as number[])
  return __termShare({ xs: xs, ys: ys })
}

export function stampPoints(
  base: World,
  originX: number,
  originY: number,
  bag: CoordBag,
): World {
  let current: World = base
  let index: number = 0
  while (index < bag.xs.length && index < bag.ys.length) {
    const __n13 = originX + listGet(bag.xs, index); if (
      !(__n13 <= 9007199254740991 && __n13 >= -9007199254740991)
    ) __termIntStop(__n13); const cellX: number = __n13
    const __n14 = originY + listGet(bag.ys, index); if (
      !(__n14 <= 9007199254740991 && __n14 >= -9007199254740991)
    ) __termIntStop(__n14); const cellY: number = __n14
    current = setCell(current, cellX, cellY, 1)
    const __n15 = index + 1; if (
      !(__n15 <= 9007199254740991 && __n15 >= -9007199254740991)
    ) __termIntStop(__n15); index = __n15
  }
  return current
}

export function seedGlider(width: number, height: number): World {
  const grid: World = makeWorld(width, height)
  const originX: number = originCoord(grid.width, false, 2)
  const originY: number = originCoord(grid.height, false, 2)
  const bag: CoordBag = __termShare({ xs: ([] as number[]), ys: ([] as number[]) })
  coordBagAddPoint(bag, 1, 0)
  coordBagAddPoint(bag, 2, 1)
  coordBagAddPoint(bag, 0, 2)
  coordBagAddPoint(bag, 1, 2)
  coordBagAddPoint(bag, 2, 2)
  return stampPoints(grid, originX, originY, bag)
}

export function seedBlinker(width: number, height: number): World {
  const grid: World = makeWorld(width, height)
  const originX: number = originCoord(grid.width, true, 1)
  const originY: number = originCoord(grid.height, true, 0)
  const bag: CoordBag = __termShare({ xs: ([] as number[]), ys: ([] as number[]) })
  coordBagAddPoint(bag, 0, 0)
  coordBagAddPoint(bag, 1, 0)
  coordBagAddPoint(bag, 2, 0)
  return stampPoints(grid, originX, originY, bag)
}

export function seedToad(width: number, height: number): World {
  const grid: World = makeWorld(width, height)
  const originX: number = originCoord(grid.width, true, 2)
  const originY: number = originCoord(grid.height, true, 1)
  const bag: CoordBag = __termShare({ xs: ([] as number[]), ys: ([] as number[]) })
  coordBagAddPoint(bag, 1, 0)
  coordBagAddPoint(bag, 2, 0)
  coordBagAddPoint(bag, 3, 0)
  coordBagAddPoint(bag, 0, 1)
  coordBagAddPoint(bag, 1, 1)
  coordBagAddPoint(bag, 2, 1)
  return stampPoints(grid, originX, originY, bag)
}

export function seedPulsar(width: number, height: number): World {
  const grid: World = makeWorld(width, height)
  const originX: number = originCoord(grid.width, true, 6)
  const originY: number = originCoord(grid.height, true, 6)
  const bag: CoordBag = __termShare({ xs: ([] as number[]), ys: ([] as number[]) })
  coordBagAddPulsarQuad(bag, 2, 0)
  coordBagAddPulsarQuad(bag, 3, 0)
  coordBagAddPulsarQuad(bag, 4, 0)
  coordBagAddPulsarQuad(bag, 0, 2)
  coordBagAddPulsarQuad(bag, 0, 3)
  coordBagAddPulsarQuad(bag, 0, 4)
  coordBagAddPulsarQuad(bag, 5, 2)
  coordBagAddPulsarQuad(bag, 5, 3)
  coordBagAddPulsarQuad(bag, 5, 4)
  coordBagAddPulsarQuad(bag, 2, 5)
  coordBagAddPulsarQuad(bag, 3, 5)
  coordBagAddPulsarQuad(bag, 4, 5)
  return stampPoints(grid, originX, originY, bag)
}

export function seedRPentomino(width: number, height: number): World {
  const grid: World = makeWorld(width, height)
  const originX: number = originCoord(grid.width, true, 1)
  const originY: number = originCoord(grid.height, true, 1)
  const bag: CoordBag = __termShare({ xs: ([] as number[]), ys: ([] as number[]) })
  coordBagAddPoint(bag, 1, 0)
  coordBagAddPoint(bag, 2, 0)
  coordBagAddPoint(bag, 0, 1)
  coordBagAddPoint(bag, 1, 1)
  coordBagAddPoint(bag, 1, 2)
  return stampPoints(grid, originX, originY, bag)
}

export function seedGosperGun(width: number, height: number): World {
  const grid: World = makeWorld(width, height)
  const originX: number = originCoord(grid.width, false, 1)
  const originY: number = originCoord(grid.height, false, 1)
  const bag: CoordBag = __termShare({ xs: ([] as number[]), ys: ([] as number[]) })
  coordBagAddPoint(bag, 24, 0)
  coordBagAddPoint(bag, 22, 1)
  coordBagAddPoint(bag, 24, 1)
  coordBagAddPoint(bag, 12, 2)
  coordBagAddPoint(bag, 13, 2)
  coordBagAddPoint(bag, 20, 2)
  coordBagAddPoint(bag, 21, 2)
  coordBagAddPoint(bag, 34, 2)
  coordBagAddPoint(bag, 35, 2)
  coordBagAddPoint(bag, 11, 3)
  coordBagAddPoint(bag, 15, 3)
  coordBagAddPoint(bag, 20, 3)
  coordBagAddPoint(bag, 21, 3)
  coordBagAddPoint(bag, 34, 3)
  coordBagAddPoint(bag, 35, 3)
  coordBagAddPoint(bag, 0, 4)
  coordBagAddPoint(bag, 1, 4)
  coordBagAddPoint(bag, 10, 4)
  coordBagAddPoint(bag, 16, 4)
  coordBagAddPoint(bag, 20, 4)
  coordBagAddPoint(bag, 21, 4)
  coordBagAddPoint(bag, 0, 5)
  coordBagAddPoint(bag, 1, 5)
  coordBagAddPoint(bag, 10, 5)
  coordBagAddPoint(bag, 14, 5)
  coordBagAddPoint(bag, 16, 5)
  coordBagAddPoint(bag, 17, 5)
  coordBagAddPoint(bag, 22, 5)
  coordBagAddPoint(bag, 24, 5)
  coordBagAddPoint(bag, 10, 6)
  coordBagAddPoint(bag, 16, 6)
  coordBagAddPoint(bag, 24, 6)
  coordBagAddPoint(bag, 11, 7)
  coordBagAddPoint(bag, 15, 7)
  coordBagAddPoint(bag, 12, 8)
  coordBagAddPoint(bag, 13, 8)
  return stampPoints(grid, originX, originY, bag)
}

export function seedPreset(name: string, width: number, height: number): World {
  const clean: string = toLowerCase(trim(name))
  if (clean === "blinker") {
    return seedBlinker(width, height)
  }
  if (clean === "toad") {
    return seedToad(width, height)
  }
  if (clean === "pulsar") {
    return seedPulsar(width, height)
  }
  if (clean === "r-pentomino" || clean === "r") {
    return seedRPentomino(width, height)
  }
  if (clean === "gosper" || clean === "gosper-gun") {
    return seedGosperGun(width, height)
  }
  return seedGlider(width, height)
}

export function populationPartitionConserved(alive: number, total: number): number {
  if (alive >= 0) {
    if (alive <= total) {
      // hold: verified at compile time
    }
  }
  return alive
}

export function stepAdvancesGeneration(gen: number, steps: number): number {
  if (gen >= 0) {
    if (steps >= 0) {
      // hold: verified at compile time
    }
  }
  return gen
}

export function rowStrideIndexInBounds(rowBase: number, width: number, x: number): number {
  if (rowBase >= 0) {
    if (x >= 0) {
      if (x < width) {
        // hold: verified at compile time
      }
    }
  }
  return rowBase
}

export function toroidalNegativeWrapInBounds(rem: number, limit: number): number {
  if (limit > 0) {
    if (rem < 0) {
      if (rem > __termInt(0 - limit)) {
        // hold: verified at compile time
      }
    }
  }
  return rem
}
