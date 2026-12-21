// Contiguous typed-array storage primitives for Kotlin. Reached only through the public float/array API.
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
}
