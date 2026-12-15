import { listPush } from "../../../list"
import { nodeRefusal } from "./refusal"
import type { BytesRaw, StatRaw } from "../../../file/blocking"

import * as __dock_blockingFs from "node:fs"
const blockingFs: any = __dock_blockingFs
import { __termCaught, __TermStop, __termReadPast, __termHost } from "../../../../../runtime"

export function blockingRead(path: string): string[] {
  const out: string[] = ([] as string[])
  try {
    const body: string = __termHost(blockingFs.readFileSync(path, "utf8"), "string", "body")
    out.push("")
    out.push("")
    out.push("")
    out.push(body)
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    return nodeRefusal(problem)
  }
  return out
}

export function refusedBytes(problem: any): BytesRaw {
  const refusal: string[] = nodeRefusal(problem)
  return {
    refusal: (0 < refusal.length ? refusal[0]! : __termReadPast(refusal, 0)),
    step: (1 < refusal.length ? refusal[1]! : __termReadPast(refusal, 1)),
    note: (2 < refusal.length ? refusal[2]! : __termReadPast(refusal, 2)),
    body: Uint8Array.from(([] as number[])),
  }
}

export function blockingReadBytes(path: string): BytesRaw {
  try {
    const buffer: any = blockingFs.readFileSync(path)
    return { refusal: "", step: "", note: "", body: Uint8Array.from(buffer) }
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    return refusedBytes(problem)
  }
}

export function blockingReadInput(): BytesRaw {
  try {
    const buffer: any = blockingFs.readFileSync(0)
    return { refusal: "", step: "", note: "", body: Uint8Array.from(buffer) }
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    return refusedBytes(problem)
  }
}

export function blockingExists(path: string): boolean {
  return blockingFs.existsSync(path)
}

export function blockingStat(path: string): StatRaw {
  const stats: any = blockingFs.statSync(path)
  let kind: string = "other"
  if (stats.isDirectory()) {
    kind = "directory"
  } else {
    if (stats.isFile()) {
      kind = "file"
    }
  }
  return { kind: kind, size: stats.size, changed: stats.mtimeMs, inode: stats.ino }
}

export function blockingList(path: string): string[] {
  const out: string[] = ([] as string[])
  let entries: any = ([] as number[])
  try {
    entries = blockingFs.readdirSync(path, ({ withFileTypes: true }))
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    return nodeRefusal(problem)
  }
  out.push("")
  out.push("")
  out.push("")
  for (const entry of entries) {
    let kind: string = "other"
    if (entry.isDirectory()) {
      kind = "directory"
    } else {
      if (entry.isSymbolicLink()) {
        kind = "link"
      } else {
        if (entry.isFile()) {
          kind = "file"
        }
      }
    }
    out.push(entry.name)
    out.push(kind)
  }
  return out
}

export function blockingReal(path: string): string {
  return blockingFs.realpathSync(path)
}

export function blockingKind(path: string): string {
  try {
    const own: any = blockingFs.lstatSync(path)
    let kind: string = "other"
    if (own.isSymbolicLink()) {
      kind = "link"
    } else {
      if (own.isDirectory()) {
        kind = "directory"
      } else {
        if (own.isFile()) {
          kind = "file"
        }
      }
    }
    return kind
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    return ""
  }
}

export function blockingRename(from: string, to: string): boolean {
  try {
    blockingFs.renameSync(from, to)
    return true
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    return false
  }
}

export function blockingRemoveFolder(path: string): boolean {
  try {
    blockingFs.rmdirSync(path)
    return true
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    return false
  }
}

export function blockingLink(target: string, at: string): boolean {
  try {
    blockingFs.symlinkSync(target, at, "junction")
    return true
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    return false
  }
}

export function blockingWrite(path: string, body: string): boolean {
  try {
    blockingFs.writeFileSync(path, body)
    return true
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    return false
  }
}

export function blockingReadLink(path: string): string {
  try {
    const target: string = __termHost(blockingFs.readlinkSync(path), "string", "target")
    return target
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    return ""
  }
}
