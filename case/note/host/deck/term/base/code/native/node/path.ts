import * as __dock_nodePath from "node:path"
const nodePath: any = __dock_nodePath

export function pathJoin(base: string, name: string): string {
  return nodePath.join(base, name)
}

export function pathDirectory(target: string): string {
  return nodePath.dirname(target)
}

export function pathFileName(target: string): string {
  return nodePath.basename(target)
}

export function pathFileExtension(target: string): string {
  return nodePath.extname(target)
}

export function pathIsAbsolute(target: string): boolean {
  return nodePath.isAbsolute(target)
}
