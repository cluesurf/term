// Thin browser host field/identity shim for `@fate/base/error`.
// Cause navigation and label formatting run in pure Term (`@fate/base/error/inspect`).
const error = {
  readExceptionFlow: (raised: unknown): string[] => {
    const record = raised as { flow?: unknown } | null | undefined
    return Array.isArray(record?.flow)
      ? record.flow.map((entry: unknown) => String(entry))
      : []
  },
  exceptionSite: (raised: unknown): unknown =>
    (raised as { site?: unknown } | null | undefined)?.site ?? null,
  exceptionBase: (raised: unknown): unknown =>
    (raised as { base?: unknown } | null | undefined)?.base ?? null,
  causeSame: (left: unknown, right: unknown): boolean => left === right,
  causeFallback: (value: unknown): string => String(value),
}
