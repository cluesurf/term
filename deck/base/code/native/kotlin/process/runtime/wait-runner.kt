// Blocking subprocess runner over the JDK's Foreign Function & Memory API (java.lang.foreign), calling posix_spawnp and
// waitpid of the C library, as process/run's runner.kt does and for its reason: the JVM's own Process folds a signal
// death into 128 plus the number, so with java.lang.ProcessBuilder a child a signal ended could not be told from an
// `exit` of that number. Here waitpid hands over the raw status: a death by signal n answers code 128+n and signal n,
// and `exit 143` answers code 143 and signal 0, as node, rust and swift do. MINIMUM JDK 22. The command runs to its
// end, both outputs read at the same time on two threads and `input` written on a third, then closed, all as raw
// octets. A start refused (a command or a directory that is not there) answers code -1 with node's words for it in
// `error`, `spawn <command> <code>`, the code the errno's name as libuv gives it (ruling 1705 3A). `environment` adds
// its entries over the inherited one, after what `set-variable` stored as `term.env.<NAME>` and removed as
// `term.env-removed.<NAME>`. Fully qualified (no top-level imports) so the file can be prepended as a runtime prelude.
// Reached only through the public process/run-wait API.
object waitRunner {
    fun environmentOf(added: Map<String, String>): Map<String, String> {
        val environment = LinkedHashMap<String, String>(System.getenv())
        for (key in System.getProperties().stringPropertyNames()) {
            if (key.startsWith("term.env-removed.")) {
                environment.remove(key.removePrefix("term.env-removed."))
            } else if (key.startsWith("term.env.")) {
                environment[key.removePrefix("term.env.")] = System.getProperty(key) ?: ""
            }
        }
        environment.putAll(added)
        return environment
    }

    // the C library's functions, looked up once
    class Native(
        val pipe: java.lang.invoke.MethodHandle,
        val read: java.lang.invoke.MethodHandle,
        val write: java.lang.invoke.MethodHandle,
        val close: java.lang.invoke.MethodHandle,
        val waitpid: java.lang.invoke.MethodHandle,
        val spawn: java.lang.invoke.MethodHandle,
        val actionsInit: java.lang.invoke.MethodHandle,
        val actionsDestroy: java.lang.invoke.MethodHandle,
        val adddup2: java.lang.invoke.MethodHandle,
        val addclose: java.lang.invoke.MethodHandle,
        val addchdir: java.lang.invoke.MethodHandle?,
    )

    val native: Native by kotlin.lazy {
        val feature = Runtime.version().feature()
        if (feature < 22) {
            throw IllegalStateException("term process run-wait needs JDK 22 or newer (the java.lang.foreign API), this is JDK " + feature)
        }
        val linker = java.lang.foreign.Linker.nativeLinker()
        val lookup = linker.defaultLookup()
        val int = java.lang.foreign.ValueLayout.JAVA_INT
        val long = java.lang.foreign.ValueLayout.JAVA_LONG
        val pointer = java.lang.foreign.ValueLayout.ADDRESS
        fun find(name: String, description: java.lang.foreign.FunctionDescriptor): java.lang.invoke.MethodHandle? {
            val symbol = lookup.find(name)
            return if (symbol.isPresent) linker.downcallHandle(symbol.get(), description) else null
        }
        fun need(name: String, description: java.lang.foreign.FunctionDescriptor): java.lang.invoke.MethodHandle {
            return find(name, description) ?: throw IllegalStateException("the C library has no " + name)
        }
        Native(
            need("pipe", java.lang.foreign.FunctionDescriptor.of(int, pointer)),
            need("read", java.lang.foreign.FunctionDescriptor.of(long, int, pointer, long)),
            need("write", java.lang.foreign.FunctionDescriptor.of(long, int, pointer, long)),
            need("close", java.lang.foreign.FunctionDescriptor.of(int, int)),
            need("waitpid", java.lang.foreign.FunctionDescriptor.of(int, int, pointer, int)),
            need("posix_spawnp", java.lang.foreign.FunctionDescriptor.of(int, pointer, pointer, pointer, pointer, pointer, pointer)),
            need("posix_spawn_file_actions_init", java.lang.foreign.FunctionDescriptor.of(int, pointer)),
            need("posix_spawn_file_actions_destroy", java.lang.foreign.FunctionDescriptor.of(int, pointer)),
            need("posix_spawn_file_actions_adddup2", java.lang.foreign.FunctionDescriptor.of(int, pointer, int, int)),
            need("posix_spawn_file_actions_addclose", java.lang.foreign.FunctionDescriptor.of(int, pointer, int)),
            find("posix_spawn_file_actions_addchdir_np", java.lang.foreign.FunctionDescriptor.of(int, pointer, pointer)),
        )
    }

    // a start the C library refused, carrying the errno it answered. Spelled through java.lang: a Term program
    // declares its own `Exception`
    class Refused(val code: String) : java.lang.Exception(code)

    // the errno name libuv gives a refused start, so the words are node's on every backend. A number with no name here
    // reads UNKNOWN
    fun errnoName(number: Int): String {
        val linux = System.getProperty("os.name").lowercase().contains("linux")
        return when (number) {
            1 -> "EPERM"
            2 -> "ENOENT"
            7 -> "E2BIG"
            8 -> "ENOEXEC"
            12 -> "ENOMEM"
            13 -> "EACCES"
            20 -> "ENOTDIR"
            21 -> "EISDIR"
            24 -> "EMFILE"
            26 -> "ETXTBSY"
            else -> if (linux) {
                when (number) {
                    11 -> "EAGAIN"
                    40 -> "ELOOP"
                    36 -> "ENAMETOOLONG"
                    else -> "UNKNOWN"
                }
            } else {
                when (number) {
                    35 -> "EAGAIN"
                    62 -> "ELOOP"
                    63 -> "ENAMETOOLONG"
                    else -> "UNKNOWN"
                }
            }
        }
    }

    fun call(handle: java.lang.invoke.MethodHandle, vararg arguments: Any?): Any? {
        return handle.invokeWithArguments(*arguments)
    }

    fun makePipe(arena: java.lang.foreign.Arena): IntArray {
        val fds = arena.allocate(8L, 4L)
        if (call(native.pipe, fds) as Int != 0) {
            throw IllegalStateException("pipe failed")
        }
        return kotlin.intArrayOf(fds.get(java.lang.foreign.ValueLayout.JAVA_INT, 0L), fds.get(java.lang.foreign.ValueLayout.JAVA_INT, 4L))
    }

    fun closeFd(fd: Int) {
        if (fd >= 0) {
            call(native.close, fd)
        }
    }

    // posix_spawnp the command with its three pipes wired (stdin's read end, stdout's and stderr's write ends, every
    // parent end closed in the child); the pid
    fun spawn(arena: java.lang.foreign.Arena, command: String, argumentList: List<String>, directory: String, added: Map<String, String>, pipes: List<IntArray>): Int {
        val pointer = java.lang.foreign.ValueLayout.ADDRESS
        if (directory.isNotEmpty() && !java.io.File(directory).isDirectory) {
            throw Refused("ENOENT")
        }
        val actions = arena.allocate(512L, 16L)
        call(native.actionsInit, actions)
        try {
            if (directory.isNotEmpty()) {
                val change = native.addchdir ?: throw IllegalStateException("no posix_spawn_file_actions_addchdir_np on this system")
                call(change, actions, arena.allocateFrom(directory))
            }
            call(native.adddup2, actions, pipes[0][0], 0)
            call(native.adddup2, actions, pipes[1][1], 1)
            call(native.adddup2, actions, pipes[2][1], 2)
            for (pair in pipes) {
                for (fd in pair) {
                    if (fd > 2) {
                        call(native.addclose, actions, fd)
                    }
                }
            }
            val words = kotlin.collections.listOf(command) + argumentList
            val argv = arena.allocate(8L * (words.size + 1), 8L)
            for ((index, word) in words.withIndex()) {
                argv.setAtIndex(pointer, index.toLong(), arena.allocateFrom(word))
            }
            argv.setAtIndex(pointer, words.size.toLong(), java.lang.foreign.MemorySegment.NULL)
            val environment = environmentOf(added).entries.toList()
            val envp = arena.allocate(8L * (environment.size + 1), 8L)
            for ((index, entry) in environment.withIndex()) {
                envp.setAtIndex(pointer, index.toLong(), arena.allocateFrom(entry.key + "=" + entry.value))
            }
            envp.setAtIndex(pointer, environment.size.toLong(), java.lang.foreign.MemorySegment.NULL)
            val pid = arena.allocate(4L, 4L)
            val answer = call(native.spawn, pid, arena.allocateFrom(command), actions, java.lang.foreign.MemorySegment.NULL, argv, envp) as Int
            if (answer != 0) {
                throw Refused(errnoName(answer))
            }
            return pid.get(java.lang.foreign.ValueLayout.JAVA_INT, 0L)
        } finally {
            call(native.actionsDestroy, actions)
        }
    }

    // waitpid's raw status as (code, signal): a signal's death is 128 plus its number and that number, an exit its
    // code and 0. EINTR is tried again
    fun wait(arena: java.lang.foreign.Arena, pid: Int): LongArray {
        val status = arena.allocate(4L, 4L)
        var tries = 0
        while (call(native.waitpid, pid, status, 0) as Int != pid) {
            tries += 1
            if (tries > 1000) {
                throw IllegalStateException("waitpid failed")
            }
        }
        val raw = status.get(java.lang.foreign.ValueLayout.JAVA_INT, 0L)
        val signal = raw and 0x7f
        return if (signal == 0) kotlin.longArrayOf(((raw shr 8) and 0xff).toLong(), 0L) else kotlin.longArrayOf(128L + signal, signal.toLong())
    }

    // everything the descriptor yields until it ends, then closed
    fun drain(fd: Int, sink: java.io.ByteArrayOutputStream) {
        val arena = java.lang.foreign.Arena.ofConfined()
        try {
            val buffer = arena.allocate(65536L, 8L)
            val chunk = ByteArray(65536)
            while (true) {
                val count = call(native.read, fd, buffer, 65536L) as Long
                if (count <= 0L) {
                    break
                }
                java.lang.foreign.MemorySegment.copy(buffer, java.lang.foreign.ValueLayout.JAVA_BYTE, 0L, chunk, 0, count.toInt())
                sink.write(chunk, 0, count.toInt())
            }
        } finally {
            arena.close()
            closeFd(fd)
        }
    }

    // `input` written to the descriptor, then closed. A child that exits without reading ends the write (EPIPE: the
    // JVM ignores SIGPIPE)
    fun feed(fd: Int, input: ByteArray) {
        val arena = java.lang.foreign.Arena.ofConfined()
        try {
            val buffer = arena.allocate(kotlin.comparisons.maxOf(input.size, 1).toLong(), 8L)
            java.lang.foreign.MemorySegment.copy(input, 0, buffer, java.lang.foreign.ValueLayout.JAVA_BYTE, 0L, input.size)
            var offset = 0L
            while (offset < input.size) {
                val count = call(native.write, fd, buffer.asSlice(offset), input.size - offset) as Long
                if (count <= 0L) {
                    break
                }
                offset += count
            }
        } finally {
            arena.close()
            closeFd(fd)
        }
    }

    fun run(command: String, argumentList: List<String>, input: String, directory: String, environment: Map<String, String>): WaitResult {
        val arena = java.lang.foreign.Arena.ofShared()
        try {
            val pipes = kotlin.collections.listOf(makePipe(arena), makePipe(arena), makePipe(arena))
            val pid: Int
            try {
                pid = spawn(arena, command, argumentList, directory, environment, pipes)
            } catch (cause: Throwable) {
                for (pair in pipes) {
                    for (fd in pair) {
                        closeFd(fd)
                    }
                }
                throw cause
            }
            // the parent keeps its own ends only
            closeFd(pipes[0][0])
            closeFd(pipes[1][1])
            closeFd(pipes[2][1])
            val output = java.io.ByteArrayOutputStream()
            val error = java.io.ByteArrayOutputStream()
            val readers = kotlin.collections.listOf(
                Thread { drain(pipes[1][0], output) },
                Thread { drain(pipes[2][0], error) },
                Thread { feed(pipes[0][1], input.toByteArray(Charsets.UTF_8)) },
            )
            for (reader in readers) {
                reader.start()
            }
            for (reader in readers) {
                reader.join()
            }
            val status = wait(arena, pid)
            return WaitResult(status[0], output.toByteArray(), error.toByteArray(), status[1])
        } catch (cause: Refused) {
            return WaitResult(-1L, ByteArray(0), ("spawn " + command + " " + cause.code).toByteArray(Charsets.UTF_8), 0L)
        } catch (cause: Throwable) {
            // not a refused start (an old JDK, a C library without a call): its own words
            return WaitResult(-1L, ByteArray(0), cause.toString().toByteArray(Charsets.UTF_8), 0L)
        } finally {
            arena.close()
        }
    }
}
