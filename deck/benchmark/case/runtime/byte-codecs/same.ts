// Byte codec round-trip benchmark over 64 KiB buffers.
// Mirrors deck/benchmark/case/runtime/byte-codecs/term.term using Node Uint8Array / Buffer / TextEncoder / TextDecoder.

const MODULUS = 1000000007
const encoder = new TextEncoder()
const decoder = new TextDecoder()

function countRunes(input: string): number {
  const units = input.length
  let count = 0
  for (let index = 0; index < units; index++) {
    const code = input.charCodeAt(index)
    if (code >= 0xd800 && code <= 0xdbff && index + 1 < units) {
      const next = input.charCodeAt(index + 1)
      if (next >= 0xdc00 && next <= 0xdfff) {
        index++
      }
    }
    count++
  }
  return count
}

function buildBinaryPayload(): Uint8Array {
  const chunks: Uint8Array[] = []
  let totalLength = 0

  for (let chunkIndex = 0; chunkIndex < 64; chunkIndex++) {
    const chunk = new Uint8Array(1024)
    for (let offset = 0; offset < 1024; offset++) {
      chunk[offset] = (chunkIndex * 131 + offset * 17 + 29) % 256
    }
    chunks.push(chunk)
    totalLength += chunk.byteLength
  }

  const joined = new Uint8Array(totalLength)
  let cursor = 0
  for (const chunk of chunks) {
    joined.set(chunk, cursor)
    cursor += chunk.byteLength
  }
  return joined
}

function buildUtf8Document(): string {
  const parts: string[] = []
  const sample = 'Hello café नमस्ते བཀྲ་ཤིས 𝄞🚀\n'
  for (let lineIndex = 0; lineIndex < 1058; lineIndex++) {
    parts.push(sample)
  }
  return parts.join('')
}

function toHex(value: Uint8Array): string {
  return Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString('hex')
}

function fromHex(text: string): Uint8Array {
  const buffer = Buffer.from(text, 'hex')
  return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength)
}

function toBase64(value: Uint8Array): string {
  return Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString('base64')
}

function fromBase64(text: string): Uint8Array {
  const buffer = Buffer.from(text, 'base64')
  return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength)
}

function run(size: number): string {
  const payload = buildBinaryPayload()
  const utf8Source = buildUtf8Document()
  let checksum = 0
  let totalEncodedBytes = 0

  for (let round = 0; round < size; round++) {
    const hexText = toHex(payload)
    const fromHexBytes = fromHex(hexText)
    const base64Text = toBase64(fromHexBytes)
    const decodedBytes = fromBase64(base64Text)

    const encodedUtf8 = encoder.encode(utf8Source)
    const restoredUtf8 = decoder.decode(encodedUtf8)
    const reencodedUtf8 = encoder.encode(restoredUtf8)
    const slicedUtf8 = reencodedUtf8.slice(128, 65000)

    const windowStart = (round * 997) % 65504
    const windowBytes = decodedBytes.slice(windowStart, windowStart + 32)

    for (let sampleIndex = 0; sampleIndex < windowBytes.length; sampleIndex++) {
      checksum = (checksum * 131 + windowBytes[sampleIndex]) % MODULUS
    }

    const roundMetric =
      fromHexBytes.byteLength +
      decodedBytes.byteLength +
      slicedUtf8.byteLength +
      countRunes(restoredUtf8)
    checksum = (checksum * 31 + roundMetric) % MODULUS
    totalEncodedBytes += decodedBytes.byteLength
  }

  return `${totalEncodedBytes}:${checksum}`
}

const size = Number(process.argv[2] ?? 40)
console.log(run(size))
