// Atomic integer runtime over java.util.concurrent.atomic.AtomicLong. The opaque handle a seed atomic holds is the
// AtomicLong. Reached only through the public atomic API.
object atomic {
    fun make(initial: Long): java.util.concurrent.atomic.AtomicLong =
        java.util.concurrent.atomic.AtomicLong(initial)

    fun load(cell: java.util.concurrent.atomic.AtomicLong): Long = cell.get()

    fun store(cell: java.util.concurrent.atomic.AtomicLong, value: Long) {
        cell.set(value)
    }

    fun increase(cell: java.util.concurrent.atomic.AtomicLong, delta: Long): Long {
        while (true) {
            val current = cell.get()
            val next = java.lang.Math.addExact(current, delta)
            if (cell.compareAndSet(current, next)) {
                return next
            }
        }
    }

    fun swap(cell: java.util.concurrent.atomic.AtomicLong, value: Long): Long =
        cell.getAndSet(value)

    fun cas(cell: java.util.concurrent.atomic.AtomicLong, expected: Long, desired: Long): Long {
        val current = cell.get()
        if (current == expected) {
            cell.compareAndSet(expected, desired)
        }
        return current
    }

    fun makeI64(initial: String): java.util.concurrent.atomic.AtomicLong =
        make(initial.toLong())

    fun loadI64(cell: java.util.concurrent.atomic.AtomicLong): String =
        cell.get().toString()

    fun storeI64(cell: java.util.concurrent.atomic.AtomicLong, value: String) {
        cell.set(value.toLong())
    }

    fun increaseI64(cell: java.util.concurrent.atomic.AtomicLong, delta: String): String =
        increase(cell, delta.toLong()).toString()
}
