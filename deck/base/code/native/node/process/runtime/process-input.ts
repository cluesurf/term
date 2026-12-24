// Node standard input as bytes over `process.stdin`'s data event. The stream
// flows only while a read waits and pauses again after each chunk, so a
// program that stops reading holds no open handle. Reached only through
// `@fate/base/process/input`.
type ProcessInputState = {
  chunks: Array<Uint8Array>
  ended: boolean
  waiting: (() => void) | null
}

const processInputGlobal = globalThis as {
  __term_input?: ProcessInputState
}

const ensureProcessInputState = (): ProcessInputState => {
  if (processInputGlobal.__term_input !== undefined) {
    return processInputGlobal.__term_input
  }

  const input = process.stdin
  const state: ProcessInputState = {
    chunks: [],
    ended: false,
    waiting: null,
  }

  const wake = (): void => {
    const waiting = state.waiting
    state.waiting = null
    if (waiting !== null) {
      waiting()
    }
  }

  input.on('data', (chunk: Buffer | string) => {
    const bytes =
      typeof chunk === 'string'
        ? new TextEncoder().encode(chunk)
        : Uint8Array.from(chunk)
    state.chunks.push(bytes)
    input.pause()
    wake()
  })

  input.on('end', () => {
    state.ended = true
    wake()
  })

  input.on('error', () => {
    state.ended = true
    wake()
  })

  input.pause()
  processInputGlobal.__term_input = state
  return state
}

const processInput = {
  readChunk: (): Promise<Uint8Array> => {
    const state = ensureProcessInputState()
    return new Promise<Uint8Array>(resolve => {
      const answer = (): void => {
        if (state.chunks.length > 0) {
          resolve(state.chunks.shift() ?? new Uint8Array(0))
          return
        }
        if (state.ended) {
          resolve(new Uint8Array(0))
          return
        }
        state.waiting = answer
        process.stdin.resume()
      }
      answer()
    })
  },
}
