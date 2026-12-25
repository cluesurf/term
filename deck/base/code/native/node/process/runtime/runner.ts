// Subprocess runner over node:child_process. Reached only through @fate/base/process/run.
import { spawn as runnerSpawn } from 'node:child_process'
import { constants as runnerConstants } from 'node:os'

type RunnerResult = {
  code: number
  output: string
  error: string
  signal: number
}
type RunnerChild = ReturnType<typeof runnerSpawn>

// the number of a signal's name, 0 when node has none for it
const signalNumber = (name: string | null): number =>
  name === null
    ? 0
    : ((runnerConstants.signals as Record<string, number>)[name] ?? 0)

// the exit code a close answers: the child's own, or 128 plus its signal (never 0 when code is null)
const closeCode = (
  code: number | null,
  name: string | null,
): number => {
  const signal = signalNumber(name)

  if (signal > 0) {
    return 128 + signal
  }
  return code !== null ? code : 1
}

const runnerOptions = (
  directory: string,
  environment: Map<string, string> | undefined,
  group: boolean = false,
  clearEnvironment: boolean = false,
) => ({
  cwd: directory === '' ? undefined : directory,
  env: clearEnvironment
    ? Object.fromEntries(environment ?? new Map())
    : { ...process.env, ...Object.fromEntries(environment ?? new Map()) },
  detached: group,
})

// a signal to the child, or to its whole group when it leads one. A group already gone is left alone
const runnerSignal = (
  child: RunnerChild,
  group: boolean,
  name: NodeJS.Signals,
): void => {
  if (!group || child.pid === undefined) {
    child.kill(name)
    return
  }
  try {
    process.kill(-child.pid, name)
  } catch {
    // the group is gone already
  }
}

// the limit's timers on a running child: TERM at the limit, KILL 2000 ms after, to its group when it leads one.
// `ended` says whether the limit fired, and `clear` stops whichever timers are still waiting
const runnerLimit = (
  child: RunnerChild,
  limit: number,
  group: boolean = false,
): { ended: () => boolean; clear: () => void } => {
  let fired = false
  let term: ReturnType<typeof setTimeout> | undefined
  let kill: ReturnType<typeof setTimeout> | undefined

  if (limit > 0) {
    term = setTimeout(() => {
      fired = true
      runnerSignal(child, group, 'SIGTERM')
      kill = setTimeout(() => {
        runnerSignal(child, group, 'SIGKILL')
      }, 2000)
    }, limit)
  }

  return {
    ended: () => fired,
    clear: () => {
      if (term !== undefined) {
        clearTimeout(term)
      }
      if (kill !== undefined) {
        clearTimeout(kill)
      }
    },
  }
}

// a captured child's answer, at its close, or under a limit 500 ms after its exit if the pipes are still open; code -2
// for a run its limit ended
const runnerCapture = (
  child: RunnerChild,
  limit: number,
  resolve: (result: RunnerResult) => void,
  group: boolean = false,
): void => {
  let output = ''
  let error = ''
  let done = false
  let drain: ReturnType<typeof setTimeout> | undefined
  const timer = runnerLimit(child, limit, group)
  const finish = (result: RunnerResult) => {
    if (done) {
      return
    }
    done = true
    timer.clear()
    if (drain !== undefined) {
      clearTimeout(drain)
    }
    resolve(result)
  }

  // each stream decodes through one UTF-8 decoder, which carries a character a pipe chunk splits over to the next
  // chunk, so a multi-byte character across a 65,536-byte boundary reads whole (decision 081)
  child.stdout?.setEncoding('utf8')
  child.stderr?.setEncoding('utf8')
  child.stdout?.on('data', (chunk: string) => {
    output += chunk
  })
  child.stderr?.on('data', (chunk: string) => {
    error += chunk
  })
  child.on('error', (cause: Error) => {
    finish({
      code: -1,
      output,
      error: error + String(cause),
      signal: 0,
    })
  })
  // under a limit a grandchild holding a pipe cannot hold the answer: 500 ms after the exit it is taken as it stands
  child.on('exit', (code: number | null, name: string | null) => {
    timer.clear()
    if (limit > 0) {
      drain = setTimeout(() => {
        child.stdout?.destroy()
        child.stderr?.destroy()
        finish(
          timer.ended()
            ? { code: -2, output, error, signal: 0 }
            : {
                code: closeCode(code, name),
                output,
                error,
                signal: signalNumber(name),
              },
        )
      }, 500)
    }
  })
  child.on('close', (code: number | null, name: string | null) => {
    if (timer.ended()) {
      finish({ code: -2, output, error, signal: 0 })
    } else {
      finish({
        code: closeCode(code, name),
        output,
        error,
        signal: signalNumber(name),
      })
    }
  })
}

const runner = {
  run: (
    command: string,
    argumentList: string[],
    directory: string,
    environment: Map<string, string> | undefined,
    limit: number,
    group: boolean = false,
    clearEnvironment: boolean = false,
  ): Promise<RunnerResult> =>
    new Promise(resolve => {
      try {
        runnerCapture(
          runnerSpawn(command, argumentList, runnerOptions(directory, environment, group, clearEnvironment)),
          limit,
          resolve,
          group,
        )
      } catch (cause) {
        resolve({ code: -1, output: '', error: String(cause), signal: 0 })
      }
    }),
  attached: (
    command: string,
    argumentList: string[],
    directory: string,
    environment: Map<string, string> | undefined,
    limit: number,
    clearEnvironment: boolean = false,
  ): Promise<number> =>
    new Promise(resolve => {
      try {
        const child = runnerSpawn(command, argumentList, {
          ...runnerOptions(directory, environment, false, clearEnvironment),
          stdio: 'inherit',
        })
        const timer = runnerLimit(child, limit)
        const forward = (name: NodeJS.Signals) => () => {
          child.kill(name)
        }
        const handlers: [NodeJS.Signals, () => void][] = [
          ['SIGINT', () => {}],
          ['SIGQUIT', () => {}],
          ['SIGTERM', forward('SIGTERM')],
          ['SIGHUP', forward('SIGHUP')],
        ]
        for (const [name, handler] of handlers) {
          process.on(name, handler)
        }
        const release = () => {
          timer.clear()
          for (const [name, handler] of handlers) {
            process.off(name, handler)
          }
        }
        child.on('error', () => {
          release()
          resolve(-1)
        })
        child.on(
          'close',
          (code: number | null, name: string | null) => {
            release()
            resolve(timer.ended() ? -2 : closeCode(code, name))
          },
        )
      } catch {
        resolve(-1)
      }
    }),
  withInput: (
    command: string,
    argumentList: string[],
    input: string,
    directory: string,
    environment: Map<string, string> | undefined,
    limit: number,
    group: boolean = false,
    clearEnvironment: boolean = false,
  ): Promise<RunnerResult> =>
    new Promise(resolve => {
      try {
        const child = runnerSpawn(command, argumentList, runnerOptions(directory, environment, group, clearEnvironment))
        runnerCapture(child, limit, resolve, group)
        child.stdin.on('error', () => {})
        child.stdin.end(input)
      } catch (cause) {
        resolve({ code: -1, output: '', error: String(cause), signal: 0 })
      }
    }),
}
