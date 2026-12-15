import { countListening, exitProcess, listenProcess, readProcess, readProgramFile, readSingleExecutable, unlistenProcess } from "../native/node/process/current"

export interface ProcessInfo {
  id: number
  arguments: string[]
  directory: string
  executable: string
}

export function read(): ProcessInfo {
  return readProcess()
}

export function programFile(): string {
  return readProgramFile()
}

export function isSingleExecutable(): boolean {
  return readSingleExecutable()
}

export function exit(code: number = 0): void {
  exitProcess(code)
}

export function listen(signal: string, handler: () => void): number {
  return listenProcess(signal, handler)
}

export function stopListening(number: number): void {
  unlistenProcess(number)
}

export function listeningCount(signal: string): number {
  return countListening(signal)
}
