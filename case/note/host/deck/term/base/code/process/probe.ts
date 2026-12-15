import { probeProcess } from "../native/node/process/probe"

export function isAlive(id: number): boolean {
  if (id < 1 || id > 2147483647) {
    return false
  }
  return probeProcess(id)
}
