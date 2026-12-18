// Portable 128-bit SIMD runtime over Browser (Float32Array / Float64Array / Int32Array / Uint8Array).
// Reached only through the public `@term/base/simd` API.
const simd = {
  f32x4Splat: (value: number): Float32Array => {
    const out = new Float32Array(4)
    out.fill(value)
    return out
  },
  f32x4FromLanes: (
    lane0: number,
    lane1: number,
    lane2: number,
    lane3: number,
  ): Float32Array => new Float32Array([lane0, lane1, lane2, lane3]),
  f32x4Lane: (vector: Float32Array, index: number): number =>
    index >= 0 && index < 4 ? vector[index]! : 0,
  f32x4WithLane: (
    vector: Float32Array,
    index: number,
    value: number,
  ): Float32Array => {
    const out = new Float32Array(vector)
    if (index >= 0 && index < 4) out[index] = value
    return out
  },
  f32x4Add: (left: Float32Array, right: Float32Array): Float32Array =>
    new Float32Array([
      left[0]! + right[0]!,
      left[1]! + right[1]!,
      left[2]! + right[2]!,
      left[3]! + right[3]!,
    ]),
  f32x4Subtract: (left: Float32Array, right: Float32Array): Float32Array =>
    new Float32Array([
      left[0]! - right[0]!,
      left[1]! - right[1]!,
      left[2]! - right[2]!,
      left[3]! - right[3]!,
    ]),
  f32x4Multiply: (left: Float32Array, right: Float32Array): Float32Array =>
    new Float32Array([
      left[0]! * right[0]!,
      left[1]! * right[1]!,
      left[2]! * right[2]!,
      left[3]! * right[3]!,
    ]),
  f32x4Divide: (left: Float32Array, right: Float32Array): Float32Array =>
    new Float32Array([
      left[0]! / right[0]!,
      left[1]! / right[1]!,
      left[2]! / right[2]!,
      left[3]! / right[3]!,
    ]),
  f32x4FusedMultiplyAdd: (
    left: Float32Array,
    factor: Float32Array,
    addend: Float32Array,
  ): Float32Array =>
    new Float32Array([
      Math.fround(left[0]! * factor[0]! + addend[0]!),
      Math.fround(left[1]! * factor[1]! + addend[1]!),
      Math.fround(left[2]! * factor[2]! + addend[2]!),
      Math.fround(left[3]! * factor[3]! + addend[3]!),
    ]),
  f32x4Minimum: (left: Float32Array, right: Float32Array): Float32Array =>
    new Float32Array([
      Math.min(left[0]!, right[0]!),
      Math.min(left[1]!, right[1]!),
      Math.min(left[2]!, right[2]!),
      Math.min(left[3]!, right[3]!),
    ]),
  f32x4Maximum: (left: Float32Array, right: Float32Array): Float32Array =>
    new Float32Array([
      Math.max(left[0]!, right[0]!),
      Math.max(left[1]!, right[1]!),
      Math.max(left[2]!, right[2]!),
      Math.max(left[3]!, right[3]!),
    ]),
  f32x4HorizontalSum: (vector: Float32Array): number =>
    Math.fround(
      Math.fround(vector[0]! + vector[1]!) + Math.fround(vector[2]! + vector[3]!),
    ),
  f32x4Dot: (left: Float32Array, right: Float32Array): number => {
    const p0 = Math.fround(left[0]! * right[0]!)
    const p1 = Math.fround(left[1]! * right[1]!)
    const p2 = Math.fround(left[2]! * right[2]!)
    const p3 = Math.fround(left[3]! * right[3]!)
    return Math.fround(Math.fround(p0 + p1) + Math.fround(p2 + p3))
  },
  f32x4EqualMask: (left: Float32Array, right: Float32Array): number => {
    let mask = 0
    for (let i = 0; i < 4; i++) if (left[i] === right[i]) mask |= 1 << i
    return mask
  },
  f32x4GreaterMask: (left: Float32Array, right: Float32Array): number => {
    let mask = 0
    for (let i = 0; i < 4; i++) if (left[i]! > right[i]!) mask |= 1 << i
    return mask
  },
  f32x4LessMask: (left: Float32Array, right: Float32Array): number => {
    let mask = 0
    for (let i = 0; i < 4; i++) if (left[i]! < right[i]!) mask |= 1 << i
    return mask
  },

  f64x2Splat: (value: number): Float64Array => new Float64Array([value, value]),
  f64x2FromLanes: (lane0: number, lane1: number): Float64Array =>
    new Float64Array([lane0, lane1]),
  f64x2Lane: (vector: Float64Array, index: number): number =>
    index >= 0 && index < 2 ? vector[index]! : 0,
  f64x2WithLane: (
    vector: Float64Array,
    index: number,
    value: number,
  ): Float64Array => {
    const out = new Float64Array(vector)
    if (index >= 0 && index < 2) out[index] = value
    return out
  },
  f64x2Add: (left: Float64Array, right: Float64Array): Float64Array =>
    new Float64Array([left[0]! + right[0]!, left[1]! + right[1]!]),
  f64x2Subtract: (left: Float64Array, right: Float64Array): Float64Array =>
    new Float64Array([left[0]! - right[0]!, left[1]! - right[1]!]),
  f64x2Multiply: (left: Float64Array, right: Float64Array): Float64Array =>
    new Float64Array([left[0]! * right[0]!, left[1]! * right[1]!]),
  f64x2Divide: (left: Float64Array, right: Float64Array): Float64Array =>
    new Float64Array([left[0]! / right[0]!, left[1]! / right[1]!]),
  f64x2FusedMultiplyAdd: (
    left: Float64Array,
    factor: Float64Array,
    addend: Float64Array,
  ): Float64Array =>
    new Float64Array([
      left[0]! * factor[0]! + addend[0]!,
      left[1]! * factor[1]! + addend[1]!,
    ]),
  f64x2Minimum: (left: Float64Array, right: Float64Array): Float64Array =>
    new Float64Array([
      Math.min(left[0]!, right[0]!),
      Math.min(left[1]!, right[1]!),
    ]),
  f64x2Maximum: (left: Float64Array, right: Float64Array): Float64Array =>
    new Float64Array([
      Math.max(left[0]!, right[0]!),
      Math.max(left[1]!, right[1]!),
    ]),
  f64x2HorizontalSum: (vector: Float64Array): number => vector[0]! + vector[1]!,
  f64x2Dot: (left: Float64Array, right: Float64Array): number =>
    left[0]! * right[0]! + left[1]! * right[1]!,
  f64x2EqualMask: (left: Float64Array, right: Float64Array): number =>
    (left[0] === right[0] ? 1 : 0) | (left[1] === right[1] ? 2 : 0),
  f64x2GreaterMask: (left: Float64Array, right: Float64Array): number =>
    (left[0]! > right[0]! ? 1 : 0) | (left[1]! > right[1]! ? 2 : 0),
  f64x2LessMask: (left: Float64Array, right: Float64Array): number =>
    (left[0]! < right[0]! ? 1 : 0) | (left[1]! < right[1]! ? 2 : 0),

  i32x4Splat: (value: number): Int32Array => {
    const out = new Int32Array(4)
    out.fill(value | 0)
    return out
  },
  i32x4FromLanes: (
    lane0: number,
    lane1: number,
    lane2: number,
    lane3: number,
  ): Int32Array => new Int32Array([lane0 | 0, lane1 | 0, lane2 | 0, lane3 | 0]),
  i32x4Lane: (vector: Int32Array, index: number): number =>
    index >= 0 && index < 4 ? vector[index]! : 0,
  i32x4WithLane: (
    vector: Int32Array,
    index: number,
    value: number,
  ): Int32Array => {
    const out = new Int32Array(vector)
    if (index >= 0 && index < 4) out[index] = value | 0
    return out
  },
  i32x4Add: (left: Int32Array, right: Int32Array): Int32Array =>
    new Int32Array([
      (left[0]! + right[0]!) | 0,
      (left[1]! + right[1]!) | 0,
      (left[2]! + right[2]!) | 0,
      (left[3]! + right[3]!) | 0,
    ]),
  i32x4Subtract: (left: Int32Array, right: Int32Array): Int32Array =>
    new Int32Array([
      (left[0]! - right[0]!) | 0,
      (left[1]! - right[1]!) | 0,
      (left[2]! - right[2]!) | 0,
      (left[3]! - right[3]!) | 0,
    ]),
  i32x4Multiply: (left: Int32Array, right: Int32Array): Int32Array =>
    new Int32Array([
      Math.imul(left[0]!, right[0]!),
      Math.imul(left[1]!, right[1]!),
      Math.imul(left[2]!, right[2]!),
      Math.imul(left[3]!, right[3]!),
    ]),
  i32x4Divide: (left: Int32Array, right: Int32Array): Int32Array => {
    const out = new Int32Array(4)
    for (let i = 0; i < 4; i++) {
      out[i] = right[i] === 0 ? 0 : Math.trunc(left[i]! / right[i]!) | 0
    }
    return out
  },
  i32x4FusedMultiplyAdd: (
    left: Int32Array,
    factor: Int32Array,
    addend: Int32Array,
  ): Int32Array =>
    new Int32Array([
      (Math.imul(left[0]!, factor[0]!) + addend[0]!) | 0,
      (Math.imul(left[1]!, factor[1]!) + addend[1]!) | 0,
      (Math.imul(left[2]!, factor[2]!) + addend[2]!) | 0,
      (Math.imul(left[3]!, factor[3]!) + addend[3]!) | 0,
    ]),
  i32x4Minimum: (left: Int32Array, right: Int32Array): Int32Array =>
    new Int32Array([
      Math.min(left[0]!, right[0]!),
      Math.min(left[1]!, right[1]!),
      Math.min(left[2]!, right[2]!),
      Math.min(left[3]!, right[3]!),
    ]),
  i32x4Maximum: (left: Int32Array, right: Int32Array): Int32Array =>
    new Int32Array([
      Math.max(left[0]!, right[0]!),
      Math.max(left[1]!, right[1]!),
      Math.max(left[2]!, right[2]!),
      Math.max(left[3]!, right[3]!),
    ]),
  i32x4HorizontalSum: (vector: Int32Array): number =>
    (((vector[0]! + vector[1]!) | 0) + ((vector[2]! + vector[3]!) | 0)) | 0,
  i32x4Dot: (left: Int32Array, right: Int32Array): number =>
    (((Math.imul(left[0]!, right[0]!) + Math.imul(left[1]!, right[1]!)) | 0) +
      ((Math.imul(left[2]!, right[2]!) + Math.imul(left[3]!, right[3]!)) | 0)) |
    0,
  i32x4BitAnd: (left: Int32Array, right: Int32Array): Int32Array =>
    new Int32Array([
      left[0]! & right[0]!,
      left[1]! & right[1]!,
      left[2]! & right[2]!,
      left[3]! & right[3]!,
    ]),
  i32x4BitOr: (left: Int32Array, right: Int32Array): Int32Array =>
    new Int32Array([
      left[0]! | right[0]!,
      left[1]! | right[1]!,
      left[2]! | right[2]!,
      left[3]! | right[3]!,
    ]),
  i32x4BitXor: (left: Int32Array, right: Int32Array): Int32Array =>
    new Int32Array([
      left[0]! ^ right[0]!,
      left[1]! ^ right[1]!,
      left[2]! ^ right[2]!,
      left[3]! ^ right[3]!,
    ]),
  i32x4BitNot: (vector: Int32Array): Int32Array =>
    new Int32Array([~vector[0]!, ~vector[1]!, ~vector[2]!, ~vector[3]!]),
  i32x4EqualMask: (left: Int32Array, right: Int32Array): number => {
    let mask = 0
    for (let i = 0; i < 4; i++) if (left[i] === right[i]) mask |= 1 << i
    return mask
  },
  i32x4GreaterMask: (left: Int32Array, right: Int32Array): number => {
    let mask = 0
    for (let i = 0; i < 4; i++) if (left[i]! > right[i]!) mask |= 1 << i
    return mask
  },
  i32x4LessMask: (left: Int32Array, right: Int32Array): number => {
    let mask = 0
    for (let i = 0; i < 4; i++) if (left[i]! < right[i]!) mask |= 1 << i
    return mask
  },

  u8x16Splat: (value: number): Uint8Array => {
    const out = new Uint8Array(16)
    out.fill(value & 255)
    return out
  },
  u8x16FromQuads: (
    quad0: number,
    quad1: number,
    quad2: number,
    quad3: number,
  ): Uint8Array =>
    new Uint8Array([
      quad0 & 255,
      (quad0 >>> 8) & 255,
      (quad0 >>> 16) & 255,
      (quad0 >>> 24) & 255,
      quad1 & 255,
      (quad1 >>> 8) & 255,
      (quad1 >>> 16) & 255,
      (quad1 >>> 24) & 255,
      quad2 & 255,
      (quad2 >>> 8) & 255,
      (quad2 >>> 16) & 255,
      (quad2 >>> 24) & 255,
      quad3 & 255,
      (quad3 >>> 8) & 255,
      (quad3 >>> 16) & 255,
      (quad3 >>> 24) & 255,
    ]),
  u8x16Lane: (vector: Uint8Array, index: number): number =>
    index >= 0 && index < 16 ? vector[index]! : 0,
  u8x16WithLane: (
    vector: Uint8Array,
    index: number,
    value: number,
  ): Uint8Array => {
    const out = new Uint8Array(vector)
    if (index >= 0 && index < 16) out[index] = value & 255
    return out
  },
  u8x16Add: (left: Uint8Array, right: Uint8Array): Uint8Array => {
    const out = new Uint8Array(16)
    for (let i = 0; i < 16; i++) out[i] = (left[i]! + right[i]!) & 255
    return out
  },
  u8x16Subtract: (left: Uint8Array, right: Uint8Array): Uint8Array => {
    const out = new Uint8Array(16)
    for (let i = 0; i < 16; i++) out[i] = (left[i]! - right[i]!) & 255
    return out
  },
  u8x16Multiply: (left: Uint8Array, right: Uint8Array): Uint8Array => {
    const out = new Uint8Array(16)
    for (let i = 0; i < 16; i++) out[i] = (left[i]! * right[i]!) & 255
    return out
  },
  u8x16Minimum: (left: Uint8Array, right: Uint8Array): Uint8Array => {
    const out = new Uint8Array(16)
    for (let i = 0; i < 16; i++) out[i] = Math.min(left[i]!, right[i]!)
    return out
  },
  u8x16Maximum: (left: Uint8Array, right: Uint8Array): Uint8Array => {
    const out = new Uint8Array(16)
    for (let i = 0; i < 16; i++) out[i] = Math.max(left[i]!, right[i]!)
    return out
  },
  u8x16HorizontalSum: (vector: Uint8Array): number => {
    let total = 0
    for (let i = 0; i < 16; i++) total += vector[i]!
    return total
  },
  u8x16BitAnd: (left: Uint8Array, right: Uint8Array): Uint8Array => {
    const out = new Uint8Array(16)
    for (let i = 0; i < 16; i++) out[i] = left[i]! & right[i]!
    return out
  },
  u8x16BitOr: (left: Uint8Array, right: Uint8Array): Uint8Array => {
    const out = new Uint8Array(16)
    for (let i = 0; i < 16; i++) out[i] = left[i]! | right[i]!
    return out
  },
  u8x16BitXor: (left: Uint8Array, right: Uint8Array): Uint8Array => {
    const out = new Uint8Array(16)
    for (let i = 0; i < 16; i++) out[i] = left[i]! ^ right[i]!
    return out
  },
  u8x16BitNot: (vector: Uint8Array): Uint8Array => {
    const out = new Uint8Array(16)
    for (let i = 0; i < 16; i++) out[i] = ~vector[i]! & 255
    return out
  },
  u8x16EqualMask: (left: Uint8Array, right: Uint8Array): number => {
    let mask = 0
    for (let i = 0; i < 16; i++) if (left[i] === right[i]) mask |= 1 << i
    return mask
  },
  u8x16GreaterMask: (left: Uint8Array, right: Uint8Array): number => {
    let mask = 0
    for (let i = 0; i < 16; i++) if (left[i]! > right[i]!) mask |= 1 << i
    return mask
  },
  u8x16LessMask: (left: Uint8Array, right: Uint8Array): number => {
    let mask = 0
    for (let i = 0; i < 16; i++) if (left[i]! < right[i]!) mask |= 1 << i
    return mask
  },
}
