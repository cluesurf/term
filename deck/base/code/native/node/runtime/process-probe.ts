// Process liveness probe over Node.js: `process.kill(id, 0)` succeeds for a reachable process, throws
// `EPERM` for an existing process this one may not signal, and throws `ESRCH` when no process has that id.
// Reached only through the public process/probe API, which rules out non-process ids beforehand.
const processProbe = {
  alive: (id: number): boolean => {
    try {
      process.kill(id, 0)
      return true
    } catch (problem: unknown) {
      return (
        typeof problem === 'object' &&
        problem !== null &&
        (problem as { code?: unknown }).code === 'EPERM'
      )
    }
  },
}
