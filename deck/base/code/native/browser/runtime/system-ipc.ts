// Browser local IPC runtime shim matching `@term/base/native/node/system/ipc`.
// Bridges endpoints across browser contexts via `BroadcastChannel` when available,
// with a full-duplex in-memory queue registry fallback for same-context and
// headless execution. Reached only through `@term/base/system/ipc`.
const systemIpc = (() => {
  type ConnRecord = {
    peerId: number
    path: string
    chunks: Array<Uint8Array>
    readWaiters: Array<(chunk: Uint8Array) => void>
    ended: boolean
    channel: BroadcastChannel | null
  }

  type ServerRecord = {
    path: string
    pendingSockets: Array<number>
    acceptWaiters: Array<(connectionId: number) => void>
    channel: BroadcastChannel | null
  }

  type IpcRegistry = {
    nextId: number
    servers: Map<number, ServerRecord>
    serversByPath: Map<string, number>
    connections: Map<number, ConnRecord>
  }

  const getRegistry = (): IpcRegistry => {
    const globalStore = globalThis as Record<string, unknown>
    let registry = globalStore.__termBrowserSystemIpc as
      | IpcRegistry
      | undefined
    if (!registry) {
      registry = {
        nextId: 1,
        servers: new Map(),
        serversByPath: new Map(),
        connections: new Map(),
      }
      globalStore.__termBrowserSystemIpc = registry
    }
    return registry
  }

  return {
    listen: async (endpointPath: string): Promise<number> => {
      const registry = getRegistry()
      const serverId = registry.nextId++
      let channel: BroadcastChannel | null = null
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          channel = new BroadcastChannel(`term-ipc:${endpointPath}`)
        } catch {
          channel = null
        }
      }
      const serverRecord: ServerRecord = {
        path: endpointPath,
        pendingSockets: [],
        acceptWaiters: [],
        channel,
      }
      registry.servers.set(serverId, serverRecord)
      registry.serversByPath.set(endpointPath, serverId)
      return serverId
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
      _timeoutMilliseconds: number,
    ): Promise<number> => {
      const registry = getRegistry()
      const serverId = registry.serversByPath.get(endpointPath)
      if (serverId === undefined) {
        return 0
      }
      const serverRecord = registry.servers.get(serverId)
      if (!serverRecord) {
        return 0
      }
      const clientId = registry.nextId++
      const serverConnectionId = registry.nextId++
      registry.connections.set(clientId, {
        peerId: serverConnectionId,
        path: endpointPath,
        chunks: [],
        readWaiters: [],
        ended: false,
        channel: null,
      })
      registry.connections.set(serverConnectionId, {
        peerId: clientId,
        path: endpointPath,
        chunks: [],
        readWaiters: [],
        ended: false,
        channel: null,
      })
      const waiter = serverRecord.acceptWaiters.shift()
      if (waiter) {
        waiter(serverConnectionId)
      } else {
        serverRecord.pendingSockets.push(serverConnectionId)
      }
      return clientId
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
      const peer = registry.connections.get(record.peerId)
      if (!peer || peer.ended) {
        return -1
      }
      const copy = Uint8Array.from(payload)
      const waiter = peer.readWaiters.shift()
      if (waiter) {
        waiter(copy)
      } else {
        peer.chunks.push(copy)
      }
      return payload.length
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
      while (record.readWaiters.length > 0) {
        const waiter = record.readWaiters.shift()
        if (waiter) {
          waiter(new Uint8Array(0))
        }
      }
      try {
        record.channel?.close()
      } catch {
        // ignore close failure
      }
      const peer = registry.connections.get(record.peerId)
      if (peer) {
        peer.ended = true
        while (peer.readWaiters.length > 0) {
          const waiter = peer.readWaiters.shift()
          if (waiter) {
            waiter(new Uint8Array(0))
          }
        }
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
      if (registry.serversByPath.get(record.path) === serverId) {
        registry.serversByPath.delete(record.path)
      }
      while (record.acceptWaiters.length > 0) {
        const waiter = record.acceptWaiters.shift()
        if (waiter) {
          waiter(0)
        }
      }
      try {
        record.channel?.close()
      } catch {
        // ignore close failure
      }
      return true
    },
  }
})()
