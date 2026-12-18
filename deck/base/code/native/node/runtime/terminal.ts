// Terminal TTY detection, raw mode, dimensions, and raw I/O over Node.
import { spawnSync as terminalSpawnSync } from 'node:child_process'
import {
  readSync as terminalReadSync,
  writeSync as terminalWriteSync,
} from 'node:fs'
import { isatty as terminalIsatty } from 'node:tty'

const terminal = {
  isTerminal: (): boolean => terminalIsatty(1),

  isErrorTerminal: (): boolean => terminalIsatty(2),

  hasEnvironment: (): boolean => true,

  setRaw: (on: boolean): boolean =>
    terminalSpawnSync('stty', on ? ['raw', '-echo'] : ['sane'], {
      stdio: ['inherit', 'ignore', 'ignore'],
    }).status === 0,

  columns: (): number => process.stdout.columns ?? 80,

  rows: (): number => process.stdout.rows ?? 24,

  readInput: (): string => {
    const bytes = Buffer.alloc(256)
    for (;;) {
      try {
        const count = terminalReadSync(0, bytes, 0, 256, null)
        return bytes.toString('utf8', 0, count)
      } catch (raised: unknown) {
        const code = (raised as { code?: unknown } | null)?.code
        if (code !== 'EAGAIN') {
          return ''
        }
      }
    }
  },

  writeOutput: (value: string): boolean => {
    terminalWriteSync(1, value)
    return true
  },
}
