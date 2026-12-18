// Asynchronous directory reading for Node over `node:fs/promises` `readdir`.
// Global name `walk-file` avoids shadowing stdlib `walk`. Reached only through
// `@term/base/file/directory`.
import * as walkFileFs from 'node:fs/promises'
import * as walkFilePath from 'node:path'

type WalkFileEntry = { path: string; kind: string; depth: number }

const walkFile = {
  dirMake: async (at: string): Promise<void> => {
    try {
      await walkFileFs.mkdir(at, { recursive: true })
    } catch {
      return
    }
  },

  dirList: async (at: string, deep: boolean): Promise<Array<string>> => {
    const out: Array<string> = []

    const step = async (base: string, prefix: string): Promise<void> => {
      let entries
      try {
        entries = await walkFileFs.readdir(base, { withFileTypes: true })
      } catch {
        return
      }

      for (const entry of entries) {
        const relative = prefix ? `${prefix}/${entry.name}` : entry.name
        out.push(relative)
        if (deep && entry.isDirectory()) {
          await step(walkFilePath.join(base, entry.name), relative)
        }
      }
    }

    await step(at, '')
    return out
  },

  dirWalk: async (
    at: string,
    depth: number,
  ): Promise<Array<WalkFileEntry>> => {
    const out: Array<WalkFileEntry> = []

    const step = async (base: string, level: number): Promise<void> => {
      let entries
      try {
        entries = await walkFileFs.readdir(base, { withFileTypes: true })
      } catch {
        return
      }

      for (const entry of entries) {
        const whole = walkFilePath.join(base, entry.name)
        const kind = entry.isDirectory()
          ? 'directory'
          : entry.isSymbolicLink()
            ? 'link'
            : entry.isFile()
              ? 'file'
              : 'other'
        out.push({ path: whole, kind, depth: level })
        if (
          kind === 'directory' &&
          (depth === 0 || level + 1 < depth)
        ) {
          await step(whole, level + 1)
        }
      }
    }

    await step(at, 0)
    return out
  },
}
