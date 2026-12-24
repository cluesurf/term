// Thin browser and edge (Cloudflare Workers) console transport shim.
// All `%c` formatting, tree layout, and error rendering run in pure Term
// (`@fate/base/log/browser-format`). Reached only through `@fate/base/log`.

type TermLogBrowserGlobals = {
  __termLogContextStack?: number[]
}

const __termLogStack: number[] =
  ((globalThis as TermLogBrowserGlobals).__termLogContextStack ??= [])

const __termLogIsDom = (): boolean =>
  typeof window !== 'undefined' && typeof document !== 'undefined'

const __termLogEmit = (level: string): ((...args: unknown[]) => void) => {
  if (level === 'trace' || level === 'debug') return console.debug.bind(console)
  if (level === 'warn') return console.warn.bind(console)
  if (level === 'error' || level === 'fatal') return console.error.bind(console)
  if (level === 'log') return console.log.bind(console)
  return console.info.bind(console)
}

const log = {
  writeInfo: (message: string): void => console.info(message),
  writeWarn: (message: string): void => console.warn(message),
  writeError: (message: string): void => console.error(message),
  writeDebug: (message: string): void => console.debug(message),
  writeLine: (_stream: string, message: string): void => console.log(message),
  flushStream: (): void => {},
  isBrowserEnvironment: (): boolean => __termLogIsDom(),
  defaultLogMode: (): string => (__termLogIsDom() ? 'browser' : 'json'),
  writeRaw: (level: string, message: string): void => {
    __termLogEmit(level)(message)
  },
  writeStyled: (
    level: string,
    pattern: string,
    styles: string[],
    inspectableJson: string,
  ): void => {
    const emit = __termLogEmit(level)
    if (inspectableJson.length > 0) {
      emit(pattern, ...styles, JSON.parse(inspectableJson))
    } else {
      emit(pattern, ...styles)
    }
  },
  openGroup: (pattern: string, styles: string[]): void => {
    console.groupCollapsed(pattern, ...styles)
  },
  closeGroup: (): void => {
    console.groupEnd()
  },
  writeObject: (payloadJson: string): void => {
    console.log(JSON.parse(payloadJson))
  },
  contextSlot: (): number =>
    __termLogStack.length > 0 ? __termLogStack[__termLogStack.length - 1] : 0,
  contextPush: (slot: number): number => {
    const previous =
      __termLogStack.length > 0 ? __termLogStack[__termLogStack.length - 1] : 0
    __termLogStack.push(slot)
    return previous
  },
  contextPop: (_previous: number): void => {
    if (__termLogStack.length > 0) __termLogStack.pop()
  },
}
