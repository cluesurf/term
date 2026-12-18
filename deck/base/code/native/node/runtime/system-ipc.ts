// Node.js local IPC Unix domain socket and named pipe runtime shim over `node:net`.
// Queues accepted sockets and incoming byte chunks in-memory so sequential and
// concurrent callers never race. Reached only through `@term/base/system/ipc`.
import * as systemIpcNodeFs from 'node:fs'
import * as systemIpcNodeNet from 'node:net'

const systemIpc = (() => {
  type ConnRecord = {
    socket: systemIpcNodeNet.Socket
    chunks: Array<Uint8Array>
    readWaiters: Array<(chunk: Uint8Array) => void>
    ended: boolean
  }

  type ServerRecord = {
    server: systemIpcNodeNet.Server
    path: string
    pendingSockets: Array<number>
    acceptWaiters: Array<(connectionId: number) => void>
  }

  type IpcRegistry = {
    nextId: number
    servers: Map<number, ServerRecord>
    connections: Map<number, ConnRecord>
  }

  const getRegistry = (): IpcRegistry => {
    const globalStore = globalThis as Record<string, unknown>
    let registry = globalStore.__termSystemIpc as IpcRegistry | undefined
    if (!registry) {
      registry = {
        nextId: 1,
        servers: new Map(),
        connections: new Map(),
      }
      globalStore.__termSystemIpc = registry
    }
    return registry
  }

  const attachSocketHandlers = (
    socket: systemIpcNodeNet.Socket,
    record: ConnRecord,
  ): void => {
    socket.on('data', (chunk: Buffer) => {
      const copy = Uint8Array.from(chunk)
      const waiter = record.readWaiters.shift()
      if (waiter) {
        waiter(copy)
      } else {
        record.chunks.push(copy)
      }
    })
    const finish = (): void => {
      record.ended = true
      while (record.readWaiters.length > 0) {
        const waiter = record.readWaiters.shift()
        if (waiter) {
          waiter(new Uint8Array(0))
        }
      }
    }
    socket.on('end', finish)
    socket.on('close', finish)
    socket.on('error', finish)
  }

  return {
    listen: async (endpointPath: string): Promise<number> => {
      const registry = getRegistry()
      if (!endpointPath.startsWith('\\\\.\\pipe\\')) {
        try {
          systemIpcNodeFs.unlinkSync(endpointPath)
        } catch {
          // ignore stale path absence
        }
      }
      return await new Promise<number>(resolve => {
        const serverId = registry.nextId++
        const serverRecord: ServerRecord = {
          server: null as unknown as systemIpcNodeNet.Server,
          path: endpointPath,
          pendingSockets: [],
          acceptWaiters: [],
        }
        const server = systemIpcNodeNet.createServer(socket => {
          const connectionId = registry.nextId++
          const connectionRecord: ConnRecord = {
            socket,
            chunks: [],
            readWaiters: [],
            ended: false,
          }
          attachSocketHandlers(socket, connectionRecord)
          registry.connections.set(connectionId, connectionRecord)
          const acceptWaiter = serverRecord.acceptWaiters.shift()
          if (acceptWaiter) {
            acceptWaiter(connectionId)
          } else {
            serverRecord.pendingSockets.push(connectionId)
          }
        })
        serverRecord.server = server
        server.once('error', () => resolve(0))
        server.listen(endpointPath, () => {
          registry.servers.set(serverId, serverRecord)
          resolve(serverId)
        })
      })
    },

    accept: async (
      serverId: number,
      timeoutMilliseconds: number,
    ): Promise<number> => {
      const registry = getRegistry()
      const record = registry.servers.get(serverId)
      if (!record) {
        return 0
      }
      const queued = record.pendingSockets.shift()
      if (queued !== undefined) {
        return queued
      }
      return await new Promise<number>(resolve => {
        let settled = false
        const onAccept = (connectionId: number): void => {
          if (settled) {
            return
          }
          settled = true
          clearTimeout(timer)
          resolve(connectionId)
        }
        const timer = setTimeout(() => {
          if (settled) {
            return
          }
          settled = true
          const index = record.acceptWaiters.indexOf(onAccept)
          if (index >= 0) {
            record.acceptWaiters.splice(index, 1)
          }
          resolve(0)
        }, Math.max(1, timeoutMilliseconds))
        record.acceptWaiters.push(onAccept)
      })
    },

    connect: async (
      endpointPath: string,
      timeoutMilliseconds: number,
    ): Promise<number> => {
      const registry = getRegistry()
      return await new Promise<number>(resolve => {
        let settled = false
        const socket = systemIpcNodeNet.createConnection(endpointPath)
        const timer = setTimeout(() => {
          if (settled) {
            return
          }
          settled = true
          try {
            socket.destroy()
          } catch {
            // ignore destroy failure
          }
          resolve(0)
        }, Math.max(1, timeoutMilliseconds))
        socket.once('error', () => {
          if (settled) {
            return
          }
          settled = true
          clearTimeout(timer)
          resolve(0)
        })
        socket.once('connect', () => {
          if (settled) {
            return
          }
          settled = true
          clearTimeout(timer)
          const connectionId = registry.nextId++
          const connectionRecord: ConnRecord = {
            socket,
            chunks: [],
            readWaiters: [],
            ended: false,
          }
          attachSocketHandlers(socket, connectionRecord)
          registry.connections.set(connectionId, connectionRecord)
          resolve(connectionId)
        })
      })
    },

    write: async (
      connectionId: number,
      payload: Uint8Array,
    ): Promise<number> => {
      const registry = getRegistry()
      const record = registry.connections.get(connectionId)
      if (!record || record.ended) {
        return -1
      }
      return await new Promise<number>(resolve => {
        record.socket.write(payload, (problem?: Error | null) => {
          if (problem) {
            resolve(-1)
          } else {
            resolve(payload.length)
          }
        })
      })
    },

    read: async (
      connectionId: number,
      maximumBytes: number,
      timeoutMilliseconds: number,
    ): Promise<Uint8Array> => {
      const registry = getRegistry()
      const record = registry.connections.get(connectionId)
      if (!record) {
        return new Uint8Array(0)
      }
      const takeChunk = (chunk: Uint8Array): Uint8Array => {
        if (maximumBytes > 0 && chunk.length > maximumBytes) {
          const head = chunk.subarray(0, maximumBytes)
          const tail = chunk.subarray(maximumBytes)
          record.chunks.unshift(tail)
          return Uint8Array.from(head)
        }
        return chunk
      }
      const existing = record.chunks.shift()
      if (existing !== undefined) {
        return takeChunk(existing)
      }
      if (record.ended) {
        return new Uint8Array(0)
      }
      return await new Promise<Uint8Array>(resolve => {
        let settled = false
        const onData = (chunk: Uint8Array): void => {
          if (settled) {
            return
          }
          settled = true
          clearTimeout(timer)
          resolve(takeChunk(chunk))
        }
        const timer = setTimeout(() => {
          if (settled) {
            return
          }
          settled = true
          const index = record.readWaiters.indexOf(onData)
          if (index >= 0) {
            record.readWaiters.splice(index, 1)
          }
          resolve(new Uint8Array(0))
        }, Math.max(1, timeoutMilliseconds))
        record.readWaiters.push(onData)
      })
    },

    closeConnection: async (connectionId: number): Promise<boolean> => {
      const registry = getRegistry()
      const record = registry.connections.get(connectionId)
      if (!record) {
        return false
      }
      registry.connections.delete(connectionId)
      record.ended = true
      try {
        record.socket.destroy()
      } catch {
        // ignore destroy failure
      }
      return true
    },

    closeServer: async (serverId: number): Promise<boolean> => {
      const registry = getRegistry()
      const record = registry.servers.get(serverId)
      if (!record) {
        return false
      }
      registry.servers.delete(serverId)
      while (record.acceptWaiters.length > 0) {
        const waiter = record.acceptWaiters.shift()
        if (waiter) {
          waiter(0)
        }
      }
      return await new Promise<boolean>(resolve => {
        record.server.close(() => {
          if (!record.path.startsWith('\\\\.\\pipe\\')) {
            try {
              systemIpcNodeFs.unlinkSync(record.path)
            } catch {
              // ignore unlink failure
            }
          }
          resolve(true)
        })
      })
    },
  }
})()
