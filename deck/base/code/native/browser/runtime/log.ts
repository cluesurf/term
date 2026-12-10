// Browser and edge (Cloudflare Workers) logging runtime.
// In a DOM browser, renders theme-adaptive Chrome DevTools %c headers, native severity
// filter mapping, inline short fields, and collapsed structured groups/error details.
// In non-DOM edge runtimes (Cloudflare Workers), emits clean structured JSON with zero %c.
// Reached only through the public @term/base/log API.

type TermLogBrowserGlobals = {
  __termLogContextStack?: number[]
}

const __termLogBrowserGlobals = globalThis as TermLogBrowserGlobals

const __termLogStack: number[] =
  (__termLogBrowserGlobals.__termLogContextStack ??= [])

const __termLogIsDom = (): boolean =>
  typeof window !== 'undefined' && typeof document !== 'undefined'

type TermLogErrorPayload = {
  kind?: string
  code?: string
  message?: string
  hint?: string
  file?: string
  line?: number
  column?: number
  source_lines?: string[]
  span_length?: number
  frames?: string[]
  causes?: Array<{
    kind?: string
    code?: string
    message?: string
    hint?: string
    file?: string
    line?: number
    column?: number
  }>
}

type TermLogEventPayload = {
  time_short?: string
  time_iso?: string
  level?: string
  scope?: string
  message?: string
  fields?: Record<string, unknown>
  duration_ms?: number
  request_id?: string
  trace_id?: string
  span_id?: string
  service?: string
  version?: string
  sequence?: number
  error?: TermLogErrorPayload | null
}

const __termLogMono =
  'font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 12px;'
const __termLogStyleTime = __termLogMono + ' color: #8A8F95;'
const __termLogStyleDim = __termLogMono + ' color: #8A8F95;'
const __termLogStyleScope =
  __termLogMono +
  ' background: rgba(128,128,128,0.14); color: inherit; padding: 0 4px; border-radius: 2px;'
const __termLogStyleMessage = __termLogMono + ' color: inherit; font-weight: 500;'
const __termLogStyleInherit = __termLogMono + ' color: inherit;'
const __termLogStyleErrorText = __termLogMono + ' color: #EF4444; font-weight: 600;'

const __termLogLevelStyle = (level: string): string => {
  switch (level) {
    case 'trace':
    case 'debug':
      return __termLogMono + ' color: #8A8F95; font-weight: 600;'
    case 'info':
      return __termLogMono + ' color: #3B82F6; font-weight: 600;'
    case 'warn':
      return __termLogMono + ' color: #D97706; font-weight: 600;'
    case 'error':
      return __termLogMono + ' color: #EF4444; font-weight: 600;'
    case 'fatal':
      return (
        __termLogMono +
        ' color: #FFFFFF; background: #DC2626; padding: 0 4px; border-radius: 2px; font-weight: 700;'
      )
    default:
      return __termLogMono + ' color: #3B82F6; font-weight: 600;'
  }
}

const __termLogLevelLabel = (level: string): string => {
  switch (level) {
    case 'trace':
      return 'TRACE'
    case 'debug':
      return 'DEBUG'
    case 'info':
      return 'INFO '
    case 'warn':
      return 'WARN '
    case 'error':
      return 'ERROR'
    case 'fatal':
      return 'FATAL'
    default:
      return 'INFO '
  }
}

const __termLogConsoleMethod = (
  level: string,
): ((...args: unknown[]) => void) => {
  switch (level) {
    case 'trace':
    case 'debug':
      return console.debug.bind(console)
    case 'info':
      return console.info.bind(console)
    case 'warn':
      return console.warn.bind(console)
    case 'error':
    case 'fatal':
      return console.error.bind(console)
    default:
      return console.info.bind(console)
  }
}

const __termLogIsPrimitive = (value: unknown): boolean =>
  value === null ||
  typeof value === 'string' ||
  typeof value === 'number' ||
  typeof value === 'boolean'

const __termLogFormatInlineValue = (value: unknown): string => {
  if (value === null) return 'none'
  if (typeof value === 'string') {
    if (value.length === 0 || /\s/.test(value)) {
      return JSON.stringify(value)
    }
    return value
  }
  return String(value)
}

const __termLogIsStdlibFrame = (frame: string): boolean =>
  frame.includes('@term/base') ||
  frame.includes('deck/base/') ||
  frame.includes('node:internal') ||
  frame.includes('node_modules/')

const __termLogFormatTree = (
  value: unknown,
  indent: string,
  lines: string[],
): void => {
  if (Array.isArray(value)) {
    for (const item of value) {
      if (__termLogIsPrimitive(item)) {
        lines.push(indent + '- ' + __termLogFormatInlineValue(item))
      } else {
        lines.push(indent + '-')
        __termLogFormatTree(item, indent + '  ', lines)
      }
    }
    return
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (__termLogIsPrimitive(entry)) {
        lines.push(indent + key + '  ' + __termLogFormatInlineValue(entry))
      } else {
        lines.push(indent + key)
        __termLogFormatTree(entry, indent + '  ', lines)
      }
    }
    return
  }
  lines.push(indent + __termLogFormatInlineValue(value))
}

const __termLogBuildInspectable = (
  payload: TermLogEventPayload,
): Record<string, unknown> => {
  const out: Record<string, unknown> = {}
  if (payload.fields && typeof payload.fields === 'object') {
    for (const [key, value] of Object.entries(payload.fields)) {
      out[key] = value
    }
  }
  if (payload.request_id) out.request_id = payload.request_id
  if (payload.trace_id) out.trace_id = payload.trace_id
  if (payload.span_id) out.span_id = payload.span_id
  if (typeof payload.duration_ms === 'number' && payload.duration_ms >= 0) {
    out.duration_ms = payload.duration_ms
  }
  return out
}

const __termLogPrintErrorDetails = (error: TermLogErrorPayload): void => {
  const head = error.code
    ? `${error.kind || 'error'}[${error.code}]: ${error.message || ''}`
    : `${error.kind || 'error'}: ${error.message || ''}`
  console.log('%c  ' + head, __termLogStyleErrorText)

  if (error.file) {
    const location =
      typeof error.line === 'number' && error.line > 0
        ? typeof error.column === 'number' && error.column > 0
          ? `${error.file}:${error.line}:${error.column}`
          : `${error.file}:${error.line}`
        : error.file
    console.log('%c  at', __termLogStyleDim, location)
  }

  if (Array.isArray(error.source_lines) && error.source_lines.length > 0) {
    const startLine =
      typeof error.line === 'number' && error.line > 0 ? error.line : 1
    for (let index = 0; index < error.source_lines.length; index += 1) {
      const lineNumber = String(startLine + index).padStart(4, ' ')
      console.log(
        `%c  ${lineNumber} | %c${error.source_lines[index]}`,
        __termLogStyleDim,
        __termLogStyleInherit,
      )
      if (index === 0 && typeof error.column === 'number' && error.column > 0) {
        const span =
          typeof error.span_length === 'number' && error.span_length > 0
            ? error.span_length
            : 1
        const pad = ' '.repeat(Math.max(0, error.column - 1))
        const carets = '^'.repeat(span)
        console.log(
          `%c       | %c${pad}${carets}`,
          __termLogStyleDim,
          __termLogStyleErrorText,
        )
      }
    }
  }

  if (error.hint) {
    console.log('%c  hint: ' + error.hint, __termLogStyleDim)
  }

  if (Array.isArray(error.frames) && error.frames.length > 0) {
    const userFrames: string[] = []
    const stdlibFrames: string[] = []
    for (const frame of error.frames) {
      if (__termLogIsStdlibFrame(frame)) {
        stdlibFrames.push(frame)
      } else {
        userFrames.push(frame)
      }
    }
    for (const frame of userFrames) {
      console.log('%c  at ' + frame, __termLogStyleInherit)
    }
    if (stdlibFrames.length > 0) {
      console.groupCollapsed(
        `%c  stdlib frames (${stdlibFrames.length})`,
        __termLogStyleDim,
      )
      for (const frame of stdlibFrames) {
        console.log('%c  at ' + frame, __termLogStyleDim)
      }
      console.groupEnd()
    }
  }

  if (Array.isArray(error.causes) && error.causes.length > 0) {
    for (const cause of error.causes) {
      const causeHead = cause.code
        ? `${cause.kind || 'cause'}[${cause.code}]: ${cause.message || ''}`
        : `${cause.kind || 'cause'}: ${cause.message || ''}`
      console.log('%c  caused by: ' + causeHead, __termLogStyleDim)
      if (cause.file) {
        const causeLoc =
          typeof cause.line === 'number' && cause.line > 0
            ? typeof cause.column === 'number' && cause.column > 0
              ? `${cause.file}:${cause.line}:${cause.column}`
              : `${cause.file}:${cause.line}`
            : cause.file
        console.log('%c    at', __termLogStyleDim, causeLoc)
      }
    }
  }
}

const log = {
  writeInfo: (message: string): void => {
    console.info(message)
  },

  writeWarn: (message: string): void => {
    console.warn(message)
  },

  writeError: (message: string): void => {
    console.error(message)
  },

  writeDebug: (message: string): void => {
    console.debug(message)
  },

  writeLine: (_stream: string, message: string): void => {
    console.log(message)
  },

  flushStream: (): void => {},

  isBrowserEnvironment: (): boolean => __termLogIsDom(),

  defaultLogMode: (): string => (__termLogIsDom() ? 'browser' : 'json'),

  writeBrowserEvent: (eventJson: string): void => {
    let payload: TermLogEventPayload
    try {
      payload = JSON.parse(eventJson) as TermLogEventPayload
    } catch {
      console.log(eventJson)
      return
    }

    const level = payload.level || 'info'
    const emit = __termLogConsoleMethod(level)

    if (!__termLogIsDom()) {
      emit(eventJson)
      return
    }

    const timeText = payload.time_short || ''
    const levelLabel = __termLogLevelLabel(level)
    const scope = payload.scope || ''
    const message = payload.message || ''

    let fmt = `%c${timeText}  %c${levelLabel}`
    const styles: string[] = [__termLogStyleTime, __termLogLevelStyle(level)]

    if (scope.length > 0) {
      fmt += `  %c${scope}`
      styles.push(__termLogStyleScope)
    }

    fmt += `  %c${message}`
    styles.push(__termLogStyleMessage)

    if (typeof payload.duration_ms === 'number' && payload.duration_ms >= 0) {
      fmt += `  %c${payload.duration_ms}ms`
      styles.push(__termLogStyleDim)
    }

    const fields =
      payload.fields && typeof payload.fields === 'object' ? payload.fields : {}
    const entries = Object.entries(fields)
    const inspectable = __termLogBuildInspectable(payload)
    const hasInspectable = Object.keys(inspectable).length > 0
    const hasError = Boolean(payload.error)
    const isFlatShort =
      !hasError &&
      entries.length <= 4 &&
      entries.every(([, value]) => __termLogIsPrimitive(value))

    if (level === 'error' || level === 'fatal') {
      if (isFlatShort && entries.length > 0) {
        const inlineText = entries
          .map(([key, value]) => `${key}=${__termLogFormatInlineValue(value)}`)
          .join(' ')
        fmt += `  %c${inlineText}`
        styles.push(__termLogStyleDim)
      }
      if (hasInspectable && !hasError && isFlatShort) {
        console.error(fmt, ...styles, inspectable)
        return
      }
      console.error(fmt, ...styles)
      if (hasError || hasInspectable) {
        console.groupCollapsed('%c  details', __termLogStyleDim)
        if (entries.length > 0) {
          const treeLines: string[] = []
          __termLogFormatTree(fields, '  ', treeLines)
          for (const line of treeLines) {
            console.log('%c' + line, __termLogStyleInherit)
          }
        }
        if (hasInspectable) {
          console.log(inspectable)
        }
        if (payload.error) {
          __termLogPrintErrorDetails(payload.error)
        }
        console.groupEnd()
      }
      return
    }

    if (isFlatShort) {
      if (entries.length > 0) {
        const inlineText = entries
          .map(([key, value]) => `${key}=${__termLogFormatInlineValue(value)}`)
          .join(' ')
        fmt += `  %c${inlineText}`
        styles.push(__termLogStyleDim)
      }
      if (hasInspectable) {
        emit(fmt, ...styles, inspectable)
      } else {
        emit(fmt, ...styles)
      }
      return
    }

    console.groupCollapsed(fmt, ...styles)
    if (entries.length > 0) {
      const treeLines: string[] = []
      __termLogFormatTree(fields, '  ', treeLines)
      for (const line of treeLines) {
        console.log('%c' + line, __termLogStyleInherit)
      }
    }
    if (hasInspectable) {
      console.log(inspectable)
    }
    if (payload.error) {
      __termLogPrintErrorDetails(payload.error)
    }
    console.groupEnd()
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
    if (__termLogStack.length > 0) {
      __termLogStack.pop()
    }
  },
}
