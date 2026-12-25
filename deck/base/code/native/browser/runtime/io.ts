// minimal-shim-ok: irreducible Browser Origin Private File System (OPFS) FileSystemDirectoryHandle and FileSystemFileHandle wrappers
// Browser file IO over the Origin Private File System (OPFS), reached through navigator.storage.getDirectory(). A
// path is split on "/" into nested directory handles plus a final file name. Every operation is asynchronous, since
// OPFS exposes no synchronous API on the main thread. This mirrors the node / rust / swift / kotlin `io` shim members
// so the per-platform file bindings forward to the same names.
interface OpfsDirectoryHandle extends FileSystemDirectoryHandle {
  entries(): AsyncIterableIterator<[string, FileSystemHandle]>
}

type OpfsMetadata = {
  size: number
  kind: string
  made: number
  changed: number
  opened: number
  mode: number
  link: boolean
}

type OpfsFileHandle = {
  path: string
  at: number
  read: boolean
  write: boolean
  append: boolean
  closed: boolean
  refusal: Array<string>
}

const io = (() => {
  const root = (): Promise<OpfsDirectoryHandle> =>
    navigator.storage.getDirectory() as Promise<OpfsDirectoryHandle>
  const splitParts = (path: string): Array<string> =>
    path.split('/').filter(part => part.length > 0 && part !== '.')
  const locate = async (
    path: string,
    create: boolean,
  ): Promise<{
    directory: OpfsDirectoryHandle
    name: string
  }> => {
    const parts = splitParts(path)
    const name = parts.pop()
    if (!name) {
      throw new Error(`Invalid OPFS path: ${path}`)
    }
    let directory = await root()
    for (const part of parts) {
      directory = (await directory.getDirectoryHandle(part, {
        create,
      })) as OpfsDirectoryHandle
    }
    return { directory, name }
  }
  const openDirectory = async (
    path: string,
    create: boolean,
  ): Promise<OpfsDirectoryHandle> => {
    const parts = splitParts(path)
    let directory = await root()
    for (const part of parts) {
      directory = (await directory.getDirectoryHandle(part, {
        create,
      })) as OpfsDirectoryHandle
    }
    return directory
  }
  const isFile = async (path: string): Promise<boolean> => {
    const parts = splitParts(path)
    if (parts.length === 0) {
      return false
    }
    try {
      const { directory, name } = await locate(path, false)
      await directory.getFileHandle(name)
      return true
    } catch {
      return false
    }
  }
  const isDirectory = async (path: string): Promise<boolean> => {
    if (splitParts(path).length === 0) {
      return true
    }
    try {
      const { directory, name } = await locate(path, false)
      await directory.getDirectoryHandle(name)
      return true
    } catch {
      return false
    }
  }
  const exists = async (path: string): Promise<boolean> => {
    if (splitParts(path).length === 0) {
      return true
    }
    try {
      const { directory, name } = await locate(path, false)
      try {
        await directory.getFileHandle(name)
        return true
      } catch {
        await directory.getDirectoryHandle(name)
        return true
      }
    } catch {
      return false
    }
  }
  const read = async (path: string): Promise<string> => {
    const { directory, name } = await locate(path, false)
    const handle = await directory.getFileHandle(name)
    return (await handle.getFile()).text()
  }
  const write = async (path: string, data: string): Promise<void> => {
    const { directory, name } = await locate(path, true)
    const handle = await directory.getFileHandle(name, { create: true })
    const writable = await handle.createWritable()
    await writable.write(data)
    await writable.close()
  }
  const readBytes = async (path: string): Promise<Uint8Array> => {
    const { directory, name } = await locate(path, false)
    const handle = await directory.getFileHandle(name)
    return new Uint8Array(await (await handle.getFile()).arrayBuffer())
  }
  const writeBytes = async (
    path: string,
    data: Uint8Array,
  ): Promise<void> => {
    const { directory, name } = await locate(path, true)
    const handle = await directory.getFileHandle(name, { create: true })
    const writable = await handle.createWritable()
    const copy = new Uint8Array(data.byteLength)
    copy.set(data)
    await writable.write(copy)
    await writable.close()
  }
  const dirMake = async (path: string): Promise<void> => {
    await openDirectory(path, true)
  }
  const dirEntries = async (path: string): Promise<Array<string>> => {
    try {
      const directory = await openDirectory(path, false)
      const out: Array<string> = []
      for await (const [name, handle] of directory.entries()) {
        out.push(name, handle.kind === 'directory' ? 'directory' : 'file')
      }
      return out
    } catch {
      return []
    }
  }
  const dirList = async (path: string): Promise<Array<string>> => {
    try {
      const directory = await openDirectory(path, false)
      const out: Array<string> = []
      for await (const [name] of directory.entries()) {
        out.push(name)
      }
      return out
    } catch {
      return []
    }
  }
  const copyDirectory = async (
    from: string,
    to: string,
  ): Promise<void> => {
    await dirMake(to)
    const pairs = await dirEntries(from)
    for (let index = 0; index + 1 < pairs.length; index += 2) {
      const name = pairs[index]
      const kind = pairs[index + 1]
      const sourceChild = `${from}/${name}`
      const targetChild = `${to}/${name}`
      if (kind === 'directory') {
        await copyDirectory(sourceChild, targetChild)
      } else {
        await writeBytes(targetChild, await readBytes(sourceChild))
      }
    }
  }
  const refusalOf = (problem: unknown, step: string): Array<string> => {
    const text = problem instanceof Error ? problem.message : String(problem)
    const name = problem instanceof Error ? problem.name : ''
    const code = name === 'NotFoundError' ? 'ENOENT' : '?'
    return [code, step, text]
  }
  return {
    fileRead: read,
    fileWrite: write,
    fileReadBytes: readBytes,
    fileWriteBytes: writeBytes,
    fileAppend: async (path: string, data: string): Promise<void> => {
      const current = (await isFile(path)) ? await read(path) : ''
      await write(path, current + data)
    },
    fileRemove: async (
      path: string,
      deep: boolean = false,
    ): Promise<void> => {
      const { directory, name } = await locate(path, false)
      await directory.removeEntry(name, { recursive: Boolean(deep) })
    },
    fileCopy: async (
      from: string,
      to: string,
      deep: boolean = false,
    ): Promise<void> => {
      if (await isDirectory(from)) {
        if (!deep) {
          throw new Error(`EISDIR: illegal operation on a directory, copy '${from}'`)
        }
        await copyDirectory(from, to)
        return
      }
      await writeBytes(to, await readBytes(from))
    },
    fileMove: async (from: string, to: string): Promise<void> => {
      await writeBytes(to, await readBytes(from))
      const { directory, name } = await locate(from, false)
      await directory.removeEntry(name, { recursive: false })
    },
    fileExists: exists,
    fileTest: async (path: string, kind: string = ''): Promise<boolean> => {
      if (kind === 'link') {
        return false
      }
      if (kind === 'file') {
        return isFile(path)
      }
      if (kind === 'directory') {
        return isDirectory(path)
      }
      return exists(path)
    },
    fileSize: async (path: string): Promise<number> => {
      try {
        const { directory, name } = await locate(path, false)
        return (await (await directory.getFileHandle(name)).getFile()).size
      } catch {
        return 0
      }
    },
    isDirectory,
    isFile,
    dirMake,
    dirRemove: async (path: string): Promise<void> => {
      try {
        const { directory, name } = await locate(path, false)
        await directory.removeEntry(name, { recursive: true })
      } catch {
        // best effort
      }
    },
    dirList,
    dirEntries,
    dirWalk: async (path: string): Promise<Array<string>> => {
      const out: Array<string> = []
      const stack = [path]
      while (stack.length > 0) {
        const current = stack.pop() as string
        const pairs = await dirEntries(current)
        for (let index = 0; index + 1 < pairs.length; index += 2) {
          const child = current ? `${current}/${pairs[index]}` : pairs[index]
          out.push(child)
          if (pairs[index + 1] === 'directory') {
            stack.push(child)
          }
        }
      }
      return out
    },
    fileStat: async (path: string): Promise<OpfsMetadata> => {
      if (await isDirectory(path)) {
        return {
          size: 0,
          kind: 'directory',
          made: 0,
          changed: 0,
          opened: 0,
          mode: 493,
          link: false,
        }
      }
      try {
        const { directory, name } = await locate(path, false)
        const file = await (await directory.getFileHandle(name)).getFile()
        const stamp = Math.trunc(file.lastModified)
        return {
          size: file.size,
          kind: 'file',
          made: stamp,
          changed: stamp,
          opened: stamp,
          mode: 420,
          link: false,
        }
      } catch {
        return {
          size: 0,
          kind: 'other',
          made: 0,
          changed: 0,
          opened: 0,
          mode: 0,
          link: false,
        }
      }
    },
    temporaryMake: async (
      kind: string,
      prefix: string,
      suffix: string,
    ): Promise<string> => {
      let token = ''
      if (
        typeof globalThis.crypto !== 'undefined' &&
        typeof globalThis.crypto.randomUUID === 'function'
      ) {
        token = globalThis.crypto.randomUUID()
      } else {
        const octets = new Uint8Array(16)
        globalThis.crypto.getRandomValues(octets)
        token = Array.from(octets, byte =>
          byte.toString(16).padStart(2, '0'),
        ).join('')
      }
      const target = `.tmp/${prefix}${token}${suffix}`
      if (kind === 'directory') {
        await dirMake(target)
      } else {
        await writeBytes(target, new Uint8Array(0))
      }
      return target
    },
    handleOpen: async (
      path: string,
      canRead: boolean,
      canWrite: boolean,
      create: boolean,
      append: boolean,
      clear: boolean,
    ): Promise<OpfsFileHandle> => {
      const dock: OpfsFileHandle = {
        path,
        at: 0,
        read: canRead,
        write: canWrite,
        append,
        closed: false,
        refusal: ['', '', ''],
      }
      try {
        const present = await isFile(path)
        if (!present && !create) {
          dock.closed = true
          dock.refusal = ['ENOENT', 'open', `no such file: ${path}`]
          return dock
        }
        if (clear || (!present && create)) {
          await writeBytes(path, new Uint8Array(0))
        }
        if (append) {
          dock.at = (await readBytes(path)).byteLength
        }
      } catch (problem: unknown) {
        dock.closed = true
        dock.refusal = refusalOf(problem, 'open')
      }
      return dock
    },
    handleRefusal: (dock: OpfsFileHandle): Array<string> => dock.refusal,
    handleClose: async (dock: OpfsFileHandle): Promise<void> => {
      dock.refusal = ['', '', '']
      dock.closed = true
    },
    handleReadBytes: async (
      dock: OpfsFileHandle,
      size: number,
    ): Promise<Uint8Array> => {
      dock.refusal = ['', '', '']
      if (dock.closed) {
        dock.refusal = ['EBADF', 'read', 'file handle is closed']
        return new Uint8Array(0)
      }
      try {
        const all = await readBytes(dock.path)
        const slice = all.slice(dock.at, dock.at + Math.max(0, size))
        dock.at += slice.byteLength
        return slice
      } catch (problem: unknown) {
        dock.refusal = refusalOf(problem, 'read')
        return new Uint8Array(0)
      }
    },
    handleRead: async (
      dock: OpfsFileHandle,
      size: number,
    ): Promise<string> => {
      dock.refusal = ['', '', '']
      if (dock.closed) {
        dock.refusal = ['EBADF', 'read', 'file handle is closed']
        return ''
      }
      try {
        const all = await readBytes(dock.path)
        const slice = all.slice(dock.at, dock.at + Math.max(0, size))
        dock.at += slice.byteLength
        return new TextDecoder('utf-8').decode(slice)
      } catch (problem: unknown) {
        dock.refusal = refusalOf(problem, 'read')
        return ''
      }
    },
    handleWrite: async (
      dock: OpfsFileHandle,
      data: string,
    ): Promise<number> => {
      dock.refusal = ['', '', '']
      if (dock.closed) {
        dock.refusal = ['EBADF', 'write', 'file handle is closed']
        return 0
      }
      try {
        const encoded = new TextEncoder().encode(data)
        const current = (await isFile(dock.path))
          ? await readBytes(dock.path)
          : new Uint8Array(0)
        const start = dock.append ? current.byteLength : dock.at
        const next = new Uint8Array(Math.max(current.byteLength, start + encoded.byteLength))
        next.set(current, 0)
        next.set(encoded, start)
        await writeBytes(dock.path, next)
        dock.at = start + encoded.byteLength
        return encoded.byteLength
      } catch (problem: unknown) {
        dock.refusal = refusalOf(problem, 'write')
        return 0
      }
    },
    handleSeek: async (
      dock: OpfsFileHandle,
      offset: number,
      frame: string,
    ): Promise<void> => {
      dock.refusal = ['', '', '']
      if (dock.closed) {
        dock.refusal = ['EBADF', 'seek', 'file handle is closed']
        return
      }
      if (frame === 'relative') {
        dock.at = Math.max(0, dock.at + offset)
      } else if (frame === 'end') {
        const current = (await isFile(dock.path))
          ? await readBytes(dock.path)
          : new Uint8Array(0)
        dock.at = Math.max(0, current.byteLength + offset)
      } else {
        dock.at = Math.max(0, offset)
      }
    },
    handleFlush: async (dock: OpfsFileHandle): Promise<void> => {
      dock.refusal = ['', '', '']
      if (dock.closed) {
        dock.refusal = ['EBADF', 'fsync', 'file handle is closed']
      }
    },
    handleClear: async (
      dock: OpfsFileHandle,
      size: number,
    ): Promise<void> => {
      dock.refusal = ['', '', '']
      if (dock.closed) {
        dock.refusal = ['EBADF', 'ftruncate', 'file handle is closed']
        return
      }
      try {
        const targetSize = Math.max(0, size)
        const current = (await isFile(dock.path))
          ? await readBytes(dock.path)
          : new Uint8Array(0)
        const next = new Uint8Array(targetSize)
        next.set(current.subarray(0, Math.min(current.byteLength, targetSize)))
        await writeBytes(dock.path, next)
        if (dock.at > targetSize) {
          dock.at = targetSize
        }
      } catch (problem: unknown) {
        dock.refusal = refusalOf(problem, 'ftruncate')
      }
    },
  }
})()
