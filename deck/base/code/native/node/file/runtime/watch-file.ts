// Filesystem watching for Node over `fs.watch`, which is libuv's FSEvents /
// inotify binding rather than a polling loop. Pull shape matching Rust, Swift,
// and Kotlin: `watchOpen`, `watchRefusal`, `watchNext`, `watchClose`.
// Reached only through `@fate/base/file/watch`.
import * as watchFileFs from 'node:fs'
import * as watchFilePath from 'node:path'

type WatchFileEvent = { kind: string; path: string }

type WatchFileWatcher = {
  watcher: watchFileFs.FSWatcher | undefined
  ready: Array<WatchFileEvent>
  waiting: ((event: WatchFileEvent) => void) | undefined
  closed: boolean
  refusal: Array<string>
  single: boolean
}

const WATCH_FILE_EMPTY: WatchFileEvent = { kind: '', path: '' }

const watchFileExtractRefusal = (problem: unknown): Array<string> => {
  const err = problem as { code?: unknown; syscall?: unknown } | null
  const code =
    typeof err?.code === 'string' && err.code !== '' ? err.code : '?'
  const step = typeof err?.syscall === 'string' ? err.syscall : ''
  const text = problem instanceof Error ? problem.message : String(problem)
  return [code, step, text]
}

const watchFile = {
  watchOpen: async (at: string, deep: boolean): Promise<WatchFileWatcher> => {
    const held: WatchFileWatcher = {
      watcher: undefined,
      ready: [],
      waiting: undefined,
      closed: false,
      refusal: ['', '', ''],
      single: false,
    }

    const post = (event: WatchFileEvent): void => {
      const waiter = held.waiting
      if (waiter !== undefined) {
        held.waiting = undefined
        waiter(event)
        return
      }
      held.ready.push(event)
    }

    try {
      held.watcher = watchFileFs.watch(
        at,
        { recursive: deep },
        (event, name) => {
          const whole =
            name && !held.single
              ? watchFilePath.join(at, name.toString())
              : at
          if (event === 'rename') {
            post({
              kind: watchFileFs.existsSync(whole) ? 'create' : 'remove',
              path: whole,
            })
            return
          }
          post({ kind: 'change', path: whole })
        },
      )
      const stats = watchFileFs.statSync(at)
      if (!stats.isDirectory()) {
        held.single = true
      }
    } catch (problem: unknown) {
      held.closed = true
      held.refusal = watchFileExtractRefusal(problem)
    }

    return held
  },

  watchRefusal: (held: WatchFileWatcher): Array<string> => held.refusal,

  watchNext: async (held: WatchFileWatcher): Promise<WatchFileEvent> => {
    const already = held.ready.shift()
    if (already !== undefined) {
      return already
    }
    if (held.closed) {
      return WATCH_FILE_EMPTY
    }
    return new Promise<WatchFileEvent>(answer => {
      held.waiting = answer
    })
  },

  watchClose: async (held: WatchFileWatcher): Promise<void> => {
    held.closed = true
    held.watcher?.close()
    held.watcher = undefined
    const waiter = held.waiting
    held.waiting = undefined
    waiter?.(WATCH_FILE_EMPTY)
  },
}
