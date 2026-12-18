// Clock runtime for the Web platform. `now` is the wall clock in milliseconds; `precise` is the monotonic timer, which
// is immune to the clock being adjusted and so is the one to measure durations with. Reached only through the public
// clock API.
const clock = (() => {
  type TermBrowserClockGlobals = {
    __term_clock_origin_ms?: number
  }

  return {
    now: (): number => Date.now(),

    precise: (): number => Math.floor(performance.now()),

    // whole nanoseconds since the first call across the page
    nanoseconds: (): number => {
      const at = performance.now()
      const globals = globalThis as TermBrowserClockGlobals
      const origin = (globals.__term_clock_origin_ms ??= at)
      return Math.round((at - origin) * 1e6)
    },

    delay: (duration: number): Promise<void> =>
      new Promise<void>(resolve => {
        setTimeout(resolve, duration)
      }),
  }
})()
