import { toLowerCase, trim } from "../deck/term/base/code/text"
import { renderAscii, renderBlocks } from "./render"
import { computeStats, parseRule, runSteps, seedPreset, stepWorld, withWrap } from "./grid"
import { log, write } from "../deck/term/base/code/console"
import { sleep10 } from "../deck/term/base/code/clock"
import type { RuleSet, World, WorldStats } from "./grid"

import { __termIntStop } from "../deck/term/runtime"

export function defaultWidthFor(preset: string): number {
  const clean: string = toLowerCase(trim(preset))
  if (clean === "gosper" || clean === "gosper-gun") {
    return 40
  }
  if (clean === "pulsar") {
    return 21
  }
  return 24
}

export function defaultHeightFor(preset: string): number {
  const clean: string = toLowerCase(trim(preset))
  if (clean === "gosper" || clean === "gosper-gun") {
    return 20
  }
  if (clean === "pulsar") {
    return 17
  }
  return 12
}

export function wrapLabel(wrap: boolean): string {
  if (wrap) {
    return "toroidal"
  }
  return "bounded"
}

export function effectiveDimension(given: number, fallback: number): number {
  if (given > 0) {
    return given
  }
  return fallback
}

export function renderFrame(grid: World, blocks: boolean): string {
  if (blocks) {
    return renderBlocks(grid)
  }
  return renderAscii(grid)
}

export async function runFlux(
  preset: string,
  ruleSpec: string,
  steps: number,
  width: number,
  height: number,
  bounded: boolean,
  blocks: boolean,
  animate: boolean,
  delay: number,
): Promise<number> {
  const gridWidth: number = effectiveDimension(width, defaultWidthFor(preset))
  const gridHeight: number = effectiveDimension(height, defaultHeightFor(preset))
  const totalSteps: number = effectiveDimension(steps, 20)
  const frameDelay: number = effectiveDimension(delay, 100)
  const parsed: RuleSet = parseRule(ruleSpec)
  const rules: RuleSet = withWrap(parsed, !bounded)
  const initial: World = seedPreset(preset, gridWidth, gridHeight)
  if (animate) {
    let current: World = initial
    let step: number = 0
    while (step <= totalSteps) {
      write("\u001b[2J\u001b[H")
      log(renderBlocks(current))
      if (step < totalSteps) {
        await sleep10(frameDelay)
        current = stepWorld(current, rules)
      }
      const __n0 = step + 1; if (
        !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
      ) __termIntStop(__n0); step = __n0
    }
    return 0
  }
  const final: World = runSteps(initial, rules, totalSteps)
  const stats: WorldStats = computeStats(final)
  const modeText: string = wrapLabel(rules.wrap)
  const specLine: string = `preset ${preset} | rule ${rules.name} | ${modeText}`
  log(`${specLine} | steps ${totalSteps}`)
  log("")
  log(renderFrame(initial, blocks))
  log("")
  log(renderFrame(final, blocks))
  log("")
  const summaryLeft: string = `summary: gen ${stats.generation} | alive ${stats.alive}`
  const summaryRight: string = `dead ${stats.dead} | total ${stats.total}`
  log(`${summaryLeft} | ${summaryRight}`)
  return 0
}

export async function bareConsole(): Promise<number> {
  return await runFlux("glider", "B3/S23", 20, 0, 0, false, false, false, 100)
}

export async function boot(): Promise<void> {
  await bareConsole()
}
