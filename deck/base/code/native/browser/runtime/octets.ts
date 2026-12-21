// Minimal raw byte buffer and host UTF-8 primitives over the Web platform.
const octets = (() => {
  const utf8Encoder = new TextEncoder()
  const utf8Decoder = new TextDecoder('utf-8', { fatal: false, ignoreBOM: true })
  const utf8StrictDecoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

  const tryDecodeUtf8 = (value: Uint8Array): string | null => {
    try {
      return utf8StrictDecoder.decode(value)
    } catch {
      return null
    }
  }

  return {
    fromText: (text: string): Uint8Array => utf8Encoder.encode(text),
    toText: (value: Uint8Array): string => utf8Decoder.decode(value),
    tryDecodeTextBox: (value: Uint8Array): string | null => tryDecodeUtf8(value),
    tryIsPresent: (value: unknown): boolean => value !== null && value !== undefined,
    tryAsText: (value: unknown): string => String(value),
    length: (value: Uint8Array): number => value.length,
    allocate: (count: number): Uint8Array =>
      new Uint8Array(Math.max(0, Math.trunc(count))),
    byteAt: (value: Uint8Array, index: number): number => {
      const at = Math.trunc(index)
      return at >= 0 && at < value.length ? value[at]! : -1
    },
    fromByteList: (values: number[]): Uint8Array =>
      Uint8Array.from(values, (item) => item & 255),
    utf8ByteLength: (value: string): number => utf8Encoder.encode(value).length,
  }
})()
