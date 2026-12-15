import { exit, listen, read } from "../process/current"
import { variable } from "../environment"
import { charAt, charCodeAt, charCount, endsWith, startsWith, substring } from "../text"
import { isAlive } from "../process/probe"
import { parseInteger } from "../text/number"
import { integer } from "../random"
import { makeNewFolder } from "../file/create"
import { removeAll } from "../file/remove"
import { listPush } from "../list"
import { directoryList } from "../native/node/file/directory"
import { join } from "../path"
import type { ProcessInfo } from "../process/current"

import {
  TermException,
  __termRaised,
  __termCaught,
  __termInt,
  __TermStop,
  __termIntStop,
  __termShare,
} from "../../../runtime"

function tempOwnPid(): string {
  const own: ProcessInfo = read()
  const id: number = own.id
  return `${id}`
}

function tempBase(): string {
  let found: string = variable("TMPDIR")
  if (found === "") {
    found = variable("TMP")
  }
  if (found === "") {
    found = variable("TEMP")
  }
  if (found === "") {
    return "/tmp"
  }
  const size: number = charCount(found)
  if (size > 1 && endsWith(found, "/")) {
    return substring(found, 0, __termInt(size - 1))
  }
  return found
}

function tempIsDigit(point: number): boolean {
  return point > 47 && point < 58
}

function tempIsLetterOrDigit(point: number): boolean {
  const upper: boolean = point > 64 && point < 91
  const lower: boolean = point > 96 && point < 123
  return tempIsDigit(point) || (upper || lower)
}

function tempOwnerOf(prefix: string, entry: string): string {
  if (!startsWith(entry, prefix)) {
    return ""
  }
  const rest: string = substring(entry, charCount(prefix), 9007199254740991)
  const size: number = charCount(rest)
  if (size < 8) {
    return ""
  }
  const __n0 = size - 7; if (
    !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
  ) __termIntStop(__n0); const dash: number = __n0
  if (charAt(rest, dash) !== "-") {
    return ""
  }
  let at: number = 0
  while (at < size) {
    const point: number = charCodeAt(rest, at)
    if (at < dash && !tempIsDigit(point)) {
      return ""
    }
    if (at > dash && !tempIsLetterOrDigit(point)) {
      return ""
    }
    at = at + 1
  }
  return substring(rest, 0, dash)
}

function tempAlive(owner: string): boolean {
  if (charCount(owner) > 10) {
    return false
  }
  return isAlive(parseInteger(owner, 10))
}

function tempKeeps(): boolean {
  return variable("TERM_KEEP_RUNS") === "1"
}

function tempLetters(): string {
  const alphabet: string = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"
  let out: string = ""
  let count: number = 0
  while (count < 6) {
    const pick: number = integer(0, 61)
    const letter: string = charAt(alphabet, pick)
    out = `${out}${letter}`
    count = count + 1
  }
  return out
}

function tempMakeFolder(stem: string): string {
  let tries: number = 0
  while (tries < 100) {
    const letters: string = tempLetters()
    const name: string = `${stem}${letters}`
    if (makeNewFolder(name)) {
      return name
    }
    tries = tries + 1
  }
  throw __termRaised(
    new TermException({
      host: "",
      form: "failure",
      note: `no new temporary folder could be made at ${stem}XXXXXX`,
      code: "",
      time: Date.now(),
      link: {},
    }),
    "temp-make-folder @term/base/code/test/temp.tree:187",
  )
}

export interface TempState {
  made: string[]
  hooked: boolean
}

export const tempNow: TempState = __termShare({ made: ([] as string[]), hooked: false })

export function removeTempFolders(): void {
  for (const folder of tempNow.made) {
    try {
      removeAll(folder)
    } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
      const ignored: number = 0
    }
  }
  tempNow.made = ([] as string[])
}

function tempEndOn(signal: string, code: number): void {
  const stop: () => void = () => {
  removeTempFolders()
  try {
    exit(code)
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    const ignored: number = 0
  }
}
  listen(signal, stop)
}

function tempHook(): void {
  if (tempNow.hooked) {
    return
  }
  tempNow.hooked = true
  if (tempKeeps()) {
    return
  }
  listen("exit", removeTempFolders)
  tempEndOn("interrupt", 130)
  tempEndOn("terminate", 143)
  tempEndOn("hangup", 143)
}

export function removeAtExit(folder: string): string {
  tempHook()
  tempNow.made.push(folder)
  return folder
}

function tempSweep(prefix: string): void {
  const base: string = tempBase()
  const own: string = tempOwnPid()
  for (const entry of directoryList(base)) {
    const owner: string = tempOwnerOf(prefix, entry)
    if (owner !== "" && (owner !== own && !tempAlive(owner))) {
      removeAll(join(base, entry))
    }
  }
}

export function tempFolder(prefix: string): string {
  try {
    tempSweep(prefix)
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    const ignored: number = 0
  }
  const pid: string = tempOwnPid()
  return removeAtExit(tempMakeFolder(join(tempBase(), `${prefix}${pid}-`)))
}
