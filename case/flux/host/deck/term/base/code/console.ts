import { writeError, writeLine, writeOctets, writeText } from "./native/node/console"

export function write(message: string): void {
  writeText(message)
}

export function writeBytes(data: Uint8Array): void {
  writeOctets(data)
}

export function log(message: string): void {
  writeLine(message)
}

export function error(message: string): void {
  writeError(message)
}
