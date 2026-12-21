// Cloudflare Workers structured exception inspection and cause-chain traversal shim.
// Reached only through `@term/base/native/cloudflare/error`.
const cloudflareError = {
  readExceptionFlow: (raised: unknown): string[] => {
    const record = raised as { flow?: unknown } | null | undefined
    return Array.isArray(record?.flow)
      ? record.flow.map((entry: unknown) => String(entry))
      : []
  },

  exceptionSite: (raised: unknown): unknown => {
    const record = raised as { site?: unknown } | null | undefined
    return record?.site ?? null
  },

  exceptionBase: (raised: unknown): unknown => {
    const record = raised as { base?: unknown } | null | undefined
    return record?.base ?? null
  },

  causePresent: (value: unknown): boolean => {
    if (value === undefined || value === null) {
      return false
    }
    if (typeof value === 'object') {
      const tagged = value as { form?: unknown; kind?: unknown }
      if (tagged.form === 'none' || tagged.kind === 'none') {
        return false
      }
    }
    return true
  },

  causeIsSome: (value: unknown): boolean => {
    if (typeof value !== 'object' || value === null) {
      return false
    }
    const tagged = value as { form?: unknown; kind?: unknown }
    return tagged.form === 'some' || tagged.kind === 'some'
  },

  causeNext: (value: unknown): unknown => {
    if (typeof value !== 'object' || value === null) {
      return null
    }
    const record = value as {
      form?: unknown
      kind?: unknown
      value?: unknown
      base?: unknown
    }
    if (record.form === 'some' || record.kind === 'some') {
      return record.value
    }
    return record.base ?? null
  },

  causeSame: (left: unknown, right: unknown): boolean => left === right,

  causeLabel: (value: unknown): string => {
    if (typeof value === 'string') {
      return value
    }
    if (typeof value === 'object' && value !== null) {
      const record = value as {
        form?: unknown
        note?: unknown
        message?: unknown
      }
      const formText = typeof record.form === 'string' ? record.form : ''
      const noteText =
        typeof record.note === 'string'
          ? record.note
          : typeof record.message === 'string'
            ? record.message
            : ''
      if (formText !== '' && noteText !== '') {
        return formText + ': ' + noteText
      }
      if (noteText !== '') {
        return noteText
      }
      if (formText !== '') {
        return formText
      }
      return String(value)
    }
    return String(value)
  },
}
