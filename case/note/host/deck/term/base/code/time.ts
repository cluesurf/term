import { epochMillis } from "./native/node/time"

export function now(): number {
  return epochMillis()
}
