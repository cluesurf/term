import { cellAt, computeStats } from "./grid"
import { listJoin, listPush } from "../deck/term/base/code/list"
import type { World, WorldStats } from "./grid"

import { __termInt, __termIntStop } from "../deck/term/runtime"

export function repeatText(part: string, count: number): string {
  let result: string = ""
  let index: number = 0
  while (index < count) {
    result = `${result}${part}`
    index = index + 1
  }
  return result
}

export function renderAscii(grid: World): string {
  const stats: WorldStats = computeStats(grid)
  const bar: string = repeatText("-", grid.width)
  const lines: string[] = ([] as string[])
  const headerLeft: string = `Flux | gen ${stats.generation}`
  const headerRight: string =
    `${grid.width}x${grid.height} | alive ${stats.alive}/${stats.total}`
  lines.push(`${headerLeft} | ${headerRight}`)
  lines.push(`+${bar}+`)
  let y: number = 0
  while (y < grid.height) {
    let row: string = ""
    let x: number = 0
    while (x < grid.width) {
      const cellState: number = cellAt(grid, x, y)
      if (cellState === 1) {
        row = `${row}#`
      } else {
        row = `${row}.`
      }
      x = x + 1
    }
    lines.push(`|${row}|`)
    y = y + 1
  }
  lines.push(`+${bar}+`)
  const footerLeft: string = `born +${stats.bornLast} | died -${stats.diedLast}`
  lines.push(`${footerLeft} | dead ${stats.dead}`)
  return listJoin(lines, "\n")
}

export function halfBlockGlyph(top: number, bottom: number): string {
  if (top === 1 && bottom === 1) {
    return "█"
  }
  if (top === 1) {
    return "▀"
  }
  if (bottom === 1) {
    return "▄"
  }
  return " "
}

export function renderBlocks(grid: World): string {
  const stats: WorldStats = computeStats(grid)
  const bar: string = repeatText("─", grid.width)
  const lines: string[] = ([] as string[])
  const headerLeft: string = `Flux | gen ${stats.generation}`
  const headerRight: string =
    `${grid.width}x${grid.height} | alive ${stats.alive}/${stats.total}`
  lines.push(`${headerLeft} | ${headerRight}`)
  lines.push(`┌${bar}┐`)
  let y: number = 0
  while (y < grid.height) {
    let row: string = ""
    let x: number = 0
    while (x < grid.width) {
      const top: number = cellAt(grid, x, y)
      const bottom: number = cellAt(grid, x, __termInt(y + 1))
      row = `${row}${halfBlockGlyph(top, bottom)}`
      x = x + 1
    }
    lines.push(`│${row}│`)
    const __n0 = y + 2; if (
      !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
    ) __termIntStop(__n0); y = __n0
  }
  lines.push(`└${bar}┘`)
  const footerLeft: string = `born +${stats.bornLast} | died -${stats.diedLast}`
  lines.push(`${footerLeft} | dead ${stats.dead}`)
  return listJoin(lines, "\n")
}
