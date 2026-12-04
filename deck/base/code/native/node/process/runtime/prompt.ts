// Line reading for node, over node:readline. The interface is held rather than rebuilt per call: a readline
// interface takes the terminal, and two of them over one stdin fight for the keystrokes.
//
// The tool listens for every line from the moment it opens and queues each one until a read takes it (item 1161).
// readline emits all the lines of one chunk of input at once, so a listener added per read lost the second line of a
// chunk, and a read made after readline closed waited for a 'close' that had already passed. Now a read answers a
// queued line first, then the empty text once the input has ended, as the rust, swift and kotlin readers do.
//
// Standard input that is a FIFO (fstat calls a pipe one too) is read without readline, by fs.read on descriptor 0
// until it answers 0 bytes (item 1181). On macOS libuv's kqueue never reports the end of a FIFO whose writer has
// closed (trap T-1163), so process.stdin over `prog < fifo` never emitted 'end' and a read waited for ever, where
// rust, swift and kotlin answer the end. fs.read is one blocking read on libuv's pool, as rust hands its read back to
// a pool worker for the same input (item 1153), and it is asked only while a read waits, so an idle program holds no
// worker. process.stdin is never opened on this path, so the descriptor stays blocking.
//
// Reached only through the public process/line API.
import * as promptFs from 'node:fs'
import * as readline from 'node:readline'
import { StringDecoder as PromptDecoder } from 'node:string_decoder'

type PromptTool = {
  // the readline interface, or null when standard input is read directly (a FIFO)
  face: readline.Interface | null
  // lines that arrived before a read asked for them, oldest first
  lines: Array<string>
  // whoever waits for the next line, answered with '' at the end of input
  waiting: Array<(line: string) => void>
  ended: boolean
  // the direct reader's state: the text read past the last newline, the decoder that holds a character split
  // between two reads, and the read in flight that later reads wait behind
  rest: string
  decoder: PromptDecoder
  turn: Promise<unknown>
}

// standard input whose end libuv may miss: a FIFO or a pipe (fstat tells the two apart on neither macOS nor Linux)
const promptIsFifo = (): boolean => {
  try {
    return promptFs.fstatSync(0).isFIFO()
  } catch {
    return false
  }
}

// one read of standard input: its bytes, or none at the end (or on an error, which ends the input as it does on
// rust). A descriptor something else made non-blocking answers EAGAIN while nothing is there: asked again 5 ms on
const promptReadChunk = (): Promise<Buffer> =>
  new Promise(done => {
    const chunk = Buffer.alloc(8192)
    const attempt = (): void => {
      promptFs.read(0, chunk, 0, chunk.length, null, (error, count) => {
        if (error) {
          if (error.code === 'EAGAIN') {
            setTimeout(attempt, 5)
            return
          }
          if (error.code === 'EINTR') {
            attempt()
            return
          }
          done(Buffer.alloc(0))
          return
        }
        done(chunk.subarray(0, count))
      })
    }
    attempt()
  })

// the lines `text` completes, each without its newline (and a carriage return before it, as readline drops), the
// unfinished end kept as the tool's rest
const promptTakeLines = (tool: PromptTool, text: string): void => {
  const parts = (tool.rest + text).split('\n')
  tool.rest = parts.pop() ?? ''
  for (const part of parts) {
    tool.lines.push(part.endsWith('\r') ? part.slice(0, -1) : part)
  }
}

// the next line read directly, or '' at the end: a last line with no newline is answered as a line first
const promptReadDirect = async (tool: PromptTool): Promise<string> => {
  for (;;) {
    const line = tool.lines.shift()
    if (line !== undefined) {
      return line
    }
    if (tool.ended) {
      return ''
    }
    const chunk = await promptReadChunk()
    if (chunk.length === 0) {
      promptTakeLines(tool, tool.decoder.end())
      if (tool.rest !== '') {
        tool.lines.push(tool.rest)
        tool.rest = ''
      }
      tool.ended = true
    } else {
      promptTakeLines(tool, tool.decoder.write(chunk))
    }
  }
}

const prompt = {
  lineOpen: async (): Promise<PromptTool> => {
    const direct = promptIsFifo()
    const tool: PromptTool = {
      face: null,
      lines: [],
      waiting: [],
      ended: false,
      rest: '',
      decoder: new PromptDecoder('utf8'),
      turn: Promise.resolve(),
    }
    if (direct) {
      return tool
    }

    const face = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    })
    tool.face = face

    face.on('line', line => {
      const next = tool.waiting.shift()
      if (next) {
        next(line)
      } else {
        tool.lines.push(line)
      }
    })
    face.on('close', () => {
      tool.ended = true
      for (const next of tool.waiting.splice(0)) {
        next('')
      }
    })

    return tool
  },

  // write `text`, then the next line. readline's question writes the prompt so that line editing redraws it, and
  // its answer bypasses the 'line' event, so it is used only while nothing is queued and the input is open
  lineAsk: async (tool: PromptTool, text: string): Promise<string> => {
    if (tool.face === null || tool.lines.length > 0 || tool.ended) {
      process.stdout.write(text)
      return prompt.lineRead(tool)
    }
    const face = tool.face

    return new Promise(answer => {
      tool.waiting.push(answer)
      face.question(text, line => {
        const at = tool.waiting.indexOf(answer)
        if (at !== -1) {
          tool.waiting.splice(at, 1)
        }
        answer(line)
      })
    })
  },

  // the next line, or '' at the end of input
  lineRead: async (tool: PromptTool): Promise<string> => {
    if (tool.face === null) {
      // one direct read at a time, each after the one before it, so two reads never take the same bytes
      const next = tool.turn.then(() => promptReadDirect(tool))
      tool.turn = next.catch(() => undefined)
      return next
    }
    const line = tool.lines.shift()
    if (line !== undefined) {
      return line
    }
    if (tool.ended) {
      return ''
    }

    return new Promise(answer => {
      tool.waiting.push(answer)
    })
  },

  lineClose: async (tool: PromptTool): Promise<void> => {
    if (tool.face === null) {
      tool.ended = true
      return
    }
    tool.face.close()
  },
}
