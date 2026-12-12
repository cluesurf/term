// Channel runtime: an unbounded async queue with O(1) FIFO ring queues and close semantics.
// send hands the value to a waiting receiver or buffers it; receive takes a buffered value or waits
// for the next send (or close). A message is any Term value: the public `channel` form types it.
type SeedChannelDelivery = {
  ok: boolean
  value: unknown
}

type SeedChannel = {
  queue: (unknown | undefined)[]
  queueHead: number
  waiters: (((delivery: SeedChannelDelivery) => void) | undefined)[]
  waiterHead: number
  closed: boolean
}

const channel = (() => {
  const closedDelivery: SeedChannelDelivery = { ok: false, value: undefined }

  const popMessage = (target: SeedChannel): SeedChannelDelivery => {
    if (target.queueHead >= target.queue.length) {
      return closedDelivery
    }
    const value = target.queue[target.queueHead]
    target.queue[target.queueHead] = undefined
    target.queueHead += 1
    if (target.queueHead === target.queue.length) {
      target.queue.length = 0
      target.queueHead = 0
    } else if (target.queueHead >= 1024 && target.queueHead * 2 >= target.queue.length) {
      target.queue = target.queue.slice(target.queueHead)
      target.queueHead = 0
    }
    return { ok: true, value }
  }

  const popWaiter = (target: SeedChannel): ((delivery: SeedChannelDelivery) => void) | undefined => {
    if (target.waiterHead >= target.waiters.length) {
      return undefined
    }
    const waiter = target.waiters[target.waiterHead]
    target.waiters[target.waiterHead] = undefined
    target.waiterHead += 1
    if (target.waiterHead === target.waiters.length) {
      target.waiters.length = 0
      target.waiterHead = 0
    } else if (target.waiterHead >= 1024 && target.waiterHead * 2 >= target.waiters.length) {
      target.waiters = target.waiters.slice(target.waiterHead)
      target.waiterHead = 0
    }
    return waiter
  }

  const sendNow = (target: SeedChannel, item: unknown): boolean => {
    if (target.closed) {
      return false
    }
    const waiter = popWaiter(target)
    if (waiter) {
      waiter({ ok: true, value: item })
    } else {
      target.queue.push(item)
    }
    return true
  }

  return {
    make: (): SeedChannel => ({
      queue: [],
      queueHead: 0,
      waiters: [],
      waiterHead: 0,
      closed: false,
    }),

    send: (target: SeedChannel, item: unknown): Promise<boolean> =>
      Promise.resolve(sendNow(target, item)),

    sendNow,

    receive: (source: SeedChannel): Promise<SeedChannelDelivery> =>
      new Promise(ok => {
        if (source.queueHead < source.queue.length) {
          ok(popMessage(source))
        } else if (source.closed) {
          ok(closedDelivery)
        } else {
          source.waiters.push(ok)
        }
      }),

    tryReceive: (source: SeedChannel): SeedChannelDelivery => {
      if (source.queueHead < source.queue.length) {
        return popMessage(source)
      }
      return closedDelivery
    },

    close: (target: SeedChannel): Promise<void> => {
      if (!target.closed) {
        target.closed = true
        while (true) {
          const waiter = popWaiter(target)
          if (!waiter) {
            break
          }
          waiter(closedDelivery)
        }
      }
      return Promise.resolve()
    },

    isClosed: (target: SeedChannel): boolean => target.closed,

    deliveryOk: (delivery: SeedChannelDelivery): boolean => delivery.ok,

    deliveryItem: (delivery: SeedChannelDelivery): unknown => delivery.value,
  }
})()
