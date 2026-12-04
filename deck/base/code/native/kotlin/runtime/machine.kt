// Machine facts for kotlin. The platform and architecture are named as node's `os.platform()` and `os.arch()` name
// them (the JVM says `Mac OS X`, `aarch64`, `amd64`), so a program branches on one set of names. The processor, memory
// and kernel facts are read where libuv reads them for node (sysctl on macOS, /proc on Linux), so every backend answers
// node's values. Reached only through the public machine API.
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

    // the one-minute load average as node's `os.loadavg()[0]` answers it: the JVM reads getloadavg(3), as libuv does.
    // 0 where the system keeps none (the JVM answers below 0 there)
    fun loadAverage(): Double {
        val load = try {
            java.lang.management.ManagementFactory.getOperatingSystemMXBean().systemLoadAverage
        } catch (problem: Throwable) {
            -1.0
        }
        return if (load < 0.0) 0.0 else load
    }

    // the first processor's model as node's `os.cpus()[0].model` answers it: libuv reads sysctl
    // machdep.cpu.brand_string on macOS and the first `model name` line of /proc/cpuinfo on Linux. `unknown` when the
    // system names none
    fun processorModel(): String {
        val model = if (platform() == "darwin") sysctlText("machdep.cpu.brand_string")
        else if (platform() == "linux") procField("/proc/cpuinfo", "model name")
        else null
        return if (model.isNullOrEmpty()) "unknown" else model
    }

    // the physical memory in bytes as node's `os.totalmem()` answers it: libuv reads sysctl hw.memsize on macOS and
    // /proc/meminfo's MemTotal (kibibytes) on Linux, never the JVM's own figure, which a container's limit lowers. 0
    // when the system will not answer
    fun totalMemory(): Long {
        if (platform() == "darwin") return sysctlLong("hw.memsize") ?: 0L
        if (platform() == "linux") {
            val kibibytes = procField("/proc/meminfo", "MemTotal")?.split(" ")?.firstOrNull()?.toLongOrNull()
            return if (kibibytes == null) 0L else kibibytes * 1024L
        }
        return 0L
    }

    // the kernel's name as node's `os.type()` answers it, uname(2)'s sysname: what macOS's uname reads from sysctl
    // kern.ostype and Linux's from /proc/sys/kernel/ostype, never the JVM's os.name (`Mac OS X`). `Windows_NT` on
    // Windows, as libuv names it
    fun kernelName(): String =
        if (platform() == "darwin") sysctlText("kern.ostype") ?: ""
        else if (platform() == "linux") procText("/proc/sys/kernel/ostype")
        else "Windows_NT"

    // the kernel's release as node's `os.release()` answers it, uname(2)'s release: sysctl kern.osrelease on macOS,
    // /proc/sys/kernel/osrelease on Linux, never the JVM's os.version (the macOS product version, `15.4`)
    fun kernelRelease(): String =
        if (platform() == "darwin") sysctlText("kern.osrelease") ?: ""
        else if (platform() == "linux") procText("/proc/sys/kernel/osrelease")
        else ""

    // sysctlbyname(3) of the C library over java.lang.foreign, looked up as gethostname is, or none
    val sysctlbyname: java.lang.invoke.MethodHandle? by kotlin.lazy {
        try {
            val linker = java.lang.foreign.Linker.nativeLinker()
            val symbol = linker.defaultLookup().find("sysctlbyname")
            val descriptor = java.lang.foreign.FunctionDescriptor.of(
                java.lang.foreign.ValueLayout.JAVA_INT,
                java.lang.foreign.ValueLayout.ADDRESS,
                java.lang.foreign.ValueLayout.ADDRESS,
                java.lang.foreign.ValueLayout.ADDRESS,
                java.lang.foreign.ValueLayout.ADDRESS,
                java.lang.foreign.ValueLayout.JAVA_LONG,
            )
            if (symbol.isPresent) linker.downcallHandle(symbol.get(), descriptor) else null
        } catch (problem: Throwable) {
            null
        }
    }

    // a sysctl's bytes: the length first, then the value
    fun sysctlBytes(name: String): ByteArray? {
        val handle = sysctlbyname ?: return null
        val arena = java.lang.foreign.Arena.ofConfined()
        try {
            val key = arena.allocateFrom(name)
            val length = arena.allocate(java.lang.foreign.ValueLayout.JAVA_LONG)
            val none = java.lang.foreign.MemorySegment.NULL
            if ((handle.invokeWithArguments(key, none, length, none, 0L) as Int) != 0) return null
            val size = length.get(java.lang.foreign.ValueLayout.JAVA_LONG, 0L)
            if (size <= 0L) return null
            val buffer = arena.allocate(size)
            if ((handle.invokeWithArguments(key, buffer, length, none, 0L) as Int) != 0) return null
            val read = length.get(java.lang.foreign.ValueLayout.JAVA_LONG, 0L)
            return buffer.asSlice(0L, read).toArray(java.lang.foreign.ValueLayout.JAVA_BYTE)
        } catch (problem: Throwable) {
            return null
        } finally {
            arena.close()
        }
    }

    // a sysctl text, its closing NUL dropped
    fun sysctlText(name: String): String? {
        val bytes = sysctlBytes(name) ?: return null
        val end = bytes.indexOf(0.toByte()).let { if (it < 0) bytes.size else it }
        return String(bytes, 0, end, Charsets.UTF_8).trim()
    }

    // a sysctl's 64-bit number, in the machine's byte order
    fun sysctlLong(name: String): Long? {
        val bytes = sysctlBytes(name) ?: return null
        if (bytes.size != 8) return null
        return java.nio.ByteBuffer.wrap(bytes).order(java.nio.ByteOrder.nativeOrder()).getLong()
    }

    // a whole /proc file, trimmed, or empty when it cannot be read
    fun procText(path: String): String =
        try {
            java.io.File(path).readText().trim()
        } catch (problem: Throwable) {
            ""
        }

    // the value of the first `<key> : <value>` line of a /proc file whose key is `key`
    fun procField(path: String, key: String): String? {
        val text = try {
            java.io.File(path).readText()
        } catch (problem: Throwable) {
            return null
        }
        for (line in text.lineSequence()) {
            val colon = line.indexOf(':')
            if (colon < 0) continue
            if (line.substring(0, colon).trim() == key) return line.substring(colon + 1).trim()
        }
        return null
    }
}
