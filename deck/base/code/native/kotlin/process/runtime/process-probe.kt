// Whether another process is there (@term/base process/probe, item 1780): kill(2) with signal 0 of the C library over
// the JDK's Foreign Function & Memory API, its errno captured by the linker (Linker.Option.captureCallState), since
// ProcessHandle reads a process that has ended but is not reaped as gone where kill(2) does not. A refusal with EPERM
// (1 on macOS and Linux) is a process this one may not signal, which is there. Fully qualified (no top-level imports)
// so the file can be prepended as a runtime prelude. Reached only through the public process/probe API, which hands
// only an id from 1 to the Int range.
object processProbe {
    // kill(2) with errno captured, or none on a JDK or a system without it
    val kill: java.lang.invoke.MethodHandle? by kotlin.lazy {
        try {
            val linker = java.lang.foreign.Linker.nativeLinker()
            val symbol = linker.defaultLookup().find("kill")
            val int = java.lang.foreign.ValueLayout.JAVA_INT
            val capture = java.lang.foreign.Linker.Option.captureCallState("errno")
            if (symbol.isPresent) linker.downcallHandle(symbol.get(), java.lang.foreign.FunctionDescriptor.of(int, int, int), capture) else null
        } catch (problem: Throwable) {
            null
        }
    }

    fun alive(id: Long): Boolean {
        val handle = kill ?: return false
        return try {
            java.lang.foreign.Arena.ofConfined().use { arena ->
                val layout = java.lang.foreign.Linker.Option.captureStateLayout()
                val state = arena.allocate(layout)
                val answer = handle.invokeWithArguments(state, id.toInt(), 0) as Int
                if (answer == 0) {
                    true
                } else {
                    val at = layout.byteOffset(java.lang.foreign.MemoryLayout.PathElement.groupElement("errno"))
                    state.get(java.lang.foreign.ValueLayout.JAVA_INT, at) == 1
                }
            }
        } catch (problem: Throwable) {
            false
        }
    }
}
