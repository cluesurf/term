import { metadataIsDirectory } from "./metadata"
import { listPush } from "../../../list"

import * as __dock_directoryFs from "node:fs"
const directoryFs: any = __dock_directoryFs
import { __termCaught, __TermStop } from "../../../../../runtime"

export function directoryMake(path: string): void {
  try {
    directoryFs.mkdirSync(path, ({ recursive: true }))
  } catch (problem: any) {
    if (problem?.name === "__TermStop") throw problem
    problem = __termCaught(problem)
  }
}

export function directoryRemove(path: string): void {
  try {
    directoryFs.rmSync(path, ({ recursive: true, force: true }))
  } catch (problem: any) {
    if (problem?.name === "__TermStop") throw problem
    problem = __termCaught(problem)
  }
}

export function directoryExists(path: string): boolean {
  return metadataIsDirectory(path)
}

export function directoryList(path: string): string[] {
  try {
    const names: string[] = directoryFs.readdirSync(path)
    return names
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    return ([] as string[])
  }
}

export function directoryWalk(path: string): string[] {
  const out: string[] = ([] as string[])
  try {
    const names: string[] = directoryFs.readdirSync(path, ({ recursive: true }))
    for (const entry of names) {
      out.push(`${path}/${entry}`)
    }
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    return ([] as string[])
  }
  return out
}
