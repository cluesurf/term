// Node blocking subprocess runner over `node:child_process` `spawnSync`.
// Reached only through `@fate/base/process/run-wait`.
import { spawnSync as waitRunnerSpawnSync } from 'node:child_process'
import { constants as waitRunnerOsConstants } from 'node:os'

type WaitRunnerResult = {
  code: number
  output: Uint8Array
  error: Uint8Array
  signal: number
}

const waitRunner = {
  run: (
    command: string,
    argumentList: Array<string>,
    input: string,
    directory: string,
    environment: Map<string, string> | undefined,
  ): WaitRunnerResult => {
    const addedEnvironment = Object.fromEntries(
      environment ?? new Map<string, string>(),
    )
    const said = waitRunnerSpawnSync(command, argumentList, {
      input,
      cwd: directory === '' ? undefined : directory,
      env: { ...process.env, ...addedEnvironment },
      maxBuffer: Infinity,
      stdio: 'pipe',
    })

    if (said.error !== undefined) {
      const errorCode =
        (said.error as { code?: string }).code ?? 'UNKNOWN'
      return {
        code: -1,
        output: new Uint8Array(0),
        error: new TextEncoder().encode(`spawn ${command} ${errorCode}`),
        signal: 0,
      }
    }

    const signalTable = waitRunnerOsConstants.signals as Record<
      string,
      number
    >
    const signalNumber =
      said.signal === null ? 0 : (signalTable[said.signal] ?? 0)
    const statusCode =
      signalNumber > 0 ? 128 + signalNumber : (said.status ?? 0)

    return {
      code: statusCode,
      output: new Uint8Array(said.stdout ?? new Uint8Array(0)),
      error: new Uint8Array(said.stderr ?? new Uint8Array(0)),
      signal: signalNumber,
    }
  },
}
