// Cloudflare Workers terminal runtime shim (headless edge runtime with no TTY).
// Reached only through `@term/base/native/cloudflare/terminal`.
const cloudflareTerminal = {
  isTerminal: (): boolean => false,

  isErrorTerminal: (): boolean => false,

  hasEnvironment: (): boolean => false,

  setRaw: (_on: boolean): boolean => false,

  columns: (): number => 80,

  rows: (): number => 24,

  readInput: (): string => '',

  writeOutput: (_value: string): boolean => false,
}
