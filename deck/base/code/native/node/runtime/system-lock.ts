// Node.js advisory file lock runtime shim. Supports exclusive and shared lock
// modes, cross-process O_EXCL lockfiles, in-process contention tracking, owner
// PID inspection, and stale lock cleanup. Reached only through
// `@term/base/system/lock`.
import * as systemLockNodeFs from 'node:fs'
import * as systemLockNodePath from 'node:path'

const systemLock = (() => {
  type HandleEntry = {
    path: string
    exclusive: boolean
    fd: number
    markerPath: string
  }

  type PathState = {
    exclusive: boolean
    count: number
  }

  type LockRegistry = {
    nextId: number
    handles: Map<number, HandleEntry>
    activeByPath: Map<string, PathState>
  }

  const getRegistry = (): LockRegistry => {
    const globalStore = globalThis as Record<string, unknown>
    let registry = globalStore.__termSystemFileLocks as
      | LockRegistry
      | undefined
    if (!registry) {
      registry = {
        nextId: 1,
        handles: new Map(),
        activeByPath: new Map(),
      }
      globalStore.__termSystemFileLocks = registry
    }
    return registry
  }

  return {
    tryAcquireLock: (
      lockPath: string,
      isExclusive: boolean,
      metadata: string,
    ): number => {
      const resolved = systemLockNodePath.resolve(lockPath)
      const registry = getRegistry()
      const active = registry.activeByPath.get(resolved)
      if (isExclusive) {
        if (active && active.count > 0) {
          return 0
        }
        let descriptor = -1
        try {
          descriptor = systemLockNodeFs.openSync(resolved, 'wx', 0o600)
          if (metadata.length > 0) {
            systemLockNodeFs.writeSync(descriptor, metadata, 0, 'utf8')
            systemLockNodeFs.fsyncSync(descriptor)
          }
          const id = registry.nextId++
          registry.handles.set(id, {
            path: resolved,
            exclusive: true,
            fd: descriptor,
            markerPath: '',
          })
          registry.activeByPath.set(resolved, { exclusive: true, count: 1 })
          return id
        } catch (problem: unknown) {
          if (descriptor >= 0) {
            try {
              systemLockNodeFs.closeSync(descriptor)
            } catch {
              // ignore close failure
            }
          }
          const code = (problem as { code?: string })?.code ?? ''
          if (code === 'EEXIST') {
            return 0
          }
          return -1
        }
      }
      if (active && active.exclusive && active.count > 0) {
        return 0
      }
      if (!active && systemLockNodeFs.existsSync(resolved)) {
        return 0
      }
      const id = registry.nextId++
      const markerPath = `${resolved}.shared.${process.pid}.${id}`
      try {
        const descriptor = systemLockNodeFs.openSync(markerPath, 'wx', 0o600)
        if (metadata.length > 0) {
          systemLockNodeFs.writeSync(descriptor, metadata, 0, 'utf8')
        }
        registry.handles.set(id, {
          path: resolved,
          exclusive: false,
          fd: descriptor,
          markerPath,
        })
        const nextCount = active ? active.count + 1 : 1
        registry.activeByPath.set(resolved, {
          exclusive: false,
          count: nextCount,
        })
        return id
      } catch {
        return -1
      }
    },

    releaseLock: (handleId: number): boolean => {
      const globalStore = globalThis as Record<string, unknown>
      const registry = globalStore.__termSystemFileLocks as
        | LockRegistry
        | undefined
      if (!registry) {
        return false
      }
      const entry = registry.handles.get(handleId)
      if (!entry) {
        return false
      }
      registry.handles.delete(handleId)
      if (entry.fd >= 0) {
        try {
          systemLockNodeFs.closeSync(entry.fd)
        } catch {
          // ignore close failure
        }
      }
      if (entry.exclusive) {
        try {
          systemLockNodeFs.unlinkSync(entry.path)
        } catch {
          // ignore unlink failure
        }
      } else if (entry.markerPath.length > 0) {
        try {
          systemLockNodeFs.unlinkSync(entry.markerPath)
        } catch {
          // ignore unlink failure
        }
      }
      const active = registry.activeByPath.get(entry.path)
      if (active) {
        const remaining = active.count - 1
        if (remaining <= 0) {
          registry.activeByPath.delete(entry.path)
        } else {
          registry.activeByPath.set(entry.path, {
            exclusive: active.exclusive,
            count: remaining,
          })
        }
      }
      return true
    },

    currentProcessId: (): number => process.pid,

    isProcessAlive: (processId: number): boolean => {
      if (!Number.isInteger(processId) || processId <= 0) {
        return false
      }
      try {
        process.kill(processId, 0)
        return true
      } catch (problem: unknown) {
        const code = (problem as { code?: string })?.code ?? ''
        return code === 'EPERM'
      }
    },

    readLockMetadata: (lockPath: string): string => {
      try {
        return systemLockNodeFs.readFileSync(lockPath, 'utf8')
      } catch {
        return ''
      }
    },

    removeStaleLockFile: (lockPath: string): boolean => {
      try {
        systemLockNodeFs.unlinkSync(lockPath)
        return true
      } catch {
        return false
      }
    },
  }
})()
