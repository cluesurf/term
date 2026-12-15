import * as __dock_metadataFs from "node:fs"
const metadataFs: any = __dock_metadataFs
import { __termCaught, __TermStop } from "../../../../../runtime"

export function metadataSize(path: string): number {
  try {
    const stats: any = metadataFs.statSync(path)
    return stats.size
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    return 0
  }
}

export function metadataIsDirectory(path: string): boolean {
  try {
    const stats: any = metadataFs.statSync(path)
    return stats.isDirectory()
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    return false
  }
}

export function metadataIsFile(path: string): boolean {
  try {
    const stats: any = metadataFs.statSync(path)
    return stats.isFile()
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    return false
  }
}
