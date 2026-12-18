// Node.js random runtime over host Math, or a bit-identical SplitMix64 PRNG
// under TERM_DETERMINISTIC=1. Reached only through the public random API.
const random = (() => {
  type TermRandomGlobals = {
    __term_det_rng_seed?: string
    __term_det_rng_state?: bigint
  }

  const nextDeterministicBits = (): bigint => {
    const globals = globalThis as TermRandomGlobals
    const seedText = process.env.TERM_SEED ?? '0'
    if (globals.__term_det_rng_seed !== seedText || globals.__term_det_rng_state === undefined) {
      let parsed = 0n
      try {
        parsed = BigInt.asUintN(64, BigInt(seedText))
      } catch {
        parsed = 0n
      }
      globals.__term_det_rng_seed = seedText
      globals.__term_det_rng_state = parsed
    }
    const nextState = (globals.__term_det_rng_state + 0x9e3779b97f4a7c15n) & 0xffffffffffffffffn
    globals.__term_det_rng_state = nextState
    let mixed = nextState
    mixed = ((mixed ^ (mixed >> 30n)) * 0xbf58476d1ce4e5b9n) & 0xffffffffffffffffn
    mixed = ((mixed ^ (mixed >> 27n)) * 0x94d049bb133111ebn) & 0xffffffffffffffffn
    mixed = (mixed ^ (mixed >> 31n)) & 0xffffffffffffffffn
    return mixed
  }

  return {
    number: (): number => {
      if (process.env.TERM_DETERMINISTIC === '1') {
        return Number(nextDeterministicBits() >> 11n) / 9007199254740992
      }
      return Math.random()
    },

    integer: (low: number, high: number): number => {
      const span = high - low + 1
      if (process.env.TERM_DETERMINISTIC === '1') {
        if (span <= 1) {
          return low
        }
        const pick = Number(nextDeterministicBits() % BigInt(span))
        return low + pick
      }
      return low + Math.floor(Math.random() * span)
    },
  }
})()
