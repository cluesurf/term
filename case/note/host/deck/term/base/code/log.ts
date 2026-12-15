import { writeDebug, writeError, writeInfo, writeWarn } from "./native/node/log"

export function info(message: string): void {
  writeInfo(message)
}

export function warn(message: string): void {
  writeWarn(message)
}

export function error(message: string): void {
  writeError(message)
}

export function debug(message: string): void {
  writeDebug(message)
}
