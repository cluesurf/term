// Node.js logging runtime: stderr-first stream output and AsyncLocalStorage context slots.
// Reached only through the public @term/base/log API.
import { AsyncLocalStorage as LogAsyncLocalStorage } from 'node:async_hooks'

type TermLogNodeGlobals = {
  __termLogContext?: LogAsyncLocalStorage<number>
}

const __termLogGlobals = globalThis as TermLogNodeGlobals

const __termLogContext: LogAsyncLocalStorage<number> =
  (__termLogGlobals.__termLogContext ??= new LogAsyncLocalStorage<number>())

const log = {
  writeInfo: (message: string): void => {
    process.stderr.write(message + '\n')
  },

  writeWarn: (message: string): void => {
    process.stderr.write(message + '\n')
  },

  writeError: (message: string): void => {
    process.stderr.write(message + '\n')
  },

  writeDebug: (message: string): void => {
    process.stderr.write(message + '\n')
  },

  writeLine: (stream: string, message: string): void => {
    if (stream === 'stdout') {
      process.stdout.write(message + '\n')
    } else {
      process.stderr.write(message + '\n')
    }
  },

  flushStream: (): void => {},

  isBrowserEnvironment: (): boolean => false,

  defaultLogMode: (): string => 'pretty',

  writeBrowserEvent: (eventJson: string): void => {
    process.stderr.write(eventJson + '\n')
  },

  contextSlot: (): number => __termLogContext.getStore() ?? 0,

  contextPush: (slot: number): number => {
    const previous = __termLogContext.getStore() ?? 0
    __termLogContext.enterWith(slot)
    return previous
  },

  contextPop: (previous: number): void => {
    __termLogContext.enterWith(previous)
  },
}
