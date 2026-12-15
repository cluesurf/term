import { listPush } from "../../../list"
import { nodeRefusal } from "./refusal"

import * as __dock_removeFs from "node:fs"
const removeFs: any = __dock_removeFs
import { __termCaught, __TermStop, __termReadPast } from "../../../../../runtime"

export function removeCarried(): string[] {
  const out: string[] = ([] as string[])
  out.push("")
  out.push("")
  out.push("")
  out.push("")
  return out
}

export function removeRefused(problem: any, path: string): string[] {
  const out: string[] = nodeRefusal(problem)
  if ((0 < out.length ? out[0]! : __termReadPast(out, 0)) === "ENOENT") {
    return removeCarried()
  }
  let named: string = (typeof (problem)?.path === "string" ? String((problem).path) : "")
  if (named === "") {
    named = path
  }
  out.push(named)
  return out
}

export function removePath(path: string): string[] {
  try {
    removeFs.lstatSync(path)
    removeFs.rmSync(path, ({ recursive: true, force: true }))
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    return removeRefused(problem, path)
  }
  return removeCarried()
}
