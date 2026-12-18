// Browser stub for synchronous filesystem atomic writes (browsers do not expose synchronous POSIX fsync or rename).
const systemAtomic = {
  writeAndSyncFile: (_targetPath: string, _rawBytes: Uint8Array): string =>
    'synchronous atomic file writes are not supported in browser environments',

  readFileBytes: (_targetPath: string): Uint8Array => new Uint8Array(0),

  pathExists: (_targetPath: string): boolean => false,

  renamePath: (_sourcePath: string, _targetPath: string): string =>
    'synchronous atomic file rename is not supported in browser environments',

  fsyncDirectory: (_directoryPath: string): boolean => false,

  unlinkQuiet: (_targetPath: string): void => {},
}
