// A FACE (term-cli-in-term-0115, INTEGRATE @term/deck): deck/deck/code/oci/release.ts's exports, with
// their shapes, answered by deck/deck/code/oci/toolchain-release.tree.
// The logic is Term; this file only converts shapes for TypeScript callers.
// The original is kept byte for byte at deck/term/deck/term/tmp/retired/make/deck-oci-release.
import * as port from '@term/deck/code/oci/toolchain-release'
import {
  lift,
  liftAsync,
  portTransport,
  type OciTransport,
} from './transport'
import type { Keypair } from '../object/sign'
import type { OciRoute } from './client'

const p = port as unknown as Record<
  string,
  (...args: unknown[]) => unknown
>

type Maybe<T> = { form: 'some'; value: T } | { form: 'none' }

function boxed<T>(value: T | undefined): Maybe<T> {
  return value === undefined ? { form: 'none' } : { form: 'some', value }
}

function unboxed<T>(found: Maybe<T>): T | undefined {
  return found.form === 'some' ? found.value : undefined
}

export const RELEASE_ARTIFACT_TYPE = p.releaseArtifactType!() as string
export const RELEASE_CONFIG_MEDIA_TYPE =
  p.releaseConfigMediaType!() as string
export const RELEASE_LAYER_MEDIA_TYPE =
  p.releaseLayerMediaType!() as string
export const RELEASE_PLATFORMS = Object.fromEntries(
  p.releasePlatforms!() as Map<string, { os: string; architecture: string }>,
) as Record<string, { os: string; architecture: string }>

export type ReleaseConfig = {
  v: 1
  package: string
  version: string
  platform: string
  layer: string
  key: string
  sig: string
}
export type ReleaseEntry = {
  platform: string
  manifest: string
  size: number
}

type Published = {
  index: string
  entries: (ReleaseEntry & { layer: string })[]
}
type Read = { config: ReleaseConfig; layer: string; size: number }
type Listed = { digest: string; platforms: string[] } | undefined

export const releaseRoute = (input: {
  package: string
  env?: NodeJS.ProcessEnv
}): OciRoute =>
  lift(() => p.releaseRoute!(input.package, boxed(input.env)) as OciRoute)

export const releaseStatement = (input: {
  package: string
  version: string
  platform: string
  layer: string
}): string =>
  p.releaseStatement!(
    input.package,
    input.version,
    input.platform,
    input.layer,
  ) as string

export const currentPlatform = (): string | undefined =>
  unboxed(p.currentPlatform!() as Maybe<string>)

export const verifyReleaseConfig = (input: {
  config: ReleaseConfig
  package: string
  version: string
  platform: string
  layer: string
}): void =>
  lift(
    () =>
      p.verifyReleaseConfig!(
        input.config,
        input.package,
        input.version,
        input.platform,
        input.layer,
      ) as void,
  )

export const publishRelease = (input: {
  transport: OciTransport
  repository: string
  package: string
  version: string
  payloads: { platform: string; bytes: Buffer }[]
  keypair: Keypair
  annotations?: Record<string, string>
  log?: (message: string) => void
}): Promise<Published> =>
  liftAsync(
    () =>
      p.publishRelease!(
        portTransport(input.transport),
        input.repository,
        input.package,
        input.version,
        input.payloads,
        input.keypair,
        boxed(input.annotations),
        boxed(input.log),
      ) as Promise<Published>,
  )

export const readReleaseIndex = (input: {
  transport: OciTransport
  repository: string
  version: string
}): Promise<Listed> =>
  liftAsync(async () =>
    unboxed(
      (await p.readReleaseIndex!(
        portTransport(input.transport),
        input.repository,
        input.version,
      )) as Maybe<NonNullable<Listed>>,
    ),
  )

export const readRelease = (input: {
  transport: OciTransport
  repository: string
  package: string
  version: string
  platform: string
}): Promise<Read> =>
  liftAsync(
    () =>
      p.readRelease!(
        portTransport(input.transport),
        input.repository,
        input.package,
        input.version,
        input.platform,
      ) as Promise<Read>,
  )
