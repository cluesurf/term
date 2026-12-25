// Browser subprocess runner (explicit unavailable error). Reached only through @fate/base/process/run.
type BrowserRunResult = { code: number; output: string; error: string; signal: number }
const unavailable: BrowserRunResult = { code: -1, output: '', error: 'subprocess is not available in the browser', signal: 0 }
const runner = {
  run: async (
    _command: string,
    _argumentList: string[],
    _directory: string,
    _environment: Map<string, string> | undefined,
    _limit: number,
    _group: boolean,
    _clearEnvironment: boolean = false,
  ): Promise<BrowserRunResult> => unavailable,
  attached: async (
    _command: string,
    _argumentList: string[],
    _directory: string,
    _environment: Map<string, string> | undefined,
    _limit: number,
    _clearEnvironment: boolean = false,
  ): Promise<number> => -1,
  withInput: async (
    _command: string,
    _argumentList: string[],
    _input: string,
    _directory: string,
    _environment: Map<string, string> | undefined,
    _limit: number,
    _group: boolean,
    _clearEnvironment: boolean = false,
  ): Promise<BrowserRunResult> => unavailable,
}
