import { cellAt, cellIndex, computeStats, makeWorld, parseRule, runSteps, seedBlinker, seedGlider, seedGosperGun, seedPulsar, seedRPentomino, seedToad, setCell, stepWorld, withWrap, worldsEqual } from "../code/grid"
import { exceptionCode, exceptionTime } from "../deck/term/base/code/exception"
import { renderAscii, renderBlocks } from "../code/render"
import { applyRuleInput, flipWorldWrap, fluxApp, renderViewHtml, stepWorldSig, toggleWorldCell } from "../code/view"
import { contains } from "../deck/term/base/code/text"
import { makeSignal, readSignal } from "../deck/term/application/code/view/reactive"
import { createElement, serialize, setValue } from "../deck/term/application/code/dom/native/node/dom"
import type { Maybe } from "../deck/term/base/code/maybe"
import type { RuleSet, World, WorldStats } from "../code/grid"
import type { Signal } from "../deck/term/application/code/view/reactive"
import type { View } from "../deck/term/application/code/dom/native/node/view"

import { TermException, __termRaised, __termIntStop } from "../deck/term/runtime"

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

export async function blinkerOscillatesWithPeriod2(): Promise<boolean> {
  const rules: RuleSet = parseRule("B3/S23")
  const initial: World = seedBlinker(9, 9)
  const afterOne: World = stepWorld(initial, rules)
  const afterTwo: World = stepWorld(afterOne, rules)
  const wantLeft49: number = afterOne.generation
  const wantRight49: number = 1
  if (wantLeft49 === wantRight49) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:49", left: wantLeft49, right: wantRight49 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "blinker-oscillates-with-period-2 flux/test/flux.tree:67",
    )
  }
  const wantLeft50: number = afterTwo.generation
  const wantRight50: number = 2
  if (wantLeft50 === wantRight50) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:50", left: wantLeft50, right: wantRight50 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "blinker-oscillates-with-period-2 flux/test/flux.tree:79",
    )
  }
  if (worldsEqual(initial, afterOne)) {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:51",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "blinker-oscillates-with-period-2 flux/test/flux.tree:87",
    )
  }
  if (worldsEqual(initial, afterTwo)) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:52",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "blinker-oscillates-with-period-2 flux/test/flux.tree:92",
    )
  }
  const cellOne: number = cellAt(afterOne, 4, 3)
  const cellTwo: number = cellAt(afterOne, 4, 4)
  const cellThree: number = cellAt(afterOne, 4, 5)
  const wantLeft68: number = cellOne
  const wantRight68: number = 1
  if (wantLeft68 === wantRight68) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:68", left: wantLeft68, right: wantRight68 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "blinker-oscillates-with-period-2 flux/test/flux.tree:116",
    )
  }
  const wantLeft69: number = cellTwo
  const wantRight69: number = 1
  if (wantLeft69 === wantRight69) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:69", left: wantLeft69, right: wantRight69 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "blinker-oscillates-with-period-2 flux/test/flux.tree:128",
    )
  }
  const wantLeft70: number = cellThree
  const wantRight70: number = 1
  if (wantLeft70 === wantRight70) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:70", left: wantLeft70, right: wantRight70 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "blinker-oscillates-with-period-2 flux/test/flux.tree:140",
    )
  }
  return true
}

export async function toadOscillatesWithPeriod2(): Promise<boolean> {
  const rules: RuleSet = parseRule("B3/S23")
  const initial: World = seedToad(10, 10)
  const afterOne: World = stepWorld(initial, rules)
  const afterTwo: World = stepWorld(afterOne, rules)
  if (worldsEqual(initial, afterOne)) {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:77",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "toad-oscillates-with-period-2 flux/test/flux.tree:157",
    )
  }
  if (worldsEqual(initial, afterTwo)) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:78",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "toad-oscillates-with-period-2 flux/test/flux.tree:162",
    )
  }
  return true
}

export async function gliderTranslatesDiagonallyBy11Every4Steps(): Promise<boolean> {
  const rules: RuleSet = parseRule("B3/S23")
  const initial: World = seedGlider(16, 16)
  const afterFour: World = runSteps(initial, rules, 4)
  const wantLeft88: number = afterFour.generation
  const wantRight88: number = 4
  if (wantLeft88 === wantRight88) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:88", left: wantLeft88, right: wantRight88 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "glider-translates-diagonally-by-1-1-every-4-steps flux/test/flux.tree:183",
    )
  }
  const wantLeft89: number = computeStats(afterFour).alive
  const wantRight89: number = 5
  if (wantLeft89 === wantRight89) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:89", left: wantLeft89, right: wantRight89 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "glider-translates-diagonally-by-1-1-every-4-steps flux/test/flux.tree:195",
    )
  }
  const tipCell: number = cellAt(afterFour, 4, 3)
  const midCell: number = cellAt(afterFour, 5, 4)
  const baseLeft: number = cellAt(afterFour, 3, 5)
  const baseMid: number = cellAt(afterFour, 4, 5)
  const baseRight: number = cellAt(afterFour, 5, 5)
  const vacatedCell: number = cellAt(afterFour, 3, 2)
  const wantLeft120: number = tipCell
  const wantRight120: number = 1
  if (wantLeft120 === wantRight120) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:120", left: wantLeft120, right: wantRight120 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "glider-translates-diagonally-by-1-1-every-4-steps flux/test/flux.tree:237",
    )
  }
  const wantLeft121: number = midCell
  const wantRight121: number = 1
  if (wantLeft121 === wantRight121) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:121", left: wantLeft121, right: wantRight121 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "glider-translates-diagonally-by-1-1-every-4-steps flux/test/flux.tree:249",
    )
  }
  const wantLeft122: number = baseLeft
  const wantRight122: number = 1
  if (wantLeft122 === wantRight122) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:122", left: wantLeft122, right: wantRight122 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "glider-translates-diagonally-by-1-1-every-4-steps flux/test/flux.tree:261",
    )
  }
  const wantLeft123: number = baseMid
  const wantRight123: number = 1
  if (wantLeft123 === wantRight123) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:123", left: wantLeft123, right: wantRight123 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "glider-translates-diagonally-by-1-1-every-4-steps flux/test/flux.tree:273",
    )
  }
  const wantLeft124: number = baseRight
  const wantRight124: number = 1
  if (wantLeft124 === wantRight124) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:124", left: wantLeft124, right: wantRight124 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "glider-translates-diagonally-by-1-1-every-4-steps flux/test/flux.tree:285",
    )
  }
  const wantLeft125: number = vacatedCell
  const wantRight125: number = 0
  if (wantLeft125 === wantRight125) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:125", left: wantLeft125, right: wantRight125 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "glider-translates-diagonally-by-1-1-every-4-steps flux/test/flux.tree:297",
    )
  }
  return true
}

export async function toroidalWrapVsBoundedWallBoundariesDivergeAtEdge(): Promise<boolean> {
  const empty: World = makeWorld(5, 5)
  const seedOne: World = setCell(empty, 4, 1, 1)
  const seedTwo: World = setCell(seedOne, 4, 2, 1)
  const seeded: World = setCell(seedTwo, 4, 3, 1)
  const toroidal: RuleSet = parseRule("B3/S23")
  const bounded: RuleSet = withWrap(toroidal, false)
  const toroidalNext: World = stepWorld(seeded, toroidal)
  const boundedNext: World = stepWorld(seeded, bounded)
  const wrappedCell: number = cellAt(toroidalNext, 0, 2)
  const boundedCell: number = cellAt(boundedNext, 0, 2)
  const underflowCell: number = cellAt(seeded, -1, 2)
  const overflowCell: number = cellAt(seeded, 99, 2)
  const wantLeft174: number = wrappedCell
  const wantRight174: number = 1
  if (wantLeft174 === wantRight174) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:174", left: wantLeft174, right: wantRight174 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "toroidal-wrap-vs-bounded-wall-boundaries-diverge-at-edge flux/test/flux.tree:360",
    )
  }
  const wantLeft175: number = boundedCell
  const wantRight175: number = 0
  if (wantLeft175 === wantRight175) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:175", left: wantLeft175, right: wantRight175 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "toroidal-wrap-vs-bounded-wall-boundaries-diverge-at-edge flux/test/flux.tree:372",
    )
  }
  const wantLeft176: number = underflowCell
  const wantRight176: number = 0
  if (wantLeft176 === wantRight176) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:176", left: wantLeft176, right: wantRight176 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "toroidal-wrap-vs-bounded-wall-boundaries-diverge-at-edge flux/test/flux.tree:384",
    )
  }
  const wantLeft177: number = overflowCell
  const wantRight177: number = 0
  if (wantLeft177 === wantRight177) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:177", left: wantLeft177, right: wantRight177 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "toroidal-wrap-vs-bounded-wall-boundaries-diverge-at-edge flux/test/flux.tree:396",
    )
  }
  return true
}

export async function customRulesB36S23HighlifeAndB2SSeedsParseAndExecute(): Promise<boolean> {
  const highlife: RuleSet = parseRule("B36/S23")
  const seeds: RuleSet = parseRule("B2/S")
  const dayNight: RuleSet = parseRule("B3678/S34678")
  const wantLeft183: number = highlife.born.length
  const wantRight183: number = 2
  if (wantLeft183 === wantRight183) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:183", left: wantLeft183, right: wantRight183 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "custom-rules-b36-s23-highlife-and-b2-s-seeds-parse-and-execute flux/test/flux.tree:416",
    )
  }
  const wantLeft184: number = highlife.survive.length
  const wantRight184: number = 2
  if (wantLeft184 === wantRight184) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:184", left: wantLeft184, right: wantRight184 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "custom-rules-b36-s23-highlife-and-b2-s-seeds-parse-and-execute flux/test/flux.tree:428",
    )
  }
  const wantLeft185: number = seeds.survive.length
  const wantRight185: number = 0
  if (wantLeft185 === wantRight185) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:185", left: wantLeft185, right: wantRight185 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "custom-rules-b36-s23-highlife-and-b2-s-seeds-parse-and-execute flux/test/flux.tree:440",
    )
  }
  const wantLeft186: number = dayNight.born.length
  const wantRight186: number = 4
  if (wantLeft186 === wantRight186) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:186", left: wantLeft186, right: wantRight186 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "custom-rules-b36-s23-highlife-and-b2-s-seeds-parse-and-execute flux/test/flux.tree:452",
    )
  }
  const empty: World = makeWorld(7, 7)
  const seedOne: World = setCell(empty, 3, 3, 1)
  const seeded: World = setCell(seedOne, 4, 3, 1)
  const nextWorld: World = stepWorld(seeded, seeds)
  const oldLeft: number = cellAt(nextWorld, 3, 3)
  const oldRight: number = cellAt(nextWorld, 4, 3)
  const bornLeft: number = cellAt(nextWorld, 3, 2)
  const bornRight: number = cellAt(nextWorld, 4, 2)
  const wantLeft221: number = oldLeft
  const wantRight221: number = 0
  if (wantLeft221 === wantRight221) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:221", left: wantLeft221, right: wantRight221 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "custom-rules-b36-s23-highlife-and-b2-s-seeds-parse-and-execute flux/test/flux.tree:498",
    )
  }
  const wantLeft222: number = oldRight
  const wantRight222: number = 0
  if (wantLeft222 === wantRight222) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:222", left: wantLeft222, right: wantRight222 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "custom-rules-b36-s23-highlife-and-b2-s-seeds-parse-and-execute flux/test/flux.tree:510",
    )
  }
  const wantLeft223: number = bornLeft
  const wantRight223: number = 1
  if (wantLeft223 === wantRight223) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:223", left: wantLeft223, right: wantRight223 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "custom-rules-b36-s23-highlife-and-b2-s-seeds-parse-and-execute flux/test/flux.tree:522",
    )
  }
  const wantLeft224: number = bornRight
  const wantRight224: number = 1
  if (wantLeft224 === wantRight224) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:224", left: wantLeft224, right: wantRight224 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "custom-rules-b36-s23-highlife-and-b2-s-seeds-parse-and-execute flux/test/flux.tree:534",
    )
  }
  return true
}

export async function populationPartitionConservationAndBornDiedTracking(): Promise<boolean> {
  const rules: RuleSet = parseRule("B3/S23")
  const initial: World = seedRPentomino(16, 16)
  const afterFive: World = runSteps(initial, rules, 5)
  const stats: WorldStats = computeStats(afterFive)
  const wantLeft235: number = stats.total
  const wantRight235: number = 256
  if (wantLeft235 === wantRight235) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:235", left: wantLeft235, right: wantRight235 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "population-partition-conservation-and-born-died-tracking flux/test/flux.tree:559",
    )
  }
  const __n0 = stats.alive + stats.dead; if (
    !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
  ) __termIntStop(__n0); const wantLeft236: number = __n0
  const wantRight236: number = stats.total
  if (wantLeft236 === wantRight236) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:236", left: wantLeft236, right: wantRight236 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "population-partition-conservation-and-born-died-tracking flux/test/flux.tree:571",
    )
  }
  const wantLeft237: number = stats.alive
  const wantRight237: number = 5
  if (wantLeft237 > wantRight237) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:237", left: wantLeft237, right: wantRight237 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "population-partition-conservation-and-born-died-tracking flux/test/flux.tree:583",
    )
  }
  const linearIndex: number = cellIndex(16, 3, 2)
  const wantLeft243: number = linearIndex
  const wantRight243: number = 35
  if (wantLeft243 === wantRight243) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:243", left: wantLeft243, right: wantRight243 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "population-partition-conservation-and-born-died-tracking flux/test/flux.tree:600",
    )
  }
  return true
}

export async function pulsarOscillatesWithPeriod3(): Promise<boolean> {
  const rules: RuleSet = parseRule("B3/S23")
  const initial: World = seedPulsar(19, 17)
  const afterThree: World = runSteps(initial, rules, 3)
  if (worldsEqual(initial, afterThree)) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:253",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "pulsar-oscillates-with-period-3 flux/test/flux.tree:620",
    )
  }
  return true
}

export async function gosperGunEmitsNewCellsByGeneration30(): Promise<boolean> {
  const rules: RuleSet = parseRule("B3/S23")
  const initial: World = seedGosperGun(44, 22)
  const afterThirty: World = runSteps(initial, rules, 30)
  const wantLeft263: number = computeStats(initial).alive
  const wantRight263: number = 36
  if (wantLeft263 === wantRight263) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:263", left: wantLeft263, right: wantRight263 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "gosper-gun-emits-new-cells-by-generation-30 flux/test/flux.tree:641",
    )
  }
  const wantLeft264: number = computeStats(afterThirty).alive
  const wantRight264: number = 36
  if (wantLeft264 > wantRight264) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:264", left: wantLeft264, right: wantRight264 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "gosper-gun-emits-new-cells-by-generation-30 flux/test/flux.tree:653",
    )
  }
  return true
}

export async function terminalRenderersAndDeclarativeApplicationViewProduceOutput(): Promise<boolean> {
  const rules: RuleSet = parseRule("B3/S23")
  const grid: World = seedGlider(12, 8)
  const ascii: string = renderAscii(grid)
  const blocks: string = renderBlocks(grid)
  const html: string = renderViewHtml(grid, rules, "glider")
  if (contains(ascii, "Flux | gen 0 | 12x8 | alive 5/96")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:276",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "terminal-renderers-and-declarative-application-view-produce-output flux/test/flux.tree:675",
    )
  }
  if (contains(ascii, "+------------+")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:277",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "terminal-renderers-and-declarative-application-view-produce-output flux/test/flux.tree:680",
    )
  }
  if (contains(blocks, "┌────────────┐")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:278",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "terminal-renderers-and-declarative-application-view-produce-output flux/test/flux.tree:685",
    )
  }
  if (contains(html, "class=\"wrap\"")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:279",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "terminal-renderers-and-declarative-application-view-produce-output flux/test/flux.tree:690",
    )
  }
  if (contains(html, "class=\"board\"")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:280",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "terminal-renderers-and-declarative-application-view-produce-output flux/test/flux.tree:695",
    )
  }
  if (contains(html, "class=\"cell\"")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:281",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "terminal-renderers-and-declarative-application-view-produce-output flux/test/flux.tree:700",
    )
  }
  if (contains(html, "look.css")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:282",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "terminal-renderers-and-declarative-application-view-produce-output flux/test/flux.tree:705",
    )
  }
  return true
}

export async function reactiveSignalsAndFormInputUpdateSimulationState(): Promise<boolean> {
  const grid: World = seedBlinker(7, 7)
  const rules: RuleSet = parseRule("B3/S23")
  const worldSig: Signal<World> = makeSignal(grid)
  const rulesSig: Signal<RuleSet> = makeSignal(rules)
  const root: View = createElement("div")
  fluxApp(root, grid, rules, "blinker")
  if (contains(serialize(root), "Flux")) {} else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:295",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "reactive-signals-and-form-input-update-simulation-state flux/test/flux.tree:725",
    )
  }
  stepWorldSig(worldSig, rulesSig)
  const wantLeft297: number = readSignal(worldSig).generation
  const wantRight297: number = 1
  if (wantLeft297 === wantRight297) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:297", left: wantLeft297, right: wantRight297 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "reactive-signals-and-form-input-update-simulation-state flux/test/flux.tree:735",
    )
  }
  toggleWorldCell(worldSig, 0, 0)
  const cornerCell: number = cellAt(readSignal(worldSig), 0, 0)
  const wantLeft307: number = cornerCell
  const wantRight307: number = 1
  if (wantLeft307 === wantRight307) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:307", left: wantLeft307, right: wantRight307 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "reactive-signals-and-form-input-update-simulation-state flux/test/flux.tree:756",
    )
  }
  flipWorldWrap(rulesSig)
  if (readSignal(rulesSig).wrap) {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "want:309",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "reactive-signals-and-form-input-update-simulation-state flux/test/flux.tree:765",
    )
  }
  const field: View = createElement("input")
  setValue(field, "B36/S23")
  applyRuleInput(field, rulesSig)
  const wantLeft313: number = readSignal(rulesSig).born.length
  const wantRight313: number = 2
  if (wantLeft313 === wantRight313) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "flux",
          form: "want-missed",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Something went wrong",
          link: { thing: "want:313", left: wantLeft313, right: wantRight313 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "flux/test/flux.tree#want-missed",
      ),
      "reactive-signals-and-form-input-update-simulation-state flux/test/flux.tree:777",
    )
  }
  return true
}

export interface WantMissedLink {
  thing: string
  left: any
  right: any
}
