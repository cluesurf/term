// A FACE (term-cli-in-term-0115, INTEGRATE @term/deck): the exports deck/deck/code/fetch.ts had, with
// their shapes, answered by deck/deck/code/package/registry-fetching.tree.
// The logic is Term; this file only converts shapes for TypeScript callers.
import type { Code, FetchConfig } from '@term/deck/code/form'
import * as port from '@term/deck/code/package/registry-fetching'
import { refused, refusedNow } from './grammars'
import { code } from './manifest'

// a package's metadata as the port reads it (registry-fetching.tree's registry-meta: the versions in the registry's
// order and each one's version meta), handed back to the port as it is (term-self-host-001-1516)
export type RegistryMeta = Parameters<typeof port.getVersionList>[0]

// the routes as the port holds them: a hash, from the caller's object (or a Map a port handed on). Every face that
// hands a port a fetch config reads it through this (term-self-host-001-1402)
export function portFetchConfig(config: FetchConfig): unknown {
  const routes = config.scopeRegistries as unknown

  return {
    ...config,
    scopeRegistries:
      routes instanceof Map
        ? routes
        : new Map(
            Object.entries((routes as Record<string, string>) ?? {}),
          ),
  }
}

export function makeDefaultFetchConfig(): FetchConfig {
  const config = port.makeDefaultFetchConfig() as {
    scopeRegistries: Map<string, string>
  }

  return {
    ...config,
    scopeRegistries: Object.fromEntries(config.scopeRegistries),
  } as FetchConfig
}

export async function fetchPackageMeta(input: {
  name: string
  config: FetchConfig
}): Promise<RegistryMeta> {
  return (await refused(() =>
    port.fetchPackageMeta(input.name, portFetchConfig(input.config) as never),
  )) as RegistryMeta
}

export async function fetchTarball(input: {
  url: string
  config: FetchConfig
}): Promise<Buffer> {
  return (await refused(() =>
    port.fetchTarball(input.url, portFetchConfig(input.config) as never),
  )) as Buffer
}

export function getVersionList(input: { meta: RegistryMeta }): Code[] {
  return (
    refusedNow(() => port.getVersionList(input.meta)) as never[]
  ).map(c => code(c))
}

export function getVersionMeta(input: {
  meta: RegistryMeta
  code: string
}):
  | {
      tarball: string
      integrity: string
      shasum: string
      dependencies: Record<string, string>
    }
  | undefined {
  const found = port.getVersionMeta(input.meta, input.code) as {
    form: string
    value?: {
      tarball: string
      integrity: string
      shasum: string
      dependencies: Map<string, string>
    }
  }

  return found.form === 'some'
    ? {
        ...found.value!,
        dependencies: Object.fromEntries(found.value!.dependencies),
      }
    : undefined
}

export function clearMetaCache(): void {
  port.clearMetaCache()
}
