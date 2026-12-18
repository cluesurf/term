// Browser advisory lock runtime shim matching `@term/base/native/node/system/lock`.
// Supports exclusive and shared lock modes, contention tracking, owner metadata
// inspection, and stale lock cleanup over an advisory in-context lock table.
// Reached only through `@term/base/system/lock`.
const systemLock = (() => {
  type HandleEntry = {
    path: string
    exclusive: boolean
  }

  type PathState = {
    exclusive: boolean
    count: number
    metadata: string
  }

  type LockRegistry = {
    nextId: number
    processId: number
    handles: Map<number, HandleEntry>
    activeByPath: Map<string, PathState>
  }

  const getRegistry = (): LockRegistry => {
    const globalStore = globalThis as Record<string, unknown>
    let registry = globalStore.__termBrowserFileLocks as
      | LockRegistry
      | undefined
    if (!registry) {
      registry = {
        nextId: 1,
        processId: 1001,
        handles: new Map(),
        activeByPath: new Map(),
      }
      globalStore.__termBrowserFileLocks = registry
    }
    return registry
  }

  const readRegistry = (): LockRegistry | undefined =>
    (globalThis as Record<string, unknown>).__termBrowserFileLocks as
      | LockRegistry
      | undefined

  return {
    tryAcquireLock: (
      lockPath: string,
      isExclusive: boolean,
      metadata: string,
    ): number => {
      const registry = getRegistry()
      const active = registry.activeByPath.get(lockPath)
      if (isExclusive) {
        if (active && active.count > 0) {
          return 0
        }
        const id = registry.nextId++
        registry.handles.set(id, { path: lockPath, exclusive: true })
        registry.activeByPath.set(lockPath, {
          exclusive: true,
          count: 1,
          metadata,
        })
        return id
      }
      if (active && active.exclusive && active.count > 0) {
        return 0
      }
      const id = registry.nextId++
      registry.handles.set(id, { path: lockPath, exclusive: false })
      const nextCount = active ? active.count + 1 : 1
      registry.activeByPath.set(lockPath, {
        exclusive: false,
        count: nextCount,
        metadata: active ? active.metadata : metadata,
      })
      return id
    },

    releaseLock: (handleId: number): boolean => {
      const registry = readRegistry()
      if (!registry) {
        return false
      }
      const entry = registry.handles.get(handleId)
      if (!entry) {
        return false
      }
      registry.handles.delete(handleId)
      const active = registry.activeByPath.get(entry.path)
      if (active) {
        const remaining = active.count - 1
        if (remaining <= 0) {
          registry.activeByPath.delete(entry.path)
        } else {
          registry.activeByPath.set(entry.path, {
            exclusive: active.exclusive,
            count: remaining,
            metadata: active.metadata,
          })
        }
      }
      return true
    },

    currentProcessId: (): number => readRegistry()?.processId ?? 1001,

    isProcessAlive: (processId: number): boolean => {
      const currentPid = readRegistry()?.processId ?? 1001
      return Number.isInteger(processId) && processId === currentPid
    },

    readLockMetadata: (lockPath: string): string =>
      readRegistry()?.activeByPath.get(lockPath)?.metadata ?? '',

    removeStaleLockFile: (lockPath: string): boolean => {
      const registry = readRegistry()
      if (!registry) {
        return false
      }
      return registry.activeByPath.delete(lockPath)
    },
  }
})()
