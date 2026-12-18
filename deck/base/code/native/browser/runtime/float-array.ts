// Contiguous typed-array and BLAS/FFT kernels for browser. Reached only through the public float/array API.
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

  dotFloat64: (left: number[], right: number[]): number => {
    const count = left.length < right.length ? left.length : right.length
    const limit = count - 3
    let sum0 = 0.0
    let sum1 = 0.0
    let sum2 = 0.0
    let sum3 = 0.0
    let index = 0
    for (; index < limit; index += 4) {
      sum0 += left[index]! * right[index]!
      sum1 += left[index + 1]! * right[index + 1]!
      sum2 += left[index + 2]! * right[index + 2]!
      sum3 += left[index + 3]! * right[index + 3]!
    }
    let total = sum0 + sum1 + (sum2 + sum3)
    for (; index < count; index++) {
      total += left[index]! * right[index]!
    }
    return total
  },

  gemmFloat64: (
    left: number[],
    right: number[],
    leftRows: number,
    innerSize: number,
    rightColumns: number,
  ): number[] => {
    if (leftRows <= 0 || rightColumns <= 0) {
      return []
    }
    const matrixA = Float64Array.from(left)
    const matrixB = Float64Array.from(right)
    const matrixC = new Float64Array(leftRows * rightColumns)
    for (let rowBlock = 0; rowBlock < leftRows; rowBlock += 32) {
      const rowEnd = rowBlock + 32 < leftRows ? rowBlock + 32 : leftRows
      for (let innerBlock = 0; innerBlock < innerSize; innerBlock += 32) {
        const innerEnd =
          innerBlock + 32 < innerSize ? innerBlock + 32 : innerSize
        for (let colBlock = 0; colBlock < rightColumns; colBlock += 32) {
          const colEnd =
            colBlock + 32 < rightColumns ? colBlock + 32 : rightColumns
          for (let row = rowBlock; row < rowEnd; row++) {
            const aRow = row * innerSize
            const cRow = row * rightColumns
            for (let inner = innerBlock; inner < innerEnd; inner++) {
              const aValue = matrixA[aRow + inner]!
              if (aValue !== 0.0) {
                const bRow = inner * rightColumns
                for (let col = colBlock; col < colEnd; col++) {
                  matrixC[cRow + col] =
                    matrixC[cRow + col]! + aValue * matrixB[bRow + col]!
                }
              }
            }
          }
        }
      }
    }
    return Array.from(matrixC)
  },

  gemvFloat64: (
    values: number[],
    vector: number[],
    rows: number,
    columns: number,
  ): number[] => {
    const output: number[] = new Array(rows)
    const limit = columns - 3
    for (let row = 0; row < rows; row++) {
      const rowOffset = row * columns
      let sum0 = 0.0
      let sum1 = 0.0
      let sum2 = 0.0
      let sum3 = 0.0
      let col = 0
      for (; col < limit; col += 4) {
        sum0 += values[rowOffset + col]! * vector[col]!
        sum1 += values[rowOffset + col + 1]! * vector[col + 1]!
        sum2 += values[rowOffset + col + 2]! * vector[col + 2]!
        sum3 += values[rowOffset + col + 3]! * vector[col + 3]!
      }
      let total = sum0 + sum1 + (sum2 + sum3)
      for (; col < columns; col++) {
        total += values[rowOffset + col]! * vector[col]!
      }
      output[row] = total
    }
    return output
  },

  fftFloat64: (
    realDock: unknown,
    imaginaryDock: unknown,
    isInverse: boolean,
  ): void => {
    const real = realDock as Float64Array
    const imag = imaginaryDock as Float64Array
    const count = real.length < imag.length ? real.length : imag.length
    for (let i = 1, j = 0; i < count; i++) {
      let bit = count >> 1
      while ((j & bit) !== 0) {
        j ^= bit
        bit >>= 1
      }
      j ^= bit
      if (i < j) {
        const tmpReal = real[i]!
        real[i] = real[j]!
        real[j] = tmpReal
        const tmpImag = imag[i]!
        imag[i] = imag[j]!
        imag[j] = tmpImag
      }
    }
    const sign = isInverse ? 1.0 : -1.0
    for (let size = 2; size <= count; size <<= 1) {
      const half = size >> 1
      const angle = sign * ((2.0 * Math.PI) / size)
      const stepReal = Math.cos(angle)
      const stepImag = Math.sin(angle)
      for (let start = 0; start < count; start += size) {
        let twiddleReal = 1.0
        let twiddleImag = 0.0
        for (let offset = 0; offset < half; offset++) {
          const even = start + offset
          const odd = even + half
          const evenReal = real[even]!
          const evenImag = imag[even]!
          const oddReal = real[odd]!
          const oddImag = imag[odd]!
          const prodReal = oddReal * twiddleReal - oddImag * twiddleImag
          const prodImag = oddReal * twiddleImag + oddImag * twiddleReal
          real[odd] = evenReal - prodReal
          imag[odd] = evenImag - prodImag
          real[even] = evenReal + prodReal
          imag[even] = evenImag + prodImag
          const nextReal = twiddleReal * stepReal - twiddleImag * stepImag
          twiddleImag = twiddleReal * stepImag + twiddleImag * stepReal
          twiddleReal = nextReal
        }
      }
    }
    if (isInverse && count > 0) {
      const scale = 1.0 / count
      for (let i = 0; i < count; i++) {
        real[i] = real[i]! * scale
        imag[i] = imag[i]! * scale
      }
    }
  },
}
