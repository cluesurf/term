// Clock runtime for node. `now` is the wall clock in milliseconds; `precise`
// and `currentTime` read the monotonic timer; `nanoseconds` counts whole
// nanoseconds since the first call; `delay` suspends via the job runtime or a
// plain timer. Under TERM_DETERMINISTIC=1, monotonic readings and delays run on
// a virtual clock anchored at TERM_CLOCK_EPOCH_MS. Reached only through the
// public clock API.
import { performance as clockPerformance } from 'node:perf_hooks'

const clock = (() => {
  type TermClockGlobals = {
    __term_clock_origin?: bigint
    __term_det_clock_epoch?: string
    __term_det_clock_ms?: number
    __term_det_clock_ns?: number
    __term_job_stop?: () => Promise<void> | undefined
    __term_job_wait?: (ms: number) => Promise<void>
  }

  const ensureDeterministicClock = (): TermClockGlobals => {
    const globals = globalThis as TermClockGlobals
    const epochText = process.env.TERM_CLOCK_EPOCH_MS ?? '1704067200000'
    if (globals.__term_det_clock_epoch !== epochText) {
      const parsed = Number.parseInt(epochText, 10)
      globals.__term_det_clock_epoch = epochText
      globals.__term_det_clock_ms = Number.isFinite(parsed) ? parsed : 1704067200000
      globals.__term_det_clock_ns = 0
    }
    return globals
  }

  return {
    now: (): number => Date.now(),

    precise: (): number => clockPerformance.now(),

    currentTime: (): number => {
      if (process.env.TERM_DETERMINISTIC === '1') {
        const globals = ensureDeterministicClock()
        return globals.__term_det_clock_ms ?? 1704067200000
      }
      return Math.floor(clockPerformance.now())
    },

    nanoseconds: (): number => {
      if (process.env.TERM_DETERMINISTIC === '1') {
        const globals = ensureDeterministicClock()
        return globals.__term_det_clock_ns ?? 0
      }
      const globals = globalThis as TermClockGlobals
      const origin = (globals.__term_clock_origin ??= process.hrtime.bigint())
      return Number(process.hrtime.bigint() - origin)
    },

    delay: async (ms: number): Promise<void> => {
      const globals = globalThis as TermClockGlobals
      if (process.env.TERM_DETERMINISTIC === '1') {
        const deterministic = ensureDeterministicClock()
        const delta = Math.max(0, Math.floor(ms))
        deterministic.__term_det_clock_ms = (deterministic.__term_det_clock_ms ?? 1704067200000) + delta
        deterministic.__term_det_clock_ns = (deterministic.__term_det_clock_ns ?? 0) + delta * 1_000_000
        await Promise.resolve()
      } else if (globals.__term_job_wait !== undefined) {
        await globals.__term_job_wait(ms)
      } else {
        await new Promise<void>(resolve => {
          setTimeout(resolve, Math.max(0, ms))
        })
      }
      const stop = globals.__term_job_stop?.()
      if (stop !== undefined) {
        await stop
      }
    },
  }
})()
