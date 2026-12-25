// minimal-shim-ok: irreducible OS pipe byte-chunk read with wall-clock deadline
// Child processes over node:child_process, held by number. `start` spawns the command with all three streams piped, or
// with `keepInput` the input passed through to this process's own and the other two piped (nothing to write to), or
// with `attached` all three passed through to this process's own (nothing to read, so both streams have ended at once),
// and answers the child's number once it started or failed to (`refusal` then holds the reason, the empty text when it
// started). Each stream gathers raw bytes into a buffer that `line`, `anyLine`, `rest` and `readChunk`
// take from, and every line it completes takes the next number of the child's count, its mark, so `anyLine` answers
// the lines of both streams in the order they arrived. A last line with no newline arrives when its stream ends.
// `limit` (milliseconds, 0 or below none) ends the child at the limit with TERM, then KILL 2000 ms later, and `group`
// makes the child lead a new process group (and session), so the limit and `stop` signal the whole group. A group
// child that has not exited is sent KILL, its whole group, from this process's 'exit' event, which node emits at the
// end of the program, at process.exit and at an uncaught exception. `wait` answers once the child has exited and both
// streams ended, or under a limit 500 ms after the exit (a grandchild may hold a pipe): its code, 128 plus the signal's
// number for a signal death, -2 when its limit ended it, -1 when it never started. The same rules as the run runner
// (runner.ts, D025). Reached only through the public process/child API.
import { spawn as childProcessSpawn } from 'node:child_process'
import { constants as childProcessConstants } from 'node:os'

// what a stream wrote that nobody took yet, the mark of each line in it (one per newline, and one more for a last line
// with no newline once the stream ended), and whether it has ended
type ChildProcessStream = { bytes: Buffer; marks: number[]; ended: boolean }

type ChildProcessHeld = {
  proc: ReturnType<typeof childProcessSpawn> | undefined
  refusal: string
  out: ChildProcessStream
  err: ChildProcessStream
  group: boolean
  limit: number
  exited: boolean
  code: number
  signal: number
  fired: boolean
  drained: boolean
  // the count the marks of both streams take from
  count: number
  timers: ReturnType<typeof setTimeout>[]
  // checks waiting for the next change: each answers true once it is settled
  waiting: (() => boolean)[]
}

const childProcessHeld = new Map<number, ChildProcessHeld>()
let childProcessNext = 0
// the pids of the group children not yet exited, each the id of its group, taken down when this process exits
const childProcessGroups = new Set<number>()
let childProcessHooked = false

const childProcessSignalNumber = (name: string | null): number =>
  name === null
    ? 0
    : ((childProcessConstants.signals as Record<string, number>)[name] ??
      0)

// KILL to every group child still running, from this process's 'exit' event: synchronous, as that event must be
const childProcessGuard = (pid: number): void => {
  if (!childProcessHooked) {
    childProcessHooked = true
    process.on('exit', () => {
      for (const leader of childProcessGroups) {
        try {
          process.kill(-leader, 'SIGKILL')
        } catch {
          // the group is gone already
        }
      }
    })
  }
  childProcessGroups.add(pid)
}

// run every waiting check again, keeping those not yet settled
const childProcessMoved = (held: ChildProcessHeld): void => {
  held.waiting = held.waiting.filter(check => !check())
}

// a promise of what `answer` gives once it gives anything other than undefined
const childProcessWhen = <T>(
  held: ChildProcessHeld,
  answer: () => T | undefined,
): Promise<T> =>
  new Promise(resolve => {
    const check = (): boolean => {
      const value = answer()

      if (value === undefined) {
        return false
      }
      resolve(value)
      return true
    }

    if (!check()) {
      held.waiting.push(check)
    }
  })

// whether the child is over: exited with both streams ended, or exited under a limit 500 ms ago
const childProcessOver = (held: ChildProcessHeld): boolean =>
  held.proc === undefined ||
  (held.exited && ((held.out.ended && held.err.ended) || held.drained))

// a signal to the child, or to its whole group when it leads one. One already gone is left alone
const childProcessSignal = (
  held: ChildProcessHeld,
  name: NodeJS.Signals | number,
): void => {
  const pid = held.proc?.pid

  if (pid === undefined || held.exited) {
    return
  }
  try {
    if (held.group) {
      process.kill(-pid, name)
    } else {
      held.proc?.kill(name)
    }
  } catch {
    // the child or its group is gone already
  }
}

const childProcessTake = (
  held: ChildProcessHeld,
  error: boolean,
): ChildProcessStream => (error ? held.err : held.out)

// a chunk a stream wrote: kept, and a mark for each line it ends
const childProcessGather = (
  held: ChildProcessHeld,
  stream: ChildProcessStream,
  chunk: Buffer,
): void => {
  stream.bytes =
    stream.bytes.length === 0 ? chunk : Buffer.concat([stream.bytes, chunk])
  for (let at = chunk.indexOf(10); at >= 0; at = chunk.indexOf(10, at + 1)) {
    held.count += 1
    stream.marks.push(held.count)
  }
  childProcessMoved(held)
}

// a stream's end: a last line with no newline arrives now
const childProcessEnd = (
  held: ChildProcessHeld,
  stream: ChildProcessStream,
): void => {
  if (
    !stream.ended &&
    stream.bytes.length > 0 &&
    stream.bytes[stream.bytes.length - 1] !== 10
  ) {
    held.count += 1
    stream.marks.push(held.count)
  }
  stream.ended = true
  childProcessMoved(held)
}

// the stream's next line with its newline, or once it has ended (or the child is over) what is left, the empty text
// when nothing is. Undefined while neither is there yet
const childProcessLine = (
  held: ChildProcessHeld,
  stream: ChildProcessStream,
): string | undefined => {
  const at = stream.bytes.indexOf(10)

  if (at >= 0) {
    const line = stream.bytes.subarray(0, at + 1).toString('utf8')

    stream.bytes = stream.bytes.subarray(at + 1)
    stream.marks.shift()
    return line
  }
  if (stream.ended || childProcessOver(held)) {
    const rest = stream.bytes.toString('utf8')

    stream.bytes = Buffer.alloc(0)
    stream.marks = []
    return rest
  }
  return undefined
}

// up to `maximumBytes` (or all buffered bytes when <= 0) from the stream, keeping line marks aligned. Returns empty
// Uint8Array once ended/over with no buffered bytes, or undefined while waiting for bytes.
const childProcessTakeChunk = (
  held: ChildProcessHeld,
  stream: ChildProcessStream,
  maximumBytes: number,
): Uint8Array | undefined => {
  if (stream.bytes.length > 0) {
    const limit =
      maximumBytes > 0
        ? Math.min(Math.trunc(maximumBytes), stream.bytes.length)
        : stream.bytes.length
    const taken = Uint8Array.from(stream.bytes.subarray(0, limit))
    let newlines = 0

    for (let index = 0; index < taken.length; index += 1) {
      if (taken[index] === 10) {
        newlines += 1
      }
    }
    if (newlines > 0) {
      stream.marks = stream.marks.slice(newlines)
    }
    stream.bytes = stream.bytes.subarray(limit)
    if (stream.bytes.length === 0 && (stream.ended || childProcessOver(held))) {
      stream.marks = []
    }
    return taken
  }
  if (stream.ended || childProcessOver(held)) {
    return new Uint8Array(0)
  }
  return undefined
}

const childProcess = {
  start: (
    command: string,
    argumentList: string[],
    directory: string,
    environment: Map<string, string> | undefined,
    limit: number,
    group: boolean,
    attached: boolean,
    without: string[],
    keepInput: boolean,
  ): Promise<number> =>
    new Promise(resolve => {
      childProcessNext += 1
      const handle = childProcessNext
      const held: ChildProcessHeld = {
        proc: undefined,
        refusal: '',
        out: { bytes: Buffer.alloc(0), marks: [], ended: attached },
        err: { bytes: Buffer.alloc(0), marks: [], ended: attached },
        group,
        limit,
        exited: false,
        code: -1,
        signal: 0,
        fired: false,
        drained: false,
        count: 0,
        timers: [],
        waiting: [],
      }

      childProcessHeld.set(handle, held)
      const refuse = (cause: unknown) => {
        held.proc = undefined
        held.refusal = String(cause)
        held.code = -1
        childProcessMoved(held)
        resolve(handle)
      }

      try {
        const proc = childProcessSpawn(command, argumentList, {
          cwd: directory === '' ? undefined : directory,
          env: {
            ...process.env,
            // a name left out is undefined, which spawn drops, as `{ ...process.env, NAME: undefined }` does
            ...Object.fromEntries((without ?? []).map(name => [name, undefined])),
            ...Object.fromEntries(environment ?? new Map()),
          },
          stdio: attached
            ? ['inherit', 'inherit', 'inherit']
            : keepInput
              ? ['inherit', 'pipe', 'pipe']
              : ['pipe', 'pipe', 'pipe'],
          detached: group,
        })

        held.proc = proc
        proc.stdout?.on('data', (chunk: Buffer) => {
          childProcessGather(held, held.out, chunk)
        })
        proc.stderr?.on('data', (chunk: Buffer) => {
          childProcessGather(held, held.err, chunk)
        })
        proc.stdout?.on('close', () => {
          childProcessEnd(held, held.out)
        })
        proc.stderr?.on('close', () => {
          childProcessEnd(held, held.err)
        })
        proc.stdin?.on('error', () => {})
        proc.on('error', refuse)
        proc.on('spawn', () => {
          if (group && proc.pid !== undefined) {
            childProcessGuard(proc.pid)
          }
          if (limit > 0) {
            held.timers.push(
              setTimeout(() => {
                if (held.exited) {
                  return
                }
                held.fired = true
                childProcessSignal(held, 'SIGTERM')
                held.timers.push(
                  setTimeout(() => {
                    childProcessSignal(held, 'SIGKILL')
                  }, 2000),
                )
              }, limit),
            )
          }
          resolve(handle)
        })
        proc.on('exit', (code: number | null, name: string | null) => {
          const signal = childProcessSignalNumber(name)

          held.exited = true
          held.signal = signal
          held.code = signal > 0 ? 128 + signal : (code ?? 0)
          if (proc.pid !== undefined) {
            childProcessGroups.delete(proc.pid)
          }
          for (const timer of held.timers) {
            clearTimeout(timer)
          }
          held.timers = []
          if (limit > 0) {
            setTimeout(() => {
              held.drained = true
              childProcessMoved(held)
            }, 500)
          }
          childProcessMoved(held)
        })
      } catch (cause) {
        refuse(cause)
      }
    }),

  refusal: (handle: number): string =>
    childProcessHeld.get(handle)?.refusal ?? 'no such child',

  // the next line with its newline, or at the end of the stream what is left (the empty text when nothing is)
  line: (handle: number, error: boolean): Promise<string> => {
    const held = childProcessHeld.get(handle)

    if (held === undefined) {
      return Promise.resolve('')
    }
    return childProcessWhen(held, () =>
      childProcessLine(held, childProcessTake(held, error)),
    )
  },

  // the next line of either stream, the one whose mark came first, after its stream's letter (`o` or `e`). Once both
  // have ended (or the child is over) and neither holds a line, what is left of the output, then of the error stream,
  // and at last the empty text
  anyLine: (handle: number): Promise<string> => {
    const held = childProcessHeld.get(handle)

    if (held === undefined) {
      return Promise.resolve('')
    }
    return childProcessWhen(held, () => {
      const out = held.out.marks[0]
      const err = held.err.marks[0]

      if (out !== undefined || err !== undefined) {
        const error = out === undefined || (err !== undefined && err < out)

        return `${error ? 'e' : 'o'}${childProcessLine(held, childProcessTake(held, error)) ?? ''}`
      }
      const over = childProcessOver(held)

      if (!((held.out.ended || over) && (held.err.ended || over))) {
        return undefined
      }
      for (const error of [false, true]) {
        const stream = childProcessTake(held, error)

        if (stream.bytes.length > 0) {
          const rest = stream.bytes.toString('utf8')

          stream.bytes = Buffer.alloc(0)
          stream.marks = []
          return `${error ? 'e' : 'o'}${rest}`
        }
      }
      return ''
    })
  },

  // everything left on the stream once it has ended (or the child is over)
  rest: (handle: number, error: boolean): Promise<string> => {
    const held = childProcessHeld.get(handle)

    if (held === undefined) {
      return Promise.resolve('')
    }
    return childProcessWhen(held, () => {
      const stream = childProcessTake(held, error)

      if (stream.ended || childProcessOver(held)) {
        const rest = stream.bytes.toString('utf8')

        stream.bytes = Buffer.alloc(0)
        stream.marks = []
        return rest
      }
      return undefined
    })
  },

  // up to `maximumBytes` (or all buffered bytes when <= 0) from the stream, waiting up to `timeoutMilliseconds`
  // (0 or below waits until bytes arrive or the stream ends). Answers empty Uint8Array on EOF or timeout.
  readChunk: (
    handle: number,
    error: boolean,
    maximumBytes: number,
    timeoutMilliseconds: number,
  ): Promise<Uint8Array> => {
    const held = childProcessHeld.get(handle)

    if (held === undefined) {
      return Promise.resolve(new Uint8Array(0))
    }
    const stream = childProcessTake(held, error)
    const immediate = childProcessTakeChunk(held, stream, maximumBytes)

    if (immediate !== undefined) {
      return Promise.resolve(immediate)
    }
    if (timeoutMilliseconds <= 0) {
      return childProcessWhen(held, () =>
        childProcessTakeChunk(held, stream, maximumBytes),
      )
    }
    const waitMilliseconds = Math.max(1, Math.trunc(timeoutMilliseconds))

    return new Promise(resolve => {
      let settled = false
      let timer: ReturnType<typeof setTimeout> | undefined = undefined
      const check = (): boolean => {
        if (settled) {
          return true
        }
        const value = childProcessTakeChunk(held, stream, maximumBytes)

        if (value === undefined) {
          return false
        }
        settled = true
        if (timer !== undefined) {
          clearTimeout(timer)
        }
        resolve(value)
        return true
      }

      if (!check()) {
        held.waiting.push(check)
        timer = setTimeout(() => {
          if (settled) {
            return
          }
          settled = true
          held.waiting = held.waiting.filter(item => item !== check)
          resolve(new Uint8Array(0))
        }, waitMilliseconds)
      }
    })
  },

  // whether the stream has no buffered bytes left and has ended (or the child is over)
  streamEnded: (handle: number, error: boolean): boolean => {
    const held = childProcessHeld.get(handle)

    if (held === undefined) {
      return true
    }
    const stream = childProcessTake(held, error)

    return stream.bytes.length === 0 && (stream.ended || childProcessOver(held))
  },

  write: (handle: number, data: string): Promise<void> =>
    new Promise(resolve => {
      const stdin = childProcessHeld.get(handle)?.proc?.stdin

      if (stdin === undefined || stdin === null || stdin.destroyed) {
        resolve()
        return
      }
      stdin.write(data, () => resolve())
    }),

  close: (handle: number): void => {
    childProcessHeld.get(handle)?.proc?.stdin?.end()
  },

  // the signal `number` (2 INT, 15 TERM, 9 KILL...), to the whole group when the child leads one
  sendSignal: (handle: number, number: number): void => {
    const held = childProcessHeld.get(handle)

    if (held !== undefined) {
      childProcessSignal(held, number)
    }
  },

  wait: (handle: number): Promise<number> => {
    const held = childProcessHeld.get(handle)

    if (held === undefined) {
      return Promise.resolve(-1)
    }
    return childProcessWhen(held, () => {
      if (held.proc === undefined) {
        return -1
      }
      if (!childProcessOver(held)) {
        return undefined
      }
      held.proc.stdout?.destroy()
      held.proc.stderr?.destroy()
      return held.fired ? -2 : held.code
    })
  },

  signal: (handle: number): number => {
    const held = childProcessHeld.get(handle)

    return held === undefined || held.fired ? 0 : held.signal
  },

  // whether the child has exited, never waiting: node's exitCode or signalCode set. One that never started has ended
  ended: (handle: number): boolean => {
    const held = childProcessHeld.get(handle)

    return held === undefined || held.proc === undefined || held.exited
  },

  // the code of an exited child, 128 plus the signal's number for a signal death, -1 for one that never started
  code: (handle: number): number => childProcessHeld.get(handle)?.code ?? -1,

  // the signal that ended the child, 0 for none, a limit's TERM or KILL included
  endedSignal: (handle: number): number =>
    childProcessHeld.get(handle)?.signal ?? 0,
}
