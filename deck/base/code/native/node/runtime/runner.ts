// Subprocess runner over node:child_process. Spawns the command, accumulates stdout and stderr as raw buffers before
// decoding UTF-8 once (so multi-byte characters split across pipe chunks are never corrupted), and resolves with the
// exit code and captured streams when the process closes. A signal-killed child resolves with 128 plus its signal
// number (matching Rust runner.rs and process/runtime/runner.ts) instead of 0. A spawn failure resolves with code -1
// and the error text, so the public run API stays total. Reached only through the public run API.
import { spawn as runnerSpawn } from 'node:child_process'
import { constants as runnerConstants } from 'node:os'

const runnerSignalNumber = (name: string | null): number =>
  name === null
    ? 0
    : ((runnerConstants.signals as Record<string, number>)[name] ?? 0)

const runnerCloseCode = (
  code: number | null,
  signal: string | null,
): number => {
  if (code !== null) {
    return code
  }
  const num = runnerSignalNumber(signal)
  return num > 0 ? 128 + num : 1
}

const runner = {
  run: (
    command: string,
    argumentList: string[],
  ): Promise<{ code: number; output: string; error: string }> =>
    new Promise(resolve => {
      const outputChunks: Buffer[] = []
      const errorChunks: Buffer[] = []
      let done = false
      const finish = (result: { code: number; output: string; error: string }) => {
        if (done) return
        done = true
        resolve(result)
      }
      try {
        const child = runnerSpawn(command, argumentList)
        child.stdout.on('data', (chunk: Buffer) => {
          outputChunks.push(chunk)
        })
        child.stderr.on('data', (chunk: Buffer) => {
          errorChunks.push(chunk)
        })
        child.on('error', (cause: Error) => {
          finish({
            code: -1,
            output: Buffer.concat(outputChunks).toString('utf8'),
            error: Buffer.concat(errorChunks).toString('utf8') + String(cause),
          })
        })
        child.on('close', (code: number | null, signal: NodeJS.Signals | null) => {
          finish({
            code: runnerCloseCode(code, signal),
            output: Buffer.concat(outputChunks).toString('utf8'),
            error: Buffer.concat(errorChunks).toString('utf8'),
          })
        })
      } catch (cause) {
        finish({ code: -1, output: '', error: String(cause) })
      }
    }),
  // the command on this terminal: it reads the keyboard and writes as it goes (a password prompt, a progress bar),
  // and the answer is its exit code (128 plus signal for a signal death), -1 when it could not start
  attached: (
    command: string,
    argumentList: string[],
  ): Promise<number> =>
    new Promise(resolve => {
      let done = false
      const finish = (code: number) => {
        if (done) return
        done = true
        resolve(code)
      }
      try {
        const child = runnerSpawn(command, argumentList, { stdio: 'inherit' })
        child.on('error', () => finish(-1))
        child.on('close', (code: number | null, signal: NodeJS.Signals | null) =>
          finish(runnerCloseCode(code, signal)),
        )
      } catch {
        finish(-1)
      }
    }),
  // the command with `input` written to its standard input and then closed (an installer's prompts answered), its
  // output captured as `run` captures it
  withInput: (
    command: string,
    argumentList: string[],
    input: string,
  ): Promise<{ code: number; output: string; error: string }> =>
    new Promise(resolve => {
      const outputChunks: Buffer[] = []
      const errorChunks: Buffer[] = []
      let done = false
      const finish = (result: { code: number; output: string; error: string }) => {
        if (done) return
        done = true
        resolve(result)
      }
      try {
        const child = runnerSpawn(command, argumentList)
        child.stdout.on('data', (chunk: Buffer) => {
          outputChunks.push(chunk)
        })
        child.stderr.on('data', (chunk: Buffer) => {
          errorChunks.push(chunk)
        })
        child.on('error', (cause: Error) => {
          finish({
            code: -1,
            output: Buffer.concat(outputChunks).toString('utf8'),
            error: Buffer.concat(errorChunks).toString('utf8') + String(cause),
          })
        })
        child.on('close', (code: number | null, signal: NodeJS.Signals | null) => {
          finish({
            code: runnerCloseCode(code, signal),
            output: Buffer.concat(outputChunks).toString('utf8'),
            error: Buffer.concat(errorChunks).toString('utf8'),
          })
        })
        child.stdin.on('error', () => {})
        child.stdin.end(input)
      } catch (cause) {
        finish({ code: -1, output: '', error: String(cause) })
      }
    }),
}
