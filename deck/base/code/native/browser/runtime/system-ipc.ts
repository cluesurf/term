// Minimal BroadcastChannel transport and async wakeup shim for browser IPC.
// Server/connection registry, message queues, and chunk slicing live in pure Term
// (`native/browser/system/ipc.term`). Reached only through `@term/base/system/ipc`.
const systemIpc = (() => {
  let nextChannelId = 1
  const channels = new Map<number, BroadcastChannel>()
  const waiters = new Map<string, Array<() => void>>()

  return {
    openChannel: (endpointPath: string): number => {
      if (typeof BroadcastChannel === 'undefined') return 0
      try {
        const id = nextChannelId++
        channels.set(id, new BroadcastChannel(`term-ipc:${endpointPath}`))
        return id
      } catch {
        return 0
      }
    },

    closeChannel: (channelId: number): void => {
      const channel = channels.get(channelId)
      if (!channel) return
      channels.delete(channelId)
      try {
        channel.close()
      } catch {
        return
      }
    },

    waitSignal: (key: string, timeoutMilliseconds: number): Promise<boolean> =>
      new Promise<boolean>(resolve => {
        let settled = false
        const list = waiters.get(key) ?? []
        const onWake = (): void => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          resolve(true)
        }
        const timer = setTimeout(() => {
          if (settled) return
          settled = true
          const current = waiters.get(key)
          if (current) {
            const index = current.indexOf(onWake)
            if (index >= 0) current.splice(index, 1)
            if (current.length === 0) waiters.delete(key)
          }
          resolve(false)
        }, Math.max(1, timeoutMilliseconds))
        list.push(onWake)
        waiters.set(key, list)
      }),

    notifyOne: (key: string): void => {
      const list = waiters.get(key)
      if (!list || list.length === 0) return
      const wake = list.shift()
      if (list.length === 0) waiters.delete(key)
      wake?.()
    },

    notifyAll: (key: string): void => {
      const list = waiters.get(key)
      if (!list) return
      waiters.delete(key)
      for (const wake of list) wake()
    },
  }
})()
