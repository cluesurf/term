import { pathDirectory, pathFileExtension, pathFileName, pathIsAbsolute } from "./native/node/path"
import { split, startsWith } from "./text"
import { listGet, listLength } from "./list"

import { __termInt, __termIntStop, __termPop } from "../../runtime"

export function join(base: string, name: string): string {
  if (base === "") {
    return normalizePath(name)
  }
  return normalizePath(`${base}/${name}`)
}

export function directory(target: string): string {
  return pathDirectory(target)
}

export function fileName(target: string): string {
  return pathFileName(target)
}

export function fileExtension(target: string): string {
  return pathFileExtension(target)
}

export function isAbsolute(target: string): boolean {
  return pathIsAbsolute(target)
}

export function pathSegments(target: string): string[] {
  const absolute: boolean = startsWith(target, "/")
  const out: string[] = ([] as string[])
  for (const segment of split(target, "/")) {
    if (segment === "" || segment === ".") {} else {
      if (segment === "..") {
        const count: number = out.length
        if (count > 0 && listGet(out, __termInt(count - 1)) !== "..") {
          __termPop(out)
        } else {
          if (absolute) {} else {
            out.push(segment)
          }
        }
      } else {
        out.push(segment)
      }
    }
  }
  return out
}

export function pathOfSegments(segments: string[], absolute: boolean): string {
  let out: string = ""
  let first: boolean = true
  for (const segment of segments) {
    if (first) {
      out = segment
      first = false
    } else {
      out = `${out}/${segment}`
    }
  }
  if (absolute) {
    return `/${out}`
  }
  if (out === "") {
    return "."
  }
  return out
}

export function normalizePath(target: string): string {
  return pathOfSegments(pathSegments(target), startsWith(target, "/"))
}

export function resolvePath(base: string, target: string): string {
  if (startsWith(target, "/")) {
    return normalizePath(target)
  }
  return normalizePath(`${base}/${target}`)
}

export function relativePath(from: string, target: string): string {
  const a: string[] = pathSegments(from)
  const b: string[] = pathSegments(target)
  let shared: number = 0
  while (shared < a.length && shared < b.length) {
    if (listGet(a, shared) === listGet(b, shared)) {
      const __n0 = shared + 1; if (
        !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
      ) __termIntStop(__n0); shared = __n0
    } else {
      break
    }
  }
  const out: string[] = ([] as string[])
  let k: number = shared
  while (k < a.length) {
    out.push("..")
    k = k + 1
  }
  k = shared
  while (k < b.length) {
    out.push(listGet(b, k))
    k = k + 1
  }
  return pathOfSegments(out, false)
}
