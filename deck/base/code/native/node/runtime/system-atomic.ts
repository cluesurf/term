// Crash-safe atomic file write primitives over Node.js `node:fs` (exclusive staging create,
// write-all, fsync, atomic rename, directory fsync, and quiet unlink).
import * as systemAtomicNodeFs from 'node:fs'

const systemAtomic = {
  writeAndSyncFile: (targetPath: string, rawBytes: Uint8Array): string => {
    let descriptor = -1
    try {
      descriptor = systemAtomicNodeFs.openSync(targetPath, 'wx', 0o600)
      let written = 0
      while (written < rawBytes.length) {
        const count = systemAtomicNodeFs.writeSync(
          descriptor,
          rawBytes,
          written,
          rawBytes.length - written,
        )
        if (count <= 0) {
          throw new Error('short write while flushing atomic staging file')
        }
        written += count
      }
      systemAtomicNodeFs.fsyncSync(descriptor)
      return ''
    } catch (problem: unknown) {
      return problem instanceof Error ? problem.message : String(problem)
    } finally {
      if (descriptor >= 0) {
        try {
          systemAtomicNodeFs.closeSync(descriptor)
        } catch {
          // ignore close failure
        }
      }
    }
  },

  readFileBytes: (targetPath: string): Uint8Array => {
    try {
      return Uint8Array.from(systemAtomicNodeFs.readFileSync(targetPath))
    } catch {
      return new Uint8Array(0)
    }
  },

  pathExists: (targetPath: string): boolean =>
    systemAtomicNodeFs.existsSync(targetPath),

  renamePath: (sourcePath: string, targetPath: string): string => {
    try {
      systemAtomicNodeFs.renameSync(sourcePath, targetPath)
      return ''
    } catch (problem: unknown) {
      return problem instanceof Error ? problem.message : String(problem)
    }
  },

  fsyncDirectory: (directoryPath: string): boolean => {
    let descriptor = -1
    try {
      descriptor = systemAtomicNodeFs.openSync(directoryPath, 'r')
      systemAtomicNodeFs.fsyncSync(descriptor)
      return true
    } catch {
      return false
    } finally {
      if (descriptor >= 0) {
        try {
          systemAtomicNodeFs.closeSync(descriptor)
        } catch {
          // ignore close failure
        }
      }
    }
  },

  unlinkQuiet: (targetPath: string): void => {
    try {
      systemAtomicNodeFs.unlinkSync(targetPath)
    } catch {
      // best effort
    }
  },
}
