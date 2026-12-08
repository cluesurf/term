// Channel runtime: an unbounded async queue. send hands the value to a waiting receiver or buffers it; receive takes a
// buffered value or waits for the next send. A message is any Term value: the public `channel` form is what types it.
// The opaque handle a seed channel holds is this queue object. Reached only through the public channel API.
type SeedChannel = {
  // a buffered message is boxed in a one-field record, so an `undefined` or a void message is still a message rather
  // than an empty slot
  queue: { value: unknown }[]
  waiters: ((value: unknown) => void)[]
  closed: boolean
}

const channel = {
  make: (): SeedChannel => ({ queue: [], waiters: [], closed: false }),

  send: (target: SeedChannel, item: unknown): Promise<void> => {
    if (target.closed) {
      return Promise.resolve()
    }
    const waiter = target.waiters.shift()

    if (waiter) {
      waiter(item)
    } else {
      target.queue.push({ value: item })
    }

    return Promise.resolve()
  },

  receive: (source: SeedChannel): Promise<unknown> =>
    new Promise(ok => {
      const held = source.queue.shift()

      if (held) {
        ok(held.value)
      } else if (source.closed) {
        ok(undefined)
      } else {
        source.waiters.push(ok)
      }
    }),

  close: (target: SeedChannel): Promise<void> => {
    if (!target.closed) {
      target.closed = true
      const waiters = target.waiters.splice(0, target.waiters.length)
      for (const waiter of waiters) {
        waiter(undefined)
      }
    }
    return Promise.resolve()
  },
}
