// Node raising directory and exclusive-file creation calls over `node:fs`
// `*Sync`. Answers `[code, step, text]` with empty strings when carried out.
// Reached only through `@fate/base/file/create`.
import * as fileCreateFs from 'node:fs'

const fileCreateRefusal = (problem: unknown): Array<string> => {
  const err = problem as { code?: unknown; syscall?: unknown } | null
  const code =
    typeof err?.code === 'string' && err.code !== '' ? err.code : '?'
  const step = typeof err?.syscall === 'string' ? err.syscall : ''
  const text = problem instanceof Error ? problem.message : String(problem)
  return [code, step, text]
}

const fileCreate = {
  makeFolderPath: (at: string): Array<string> => {
    try {
      fileCreateFs.mkdirSync(at, { recursive: true })
      return ['', '', '']
    } catch (problem: unknown) {
      return fileCreateRefusal(problem)
    }
  },

  makeOneFolderPath: (at: string): Array<string> => {
    try {
      fileCreateFs.mkdirSync(at)
      return ['', '', '']
    } catch (problem: unknown) {
      return fileCreateRefusal(problem)
    }
  },

  writeNewPath: (at: string, body: string): Array<string> => {
    try {
      fileCreateFs.writeFileSync(at, body, { flag: 'wx' })
      return ['', '', '']
    } catch (problem: unknown) {
      return fileCreateRefusal(problem)
    }
  },
}
