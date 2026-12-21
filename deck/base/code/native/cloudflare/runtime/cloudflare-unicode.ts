// Cloudflare Workers Unicode scalar counting, UTF-8 byte counting, normalization, and scalar conversion.
// Reached only through `@term/base/native/cloudflare/unicode`.
const cloudflareUnicode = {
  runeCount: (value: string): number => {
    const units = value.length
    let count = 0
    for (let index = 0; index < units; index++) {
      const code = value.charCodeAt(index)
      if (code >= 0xd800 && code <= 0xdbff && index + 1 < units) {
        const next = value.charCodeAt(index + 1)
        if (next >= 0xdc00 && next <= 0xdfff) {
          index++
        }
      }
      count++
    }
    return count
  },

  byteCount: (value: string): number => {
    const units = value.length
    let total = 0
    for (let index = 0; index < units; index++) {
      const code = value.charCodeAt(index)
      if (code <= 0x7f) {
        total += 1
      } else if (code <= 0x7ff) {
        total += 2
      } else if (code >= 0xd800 && code <= 0xdbff && index + 1 < units) {
        const next = value.charCodeAt(index + 1)
        if (next >= 0xdc00 && next <= 0xdfff) {
          total += 4
          index++
        } else {
          total += 3
        }
      } else {
        total += 3
      }
    }
    return total
  },

  toNfc: (value: string): string => value.normalize('NFC'),

  toNfd: (value: string): string => value.normalize('NFD'),

  toNfkc: (value: string): string => value.normalize('NFKC'),

  toNfkd: (value: string): string => value.normalize('NFKD'),

  toRunes: (value: string): number[] => {
    const units = value.length
    const out: number[] = []
    for (let index = 0; index < units; index++) {
      const code = value.codePointAt(index)!
      out.push(code)
      if (code > 0xffff) {
        index++
      }
    }
    return out
  },

  runeToText: (code: number): string => {
    if (!Number.isInteger(code) || code < 0 || code > 0x10ffff) {
      return ''
    }
    if (code >= 0xd800 && code <= 0xdfff) {
      return '\uFFFD'
    }
    return String.fromCodePoint(code)
  },
}
