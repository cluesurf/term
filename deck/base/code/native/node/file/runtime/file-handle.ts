// Node asynchronous file handle runtime over `node:fs/promises` using numeric
// POSIX open flags from `node:fs` `constants`. Records OS refusals on each
// handle (`[code, step, text]`) rather than throwing, so `@fate/base/file/handle`
// raises uniform typed failures across every backend.
import * as fileHandleFsPromises from 'node:fs/promises'
import { constants as fileHandleFsConstants } from 'node:fs'

type FileHandleDock = {
  file: fileHandleFsPromises.FileHandle | null
  at: number
  append: boolean
  closed: boolean
  decoder: TextDecoder
  refusal: Array<string>
}

const fileHandleCarried = (): Array<string> => ['', '', '']

const fileHandleClosedRefusal = (step: string): Array<string> => [
  'EBADF',
  step,
  'file handle is closed',
]

const fileHandleExtractRefusal = (problem: unknown): Array<string> => {
  const err = problem as { code?: unknown; syscall?: unknown } | null
  const code =
    typeof err?.code === 'string' && err.code !== '' ? err.code : '?'
  const step = typeof err?.syscall === 'string' ? err.syscall : ''
  const text = problem instanceof Error ? problem.message : String(problem)
  return [code, step, text]
}

const fileHandle = {
  open: async (
    at: string,
    read: boolean,
    write: boolean,
    create: boolean,
    append: boolean,
    clear: boolean,
  ): Promise<FileHandleDock> => {
    let flags =
      read && write
        ? fileHandleFsConstants.O_RDWR
        : write
          ? fileHandleFsConstants.O_WRONLY
          : fileHandleFsConstants.O_RDONLY

    if (create) {
      flags |= fileHandleFsConstants.O_CREAT
    }
    if (clear) {
      flags |= fileHandleFsConstants.O_TRUNC
    }
    if (append) {
      flags |= fileHandleFsConstants.O_APPEND
    }

    let opened: fileHandleFsPromises.FileHandle | null = null
    let position = 0
    let closed = false
    let refusal = fileHandleCarried()

    try {
      opened = await fileHandleFsPromises.open(at, flags)
      if (append) {
        position = (await opened.stat()).size
      }
    } catch (problem: unknown) {
      closed = true
      refusal = fileHandleExtractRefusal(problem)
    }

    return {
      file: opened,
      at: position,
      append,
      closed,
      decoder: new TextDecoder('utf-8', { ignoreBOM: true }),
      refusal,
    }
  },

  refusal: (held: FileHandleDock): Array<string> => held.refusal,

  close: async (held: FileHandleDock): Promise<void> => {
    held.refusal = fileHandleCarried()
    if (held.closed || held.file === null) {
      return
    }
    const opened = held.file
    held.closed = true
    held.file = null
    try {
      await opened.close()
    } catch (problem: unknown) {
      held.refusal = fileHandleExtractRefusal(problem)
    }
  },

  read: async (held: FileHandleDock, size: number): Promise<string> => {
    held.refusal = fileHandleCarried()
    if (held.closed || held.file === null) {
      held.refusal = fileHandleClosedRefusal('read')
      return ''
    }
    if (size <= 0) {
      return ''
    }

    try {
      for (let attempts = 0; attempts < 4; attempts += 1) {
        const buffer = Buffer.alloc(size)
        const got = await held.file.read(buffer, 0, size, held.at)
        const count = got.bytesRead
        if (count === 0) {
          return held.decoder.decode()
        }
        held.at += count
        const chunk = held.decoder.decode(buffer.subarray(0, count), {
          stream: true,
        })
        if (chunk !== '') {
          return chunk
        }
      }
      return ''
    } catch (problem: unknown) {
      held.refusal = fileHandleExtractRefusal(problem)
      return ''
    }
  },

  readBytes: async (
    held: FileHandleDock,
    size: number,
  ): Promise<Uint8Array> => {
    held.refusal = fileHandleCarried()
    if (held.closed || held.file === null) {
      held.refusal = fileHandleClosedRefusal('read')
      return new Uint8Array(0)
    }
    if (size <= 0) {
      return new Uint8Array(0)
    }

    try {
      const buffer = Buffer.alloc(size)
      const got = await held.file.read(buffer, 0, size, held.at)
      held.at += got.bytesRead
      return new Uint8Array(
        buffer.buffer,
        buffer.byteOffset,
        got.bytesRead,
      )
    } catch (problem: unknown) {
      held.refusal = fileHandleExtractRefusal(problem)
      return new Uint8Array(0)
    }
  },

  write: async (held: FileHandleDock, data: string): Promise<number> => {
    held.refusal = fileHandleCarried()
    if (held.closed || held.file === null) {
      held.refusal = fileHandleClosedRefusal('write')
      return 0
    }

    try {
      if (held.append) {
        const put = await held.file.write(data, null, 'utf8')
        held.at = (await held.file.stat()).size
        return put.bytesWritten
      }
      const put = await held.file.write(data, held.at, 'utf8')
      held.at += put.bytesWritten
      return put.bytesWritten
    } catch (problem: unknown) {
      held.refusal = fileHandleExtractRefusal(problem)
      return 0
    }
  },

  seek: async (
    held: FileHandleDock,
    offset: number,
    frame: string,
  ): Promise<void> => {
    held.refusal = fileHandleCarried()
    if (held.closed || held.file === null) {
      held.refusal = fileHandleClosedRefusal('seek')
      return
    }

    try {
      if (frame === 'relative') {
        held.at = Math.max(0, held.at + offset)
      } else if (frame === 'end') {
        const stats = await held.file.stat()
        held.at = Math.max(0, stats.size - offset)
      } else {
        held.at = Math.max(0, offset)
      }
      held.decoder = new TextDecoder('utf-8', { ignoreBOM: true })
    } catch (problem: unknown) {
      held.refusal = fileHandleExtractRefusal(problem)
    }
  },

  flush: async (held: FileHandleDock): Promise<void> => {
    held.refusal = fileHandleCarried()
    if (held.closed || held.file === null) {
      held.refusal = fileHandleClosedRefusal('flush')
      return
    }

    try {
      await held.file.datasync()
    } catch (problem: unknown) {
      held.refusal = fileHandleExtractRefusal(problem)
    }
  },

  clear: async (held: FileHandleDock, size: number): Promise<void> => {
    held.refusal = fileHandleCarried()
    if (held.closed || held.file === null) {
      held.refusal = fileHandleClosedRefusal('clear')
      return
    }

    const kept = Math.max(0, size)
    try {
      await held.file.truncate(kept)
      held.at = Math.min(held.at, kept)
      held.decoder = new TextDecoder('utf-8', { ignoreBOM: true })
    } catch (problem: unknown) {
      held.refusal = fileHandleExtractRefusal(problem)
    }
  },
}
