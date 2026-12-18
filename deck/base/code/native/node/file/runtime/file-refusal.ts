// Node file refusal extraction helper. Extracts POSIX error code, syscall step,
// host text, and optional error path from a thrown Node `node:fs` error.
// Reached only through Node file native modules.
type FileRefusalErrorLike = {
  code?: unknown
  syscall?: unknown
  path?: unknown
}

const fileRefusal = {
  code: (problem: unknown): string => {
    const candidate = (problem as FileRefusalErrorLike | null)?.code
    return typeof candidate === 'string' && candidate !== ''
      ? candidate
      : '?'
  },

  step: (problem: unknown): string => {
    const candidate = (problem as FileRefusalErrorLike | null)?.syscall
    return typeof candidate === 'string' ? candidate : ''
  },

  text: (problem: unknown): string =>
    problem instanceof Error ? problem.message : String(problem),

  path: (problem: unknown): string => {
    const candidate = (problem as FileRefusalErrorLike | null)?.path
    return typeof candidate === 'string' ? candidate : ''
  },

  extract: (problem: unknown): Array<string> => [
    fileRefusal.code(problem),
    fileRefusal.step(problem),
    fileRefusal.text(problem),
  ],
}
