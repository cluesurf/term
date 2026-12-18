// IEEE 754 64-bit and 32-bit big-endian float byte codecs and single-precision exactness check over the browser.
const float64 = {
  toBytes: (value: number): Uint8Array => {
    const buffer = new Uint8Array(8)
    new DataView(buffer.buffer).setFloat64(0, value, false)
    return buffer
  },

  fromBytes: (value: Uint8Array): number =>
    new DataView(value.buffer, value.byteOffset, 8).getFloat64(0, false),

  toSingleBytes: (value: number): Uint8Array => {
    const buffer = new Uint8Array(4)
    new DataView(buffer.buffer).setFloat32(0, value, false)
    return buffer
  },

  fromSingleBytes: (value: Uint8Array): number =>
    new DataView(value.buffer, value.byteOffset, 4).getFloat32(0, false),

  fitsSingle: (value: number): boolean => Math.fround(value) === value,
}
