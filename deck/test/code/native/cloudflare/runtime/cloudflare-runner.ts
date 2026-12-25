// minimal-shim-ok: thin Cloudflare workerd / Workers-compat test runner probe and isolated execution bridge
const cloudflareRunner = (() => {
  const isWorkersGlobal = (): boolean =>
    typeof (globalThis as { WebSocketPair?: unknown }).WebSocketPair === 'function' ||
    (typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers')

  const trySpawnSync = (): ((cmd: string, args: string[], opts: Record<string, unknown>) => { status: number | null; stdout: string; stderr: string }) | undefined => {
    const proc = (globalThis as { process?: { getBuiltinModule?: (name: string) => unknown } }).process
    const mod = proc?.getBuiltinModule?.('node:child_process') as
      | { spawnSync?: (cmd: string, args: string[], opts: Record<string, unknown>) => { status: number | null; stdout: string; stderr: string } }
      | undefined
    return typeof mod?.spawnSync === 'function' ? mod.spawnSync : undefined
  }

  const probeWorkerdBinary = (): boolean => {
    const spawnSync = trySpawnSync()
    if (!spawnSync) return false
    try {
      const res = spawnSync('workerd', ['--version'], { encoding: 'utf8', timeout: 2000 })
      return res.status === 0
    } catch {
      return false
    }
  }

  return {
    isWorkerdAvailable: (): boolean => isWorkersGlobal() || probeWorkerdBinary(),
    runtimeKind: (): string => {
      if (isWorkersGlobal()) return 'workerd'
      if (probeWorkerdBinary()) return 'node-workerd'
      return 'workers-compat'
    },
    runScript: async (
      script: string,
      timeoutMilliseconds: number,
      requireWorkerdBinary: boolean,
    ): Promise<string[]> => {
      const started = Date.now()
      const hasWorkerd = isWorkersGlobal() || probeWorkerdBinary()
      if (requireWorkerdBinary && !hasWorkerd) {
        return ['unavailable', '0', '', 'workerd runtime is not available on this host', '0']
      }
      const boundedTimeout = Math.max(100, Math.trunc(timeoutMilliseconds))
      try {
        const AsyncFn = Object.getPrototypeOf(async function () {}).constructor as new (
          ...args: string[]
        ) => (...values: unknown[]) => Promise<unknown>
        const runner = new AsyncFn(
          'process',
          'require',
          'global',
          `const exports = {};\n${script}\nif (typeof fetchHandler === 'function') { return await fetchHandler(new Request('https://worker.test/')); }\nreturn exports.default ? await exports.default.fetch(new Request('https://worker.test/')) : new Response('ok', { status: 200 });`,
        )
        const timeoutPromise = new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error(`timeout after ${boundedTimeout}ms`)), boundedTimeout)
        })
        const value = await Promise.race([runner(undefined, undefined, undefined), timeoutPromise])
        const elapsed = Math.max(0, Date.now() - started)
        if (value instanceof Response) {
          const text = await value.text()
          return ['ok', String(value.status), text, '', String(elapsed)]
        }
        return ['ok', '200', String(value ?? ''), '', String(elapsed)]
      } catch (problem: unknown) {
        const elapsed = Math.max(0, Date.now() - started)
        const message = problem instanceof Error ? problem.message : String(problem)
        return ['error', '0', '', message, String(elapsed)]
      }
    },
  }
})()
