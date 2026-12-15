import type { ProcessInfo } from "../../../process/current"

import * as __dock_programFs from "node:fs"
const programFs: any = __dock_programFs
declare const process: any
const currentProcess: any = typeof process === "undefined" ? undefined : process
import { __termCaught, __TermStop } from "../../../../../runtime"

export function readSingleExecutable(): boolean {
  return Boolean(process.getBuiltinModule("node:sea")?.isSea?.())
}

export function readProcess(): ProcessInfo {
  const argv: any = currentProcess.argv
  return {
    id: currentProcess.pid,
    arguments: argv.slice(2),
    directory: currentProcess.cwd(),
    executable: currentProcess.execPath,
  }
}

export function readProgramFile(): string {
  const script: string = (process.argv[1] ?? "")
  if (script === "") {
    return ""
  }
  try {
    return programFs.realpathSync(script)
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    return ""
  }
}

export function exitProcess(code: number = 0): void {
  currentProcess.exit(code)
}

export function signalName(signal: string): string {
  if (signal === "exit") {
    return "exit"
  }
  if (signal === "terminate") {
    return "SIGTERM"
  }
  if (signal === "interrupt") {
    return "SIGINT"
  }
  if (signal === "hangup") {
    return "SIGHUP"
  }
  return ""
}

export const listeningNames: Map<number, string> = new Map<number, string>([])

export const listeningHandlers: Map<number, () => void> = new Map<number, () => void>([])

export const listeningMade: string[] = ([] as string[])

export function listenProcess(signal: string, handler: () => void): number {
  const name: string = signalName(signal)
  if (name === "") {
    return 0
  }
  currentProcess.on(name, handler)
  listeningMade.push(name)
  const number: number = listeningMade.length
  listeningNames.set(number, name)
  listeningHandlers.set(number, handler)
  return number
}

export function unlistenProcess(number: number): void {
  if (listeningNames.has(number)) {
    currentProcess.off(listeningNames.get(number)!, listeningHandlers.get(number)!)
    listeningNames.delete(number)
    listeningHandlers.delete(number)
  }
}

export function countListening(signal: string): number {
  const name: string = signalName(signal)
  if (name === "") {
    return 0
  }
  return currentProcess.listenerCount(name)
}
