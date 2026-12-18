// Terminal stubs for the browser host (no TTY or process environment).
const terminal = {
  isTerminal: (): boolean => false,

  isErrorTerminal: (): boolean => false,

  hasEnvironment: (): boolean => false,

  setRaw: (_on: boolean): boolean => false,

  columns: (): number => 80,

  rows: (): number => 24,

  readInput: (): string => '',

  writeOutput: (_value: string): boolean => false,
}
