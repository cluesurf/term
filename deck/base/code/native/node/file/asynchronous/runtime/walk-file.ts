// Minimal single-level asynchronous directory wrapper for Node over `node:fs/promises`.
// Recursive traversal, relative path joining, and depth limits live once in pure Term
// (`@term/base/file/asynchronous/walk`).
import * as walkFileFs from 'node:fs/promises'

const walkFile = {
  dirMake: async (at: string): Promise<void> => {
    try {
      await walkFileFs.mkdir(at, { recursive: true })
    } catch {
      return
    }
  },

  dirEntries: async (at: string): Promise<Array<string>> => {
    try {
      const entries = await walkFileFs.readdir(at, { withFileTypes: true })
      const out: Array<string> = []
      for (const entry of entries) {
        const kind = entry.isDirectory()
          ? 'directory'
          : entry.isSymbolicLink()
            ? 'link'
            : entry.isFile()
              ? 'file'
              : 'other'
        out.push(entry.name, kind)
      }
      return out
    } catch {
      return []
    }
  },
}
