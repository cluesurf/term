// Structured-concurrency runtime for Node: a job is a text-producing computation started eagerly when spawned. This
// shim holds STATE and nothing else. What a state means (a cancelled job's `wait` raises `outage`, a timed-out one
// `timeout`, a `gather` with one failure cancels the rest) is decided in Term, in code/task.tree, so every backend
// raises the same typed exceptions and each backend's shim only has to report these five states:
//
//   running     started, not settled
//   done        settled with a result
//   failed      settled by raising. The raised value is kept whole, so a typed Term exception reaches the waiter as
//               itself rather than as a wrapped error
//   cancelled   cancelled before it settled. Its result, or its raise, is discarded when it arrives
//
// WHAT CANCEL DOES HERE. A JavaScript promise cannot be stopped from outside, so a job's work runs inside an
// AsyncLocalStorage that names its job, and the runtime's waits (the clock's `delay`, and a wait on another job) look at
// it when they end: a cancelled job's wait never ends, so nothing after it runs, and the work is collected with its
// promise. Nothing waits on a cancelled job and nothing it raises afterwards surfaces: before this, an unawaited job that
// raised was an unhandled rejection, which ends the Node process. Reached only through the public task API.
//
// A cancel also clears the job's pending sleep (item term-self-host-001-2000). The clock's `delay` sleeps through
// `__term_job_wait`, which registers its timeout on the job running it, and `cancel` clears every one: a pending
// setTimeout is a handle that holds the event loop, so a program that cancelled a long timer (a 5-minute login wait)
// could not end before the timer was due. Rust, Swift and Kotlin drop a cancelled job's wait the same way.
import { AsyncLocalStorage as JobAsyncLocalStorage } from 'node:async_hooks'

// what this runtime keeps on globalThis: one store of the running job for the whole process, since a bundle that
// inlines this runtime in several ports holds several copies of this module, and a wait must find a job any copy
// started; and the two waits native/node/clock.tree reaches without loading this runtime
type JobGlobals = {
  __term_job_current?: JobAsyncLocalStorage<SeedJob>
  __term_job_stop?: () => Promise<void> | undefined
  __term_job_wait?: (ms: number) => Promise<void>
}

const __termJobGlobals = globalThis as JobGlobals

// the job whose work is running, read by a wait as it starts and as it ends
const __termJobCurrent: JobAsyncLocalStorage<SeedJob> =
  (__termJobGlobals.__term_job_current ??=
    new JobAsyncLocalStorage<SeedJob>())

// a wait that never ends: what a cancelled job's next wait becomes
const __termJobNever = (): Promise<void> => new Promise<void>(() => {})

// what every runtime wait does as it ends: stop here when the job running it was cancelled. Kept on globalThis, so the
// clock's `delay` reaches it without loading this runtime (native/node/clock.tree)
const __termJobStop = (): Promise<void> | undefined =>
  __termJobCurrent.getStore()?.state === 'cancelled'
    ? __termJobNever()
    : undefined

// the clock's sleep of `ms` milliseconds. Outside a job, a plain timeout. Inside one, the timeout is registered on the
// job, so a cancel clears it (and the wait then never ends): nothing is left holding the event loop. A job cancelled
// already never starts one
const __termJobWait = (ms: number): Promise<void> => {
  const self = __termJobCurrent.getStore()

  if (self === undefined) {
    return new Promise<void>(resolve => {
      setTimeout(resolve, Math.max(0, ms))
    })
  }

  if (self.state === 'cancelled') {
    return __termJobNever()
  }

  return new Promise<void>(resolve => {
    const timer = setTimeout(
      () => {
        self.stops.delete(stop)
        resolve()
      },
      Math.max(0, ms),
    )
    const stop = (): void => clearTimeout(timer)

    self.stops.add(stop)
  })
}

__termJobGlobals.__term_job_stop = __termJobStop
__termJobGlobals.__term_job_wait = __termJobWait

type SeedJob = {
  promise: Promise<void>
  state: 'running' | 'done' | 'failed' | 'cancelled'
  // any Term value: the public `handle` form is what types it
  result: unknown
  error: unknown
  // removable waiter callbacks waiting on this job, released by settling OR by cancel
  waiting: Set<() => void>
  // the clearers of the job's pending sleeps and active waits, each run by cancel
  stops: Set<() => void>
}

const __termJobRelease = (self: SeedJob): void => {
  if (self.waiting.size === 0) {
    return
  }

  const waiting = [...self.waiting]

  self.waiting.clear()

  for (let i = 0; i < waiting.length; i++) {
    waiting[i]!()
  }
}

const __termJobSnapshotUnique = (jobs: SeedJob[]): SeedJob[] => {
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

const __termJobOnParentCancel = (detach: () => void): (() => void) => {
  const caller = __termJobCurrent.getStore()

  if (caller === undefined) {
    return () => {}
  }

  if (caller.state === 'cancelled') {
    detach()

    return () => {}
  }

  caller.stops.add(detach)

  return () => {
    caller.stops.delete(detach)
  }
}

const job = {
  // start `work` immediately. `work` may be a synchronous or async closure (the async-closure lowering makes an async
  // one return a promise); either way it is normalized to a promise, and the promise NEVER rejects: its outcome is
  // recorded on the job, so no job can become an unhandled rejection whoever stops waiting for it
  spawn: (work: () => unknown): SeedJob => {
    const self: SeedJob = {
      promise: Promise.resolve(),
      state: 'running',
      result: undefined,
      error: undefined,
      waiting: new Set(),
      stops: new Set(),
    }

    self.promise = Promise.resolve()
      .then(() => __termJobCurrent.run(self, work))
      .then(
        result => {
          if (self.state === 'running') {
            self.state = 'done'
            self.result = result
          }

          __termJobRelease(self)
        },
        error => {
          if (self.state === 'running') {
            self.state = 'failed'
            self.error = error
          }

          __termJobRelease(self)
        },
      )

    return self
  },

  // resolve once the job is no longer running: settled, or cancelled
  settle: async (self: SeedJob): Promise<void> => {
    if (self.state === 'running') {
      const caller = __termJobCurrent.getStore()

      if (caller !== undefined && caller.state === 'cancelled') {
        return __termJobNever()
      }

      await new Promise<void>(resolve => {
        let over = false
        let detachParent = (): void => {}
        const wake = (): void => {
          if (over) {
            return
          }

          over = true
          self.waiting.delete(wake)
          detachParent()
          resolve()
        }

        detachParent = __termJobOnParentCancel(() => {
          if (over) {
            return
          }

          over = true
          self.waiting.delete(wake)
        })
        self.waiting.add(wake)
      })
    }

    await __termJobStop()
  },

  // the same, giving up after `ms` milliseconds: true when it stopped running in time
  settleWithin: async (self: SeedJob, ms: number): Promise<boolean> => {
    if (self.state !== 'running') {
      await __termJobStop()

      return true
    }

    const caller = __termJobCurrent.getStore()

    if (caller !== undefined && caller.state === 'cancelled') {
      await __termJobNever()

      return false
    }

    const settled = await new Promise<boolean>(resolve => {
      let over = false
      let timer: ReturnType<typeof setTimeout> | undefined = undefined
      let detachParent = (): void => {}
      const detach = (): void => {
        self.waiting.delete(wake)

        if (timer !== undefined) {
          clearTimeout(timer)
          timer = undefined
        }

        detachParent()
      }
      const wake = (): void => {
        if (over) {
          return
        }

        over = true
        detach()
        resolve(true)
      }

      detachParent = __termJobOnParentCancel(() => {
        if (over) {
          return
        }

        over = true
        detach()
      })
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

    await __termJobStop()

    return settled
  },

  // resolve once every job has stopped running, or as soon as ONE has failed or been cancelled: what `gather` waits
  // for, so the first failure is seen when it happens rather than after every job before it in the list
  settleGroup: async (jobs: SeedJob[]): Promise<void> => {
    const unique = __termJobSnapshotUnique(jobs)

    if (unique.length === 0) {
      await __termJobStop()

      return
    }

    const pending: SeedJob[] = []

    for (let i = 0; i < unique.length; i++) {
      const one = unique[i]!

      if (one.state === 'failed' || one.state === 'cancelled') {
        await __termJobStop()

        return
      }

      if (one.state === 'running') {
        pending.push(one)
      }
    }

    if (pending.length === 0) {
      await __termJobStop()

      return
    }

    const caller = __termJobCurrent.getStore()

    if (caller !== undefined && caller.state === 'cancelled') {
      return __termJobNever()
    }

    await new Promise<void>(resolve => {
      let left = pending.length
      let over = false
      let detachParent = (): void => {}
      const entries: Array<[SeedJob, () => void]> = []
      const detachAll = (): void => {
        for (let i = 0; i < entries.length; i++) {
          const entry = entries[i]!

          entry[0].waiting.delete(entry[1])
        }

        entries.length = 0
        detachParent()
      }
      const finish = (): void => {
        if (over) {
          return
        }

        over = true
        detachAll()
        void Promise.resolve().then(resolve)
      }

      detachParent = __termJobOnParentCancel(() => {
        if (over) {
          return
        }

        over = true
        detachAll()
      })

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
    })

    await __termJobStop()
  },

  // resolve as soon as ANY job has stopped running, for any reason: what a supervisor waits for, since a permanent
  // child that returns normally must be restarted too, and `settleGroup` waits through a normal return
  settleAny: async (jobs: SeedJob[]): Promise<void> => {
    const unique = __termJobSnapshotUnique(jobs)

    if (
      unique.length === 0 ||
      unique.some(one => one.state !== 'running')
    ) {
      await __termJobStop()

      return
    }

    const caller = __termJobCurrent.getStore()

    if (caller !== undefined && caller.state === 'cancelled') {
      return __termJobNever()
    }

    await new Promise<void>(resolve => {
      let over = false
      let detachParent = (): void => {}
      const detachAll = (): void => {
        for (let i = 0; i < unique.length; i++) {
          unique[i]!.waiting.delete(wake)
        }

        detachParent()
      }
      const wake = (): void => {
        if (over) {
          return
        }

        over = true
        detachAll()
        void Promise.resolve().then(resolve)
      }

      detachParent = __termJobOnParentCancel(() => {
        if (over) {
          return
        }

        over = true
        detachAll()
      })

      for (let i = 0; i < unique.length; i++) {
        unique[i]!.waiting.add(wake)
      }
    })

    await __termJobStop()
  },

  state: (self: SeedJob): string => self.state,

  result: (self: SeedJob): unknown => self.result,

  // raise what the job raised, unchanged
  rethrow: (self: SeedJob): unknown => {
    throw self.error
  },

  cancel: (self: SeedJob): void => {
    if (self.state === 'running') {
      self.state = 'cancelled'

      // its pending sleeps: cleared, so none holds the event loop, and the waits never end
      const stops = [...self.stops]

      self.stops.clear()

      for (const stop of stops) {
        stop()
      }

      __termJobRelease(self)
    }
  },

  alive: (self: SeedJob): boolean => self.state === 'running',
}
