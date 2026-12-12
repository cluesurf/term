// Mutex runtime: an async flag lock with an O(1) head-index FIFO waiter queue.
// lock resolves immediately if free, else queues; unlock hands the lock to the next waiter or marks it free.
type SeedMutex = {
  locked: boolean
  waiters: ((() => void) | undefined)[]
  waiterHead: number
}

const mutex = (() => {
  const popWaiter = (handle: SeedMutex): (() => void) | undefined => {
    if (handle.waiterHead >= handle.waiters.length) {
      return undefined
    }
    const waiter = handle.waiters[handle.waiterHead]
    handle.waiters[handle.waiterHead] = undefined
    handle.waiterHead += 1
    if (handle.waiterHead === handle.waiters.length) {
      handle.waiters.length = 0
      handle.waiterHead = 0
    } else if (handle.waiterHead >= 1024 && handle.waiterHead * 2 >= handle.waiters.length) {
      handle.waiters = handle.waiters.slice(handle.waiterHead)
      handle.waiterHead = 0
    }
    return waiter
  }

  return {
    make: (): SeedMutex => ({ locked: false, waiters: [], waiterHead: 0 }),

    lock: (handle: SeedMutex): Promise<void> =>
      new Promise(ok => {
        if (!handle.locked) {
          handle.locked = true
          ok()
        } else {
          handle.waiters.push(ok)
        }
      }),

    unlock: (handle: SeedMutex): Promise<void> => {
      const waiter = popWaiter(handle)
      if (waiter) {
        waiter()
      } else {
        handle.locked = false
      }
      return Promise.resolve()
    },
  }
})()
