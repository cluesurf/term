import { currentNanoseconds, currentTime, delay } from "./native/node/clock"
import { durationToMilliseconds } from "./duration"
import type { Duration } from "./duration"

export function now(): number {
  return currentTime()
}

export function readNanoseconds(): number {
  return currentNanoseconds()
}

export async function sleep10(ms: number): Promise<void> {
  return await delay(ms)
}

export async function sleep11(span: Duration): Promise<void> {
  return await delay(durationToMilliseconds(span))
}
