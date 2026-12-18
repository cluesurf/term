// Terminal TTY detection, raw mode, ioctl window size, and raw I/O over Kotlin.
object terminal {
    fun isTerminal(): Boolean = System.console() != null

    fun isErrorTerminal(): Boolean = System.console() != null

    fun hasEnvironment(): Boolean = true

    fun setRaw(on: Boolean): Boolean = try {
        val args = if (on) {
            kotlin.collections.listOf("stty", "raw", "-echo")
        } else {
            kotlin.collections.listOf("stty", "sane")
        }
        ProcessBuilder(args)
            .redirectInput(ProcessBuilder.Redirect.INHERIT)
            .start()
            .waitFor() == 0
    } catch (_: java.lang.Exception) {
        false
    }

    private fun readWindowDimension(offset: Long, fallback: Long): Long = try {
        val linker = java.lang.foreign.Linker.nativeLinker()
        val ioctl = linker.downcallHandle(
            linker.defaultLookup().find("ioctl").get(),
            java.lang.foreign.FunctionDescriptor.of(
                java.lang.foreign.ValueLayout.JAVA_INT,
                java.lang.foreign.ValueLayout.JAVA_INT,
                java.lang.foreign.ValueLayout.JAVA_LONG,
                java.lang.foreign.ValueLayout.ADDRESS,
            ),
            java.lang.foreign.Linker.Option.firstVariadicArg(2),
        )
        val size = java.lang.foreign.Arena.ofAuto().allocate(8L, 2L)
        val request = if (System.getProperty("os.name").startsWith("Mac")) 0x40087468L else 0x5413L
        val status = ioctl.invokeWithArguments(1, request, size) as Int
        val cells = size.get(java.lang.foreign.ValueLayout.JAVA_SHORT, offset).toInt() and 65535
        if (status == 0 && cells > 0) cells.toLong() else fallback
    } catch (_: kotlin.Throwable) {
        fallback
    }

    fun columns(): Long = readWindowDimension(2L, 80L)

    fun rows(): Long = readWindowDimension(0L, 24L)

    fun readInput(): String {
        val bytes = ByteArray(256)
        val count = System.`in`.read(bytes)
        return if (count > 0) String(bytes, 0, count, Charsets.UTF_8) else ""
    }

    fun writeOutput(value: String): Boolean {
        kotlin.io.print(value)
        System.out.flush()
        return true
    }
}
