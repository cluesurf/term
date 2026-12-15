import { listPush } from "../../../list"
import { nodeRefusal } from "./refusal"

import * as __dock_createFs from "node:fs"
const createFs: any = __dock_createFs
import { __termCaught, __TermStop } from "../../../../../runtime"

export function createCarried(): string[] {
  const out: string[] = ([] as string[])
  out.push("")
  out.push("")
  out.push("")
  return out
}

export function createFolder(path: string): string[] {
  try {
    createFs.mkdirSync(path, ({ recursive: true }))
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    return nodeRefusal(problem)
  }
  return createCarried()
}

export function createOneFolder(path: string): string[] {
  try {
    createFs.mkdirSync(path)
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    return nodeRefusal(problem)
  }
  return createCarried()
}

export function createNew(path: string, body: string): string[] {
  try {
    createFs.writeFileSync(path, body, ({ flag: 'wx' }))
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    return nodeRefusal(problem)
  }
  return createCarried()
}
