// Machine facts for kotlin. The platform and architecture are named as node's `os.platform()` and `os.arch()` name
// them (the JVM says `Mac OS X`, `aarch64`, `amd64`), so a program branches on one set of names. Reached only through
// the public machine API.
object machine {
    fun cores(): Long = Runtime.getRuntime().availableProcessors().toLong().coerceAtLeast(1L)

    fun platform(): String {
        val name = (System.getProperty("os.name") ?: "").lowercase()
        return if (name.contains("mac") || name.contains("darwin")) "darwin"
        else if (name.contains("win")) "win32"
        else "linux"
    }

    fun architecture(): String {
        val arch = (System.getProperty("os.arch") ?: "").lowercase()
        return if (arch == "aarch64" || arch == "arm64") "arm64"
        else if (arch == "amd64" || arch == "x86_64" || arch == "x64") "x64"
        else if (arch == "x86" || arch == "i386" || arch == "i686") "ia32"
        else arch
    }

    // the runtime running the program: `jvm`, a space, and the JVM's own `java.version` (`jvm 21.0.4`)
    fun runtime(): String = "jvm ${System.getProperty("java.version") ?: ""}".trimEnd()

    // gethostname(2) of the C library over the JDK's Foreign Function & Memory API (java.lang.foreign, final in JDK
    // 22), looked up as process/runtime/signal-sender.kt looks up kill(2), or none on a JDK or a system without it.
    // Never InetAddress.getLocalHost: it looks the name up, which can take seconds on macOS and answer another name
    val gethostname: java.lang.invoke.MethodHandle? by kotlin.lazy {
        try {
            val linker = java.lang.foreign.Linker.nativeLinker()
            val symbol = linker.defaultLookup().find("gethostname")
            val descriptor = java.lang.foreign.FunctionDescriptor.of(
                java.lang.foreign.ValueLayout.JAVA_INT,
                java.lang.foreign.ValueLayout.ADDRESS,
                java.lang.foreign.ValueLayout.JAVA_LONG,
            )
            if (symbol.isPresent) linker.downcallHandle(symbol.get(), descriptor) else null
        } catch (problem: Throwable) {
            null
        }
    }

    // the host name as node's `os.hostname()` answers it: gethostname(2). Windows names it in COMPUTERNAME, as libuv
    // reads it there
    fun hostname(): String {
        val handle = gethostname
        if (handle != null) {
            val arena = java.lang.foreign.Arena.ofConfined()
            try {
                // 256 holds any host name: POSIX caps it at HOST_NAME_MAX, 255 on macOS and 64 on Linux
                val buffer = arena.allocate(256L)
                if ((handle.invokeWithArguments(buffer, 256L) as Int) == 0) return buffer.getString(0L)
            } catch (problem: Throwable) {
            } finally {
                arena.close()
            }
        }
        return System.getenv("COMPUTERNAME") ?: ""
    }
}
