// Contiguous typed-array storage primitives for browser. Reached only through the public float/array API.
const floatArray = {
  makeFloat64: (length: number): unknown => new Float64Array(length),

  fromListFloat64: (values: number[]): unknown => Float64Array.from(values),

  toListFloat64: (dock: unknown): number[] => Array.from(dock as Float64Array),

  lengthFloat64: (dock: unknown): number => (dock as Float64Array).length,

  getFloat64: (dock: unknown, index: number): number =>
    (dock as Float64Array)[index]!,

  setFloat64: (dock: unknown, index: number, value: number): void => {
    ;(dock as Float64Array)[index] = value
  },

  makeInt32: (length: number): unknown => new Int32Array(length),

  fromListInt32: (values: number[]): unknown => Int32Array.from(values),

  toListInt32: (dock: unknown): number[] => Array.from(dock as Int32Array),

  lengthInt32: (dock: unknown): number => (dock as Int32Array).length,

  getInt32: (dock: unknown, index: number): number =>
    (dock as Int32Array)[index]!,

  setInt32: (dock: unknown, index: number, value: number): void => {
    ;(dock as Int32Array)[index] = value
  },
}
