// A FACE (term-cli-in-term-0115, INTEGRATE @term/deck): deck/deck/code/oci/auth.ts's exports, with
// their shapes, answered by deck/deck/code/oci/registry-credentials.tree.
// The logic is Term; this file only converts shapes for TypeScript callers.
// The original is kept byte for byte at deck/term/deck/term/tmp/retired/make/deck-oci-auth.
//
// The port's env and home are need-false maybes (decision 176 rule 1): handed boxed, an env as the hash of its text
// values, and left out (undefined) where the caller left them out. Its none answer is JSON null, read here as the
// original's undefined (decision 153), and parseChallenge takes the empty text for a missing header (item
// term-self-host-001-1537).
import * as port from '@term/deck/code/oci/registry-credentials'

const p = port as unknown as Record<
  string,
  (...args: unknown[]) => unknown
>

export type OciCredentials =
  | { kind: 'basic'; username: string; password: string }
  | { kind: 'identity'; token: string }
export type Challenge = {
  scheme: 'bearer' | 'basic'
  realm?: string
  service?: string
  scope?: string
}

const some = <T>(value: T | undefined) =>
  value === undefined ? undefined : { form: 'some', value }

export const credentialsFor = async (input: {
  host: string
  env?: NodeJS.ProcessEnv
  home?: string
}): Promise<OciCredentials | undefined> => {
  const env =
    input.env === undefined
      ? undefined
      : new Map(
          Object.entries(input.env).filter(
            (entry): entry is [string, string] =>
              typeof entry[1] === 'string',
          ),
        )
  const found = await p.credentialsFor!(input.host, some(env), some(input.home))
  return (found ?? undefined) as OciCredentials | undefined
}

export const parseChallenge = (
  header: string | null,
): Challenge | undefined =>
  (p.parseChallenge!(header ?? '') ?? undefined) as Challenge | undefined

export const basicHeader = (credentials: {
  username: string
  password: string
}): string => p.basicHeader!(credentials) as string
