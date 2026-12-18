// Asynchronous filesystem runtime for node, over `fs/promises`, which is libuv's threadpool behind a promise.
//
// This exists so node's `file/asynchronous*` modules are the SAME modules as the other three backends' rather
// than merely similar ones: same task names, same parameters, same defaults, same return types, with the
// platform confined to the shim. Node used to dock `node:fs/promises` inline in each module, so its task names
// drifted (`open` where the others say `handle-open`, one `read` with a `format` parameter where the others have
// `read` and `read-bytes`) and the public API could not name one set of imports that resolved everywhere.
//
// TOTAL, like the rest of the native surface: a failure reads as the empty / false / zero answer, except a handle
// open, where a missing file cannot be papered over.
//
// Reached only through the public file API. See note/project/term/stdlib/native-async-file-and-server.md.
import * as aioFs from 'node:fs/promises'
import { constants as aioFsConstants } from 'node:fs'
import * as aioOs from 'node:os'
import * as aioPath from 'node:path'
import { randomUUID as aioRandomUuid } from 'node:crypto'

// an open file: the node handle plus cursor, append mode, closed flag, and streaming UTF-8 decoder.
type AioHandle = {
  file: aioFs.FileHandle | null
  at: number
  append: boolean
  closed: boolean
  decoder: TextDecoder
}
// a reader keeps one streaming decoder, so a character whose bytes a chunk boundary splits is held until the next
// chunk completes it (decision 067 section 3, term-self-host-001-0380)
type AioReader = {
  file: aioFs.FileHandle
  at: number
  left: number | undefined
  decoder: TextDecoder
}
type AioWriter = { file: aioFs.FileHandle; at: number }

const aio = {
  // ---- whole file ----

  fileRead: async (at: string): Promise<string> => {
    try {
      return await aioFs.readFile(at, 'utf8')
    } catch {
      return ''
    }
  },

  fileReadBytes: async (at: string): Promise<Uint8Array> => {
    try {
      return new Uint8Array(await aioFs.readFile(at))
    } catch {
      return new Uint8Array()
    }
  },

  fileWrite: async (at: string, data: string): Promise<void> => {
    try {
      await aioFs.writeFile(at, data)
    } catch {
      return
    }
  },

  fileWriteBytes: async (
    at: string,
    data: Uint8Array,
  ): Promise<void> => {
    try {
      await aioFs.writeFile(at, data)
    } catch {
      return
    }
  },

  fileAppend: async (at: string, data: string): Promise<void> => {
    try {
      await aioFs.appendFile(at, data)
    } catch {
      return
    }
  },

  fileCopy: async (
    from: string,
    to: string,
    deep: boolean,
  ): Promise<void> => {
    try {
      if (deep) {
        await aioFs.cp(from, to, { recursive: true })
      } else {
        await aioFs.copyFile(from, to)
      }
    } catch {
      return
    }
  },

  fileMove: async (from: string, to: string): Promise<void> => {
    try {
      await aioFs.rename(from, to)
    } catch {
      return
    }
  },

  fileRemove: async (at: string, deep: boolean): Promise<void> => {
    try {
      await aioFs.rm(at, { recursive: deep, force: true })
    } catch {
      return
    }
  },

  // an empty `kind` asks only whether the path exists; 'file', 'directory' and 'link' ask what it is
  fileTest: async (at: string, kind: string): Promise<boolean> => {
    try {
      if (kind === 'link') {
        return (await aioFs.lstat(at)).isSymbolicLink()
      }

      const stats = await aioFs.stat(at)

      switch (kind) {
        case '':
          return true
        case 'file':
          return stats.isFile()
        case 'directory':
          return stats.isDirectory()
        default:
          return true
      }
    } catch {
      return false
    }
  },

  // ---- link ----

  linkMake: async (
    from: string,
    to: string,
    hard: boolean,
  ): Promise<void> => {
    try {
      if (hard) {
        await aioFs.link(from, to)
      } else {
        await aioFs.symlink(from, to)
      }
    } catch {
      return
    }
  },

  linkRead: async (at: string): Promise<string> => {
    try {
      return await aioFs.readlink(at)
    } catch {
      return ''
    }
  },

  // ---- permission and owner ----

  permissionRead: async (at: string): Promise<number> => {
    try {
      return (await aioFs.stat(at)).mode
    } catch {
      return 0
    }
  },

  permissionWrite: async (at: string, mode: number): Promise<void> => {
    try {
      await aioFs.chmod(at, mode)
    } catch {
      return
    }
  },

  ownerUser: async (at: string): Promise<number> => {
    try {
      return (await aioFs.stat(at)).uid
    } catch {
      return 0
    }
  },

  ownerGroup: async (at: string): Promise<number> => {
    try {
      return (await aioFs.stat(at)).gid
    } catch {
      return 0
    }
  },

  ownerWrite: async (
    at: string,
    user: number,
    group: number,
  ): Promise<void> => {
    try {
      await aioFs.chown(at, user, group)
    } catch {
      return
    }
  },

  // ---- temporary ----

  // a unique name under the system temporary directory. The name is a uuid, so no retry loop and no mkdtemp
  // template: a collision cannot happen.
  temporaryMake: async (
    kind: string,
    prefix: string,
    suffix: string,
  ): Promise<string> => {
    const at = aioPath.join(
      aioOs.tmpdir(),
      `${prefix}${aioRandomUuid()}${suffix}`,
    )

    try {
      if (kind === 'directory') {
        await aioFs.mkdir(at, { recursive: true })
      } else {
        await aioFs.writeFile(at, '')
      }
    } catch {
      return ''
    }

    return at
  },

  // ---- handle ----

  handleOpen: async (
    at: string,
    read: boolean,
    write: boolean,
    create: boolean,
    append: boolean,
    clear: boolean,
  ): Promise<AioHandle> => {
    if (!read && !write) {
      throw new Error('Invalid open-mode: read or write must be true')
    }
    if (!write && (create || clear || append)) {
      throw new Error('Invalid open-mode: write must be true when create, clear, or append is true')
    }
    if (append && clear) {
      throw new Error('Invalid open-mode: append and clear cannot both be true')
    }

    let flags =
      read && write
        ? aioFsConstants.O_RDWR
        : write
          ? aioFsConstants.O_WRONLY
          : aioFsConstants.O_RDONLY

    if (create) {
      flags |= aioFsConstants.O_CREAT
    }
    if (clear) {
      flags |= aioFsConstants.O_TRUNC
    }
    if (append) {
      flags |= aioFsConstants.O_APPEND
    }

    const file = await aioFs.open(at, flags)

    return {
      file,
      at: append ? (await file.stat()).size : 0,
      append,
      closed: false,
      decoder: new TextDecoder('utf-8', { ignoreBOM: true }),
    }
  },

  handleClose: async (held: AioHandle): Promise<void> => {
    if (held.closed || !held.file) {
      return
    }
    const opened = held.file
    held.closed = true
    held.file = null
    await opened.close()
  },

  handleRead: async (held: AioHandle, size: number): Promise<string> => {
    if (held.closed || !held.file) {
      throw new Error('EBADF: bad file descriptor, read')
    }
    if (size <= 0) {
      return ''
    }

    while (true) {
      const buffer = Buffer.alloc(size)
      const got = await held.file.read(buffer, 0, size, held.at)
      if (got.bytesRead === 0) {
        return held.decoder.decode()
      }
      held.at += got.bytesRead
      const chunk = held.decoder.decode(buffer.subarray(0, got.bytesRead), {
        stream: true,
      })
      if (chunk !== '') {
        return chunk
      }
    }
  },

  handleReadBytes: async (held: AioHandle, size: number): Promise<Uint8Array> => {
    if (held.closed || !held.file) {
      throw new Error('EBADF: bad file descriptor, read')
    }
    if (size <= 0) {
      return new Uint8Array(0)
    }

    const buffer = Buffer.alloc(size)
    const got = await held.file.read(buffer, 0, size, held.at)
    held.at += got.bytesRead

    return new Uint8Array(buffer.buffer, buffer.byteOffset, got.bytesRead)
  },

  handleWrite: async (held: AioHandle, data: string): Promise<number> => {
    if (held.closed || !held.file) {
      throw new Error('EBADF: bad file descriptor, write')
    }
    if (held.append) {
      const put = await held.file.write(data, null, 'utf8')
      held.at = (await held.file.stat()).size
      return put.bytesWritten
    }
    const put = await held.file.write(data, held.at, 'utf8')
    held.at += put.bytesWritten

    return put.bytesWritten
  },

  // `frame` is 'start' (absolute), 'relative' (from the cursor) or 'end' (back from the end)
  handleSeek: async (
    held: AioHandle,
    offset: number,
    frame: string,
  ): Promise<void> => {
    if (held.closed || !held.file) {
      throw new Error('EBADF: bad file descriptor, seek')
    }
    if (frame === 'relative') {
      held.at = Math.max(0, held.at + offset)
    } else if (frame === 'end') {
      held.at = Math.max(0, (await held.file.stat()).size - offset)
    } else {
      held.at = Math.max(0, offset)
    }
    held.decoder = new TextDecoder('utf-8', { ignoreBOM: true })
  },

  handleFlush: async (held: AioHandle): Promise<void> => {
    if (held.closed || !held.file) {
      throw new Error('EBADF: bad file descriptor, flush')
    }
    await held.file.datasync()
  },

  handleClear: async (held: AioHandle, size: number): Promise<void> => {
    if (held.closed || !held.file) {
      throw new Error('EBADF: bad file descriptor, clear')
    }
    const kept = Math.max(0, size)
    await held.file.truncate(kept)
    held.at = Math.min(held.at, kept)
    held.decoder = new TextDecoder('utf-8', { ignoreBOM: true })
  },

  // ---- streams ----

  readerOpen: async (
    at: string,
    start: number,
    size: number,
  ): Promise<AioReader> => ({
    file: await aioFs.open(at, 'r'),
    at: Math.max(0, start),
    left: size > 0 ? size : undefined,
    // ignoreBOM keeps a leading byte order mark in the text, as Buffer's decode did
    decoder: new TextDecoder('utf-8', { ignoreBOM: true }),
  }),

  // the next chunk, or '' at the end of the stream (or of the window). A chunk ends before an incomplete character,
  // whose bytes the decoder holds for the next one; at the end the held bytes are flushed (as U+FFFD, being
  // incomplete). A chunk that decoded to nothing while bytes were read reads on, so '' only ever means the end
  readerNext: async (stream: AioReader): Promise<string> => {
    try {
      while (true) {
        if (stream.left !== undefined && stream.left <= 0) {
          return stream.decoder.decode()
        }

        const want =
          stream.left === undefined
            ? 65536
            : Math.min(stream.left, 65536)
        const buffer = Buffer.alloc(want)
        const got = await stream.file.read(buffer, 0, want, stream.at)

        if (got.bytesRead === 0) {
          return stream.decoder.decode()
        }

        stream.at += got.bytesRead

        if (stream.left !== undefined) {
          stream.left -= got.bytesRead
        }

        const text = stream.decoder.decode(
          buffer.subarray(0, got.bytesRead),
          { stream: true },
        )

        if (text !== '') {
          return text
        }
      }
    } catch {
      return ''
    }
  },

  readerReadBytes: async (stream: AioReader): Promise<Uint8Array> => {
    try {
      if (stream.left !== undefined && stream.left <= 0) {
        return new Uint8Array(0)
      }
      const want =
        stream.left === undefined
          ? 65536
          : Math.min(stream.left, 65536)
      const buffer = Buffer.alloc(want)
      const got = await stream.file.read(buffer, 0, want, stream.at)
      if (got.bytesRead === 0) {
        return new Uint8Array(0)
      }
      stream.at += got.bytesRead
      if (stream.left !== undefined) {
        stream.left -= got.bytesRead
      }
      return new Uint8Array(buffer.buffer, buffer.byteOffset, got.bytesRead)
    } catch {
      return new Uint8Array(0)
    }
  },

  readerClose: async (stream: AioReader): Promise<void> => {
    try {
      await stream.file.close()
    } catch {
      return
    }
  },

  writerOpen: async (at: string, append: boolean): Promise<AioWriter> => {
    const file = await aioFs.open(at, append ? 'a' : 'w')

    return { file, at: append ? (await file.stat()).size : 0 }
  },

  writerPush: async (stream: AioWriter, data: string): Promise<void> => {
    try {
      const put = await stream.file.write(data, stream.at, 'utf8')
      stream.at += put.bytesWritten
    } catch {
      return
    }
  },

  writerClose: async (stream: AioWriter): Promise<void> => {
    try {
      await stream.file.close()
    } catch {
      return
    }
  },
}
