import { createFolder, createNew, createOneFolder } from "../native/node/file/create"
import { raiseFileFailure } from "./failure"

import { __termReadPast } from "../../../runtime"

export function makeFolder(path: string): void {
  const raw: string[] = createFolder(path)
  raiseFileFailure(raw, path)
}

export function writeNew(path: string, body: string): boolean {
  const raw: string[] = createNew(path, body)
  if ((0 < raw.length ? raw[0]! : __termReadPast(raw, 0)) === "EEXIST") {
    return false
  }
  raiseFileFailure(raw, path)
  return true
}

export function makeNewFolder(path: string): boolean {
  const raw: string[] = createOneFolder(path)
  if ((0 < raw.length ? raw[0]! : __termReadPast(raw, 0)) === "EEXIST") {
    return false
  }
  raiseFileFailure(raw, path)
  return true
}
