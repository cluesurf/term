import type { Addition, Subtraction } from "./arithmetic"

import { __termInt } from "../../runtime"

export interface Duration {
  nanoseconds: number
}

// Duration implements Addition { add }

export function durationAdd(self: Duration, other: Duration): Duration {
  return { nanoseconds: __termInt(self.nanoseconds + other.nanoseconds) }
}

// Duration implements Subtraction { subtract }

export function durationSubtract(self: Duration, other: Duration): Duration {
  return { nanoseconds: __termInt(self.nanoseconds - other.nanoseconds) }
}

export function durationToNanoseconds(self: Duration): number {
  return self.nanoseconds
}

export function durationToMilliseconds(self: Duration): number {
  return Math.trunc(self.nanoseconds / 1000000)
}

export function durationToSeconds(self: Duration): number {
  return Math.trunc(self.nanoseconds / 1000000000)
}

export function durationToMinutes(self: Duration): number {
  return Math.trunc(self.nanoseconds / 60000000000)
}

export function durationToHours(self: Duration): number {
  return Math.trunc(self.nanoseconds / 3600000000000)
}

export function durationToDays(self: Duration): number {
  return Math.trunc(self.nanoseconds / 86400000000000)
}

export function durationPlus(self: Duration, other: Duration): Duration {
  return durationAdd(self, other)
}

export function durationMinus(self: Duration, other: Duration): Duration {
  return durationSubtract(self, other)
}

export function durationNegate(self: Duration): Duration {
  return { nanoseconds: __termInt(0 - self.nanoseconds) }
}

export function durationAbsolute(self: Duration): Duration {
  if (self.nanoseconds < 0) {
    return { nanoseconds: __termInt(0 - self.nanoseconds) }
  } else {
    return self
  }
}

export function durationIsZero(self: Duration): boolean {
  return self.nanoseconds === 0
}

export function fromNanoseconds(value: number): Duration {
  return { nanoseconds: value }
}

export function fromMilliseconds(value: number): Duration {
  return { nanoseconds: __termInt(value * 1000000) }
}

export function fromSeconds(value: number): Duration {
  return { nanoseconds: __termInt(value * 1000000000) }
}

export function fromMinutes(value: number): Duration {
  return { nanoseconds: __termInt(value * 60000000000) }
}

export function fromHours(value: number): Duration {
  return { nanoseconds: __termInt(value * 3600000000000) }
}

export function fromDays(value: number): Duration {
  return { nanoseconds: __termInt(value * 86400000000000) }
}
