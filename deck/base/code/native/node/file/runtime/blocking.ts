// minimal-shim-ok: irreducible Node node:fs blocking and POSIX O_NOFOLLOW openSync syscall wrappers
// Whole-path file calls for Node that never await, over `node:fs` `*Sync`
// calls. `readPath` and `listPath` return `[code, step, text, ...]` with empty
// refusal fields when carried out; `readBytesPath` and `readInput` return
// `{ refusal, step, note, body }` matching `BytesRaw`; `statPath` returns
// `{ kind, size, changed, inode }` matching `StatRaw`.
//
// The import is named `blockingFs` so prelude concatenation never collides
// with `node:fs/promises`. Reached only through `@fate/base/file/blocking`.
import * as blockingFs from 'node:fs'

type BlockingBytesRaw = {
  refusal: string
  step: string
  note: string
  body: Uint8Array
}

type BlockingStatRaw = {
  kind: string
  size: number
  changed: number
  inode: number
}

const blockingRefusal = (problem: unknown): Array<string> => {
  const err = problem as { code?: unknown; syscall?: unknown } | null
  const code =
    typeof err?.code === 'string' && err.code !== '' ? err.code : '?'
  const step = typeof err?.syscall === 'string' ? err.syscall : ''
  const text = problem instanceof Error ? problem.message : String(problem)
  return [code, step, text]
}

const blockingRefusedBytes = (problem: unknown): BlockingBytesRaw => {
  const [refusal, step, note] = blockingRefusal(problem)
  return {
    refusal: refusal ?? '?',
    step: step ?? '',
    note: note ?? '',
    body: new Uint8Array(0),
  }
}

const blocking = {
  readPath: (at: string): Array<string> => {
    try {
      const body = blockingFs.readFileSync(at, 'utf8')
      return ['', '', '', body]
    } catch (problem: unknown) {
      return blockingRefusal(problem)
    }
  },

  readBytesPath: (at: string): BlockingBytesRaw => {
    try {
      const buffer = blockingFs.readFileSync(at)
      return {
        refusal: '',
        step: '',
        note: '',
        body: Uint8Array.from(buffer),
      }
    } catch (problem: unknown) {
      return blockingRefusedBytes(problem)
    }
  },

  readInput: (): BlockingBytesRaw => {
    try {
      const buffer = blockingFs.readFileSync(0)
      return {
        refusal: '',
        step: '',
        note: '',
        body: Uint8Array.from(buffer),
      }
    } catch (problem: unknown) {
      return blockingRefusedBytes(problem)
    }
  },

  existsPath: (at: string): boolean => blockingFs.existsSync(at),

  statPath: (at: string): BlockingStatRaw => {
    const stats = blockingFs.statSync(at)
    const kind = stats.isDirectory()
      ? 'directory'
      : stats.isFile()
        ? 'file'
        : 'other'
    return {
      kind,
      size: stats.size,
      changed: stats.mtimeMs,
      inode: stats.ino,
    }
  },

  listPath: (at: string): Array<string> => {
    let entries: Array<blockingFs.Dirent>
    try {
      entries = blockingFs.readdirSync(at, { withFileTypes: true })
    } catch (problem: unknown) {
      return blockingRefusal(problem)
    }

    const out: Array<string> = ['', '', '']
    for (const entry of entries) {
      const kind = entry.isDirectory()
        ? 'directory'
        : entry.isSymbolicLink()
          ? 'link'
          : entry.isFile()
            ? 'file'
            : 'other'
      out.push(entry.name)
      out.push(kind)
    }
    return out
  },

  realPath: (at: string): string => blockingFs.realpathSync(at),

  kindPath: (at: string): string => {
    try {
      const own = blockingFs.lstatSync(at)
      if (own.isSymbolicLink()) {
        return 'link'
      }
      if (own.isDirectory()) {
        return 'directory'
      }
      if (own.isFile()) {
        return 'file'
      }
      return 'other'
    } catch {
      return ''
    }
  },

  renamePath: (from: string, to: string): boolean => {
    try {
      blockingFs.renameSync(from, to)
      return true
    } catch {
      return false
    }
  },

  removeFolderPath: (at: string): boolean => {
    try {
      blockingFs.rmdirSync(at)
      return true
    } catch {
      return false
    }
  },

  linkPath: (target: string, at: string): boolean => {
    try {
      blockingFs.symlinkSync(target, at, 'junction')
      return true
    } catch {
      return false
    }
  },

  writePath: (at: string, body: string): boolean => {
    try {
      blockingFs.writeFileSync(at, body)
      return true
    } catch {
      return false
    }
  },

  readLinkPath: (at: string): string => {
    try {
      return blockingFs.readlinkSync(at)
    } catch {
      return ''
    }
  },

  readNoFollowPath: (at: string): Array<string> => {
    const noFollow =
      typeof blockingFs.constants.O_NOFOLLOW === 'number'
        ? blockingFs.constants.O_NOFOLLOW
        : 0
    let descriptor = -1
    try {
      descriptor = blockingFs.openSync(
        at,
        blockingFs.constants.O_RDONLY | noFollow,
      )
      const body = blockingFs.readFileSync(descriptor, 'utf8')
      return ['', '', '', body]
    } catch (problem: unknown) {
      return blockingRefusal(problem)
    } finally {
      if (descriptor >= 0) {
        try {
          blockingFs.closeSync(descriptor)
        } catch {
          // ignore close error
        }
      }
    }
  },

  writeNoFollowPath: (at: string, body: string): Array<string> => {
    const noFollow =
      typeof blockingFs.constants.O_NOFOLLOW === 'number'
        ? blockingFs.constants.O_NOFOLLOW
        : 0
    let descriptor = -1
    try {
      descriptor = blockingFs.openSync(
        at,
        blockingFs.constants.O_WRONLY |
          blockingFs.constants.O_CREAT |
          blockingFs.constants.O_TRUNC |
          noFollow,
        0o644,
      )
      blockingFs.writeFileSync(descriptor, body, 'utf8')
      return ['', '', '']
    } catch (problem: unknown) {
      return blockingRefusal(problem)
    } finally {
      if (descriptor >= 0) {
        try {
          blockingFs.closeSync(descriptor)
        } catch {
          // ignore close error
        }
      }
    }
  },
}
