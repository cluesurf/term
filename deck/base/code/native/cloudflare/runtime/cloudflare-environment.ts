// Cloudflare Workers environment, virtual working directory, and ECMA-402 locale shim.
// Reached only through `@fate/base/native/cloudflare/environment*`.
// Never touches browser `localStorage` or `location.pathname`.
const cloudflareEnvironment = (() => {
  const isolateVariables = new Map<string, string>()
  const deletedVariables = new Set<string>()
  let virtualDirectory = '/'

  const processEnv = (): Record<string, string | undefined> | undefined => {
    const runtimeProcess = (
      globalThis as { process?: { env?: Record<string, string | undefined> } }
    ).process
    return runtimeProcess?.env
  }

  return {
    currentDirectory: (): string => virtualDirectory,

    setDirectory: (path: string): void => {
      virtualDirectory = path.length > 0 ? path : '/'
    },

    knownPath: (_kind: string): string => '/',

    getVariable: (name: string): string => {
      if (deletedVariables.has(name)) {
        return ''
      }
      if (isolateVariables.has(name)) {
        return isolateVariables.get(name) ?? ''
      }
      const env = processEnv()
      const value = env?.[name]
      return typeof value === 'string' ? value : ''
    },

    setVariable: (name: string, value: string): void => {
      deletedVariables.delete(name)
      isolateVariables.set(name, value)
    },

    removeVariable: (name: string): void => {
      isolateVariables.delete(name)
      deletedVariables.add(name)
    },

    hasVariable: (name: string): boolean => {
      if (deletedVariables.has(name)) {
        return false
      }
      if (isolateVariables.has(name)) {
        return true
      }
      const env = processEnv()
      return env !== undefined && typeof env[name] === 'string'
    },

    listVariables: (): Map<string, string> => {
      const merged = new Map<string, string>()
      const env = processEnv()
      if (env) {
        for (const [key, value] of Object.entries(env)) {
          if (typeof value === 'string' && !deletedVariables.has(key)) {
            merged.set(key, value)
          }
        }
      }
      for (const [key, value] of isolateVariables.entries()) {
        merged.set(key, value)
      }
      return merged
    },

    localeTag: (): string => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().locale || 'en-US'
      } catch {
        return 'en-US'
      }
    },

    localeTimezone: (): string => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
      } catch {
        return 'UTC'
      }
    },

    knownLocales: (): string[] => {
      try {
        const tag = Intl.DateTimeFormat().resolvedOptions().locale || 'en-US'
        return [tag]
      } catch {
        return ['en-US']
      }
    },
  }
})()
