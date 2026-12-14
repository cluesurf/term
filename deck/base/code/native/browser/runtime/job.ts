// Structured-concurrency runtime for the Web platform: node's runtime/job.ts without `node:async_hooks`. A job is
// started eagerly when spawned, and this shim holds its STATE and nothing else. What a state means (a cancelled job's
// `wait` raises `outage`, a timed-out one `timeout`, a `gather` with one failure cancels the rest) is decided in Term, in
// code/task.tree, so the browser raises the same typed exceptions as every other backend:
//
//   running     started, not settled
//   done        settled with a result
//   failed      settled by raising, the raised value kept whole
//   cancelled   cancelled before it settled. Its result, or its raise, is discarded when it arrives
//
// WHAT CANCEL DOES HERE. A page has no AsyncLocalStorage (TC39's AsyncContext has not shipped), so no wait can tell
// which job it runs in, and a cancelled job's work runs on to its end. Nothing waits on it any more, and its outcome is
// discarded, so nothing it does afterwards surfaces as a result or an unhandled rejection. On node its next wait never
// ends instead (native/node/runtime/job.ts). Reached only through the public task API.
type SeedJob = {
  promise: Promise<void>
  state: 'running' | 'done' | 'failed' | 'cancelled'
  // any Term value: the public `handle` form is what types it
  result: unknown
  error: unknown
  // removable waiter callbacks waiting on this job, released by settling OR by cancel
  waiting: Set<() => void>
}

const release = (self: SeedJob): void => {
  if (self.waiting.size === 0) {
    return
  }

  const waiting = [...self.waiting]

  self.waiting.clear()

  for (let i = 0; i < waiting.length; i++) {
    waiting[i]!()
  }
}

const snapshotUnique = (jobs: SeedJob[]): SeedJob[] => {
  const unique: SeedJob[] = []
  const seen = new Set<SeedJob>()

  for (let i = 0; i < jobs.length; i++) {
    const one = jobs[i]!

    if (!seen.has(one)) {
      seen.add(one)
      unique.push(one)
    }
  }

  return unique
}

const job = {
  // start `work` at once. Its promise never rejects: the outcome is recorded on the job
  spawn: (work: () => unknown): SeedJob => {
    const self: SeedJob = {
      promise: Promise.resolve(),
      state: 'running',
      result: undefined,
      error: undefined,
      waiting: new Set(),
    }

    self.promise = Promise.resolve()
      .then(work)
      .then(
        result => {
          if (self.state === 'running') {
            self.state = 'done'
            self.result = result
          }

          release(self)
        },
        error => {
          if (self.state === 'running') {
            self.state = 'failed'
            self.error = error
          }

          release(self)
        },
      )

    return self
  },

  // resolve once the job is no longer running: settled, or cancelled
  settle: async (self: SeedJob): Promise<void> => {
    if (self.state === 'running') {
      await new Promise<void>(resolve => {
        const wake = (): void => {
          self.waiting.delete(wake)
          resolve()
        }

        self.waiting.add(wake)
      })
    }
  },

  // the same, giving up after `ms` milliseconds: true when it stopped running in time
  settleWithin: (self: SeedJob, ms: number): Promise<boolean> => {
    if (self.state !== 'running') {
      return Promise.resolve(true)
    }

    return new Promise<boolean>(resolve => {
      let over = false
      let timer: ReturnType<typeof setTimeout> | undefined = undefined
      const detach = (): void => {
        self.waiting.delete(wake)

        if (timer !== undefined) {
          clearTimeout(timer)
          timer = undefined
        }
      }
      const wake = (): void => {
        if (over) {
          return
        }

        over = true
        detach()
        resolve(true)
      }

      timer = setTimeout(() => {
        if (over) {
          return
        }

        over = true
        detach()
        resolve(false)
      }, Math.max(0, ms))
      self.waiting.add(wake)
    })
  },

  // resolve once every job has stopped running, or as soon as ONE has failed or been cancelled
  settleGroup: (jobs: SeedJob[]): Promise<void> =>
    new Promise<void>(resolve => {
      const unique = snapshotUnique(jobs)

      if (unique.length === 0) {
        resolve()

        return
      }

      const pending: SeedJob[] = []

      for (let i = 0; i < unique.length; i++) {
        const one = unique[i]!

        if (one.state === 'failed' || one.state === 'cancelled') {
          resolve()

          return
        }

        if (one.state === 'running') {
          pending.push(one)
        }
      }

      if (pending.length === 0) {
        resolve()

        return
      }

      let left = pending.length
      let over = false
      const entries: Array<[SeedJob, () => void]> = []
      const detachAll = (): void => {
        for (let i = 0; i < entries.length; i++) {
          const entry = entries[i]!

          entry[0].waiting.delete(entry[1])
        }

        entries.length = 0
      }
      const finish = (): void => {
        if (over) {
          return
        }

        over = true
        detachAll()
        void Promise.resolve().then(resolve)
      }

      for (let i = 0; i < pending.length; i++) {
        const one = pending[i]!
        const onDone = (): void => {
          if (over) {
            return
          }

          one.waiting.delete(onDone)
          left--

          if (one.state !== 'done' || left === 0) {
            finish()
          }
        }

        entries.push([one, onDone])
        one.waiting.add(onDone)
      }
    }),

  // resolve as soon as ANY job has stopped running, for any reason
  settleAny: (jobs: SeedJob[]): Promise<void> =>
    new Promise<void>(resolve => {
      const unique = snapshotUnique(jobs)

      if (
        unique.length === 0 ||
        unique.some(one => one.state !== 'running')
      ) {
        resolve()

        return
      }

      let over = false
      const detachAll = (): void => {
        for (let i = 0; i < unique.length; i++) {
          unique[i]!.waiting.delete(wake)
        }
      }
      const wake = (): void => {
        if (over) {
          return
        }

        over = true
        detachAll()
        void Promise.resolve().then(resolve)
      }

      for (let i = 0; i < unique.length; i++) {
        unique[i]!.waiting.add(wake)
      }
    }),

  state: (self: SeedJob): string => self.state,

  result: (self: SeedJob): unknown => self.result,

  // raise what the job raised, unchanged
  rethrow: (self: SeedJob): unknown => {
    throw self.error
  },

  cancel: (self: SeedJob): void => {
    if (self.state === 'running') {
      self.state = 'cancelled'
      release(self)
    }
  },

  alive: (self: SeedJob): boolean => self.state === 'running',
}
