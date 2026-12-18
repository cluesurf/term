// Contiguous typed-array and BLAS/FFT kernels for Kotlin. Reached only through the public float/array API.
object floatArray {
    fun makeFloat64(length: Long): Any = DoubleArray(length.toInt())

    fun fromListFloat64(values: List<Double>): Any = values.toDoubleArray()

    fun toListFloat64(dock: Any): MutableList<Double> =
        (dock as DoubleArray).toMutableList()

    fun lengthFloat64(dock: Any): Long =
        (dock as DoubleArray).size.toLong()

    fun getFloat64(dock: Any, index: Long): Double =
        (dock as DoubleArray)[index.toInt()]

    fun setFloat64(dock: Any, index: Long, value: Double) {
        (dock as DoubleArray)[index.toInt()] = value
    }

    fun makeInt32(length: Long): Any = IntArray(length.toInt())

    fun fromListInt32(values: List<Long>): Any =
        IntArray(values.size) { values[it].toInt() }

    fun toListInt32(dock: Any): MutableList<Long> =
        (dock as IntArray).map { it.toLong() }.toMutableList()

    fun lengthInt32(dock: Any): Long =
        (dock as IntArray).size.toLong()

    fun getInt32(dock: Any, index: Long): Long =
        (dock as IntArray)[index.toInt()].toLong()

    fun setInt32(dock: Any, index: Long, value: Long) {
        (dock as IntArray)[index.toInt()] = value.toInt()
    }

    fun dotFloat64(left: List<Double>, right: List<Double>): Double {
        val count = minOf(left.size, right.size)
        var sum0 = 0.0
        var sum1 = 0.0
        var sum2 = 0.0
        var sum3 = 0.0
        var index = 0
        while (index + 4 <= count) {
            sum0 = Math.fma(left[index], right[index], sum0)
            sum1 = Math.fma(left[index + 1], right[index + 1], sum1)
            sum2 = Math.fma(left[index + 2], right[index + 2], sum2)
            sum3 = Math.fma(left[index + 3], right[index + 3], sum3)
            index += 4
        }
        var total = (sum0 + sum1) + (sum2 + sum3)
        while (index < count) {
            total = Math.fma(left[index], right[index], total)
            index += 1
        }
        return total
    }

    fun gemmFloat64(
        left: List<Double>,
        right: List<Double>,
        leftRows: Long,
        innerSize: Long,
        rightColumns: Long,
    ): MutableList<Double> {
        val m = leftRows.toInt()
        val k = innerSize.toInt()
        val n = rightColumns.toInt()
        if (m <= 0 || n <= 0) {
            return mutableListOf()
        }
        val a = left.toDoubleArray()
        val b = right.toDoubleArray()
        val c = DoubleArray(m * n)
        var rowBlock = 0
        while (rowBlock < m) {
            val rowEnd = minOf(rowBlock + 32, m)
            var innerBlock = 0
            while (innerBlock < k) {
                val innerEnd = minOf(innerBlock + 32, k)
                var colBlock = 0
                while (colBlock < n) {
                    val colEnd = minOf(colBlock + 32, n)
                    for (row in rowBlock until rowEnd) {
                        val aRow = row * k
                        val cRow = row * n
                        for (inner in innerBlock until innerEnd) {
                            val aVal = a[aRow + inner]
                            if (aVal != 0.0) {
                                val bRow = inner * n
                                for (col in colBlock until colEnd) {
                                    c[cRow + col] = Math.fma(aVal, b[bRow + col], c[cRow + col])
                                }
                            }
                        }
                    }
                    colBlock += 32
                }
                innerBlock += 32
            }
            rowBlock += 32
        }
        return c.toMutableList()
    }

    fun gemvFloat64(
        values: List<Double>,
        vector: List<Double>,
        rows: Long,
        columns: Long,
    ): MutableList<Double> {
        val rowCount = rows.toInt()
        val colCount = columns.toInt()
        val output = ArrayList<Double>(rowCount)
        for (row in 0 until rowCount) {
            val rowOffset = row * colCount
            var sum0 = 0.0
            var sum1 = 0.0
            var sum2 = 0.0
            var sum3 = 0.0
            var col = 0
            while (col + 4 <= colCount) {
                sum0 = Math.fma(values[rowOffset + col], vector[col], sum0)
                sum1 = Math.fma(values[rowOffset + col + 1], vector[col + 1], sum1)
                sum2 = Math.fma(values[rowOffset + col + 2], vector[col + 2], sum2)
                sum3 = Math.fma(values[rowOffset + col + 3], vector[col + 3], sum3)
                col += 4
            }
            var total = (sum0 + sum1) + (sum2 + sum3)
            while (col < colCount) {
                total = Math.fma(values[rowOffset + col], vector[col], total)
                col += 1
            }
            output.add(total)
        }
        return output
    }

    fun fftFloat64(realDock: Any, imaginaryDock: Any, isInverse: Boolean) {
        val real = realDock as DoubleArray
        val imag = imaginaryDock as DoubleArray
        val count = minOf(real.size, imag.size)
        var j = 0
        for (i in 1 until count) {
            var bit = count shr 1
            while ((j and bit) != 0) {
                j = j xor bit
                bit = bit shr 1
            }
            j = j xor bit
            if (i < j) {
                val tmpReal = real[i]
                real[i] = real[j]
                real[j] = tmpReal
                val tmpImag = imag[i]
                imag[i] = imag[j]
                imag[j] = tmpImag
            }
        }
        val sign = if (isInverse) 1.0 else -1.0
        var size = 2
        while (size <= count) {
            val half = size shr 1
            val angle = sign * (2.0 * Math.PI / size.toDouble())
            val stepReal = Math.cos(angle)
            val stepImag = Math.sin(angle)
            var start = 0
            while (start < count) {
                var twiddleReal = 1.0
                var twiddleImag = 0.0
                for (offset in 0 until half) {
                    val even = start + offset
                    val odd = even + half
                    val evenReal = real[even]
                    val evenImag = imag[even]
                    val oddReal = real[odd]
                    val oddImag = imag[odd]
                    val prodReal = oddReal * twiddleReal - oddImag * twiddleImag
                    val prodImag = oddReal * twiddleImag + oddImag * twiddleReal
                    real[odd] = evenReal - prodReal
                    imag[odd] = evenImag - prodImag
                    real[even] = evenReal + prodReal
                    imag[even] = evenImag + prodImag
                    val nextReal = twiddleReal * stepReal - twiddleImag * stepImag
                    twiddleImag = twiddleReal * stepImag + twiddleImag * stepReal
                    twiddleReal = nextReal
                }
                start += size
            }
            size = size shl 1
        }
        if (isInverse && count > 0) {
            val scale = 1.0 / count.toDouble()
            for (i in 0 until count) {
                real[i] *= scale
                imag[i] *= scale
            }
        }
    }
}
