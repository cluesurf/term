// Whole-path sync file calls over node:fs with component-by-component O_NOFOLLOW | O_DIRECTORY
// confinement, raw binary dirfd I/O, and non-recursive unlink/rmdir. Fails closed without O_NOFOLLOW.
import * as blockingFs from 'node:fs'

type BlockingBytesRaw = { refusal: string; step: string; note: string; body: Uint8Array }
type BlockingStatRaw = { kind: string; size: number; changed: number; inode: number }

const blockingRefusal = (problem: unknown): Array<string> => {
  const err = problem as { code?: unknown; syscall?: unknown } | null
  const code = typeof err?.code === 'string' && err.code !== '' ? err.code : '?'
  const step = typeof err?.syscall === 'string' ? err.syscall : ''
  return [code, step, problem instanceof Error ? problem.message : String(problem)]
}

const blockingRefusedBytes = (problem: unknown): BlockingBytesRaw => {
  const [refusal, step, note] = blockingRefusal(problem)
  return { refusal: refusal ?? '?', step: step ?? '', note: note ?? '', body: new Uint8Array(0) }
}

const parseNoFollowFrame = (at: string): { op: string; root: string; rel: string } => {
  if (at.startsWith('\0')) {
    const parts = at.slice(1).split('\0')
    return { op: parts[0] ?? '', root: parts[1] ?? '', rel: parts[2] ?? '' }
  }
  if (at.startsWith('/')) return { op: 't', root: '/', rel: at.replace(/^\/+/, '') }
  return { op: 't', root: '.', rel: at }
}

const walkAnchoredDir = (
  root: string,
  rel: string,
  noFollow: number,
): { parentPath: string; leafPath: string; parentStat: blockingFs.Stats; fds: Array<number> } => {
  const segs = rel.split('/').filter((s) => s !== '' && s !== '.')
  if (!root || segs.length === 0) throw Object.assign(new Error('invalid confined path'), { code: 'EINVAL', syscall: 'open' })
  for (const seg of segs) {
    if (seg === '..' || seg.includes('\\') || seg.includes('\0')) {
      throw Object.assign(new Error('invalid path segment'), { code: 'EINVAL', syscall: 'open' })
    }
  }
  const dirFlag = typeof blockingFs.constants.O_DIRECTORY === 'number' ? blockingFs.constants.O_DIRECTORY : 0
  const fds: Array<number> = []
  try {
    let cur = root
    const rootFd = blockingFs.openSync(cur, blockingFs.constants.O_RDONLY | dirFlag)
    fds.push(rootFd)
    let parentStat = blockingFs.fstatSync(rootFd)
    if (!parentStat.isDirectory()) throw Object.assign(new Error('root is not a directory'), { code: 'ENOTDIR', syscall: 'open' })
    for (let i = 0; i < segs.length - 1; i++) {
      const nextPath = cur === '/' ? `/${segs[i]}` : `${cur}/${segs[i]}`
      const lstat = blockingFs.lstatSync(nextPath)
      if (lstat.isSymbolicLink()) throw Object.assign(new Error('ELOOP: intermediate symbolic link'), { code: 'ELOOP', syscall: 'open' })
      if (!lstat.isDirectory()) throw Object.assign(new Error('ENOTDIR: not a directory'), { code: 'ENOTDIR', syscall: 'open' })
      const fd = blockingFs.openSync(nextPath, blockingFs.constants.O_RDONLY | noFollow | dirFlag)
      fds.push(fd)
      const fstat = blockingFs.fstatSync(fd)
      if (!fstat.isDirectory() || fstat.dev !== lstat.dev || fstat.ino !== lstat.ino) {
        throw Object.assign(new Error('ELOOP: directory changed during traversal'), { code: 'ELOOP', syscall: 'open' })
      }
      cur = nextPath
      parentStat = fstat
    }
    const leaf = segs[segs.length - 1]
    return { parentPath: cur, leafPath: cur === '/' ? `/${leaf}` : `${cur}/${leaf}`, parentStat, fds }
  } catch (err) {
    for (const fd of fds) { try { blockingFs.closeSync(fd) } catch {} }
    throw err
  }
}

const verifyParentUnchanged = (parentPath: string, expected: blockingFs.Stats): void => {
  const now = blockingFs.lstatSync(parentPath)
  if (!now.isDirectory() || now.dev !== expected.dev || now.ino !== expected.ino) {
    throw Object.assign(new Error('ELOOP: parent directory swapped during operation'), { code: 'ELOOP', syscall: 'open' })
  }
}

const blocking = {
  readPath: (at: string): Array<string> => {
    try { return ['', '', '', blockingFs.readFileSync(at, 'utf8')] } catch (p: unknown) { return blockingRefusal(p) }
  },
  readBytesPath: (at: string): BlockingBytesRaw => {
    try { return { refusal: '', step: '', note: '', body: Uint8Array.from(blockingFs.readFileSync(at)) } }
    catch (p: unknown) { return blockingRefusedBytes(p) }
  },
  readInput: (): BlockingBytesRaw => {
    try { return { refusal: '', step: '', note: '', body: Uint8Array.from(blockingFs.readFileSync(0)) } }
    catch (p: unknown) { return blockingRefusedBytes(p) }
  },
  existsPath: (at: string): boolean => blockingFs.existsSync(at),
  statPath: (at: string): BlockingStatRaw => {
    const stats = blockingFs.statSync(at)
    const kind = stats.isDirectory() ? 'directory' : stats.isFile() ? 'file' : 'other'
    return { kind, size: stats.size, changed: stats.mtimeMs, inode: stats.ino }
  },
  listPath: (at: string): Array<string> => {
    let entries: Array<blockingFs.Dirent>
    try { entries = blockingFs.readdirSync(at, { withFileTypes: true }) } catch (p: unknown) { return blockingRefusal(p) }
    const out: Array<string> = ['', '', '']
    for (const e of entries) {
      out.push(e.name, e.isDirectory() ? 'directory' : e.isSymbolicLink() ? 'link' : e.isFile() ? 'file' : 'other')
    }
    return out
  },
  realPath: (at: string): string => blockingFs.realpathSync(at),
  kindPath: (at: string): string => {
    try {
      const own = blockingFs.lstatSync(at)
      return own.isSymbolicLink() ? 'link' : own.isDirectory() ? 'directory' : own.isFile() ? 'file' : 'other'
    } catch { return '' }
  },
  renamePath: (from: string, to: string): boolean => { try { blockingFs.renameSync(from, to); return true } catch { return false } },
  removeFolderPath: (at: string): boolean => { try { blockingFs.rmdirSync(at); return true } catch { return false } },
  linkPath: (target: string, at: string): boolean => { try { blockingFs.symlinkSync(target, at, 'junction'); return true } catch { return false } },
  writePath: (at: string, body: string): boolean => { try { blockingFs.writeFileSync(at, body); return true } catch { return false } },
  readLinkPath: (at: string): string => { try { return blockingFs.readlinkSync(at) } catch { return '' } },

  readNoFollowPath: (at: string): Array<string> => {
    if (at === '\0p\0') return ['', '', '', 'dirfd']
    const noFollow = typeof blockingFs.constants.O_NOFOLLOW === 'number' ? blockingFs.constants.O_NOFOLLOW : 0
    if (noFollow === 0) return ['ENOTSUP', 'open', 'O_NOFOLLOW is unavailable on this platform']
    const frame = parseNoFollowFrame(at)
    let fds: Array<number> = []
    let leafFd = -1
    try {
      const walked = walkAnchoredDir(frame.root, frame.rel, noFollow)
      fds = walked.fds
      leafFd = blockingFs.openSync(walked.leafPath, blockingFs.constants.O_RDONLY | noFollow)
      verifyParentUnchanged(walked.parentPath, walked.parentStat)
      const buf = blockingFs.readFileSync(leafFd)
      return ['', '', '', frame.op === 'b' ? buf.toString('base64') : buf.toString('utf8')]
    } catch (problem: unknown) {
      return blockingRefusal(problem)
    } finally {
      if (leafFd >= 0) { try { blockingFs.closeSync(leafFd) } catch {} }
      for (const fd of fds) { try { blockingFs.closeSync(fd) } catch {} }
    }
  },

  writeNoFollowPath: (at: string, body: string): Array<string> => {
    const noFollow = typeof blockingFs.constants.O_NOFOLLOW === 'number' ? blockingFs.constants.O_NOFOLLOW : 0
    if (noFollow === 0) return ['ENOTSUP', 'open', 'O_NOFOLLOW is unavailable on this platform']
    const frame = parseNoFollowFrame(at)
    let fds: Array<number> = []
    let leafFd = -1
    try {
      const walked = walkAnchoredDir(frame.root, frame.rel, noFollow)
      fds = walked.fds
      if (frame.op === 'u') {
        const ls = blockingFs.lstatSync(walked.leafPath)
        if (ls.isDirectory()) return ['EISDIR', 'unlink', 'target is a directory']
        verifyParentUnchanged(walked.parentPath, walked.parentStat)
        blockingFs.unlinkSync(walked.leafPath)
        return ['', '', '']
      }
      if (frame.op === 'd') {
        const ls = blockingFs.lstatSync(walked.leafPath)
        if (ls.isSymbolicLink()) return ['ELOOP', 'rmdir', 'symbolic link refused on rmdir']
        if (!ls.isDirectory()) return ['ENOTDIR', 'rmdir', 'target is not a directory']
        verifyParentUnchanged(walked.parentPath, walked.parentStat)
        blockingFs.rmdirSync(walked.leafPath)
        return ['', '', '']
      }
      const flags = blockingFs.constants.O_WRONLY | blockingFs.constants.O_CREAT | blockingFs.constants.O_TRUNC | noFollow
      leafFd = blockingFs.openSync(walked.leafPath, flags, 0o644)
      verifyParentUnchanged(walked.parentPath, walked.parentStat)
      if (frame.op === 'b') blockingFs.writeFileSync(leafFd, Buffer.from(body, 'base64'))
      else blockingFs.writeFileSync(leafFd, body, 'utf8')
      return ['', '', '']
    } catch (problem: unknown) {
      return blockingRefusal(problem)
    } finally {
      if (leafFd >= 0) { try { blockingFs.closeSync(leafFd) } catch {} }
      for (const fd of fds) { try { blockingFs.closeSync(fd) } catch {} }
    }
  },
}
