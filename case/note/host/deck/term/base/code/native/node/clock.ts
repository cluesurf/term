import * as __dock_perf from "node:perf_hooks"
const perf: any = __dock_perf
declare const Math: any
const math: any = typeof Math === "undefined" ? undefined : Math

export function currentTime(): number {
  return math.floor(perf.performance.now())
}

export function currentNanoseconds(): number {
  return (
    globalThis.__term_clock_origin ??= process.hrtime.bigint(),
    Number(process.hrtime.bigint() - globalThis.__term_clock_origin)
  )
}

export async function delay(ms: number): Promise<void> {
  await (globalThis.__term_job_wait?.(ms) ?? new Promise((done_) => setTimeout(
    done_,
    Math.max(0, ms),
  )))
  await globalThis.__term_job_stop?.()
}
