// Node whole-folder removal over `node:fs` `*Sync`. Performs `lstatSync`
// before `rmSync({ recursive: true, force: true })` so option/parent refusals
// match `fs.rm` syscall naming. ENOENT is treated as already removed.
// Reached only through `@fate/base/file/remove`.
import * as fileRemoveFs from 'node:fs'

const fileRemove = {
  removePath: (at: string): Array<string> => {
    try {
      fileRemoveFs.lstatSync(at)
      fileRemoveFs.rmSync(at, { recursive: true, force: true })
      return ['', '', '', '']
    } catch (problem: unknown) {
      const err = problem as {
        code?: unknown
        syscall?: unknown
        path?: unknown
      } | null
      const code =
        typeof err?.code === 'string' && err.code !== '' ? err.code : '?'
      if (code === 'ENOENT') {
        return ['', '', '', '']
      }
      const step = typeof err?.syscall === 'string' ? err.syscall : ''
      const text =
        problem instanceof Error ? problem.message : String(problem)
      const named =
        typeof err?.path === 'string' && err.path !== '' ? err.path : at
      return [code, step, text, named]
    }
  },
}
