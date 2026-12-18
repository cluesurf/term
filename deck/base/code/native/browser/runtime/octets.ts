// Raw byte buffers over the Web platform. The currency value is a Uint8Array.
// Uses precomputed lookup tables for hex, chunked base64 encoding (no call-stack overflow
// above 65 KB), strict cross-backend validation, clamped slicing, single-allocation join,
// and a geometric ByteBuilder.
type SeedByteBuilder = {
  buffer: Uint8Array
  length: number
}

const octets = (() => {
  const utf8Encoder = new TextEncoder()
  const utf8Decoder = new TextDecoder('utf-8', { fatal: false, ignoreBOM: true })
  const utf8StrictDecoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

  const hexByteTable: string[] = new Array(256)
  for (let i = 0; i < 256; i++) {
    hexByteTable[i] = i.toString(16).padStart(2, '0')
  }

  const hexDecodeTable = new Uint8Array(128).fill(255)
  for (let i = 0; i < 10; i++) {
    hexDecodeTable[48 + i] = i
  }
  for (let i = 0; i < 6; i++) {
    hexDecodeTable[65 + i] = 10 + i
    hexDecodeTable[97 + i] = 10 + i
  }

  const base64Table = new Uint8Array(128).fill(255)
  const base64Alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  for (let i = 0; i < base64Alphabet.length; i++) {
    base64Table[base64Alphabet.charCodeAt(i)] = i
  }

  const isValidHex = (text: string): boolean => {
    const len = text.length
    if ((len & 1) !== 0) {
      return false
    }
    for (let i = 0; i < len; i++) {
      const code = text.charCodeAt(i)
      if (code >= 128 || hexDecodeTable[code] === 255) {
        return false
      }
    }
    return true
  }

  const isValidBase64 = (text: string): boolean => {
    const len = text.length
    if (len === 0) {
      return true
    }
    if ((len & 3) !== 0) {
      return false
    }
    let pad = 0
    if (text.charCodeAt(len - 1) === 61) {
      pad = 1
      if (text.charCodeAt(len - 2) === 61) {
        pad = 2
      }
    }
    const dataEnd = len - pad
    for (let i = 0; i < dataEnd; i++) {
      const code = text.charCodeAt(i)
      if (code >= 128 || base64Table[code] === 255) {
        return false
      }
    }
    if (pad === 2) {
      const v1 = base64Table[text.charCodeAt(len - 3)]!
      if ((v1 & 0x0f) !== 0) {
        return false
      }
    } else if (pad === 1) {
      const v2 = base64Table[text.charCodeAt(len - 2)]!
      if ((v2 & 0x03) !== 0) {
        return false
      }
    }
    return true
  }

  const tryDecodeUtf8 = (value: Uint8Array): string | null => {
    try {
      return utf8StrictDecoder.decode(value)
    } catch {
      return null
    }
  }

  const isValidText = (value: Uint8Array): boolean => tryDecodeUtf8(value) !== null

  const tryFromHex = (text: string): Uint8Array | null => {
    const len = text.length
    if (len === 0) {
      return new Uint8Array(0)
    }
    if (!isValidHex(text)) {
      return null
    }
    const out = new Uint8Array(len >> 1)
    for (let i = 0; i < out.length; i++) {
      const hi = hexDecodeTable[text.charCodeAt(i * 2)]!
      const lo = hexDecodeTable[text.charCodeAt(i * 2 + 1)]!
      out[i] = (hi << 4) | lo
    }
    return out
  }

  const tryFromBase64 = (text: string): Uint8Array | null => {
    if (text.length === 0) {
      return new Uint8Array(0)
    }
    if (!isValidBase64(text)) {
      return null
    }
    try {
      const raw = atob(text)
      const out = new Uint8Array(raw.length)
      for (let i = 0; i < raw.length; i++) {
        out[i] = raw.charCodeAt(i)
      }
      return out
    } catch {
      return null
    }
  }

  const ensureCapacity = (handle: SeedByteBuilder, additional: number): void => {
    if (additional <= 0) {
      return
    }
    const needed = handle.length + additional
    if (needed <= handle.buffer.length) {
      return
    }
    let capacity = handle.buffer.length < 256 ? 256 : handle.buffer.length
    while (capacity < needed) {
      capacity *= 2
    }
    const grown = new Uint8Array(capacity)
    grown.set(handle.buffer.subarray(0, handle.length), 0)
    handle.buffer = grown
  }

  return {
    fromText: (text: string): Uint8Array => utf8Encoder.encode(text),

    toText: (value: Uint8Array): string => utf8Decoder.decode(value),

    isValidText,

    tryDecodeUtf8,

    toHex: (value: Uint8Array): string => {
      const parts: string[] = new Array(value.length)
      for (let i = 0; i < value.length; i++) {
        parts[i] = hexByteTable[value[i]!]!
      }
      return parts.join('')
    },

    fromHex: (text: string): Uint8Array => tryFromHex(text) ?? new Uint8Array(0),

    tryFromHex,

    isValidHex,

    toBase64: (value: Uint8Array): string => {
      if (value.length === 0) {
        return ''
      }
      const chunkSize = 8192
      const parts: string[] = []
      for (let offset = 0; offset < value.length; offset += chunkSize) {
        const slice = value.subarray(offset, Math.min(offset + chunkSize, value.length))
        parts.push(String.fromCharCode.apply(null, slice as unknown as number[]))
      }
      return btoa(parts.join(''))
    },

    fromBase64: (text: string): Uint8Array => tryFromBase64(text) ?? new Uint8Array(0),

    tryFromBase64,

    isValidBase64,

    length: (value: Uint8Array): number => value.length,

    concat: (left: Uint8Array, right: Uint8Array): Uint8Array => {
      const out = new Uint8Array(left.length + right.length)
      out.set(left, 0)
      out.set(right, left.length)
      return out
    },

    join: (chunks: Uint8Array[]): Uint8Array => {
      let total = 0
      for (let i = 0; i < chunks.length; i++) {
        total += chunks[i]!.length
      }
      const out = new Uint8Array(total)
      let offset = 0
      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i]!
        out.set(chunk, offset)
        offset += chunk.length
      }
      return out
    },

    slice: (value: Uint8Array, start: number, end: number): Uint8Array => {
      const len = value.length
      const lo = start < 0 ? 0 : start > len ? len : Math.trunc(start)
      const hi = end < lo ? lo : end > len ? len : Math.trunc(end)
      return value.slice(lo, hi)
    },

    builderMake: (): SeedByteBuilder => ({
      buffer: new Uint8Array(256),
      length: 0,
    }),

    builderReserve: (handle: SeedByteBuilder, additional: number): void => {
      ensureCapacity(handle, Math.trunc(additional))
    },

    builderAppend: (handle: SeedByteBuilder, chunk: Uint8Array): void => {
      ensureCapacity(handle, chunk.length)
      handle.buffer.set(chunk, handle.length)
      handle.length += chunk.length
    },

    builderAppendByte: (handle: SeedByteBuilder, byte: number): void => {
      ensureCapacity(handle, 1)
      handle.buffer[handle.length] = byte & 0xff
      handle.length += 1
    },

    builderSetByte: (
      handle: SeedByteBuilder,
      offset: number,
      byte: number,
    ): void => {
      const index = Math.trunc(offset)
      if (index >= 0 && index < handle.length) {
        handle.buffer[index] = byte & 0xff
      }
    },

    builderAppendText: (handle: SeedByteBuilder, text: string): void => {
      if (text.length === 0) {
        return
      }
      const encoded = utf8Encoder.encode(text)
      ensureCapacity(handle, encoded.length)
      handle.buffer.set(encoded, handle.length)
      handle.length += encoded.length
    },

    builderLength: (handle: SeedByteBuilder): number => handle.length,

    builderClear: (handle: SeedByteBuilder): void => {
      handle.length = 0
    },

    builderFinish: (handle: SeedByteBuilder): Uint8Array =>
      handle.buffer.slice(0, handle.length),

    tryDecodeTextBox: (value: Uint8Array): string | null =>
      tryDecodeUtf8(value),

    tryFromHexBox: (text: string): Uint8Array | null => tryFromHex(text),

    tryFromBase64Box: (text: string): Uint8Array | null =>
      tryFromBase64(text),

    tryIsPresent: (value: unknown): boolean =>
      value !== null && value !== undefined,

    tryAsText: (value: unknown): string => String(value),

    tryAsBytes: (value: unknown): Uint8Array =>
      value instanceof Uint8Array ? value : new Uint8Array(0),

    allocate: (count: number): Uint8Array =>
      new Uint8Array(Math.max(0, Math.trunc(count))),

    byteAt: (value: Uint8Array, index: number): number => {
      const at = Math.trunc(index)
      return at >= 0 && at < value.length ? value[at]! : -1
    },

    toByteList: (value: Uint8Array): number[] => Array.from(value),

    fromByteList: (values: number[]): Uint8Array =>
      Uint8Array.from(values, (item) => item & 255),

    utf8ByteLength: (value: string): number => {
      const units = value.length
      let bytes = 0
      for (let index = 0; index < units; index++) {
        const code = value.charCodeAt(index)
        if (code < 0x80) {
          bytes += 1
        } else if (code < 0x800) {
          bytes += 2
        } else if (code >= 0xd800 && code <= 0xdbff && index + 1 < units) {
          const next = value.charCodeAt(index + 1)
          if (next >= 0xdc00 && next <= 0xdfff) {
            bytes += 4
            index++
          } else {
            bytes += 3
          }
        } else {
          bytes += 3
        }
      }
      return bytes
    },
  }
})()
