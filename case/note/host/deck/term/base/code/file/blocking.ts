import { blockingExists, blockingKind, blockingLink, blockingList, blockingRead, blockingReadBytes, blockingReadInput, blockingReadLink, blockingReal, blockingRemoveFolder, blockingRename, blockingStat, blockingWrite } from "../native/node/file/blocking"
import { raiseFileFailure, raiseReadFailure } from "./failure"
import { exceptionCode, exceptionTime } from "../exception"
import { listLength } from "../list"

import { TermException, __termRaised, __termIntStop, __termReadPast } from "../../../runtime"

export type EntryKind =
  | "file"
  | "directory"
  | "link"
  | "other"

export function toText(value: EntryKind): string {
  if (value === "file") {
    return "file"
  } else if (value === "directory") {
    return "directory"
  } else if (value === "link") {
    return "link"
  } else {
    return "other"
  }
}

export function fromText(value: string, fallback: EntryKind): EntryKind {
  if (value === "file") {
    return "file"
  }
  if (value === "directory") {
    return "directory"
  }
  if (value === "link") {
    return "link"
  }
  if (value === "other") {
    return "other"
  }
  return fallback
}

export interface PathStat {
  kind: EntryKind
  size: number
  changed: number
  inode: number
}

export interface PathEntry {
  name: string
  kind: EntryKind
}

export interface StatRaw {
  kind: string
  size: number
  changed: number
  inode: number
}

export interface BytesRaw {
  refusal: string
  step: string
  note: string
  body: Uint8Array
}

export function bytesRefusal(raw: BytesRaw): string[] {
  const out: string[] = ([] as string[])
  out.push(raw.refusal)
  out.push(raw.step)
  out.push(raw.note)
  return out
}

export function read(path: string): string {
  const raw: string[] = blockingRead(path)
  raiseReadFailure(raw, path)
  return (3 < raw.length ? raw[3]! : __termReadPast(raw, 3))
}

export function exists(path: string): boolean {
  return blockingExists(path)
}

export function stat(path: string): PathStat {
  if (blockingExists(path)) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "@term/base",
          form: "absence",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not found",
          link: { thing: path },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/base/code/exception.tree#absence",
      ),
      "stat @term/base/code/file/blocking.tree:154",
    )
  }
  const raw: StatRaw = blockingStat(path)
  return {
    kind: fromText(raw.kind, "other"),
    size: raw.size,
    changed: raw.changed,
    inode: raw.inode,
  }
}

export function list(path: string): PathEntry[] {
  const raw: string[] = blockingList(path)
  raiseReadFailure(raw, path)
  const entries: PathEntry[] = ([] as PathEntry[])
  const count: number = raw.length
  let at: number = 3
  while (at < count) {
    const __n0 = at + 1; if (
      !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
    ) __termIntStop(__n0); const after: number = __n0
    entries.push({
      name: (at >= 0 && at < raw.length ? raw[at]! : __termReadPast(raw, at)),
      kind: fromText(
        (after >= 0 && after < raw.length ? raw[after]! : __termReadPast(raw, after)),
        "other",
      ),
    })
    const __n1 = at + 2; if (
      !(__n1 <= 9007199254740991 && __n1 >= -9007199254740991)
    ) __termIntStop(__n1); at = __n1
  }
  return entries
}

export function resolveReal(path: string): string {
  if (blockingExists(path)) {} else {
    throw __termRaised(
      new TermException(
        {
          host: "@term/base",
          form: "absence",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not found",
          link: { thing: path },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/base/code/exception.tree#absence",
      ),
      "resolve-real @term/base/code/file/blocking.tree:221",
    )
  }
  return blockingReal(path)
}

export function pathKind(path: string): EntryKind {
  const raw: string = blockingKind(path)
  if (raw === "") {
    throw __termRaised(
      new TermException(
        {
          host: "@term/base",
          form: "absence",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not found",
          link: { thing: path },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/base/code/exception.tree#absence",
      ),
      "path-kind @term/base/code/file/blocking.tree:242",
    )
  }
  return fromText(raw, "other")
}

export function renamePath(from: string, to: string): boolean {
  return blockingRename(from, to)
}

export function removeEmptyFolder(path: string): boolean {
  return blockingRemoveFolder(path)
}

export function makeFolderLink(target: string, at: string): boolean {
  return blockingLink(target, at)
}

export function writePath(path: string, body: string): boolean {
  return blockingWrite(path, body)
}

export function linkTarget(path: string): string {
  return blockingReadLink(path)
}

export function readBytes(path: string): Uint8Array {
  const raw: BytesRaw = blockingReadBytes(path)
  raiseReadFailure(bytesRefusal(raw), path)
  return raw.body
}

export function readInput(): Uint8Array {
  const raw: BytesRaw = blockingReadInput()
  raiseFileFailure(bytesRefusal(raw), "")
  return raw.body
}
