// Share-nothing worker runtime over Node.js worker_threads: starts a Worker on the compiled module's own
// file, exchanges text messages over a synchronously readable MessageChannel inbox (Atomics.wait +
// receiveMessageOnPort) and the worker's parentPort outbox, and reports raised exception forms on join.
// Reached only through the public task/worker API.
type TermWorkerPort = {
  postMessage: (value: unknown) => void
  close: () => void
}

type TermWorkerInstance = {
  on: (event: string, listener: (...argumentsList: unknown[]) => void) => void
}

type TermWorkerThreadsModule = {
  MessageChannel: new () => { port1: TermWorkerPort; port2: TermWorkerPort }
  Worker: new (
    filename: URL,
    options: {
      workerData: TermWorkerInboxData
      transferList: TermWorkerPort[]
    },
  ) => TermWorkerInstance
  workerData: TermWorkerInboxData | null | undefined
  parentPort: TermWorkerPort | null | undefined
  receiveMessageOnPort: (port: TermWorkerPort) => { message: unknown } | undefined
}

type TermWorkerInboxData = {
  __termWorker?: string
  __termWorkerIn?: TermWorkerPort
  __termWorkerSignal?: Int32Array
  __termWorkerClosed?: boolean
  __termWorkerTaken?: string
}

type TermWorkerEndPacket = {
  __termWorkerEnd?: boolean
  form?: unknown
}

type TermWorkerClosePacket = {
  __termWorkerClose?: boolean
}

type TermWorkerHandle = {
  runner: TermWorkerInstance
  port: TermWorkerPort
  counter: Int32Array
  queue: string[]
  waiting: Array<() => void>
  joining: Array<() => void>
  ended: boolean
  exited: boolean
  form: string
}

const getTermWorkerThreads = (): TermWorkerThreadsModule =>
  (
    process as unknown as {
      getBuiltinModule: (name: string) => TermWorkerThreadsModule
    }
  ).getBuiltinModule('node:worker_threads')

const termworker = {
  start: (entry: string): TermWorkerHandle => {
    const threads = getTermWorkerThreads()
    const inbox = new threads.MessageChannel()
    const counter = new Int32Array(new SharedArrayBuffer(4))
    const options = {
      workerData: {
        __termWorker: entry,
        __termWorkerIn: inbox.port2,
        __termWorkerSignal: counter,
      },
      transferList: [inbox.port2],
    }
    const runner = new threads.Worker(new URL(import.meta.url), options)
    const held: TermWorkerHandle = {
      runner,
      port: inbox.port1,
      counter,
      queue: [],
      waiting: [],
      joining: [],
      ended: false,
      exited: false,
      form: '',
    }
    const wake = (): void => {
      for (const next of held.waiting.splice(0)) {
        next()
      }
    }
    runner.on('message', (said: unknown) => {
      if (
        said !== null &&
        typeof said === 'object' &&
        (said as TermWorkerEndPacket).__termWorkerEnd === true
      ) {
        held.ended = true
        held.form = String((said as TermWorkerEndPacket).form)
      } else {
        held.queue.push(String(said))
      }
      wake()
    })
    runner.on('error', () => {
      held.form = 'defect'
      held.ended = true
      wake()
    })
    runner.on('exit', () => {
      held.exited = true
      held.ended = true
      wake()
      for (const next of held.joining.splice(0)) {
        next()
      }
    })
    return held
  },

  post: (held: TermWorkerHandle, message: string): void => {
    held.port.postMessage(message)
    Atomics.add(held.counter, 0, 1)
    Atomics.notify(held.counter, 0)
  },

  close: (held: TermWorkerHandle): void => {
    held.port.postMessage({ __termWorkerClose: true })
    Atomics.add(held.counter, 0, 1)
    Atomics.notify(held.counter, 0)
  },

  take: (held: TermWorkerHandle): Promise<boolean> =>
    new Promise<boolean>((settle) => {
      const look = (): void => {
        if (held.queue.length > 0) {
          settle(true)
        } else if (held.ended) {
          settle(false)
        } else {
          held.waiting.push(look)
        }
      }
      look()
    }),

  taken: (held: TermWorkerHandle): string => String(held.queue.shift()),

  join: (held: TermWorkerHandle): Promise<string> =>
    new Promise<string>((settle) => {
      if (held.exited) {
        settle(held.form)
      } else {
        held.joining.push(() => settle(held.form))
      }
    }),

  ownTake: (): boolean => {
    const threads = getTermWorkerThreads()
    const data = threads.workerData
    if (
      data === null ||
      data === undefined ||
      typeof data !== 'object' ||
      data.__termWorkerIn === undefined ||
      data.__termWorkerSignal === undefined
    ) {
      return false
    }
    for (;;) {
      if (data.__termWorkerClosed === true) {
        return false
      }
      const seen = Atomics.load(data.__termWorkerSignal, 0)
      const got = threads.receiveMessageOnPort(data.__termWorkerIn)
      if (got !== undefined) {
        const said = got.message
        if (
          said !== null &&
          typeof said === 'object' &&
          (said as TermWorkerClosePacket).__termWorkerClose === true
        ) {
          data.__termWorkerClosed = true
          return false
        }
        data.__termWorkerTaken = String(said)
        return true
      }
      Atomics.wait(data.__termWorkerSignal, 0, seen)
    }
  },

  ownTaken: (): string => {
    const threads = getTermWorkerThreads()
    return String(threads.workerData?.__termWorkerTaken)
  },

  ownPost: (message: string): void => {
    const threads = getTermWorkerThreads()
    threads.parentPort?.postMessage(message)
  },
}
