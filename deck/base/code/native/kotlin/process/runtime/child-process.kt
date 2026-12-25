// minimal-shim-ok: irreducible OS pipe byte-chunk read with wall-clock deadline
// Child processes over the JDK's Foreign Function & Memory API (java.lang.foreign), calling posix_spawnp and waitpid
// of the C library as the run-wait runner (wait-runner.kt) does and for its reason: the JVM's own Process folds a
// signal death into 128 plus the number and can start no process group. Held by number, with the rules of the rust
// shim (child-process.rs). MINIMUM JDK 22. `start` spawns the command with all three streams piped, or with `attached`
// all three passed through to this process's own (nothing to read, so both streams have ended at once), or with
// `keepInput` the input passed through and the other two piped (nothing to write to), and answers the
// child's number, `refusal` then holding why it could not start in node's words (`Error: spawn <command> <code>`, the
// code the errno's name as libuv gives it, ruling 1705 3A), the empty text when it started. Each output stream is read
// to its end on a daemon thread of its own into a buffer that `line`, `anyLine` and `rest` take from, and every line a
// reader completes takes the next number of the child's count, its mark, so `anyLine` answers the lines of both streams
// in the order they arrived. A last line with no newline arrives when its stream ends. Every wait here is a poll beside
// `termSleep`, a timer of the program's loop, so the program's other jobs run while one waits on a child. `limit`
// (milliseconds, 0 or below none) ends the child with TERM, then KILL 2000 ms later, from a daemon thread that sleeps
// until then, and `group` makes the child lead a new session and process group (POSIX_SPAWN_SETSID, as node's
// `detached`), so the limit and `stop` signal the whole group. A group child not yet reaped is sent KILL, its whole
// group, from a shutdown hook, which runs at the end of the program, at `exit` (System.exit) and at a raise nothing
// caught. `wait` answers once the child has exited and both streams ended, or under a limit 500 ms after the exit (a
// grandchild may hold a pipe): its code, 128 plus the signal's number for a signal death, -2 when its limit ended it,
// -1 when it never started. The child starts with every signal at its default and none blocked, and every pipe end is
// close-on-exec, so no child holds another's stdin open. `environment` adds its entries over the inherited one less the
// names in `without`, after what `set-variable` stored as `term.env.<NAME>` and removed as `term.env-removed.<NAME>`.
// Fully qualified (no top-level imports) so the file can be prepended as a runtime prelude. Reached only through the
// public process/child API.
object childProcess {
    // what a stream has written that nobody took yet, the mark of each line in it, and whether it has ended
    class Stream {
        val bytes = java.io.ByteArrayOutputStream()
        val marks = java.util.ArrayDeque<Long>()
        var ended = false
    }

    // one child. Synchronized on itself: the reader threads' streams and the limit's thread included
    class Held {
        var started = false
        var refusal = ""
        var pid = 0
        var group = false
        var limit = 0L
        var stdin = -1
        val out = Stream()
        val err = Stream()
        var count = 0L
        // reaped: the pid is free for another process, so nothing may signal it. fired: the limit ended the child
        var reaped = false
        var fired = false
        var code = -1L
        var signal = 0L
        var exitedAt = -1L
    }

    val held = java.util.concurrent.ConcurrentHashMap<Long, Held>()
    val next = java.util.concurrent.atomic.AtomicLong(0L)

    // the pids of the group children not yet reaped, each the id of its group, taken down when this process exits
    val groups = java.util.ArrayList<Int>()
    val groupsLock = java.util.concurrent.locks.ReentrantLock()
    var hooked = false

    // the C library's functions, looked up once
    class Native(
        val pipe: java.lang.invoke.MethodHandle,
        val read: java.lang.invoke.MethodHandle,
        val write: java.lang.invoke.MethodHandle,
        val close: java.lang.invoke.MethodHandle,
        val fcntl: java.lang.invoke.MethodHandle,
        val waitpid: java.lang.invoke.MethodHandle,
        val kill: java.lang.invoke.MethodHandle,
        val spawn: java.lang.invoke.MethodHandle,
        val actionsInit: java.lang.invoke.MethodHandle,
        val actionsDestroy: java.lang.invoke.MethodHandle,
        val adddup2: java.lang.invoke.MethodHandle,
        val addchdir: java.lang.invoke.MethodHandle?,
        val attributesInit: java.lang.invoke.MethodHandle,
        val attributesDestroy: java.lang.invoke.MethodHandle,
        val setFlags: java.lang.invoke.MethodHandle,
        val setSigmask: java.lang.invoke.MethodHandle,
        val setSigdefault: java.lang.invoke.MethodHandle,
        val sigemptyset: java.lang.invoke.MethodHandle,
        val sigfillset: java.lang.invoke.MethodHandle,
    )

    val linux: Boolean by kotlin.lazy { System.getProperty("os.name").lowercase().contains("linux") }

    val native: Native by kotlin.lazy {
        val feature = Runtime.version().feature()
        if (feature < 22) {
            throw IllegalStateException("term process child needs JDK 22 or newer (the java.lang.foreign API), this is JDK " + feature)
        }
        val linker = java.lang.foreign.Linker.nativeLinker()
        val lookup = linker.defaultLookup()
        val int = java.lang.foreign.ValueLayout.JAVA_INT
        val long = java.lang.foreign.ValueLayout.JAVA_LONG
        val short = java.lang.foreign.ValueLayout.JAVA_SHORT
        val pointer = java.lang.foreign.ValueLayout.ADDRESS
        fun find(name: String, description: java.lang.foreign.FunctionDescriptor, vararg options: java.lang.foreign.Linker.Option): java.lang.invoke.MethodHandle? {
            val symbol = lookup.find(name)
            return if (symbol.isPresent) linker.downcallHandle(symbol.get(), description, *options) else null
        }
        fun need(name: String, description: java.lang.foreign.FunctionDescriptor, vararg options: java.lang.foreign.Linker.Option): java.lang.invoke.MethodHandle {
            return find(name, description, *options) ?: throw IllegalStateException("the C library has no " + name)
        }
        Native(
            need("pipe", java.lang.foreign.FunctionDescriptor.of(int, pointer)),
            need("read", java.lang.foreign.FunctionDescriptor.of(long, int, pointer, long)),
            need("write", java.lang.foreign.FunctionDescriptor.of(long, int, pointer, long)),
            need("close", java.lang.foreign.FunctionDescriptor.of(int, int)),
            // fcntl(2) is variadic: its third argument is the first variadic one
            need("fcntl", java.lang.foreign.FunctionDescriptor.of(int, int, int, int), java.lang.foreign.Linker.Option.firstVariadicArg(2)),
            need("waitpid", java.lang.foreign.FunctionDescriptor.of(int, int, pointer, int)),
            need("kill", java.lang.foreign.FunctionDescriptor.of(int, int, int)),
            need("posix_spawnp", java.lang.foreign.FunctionDescriptor.of(int, pointer, pointer, pointer, pointer, pointer, pointer)),
            need("posix_spawn_file_actions_init", java.lang.foreign.FunctionDescriptor.of(int, pointer)),
            need("posix_spawn_file_actions_destroy", java.lang.foreign.FunctionDescriptor.of(int, pointer)),
            need("posix_spawn_file_actions_adddup2", java.lang.foreign.FunctionDescriptor.of(int, pointer, int, int)),
            find("posix_spawn_file_actions_addchdir_np", java.lang.foreign.FunctionDescriptor.of(int, pointer, pointer)),
            need("posix_spawnattr_init", java.lang.foreign.FunctionDescriptor.of(int, pointer)),
            need("posix_spawnattr_destroy", java.lang.foreign.FunctionDescriptor.of(int, pointer)),
            need("posix_spawnattr_setflags", java.lang.foreign.FunctionDescriptor.of(int, pointer, short)),
            need("posix_spawnattr_setsigmask", java.lang.foreign.FunctionDescriptor.of(int, pointer, pointer)),
            need("posix_spawnattr_setsigdefault", java.lang.foreign.FunctionDescriptor.of(int, pointer, pointer)),
            need("sigemptyset", java.lang.foreign.FunctionDescriptor.of(int, pointer)),
            need("sigfillset", java.lang.foreign.FunctionDescriptor.of(int, pointer)),
        )
    }

    fun call(handle: java.lang.invoke.MethodHandle, vararg arguments: Any?): Any? {
        return handle.invokeWithArguments(*arguments)
    }

    // the errno name libuv gives a refused start, so the words are node's on every backend. A number with no name here
    // reads UNKNOWN
    fun errnoName(number: Int): String {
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

    fun closeFd(fd: Int) {
        if (fd >= 0) {
            call(native.close, fd)
        }
    }

    fun send(pid: Int, group: Boolean, signum: Int) {
        call(native.kill, if (group) -pid else pid, signum)
    }

    // a signal to a child not yet reaped, under its lock, so the child cannot be reaped between the test and the signal
    fun signalUnreaped(one: Held, signum: Int) {
        kotlin.synchronized(one) {
            if (one.started && !one.reaped) {
                send(one.pid, one.group, signum)
            }
        }
    }

    // hold a group child's pid for the shutdown hook, installing the hook the first time. A lock some other thread
    // holds while the process exits is never waited on
    fun guardGroup(pid: Int) {
        groupsLock.lock()
        try {
            if (!hooked) {
                hooked = true
                Runtime.getRuntime().addShutdownHook(java.lang.Thread {
                    if (groupsLock.tryLock()) {
                        try {
                            for (each in groups) {
                                send(each, true, 9)
                            }
                        } finally {
                            groupsLock.unlock()
                        }
                    }
                })
            }
            groups.add(pid)
        } finally {
            groupsLock.unlock()
        }
    }

    fun unguard(pid: Int) {
        groupsLock.lock()
        try {
            groups.remove(pid)
        } finally {
            groupsLock.unlock()
        }
    }

    fun environmentOf(added: Map<String, String>, without: List<String>): Map<String, String> {
        val environment = LinkedHashMap<String, String>(System.getenv())
        for (key in System.getProperties().stringPropertyNames()) {
            if (key.startsWith("term.env-removed.")) {
                environment.remove(key.removePrefix("term.env-removed."))
            } else if (key.startsWith("term.env.")) {
                environment[key.removePrefix("term.env.")] = System.getProperty(key) ?: ""
            }
        }
        // the inherited names left out first, so a name `environment` also gives is set
        for (name in without) {
            environment.remove(name)
        }
        environment.putAll(added)
        return environment
    }

    // three pipes, every end close-on-exec (F_SETFD 2, FD_CLOEXEC 1 on macOS and Linux; dup2 onto 0, 1 and 2 in the
    // child clears it there)
    fun makePipes(): List<IntArray> {
        val arena = java.lang.foreign.Arena.ofConfined()
        try {
            val made = java.util.ArrayList<IntArray>()
            for (index in 0 until 3) {
                val fds = arena.allocate(8L, 4L)
                if (call(native.pipe, fds) as Int != 0) {
                    for (pair in made) {
                        closeFd(pair[0])
                        closeFd(pair[1])
                    }
                    throw IllegalStateException("EMFILE")
                }
                val pair = kotlin.intArrayOf(fds.get(java.lang.foreign.ValueLayout.JAVA_INT, 0L), fds.get(java.lang.foreign.ValueLayout.JAVA_INT, 4L))
                call(native.fcntl, pair[0], 2, 1)
                call(native.fcntl, pair[1], 2, 1)
                made.add(pair)
            }
            return made
        } finally {
            arena.close()
        }
    }

    // posix_spawnp the command, wiring `pipes` when given: the errno it answered (0 when it started) and the pid
    fun spawn(command: String, argumentList: List<String>, directory: String, environment: Map<String, String>, group: Boolean, pipes: List<IntArray>?, keepInput: Boolean): IntArray {
        val pointer = java.lang.foreign.ValueLayout.ADDRESS
        val arena = java.lang.foreign.Arena.ofConfined()
        try {
            val actions = arena.allocate(512L, 16L)
            val attributes = arena.allocate(512L, 16L)
            call(native.actionsInit, actions)
            call(native.attributesInit, attributes)
            try {
                if (directory.isNotEmpty()) {
                    val change = native.addchdir ?: return kotlin.intArrayOf(78, 0)
                    call(change, actions, arena.allocateFrom(directory))
                }
                if (pipes != null) {
                    // with keepInput the child keeps this process's fd 0, the input pipe's ends being close-on-exec
                    if (!keepInput) {
                        call(native.adddup2, actions, pipes[0][0], 0)
                    }
                    call(native.adddup2, actions, pipes[1][1], 1)
                    call(native.adddup2, actions, pipes[2][1], 2)
                }
                val defaults = arena.allocate(128L, 8L)
                call(native.sigfillset, defaults)
                call(native.setSigdefault, attributes, defaults)
                val mask = arena.allocate(128L, 8L)
                call(native.sigemptyset, mask)
                call(native.setSigmask, attributes, mask)
                // POSIX_SPAWN_SETSIGDEF 4 and POSIX_SPAWN_SETSIGMASK 8 on both; POSIX_SPAWN_SETSID 0x400 on macOS, 0x80 on
                // Linux
                var flags = 4 or 8
                if (group) {
                    flags = flags or (if (linux) 0x80 else 0x400)
                }
                call(native.setFlags, attributes, flags.toShort())
                val words = kotlin.collections.listOf(command) + argumentList
                val argv = arena.allocate(8L * (words.size + 1), 8L)
                for ((index, word) in words.withIndex()) {
                    argv.setAtIndex(pointer, index.toLong(), arena.allocateFrom(word))
                }
                argv.setAtIndex(pointer, words.size.toLong(), java.lang.foreign.MemorySegment.NULL)
                val entries = environment.entries.toList()
                val envp = arena.allocate(8L * (entries.size + 1), 8L)
                for ((index, entry) in entries.withIndex()) {
                    envp.setAtIndex(pointer, index.toLong(), arena.allocateFrom(entry.key + "=" + entry.value))
                }
                envp.setAtIndex(pointer, entries.size.toLong(), java.lang.foreign.MemorySegment.NULL)
                val pid = arena.allocate(4L, 4L)
                val answer = call(native.spawn, pid, arena.allocateFrom(command), actions, attributes, argv, envp) as Int
                return kotlin.intArrayOf(answer, pid.get(java.lang.foreign.ValueLayout.JAVA_INT, 0L))
            } finally {
                call(native.actionsDestroy, actions)
                call(native.attributesDestroy, attributes)
            }
        } finally {
            arena.close()
        }
    }

    // read a stream to its end on a daemon thread of its own, marking each line it completes from the child's count
    fun reading(fd: Int, one: Held, error: Boolean) {
        val stream = if (error) one.err else one.out
        val reader = java.lang.Thread {
            val arena = java.lang.foreign.Arena.ofConfined()
            try {
                val buffer = arena.allocate(8192L, 8L)
                val chunk = ByteArray(8192)
                while (true) {
                    val count = call(native.read, fd, buffer, 8192L) as Long
                    if (count <= 0L) {
                        break
                    }
                    java.lang.foreign.MemorySegment.copy(buffer, java.lang.foreign.ValueLayout.JAVA_BYTE, 0L, chunk, 0, count.toInt())
                    kotlin.synchronized(one) {
                        stream.bytes.write(chunk, 0, count.toInt())
                        for (index in 0 until count.toInt()) {
                            if (chunk[index] == 10.toByte()) {
                                stream.marks.addLast(one.count)
                                one.count += 1
                            }
                        }
                    }
                }
            } finally {
                arena.close()
                closeFd(fd)
                kotlin.synchronized(one) {
                    val bytes = stream.bytes.toByteArray()
                    if (bytes.isNotEmpty() && bytes[bytes.size - 1] != 10.toByte()) {
                        stream.marks.addLast(one.count)
                        one.count += 1
                    }
                    stream.ended = true
                }
            }
        }
        reader.isDaemon = true
        reader.start()
    }

    // reap the child if it has exited, noting its code and when. Called under the child's lock
    fun poll(one: Held) {
        if (!one.started || one.exitedAt >= 0L) {
            return
        }
        val arena = java.lang.foreign.Arena.ofConfined()
        try {
            val status = arena.allocate(4L, 4L)
            // WNOHANG is 1 on macOS and Linux
            if (call(native.waitpid, one.pid, status, 1) as Int == one.pid) {
                one.reaped = true
                val raw = status.get(java.lang.foreign.ValueLayout.JAVA_INT, 0L)
                val signal = raw and 0x7f
                if (signal == 0) {
                    one.code = ((raw shr 8) and 0xff).toLong()
                    one.signal = 0L
                } else {
                    one.code = 128L + signal
                    one.signal = signal.toLong()
                }
                one.exitedAt = System.nanoTime()
                if (one.group) {
                    unguard(one.pid)
                }
            }
        } finally {
            arena.close()
        }
    }

    // whether the child is over: never started, or exited with both streams ended, or exited under a limit 500 ms ago.
    // Called under the child's lock
    fun over(one: Held): Boolean {
        if (!one.started) {
            return true
        }
        if (one.exitedAt < 0L) {
            return false
        }
        return (one.out.ended && one.err.ended) || (one.limit > 0L && (System.nanoTime() - one.exitedAt) / 1_000_000L >= 500L)
    }

    // the stream's next line with its newline, or once it has ended (or the child is over) what is left, the empty
    // text when nothing is. Null while neither is there yet
    fun takeLine(stream: Stream, done: Boolean): String? {
        val bytes = stream.bytes.toByteArray()
        val at = bytes.indexOf(10.toByte())
        if (at >= 0) {
            stream.bytes.reset()
            stream.bytes.write(bytes, at + 1, bytes.size - at - 1)
            stream.marks.pollFirst()
            return String(bytes, 0, at + 1, Charsets.UTF_8)
        }
        if (stream.ended || done) {
            stream.bytes.reset()
            stream.marks.clear()
            return String(bytes, Charsets.UTF_8)
        }
        return null
    }

    fun takeRest(stream: Stream): String {
        val bytes = stream.bytes.toByteArray()
        stream.bytes.reset()
        stream.marks.clear()
        return String(bytes, Charsets.UTF_8)
    }

    // up to `maxBytes` (or all buffered bytes when <= 0) from the stream, keeping line marks aligned
    fun takeChunk(stream: Stream, done: Boolean, maxBytes: Long): ByteArray? {
        val bytes = stream.bytes.toByteArray()
        if (bytes.isNotEmpty()) {
            val count = if (maxBytes > 0L && maxBytes < bytes.size.toLong()) maxBytes.toInt() else bytes.size
            val taken = bytes.copyOfRange(0, count)
            stream.bytes.reset()
            if (count < bytes.size) {
                stream.bytes.write(bytes, count, bytes.size - count)
            }
            for (index in 0 until count) {
                if (taken[index] == 10.toByte()) {
                    stream.marks.pollFirst()
                }
            }
            if (stream.bytes.size() == 0 && (stream.ended || done)) {
                stream.marks.clear()
            }
            return taken
        }
        if (stream.ended || done) {
            return ByteArray(0)
        }
        return null
    }

    suspend fun start(command: String, argumentList: List<String>, directory: String, environment: Map<String, String>, limit: Long, group: Boolean, attached: Boolean, without: List<String>, keepInput: Boolean): Long {
        val one = Held()
        one.group = group
        one.limit = limit
        val handle = next.incrementAndGet()
        held[handle] = one
        // a folder that is not there refuses the start as node's does, before anything is made
        if (directory.isNotEmpty() && !java.io.File(directory).isDirectory) {
            one.refusal = "Error: spawn " + command + " ENOENT"
            return handle
        }
        try {
            val shaped = environmentOf(environment, without)
            if (attached) {
                System.out.flush()
                System.err.flush()
                val answer = spawn(command, argumentList, directory, shaped, group, null, false)
                if (answer[0] != 0) {
                    one.refusal = "Error: spawn " + command + " " + errnoName(answer[0])
                    return handle
                }
                kotlin.synchronized(one) {
                    one.pid = answer[1]
                    one.out.ended = true
                    one.err.ended = true
                    one.started = true
                }
            } else {
                val pipes = makePipes()
                val answer = spawn(command, argumentList, directory, shaped, group, pipes, keepInput)
                // the child's ends are its own now
                closeFd(pipes[0][0])
                closeFd(pipes[1][1])
                closeFd(pipes[2][1])
                // with keepInput the child reads this process's input, so the input pipe reaches nothing: write and
                // close find no fd
                if (keepInput) {
                    closeFd(pipes[0][1])
                }
                if (answer[0] != 0) {
                    if (!keepInput) {
                        closeFd(pipes[0][1])
                    }
                    closeFd(pipes[1][0])
                    closeFd(pipes[2][0])
                    one.refusal = "Error: spawn " + command + " " + errnoName(answer[0])
                    return handle
                }
                kotlin.synchronized(one) {
                    one.pid = answer[1]
                    one.stdin = if (keepInput) -1 else pipes[0][1]
                    one.started = true
                }
                reading(pipes[1][0], one, false)
                reading(pipes[2][0], one, true)
            }
        } catch (cause: Throwable) {
            // not a refused start (an old JDK, a C library without a call): its own words
            one.refusal = cause.toString()
            return handle
        }
        if (group) {
            guardGroup(one.pid)
        }
        if (limit > 0L) {
            val timer = java.lang.Thread {
                java.lang.Thread.sleep(limit)
                var gone = false
                kotlin.synchronized(one) {
                    poll(one)
                    if (one.reaped) {
                        gone = true
                    } else {
                        one.fired = true
                        send(one.pid, one.group, 15)
                    }
                }
                if (!gone) {
                    java.lang.Thread.sleep(2000L)
                    signalUnreaped(one, 9)
                }
            }
            timer.isDaemon = true
            timer.start()
        }
        return handle
    }

    fun refusal(handle: Long): String {
        val one = held[handle] ?: return "no such child"
        return one.refusal
    }

    // the next line with its newline, or at the end of the stream what is left (the empty text when nothing is)
    suspend fun line(handle: Long, error: Boolean): String {
        val one = held[handle] ?: return ""
        while (true) {
            val got = kotlin.synchronized(one) {
                poll(one)
                takeLine(if (error) one.err else one.out, over(one))
            }
            if (got != null) {
                return got
            }
            termSleep(2L)
        }
    }

    // the next line of either stream, the one whose mark came first, after its stream's letter (`o` or `e`). Once both
    // have ended (or the child is over) and neither holds a line, what is left of the output, then of the error
    // stream, and at last the empty text
    suspend fun anyLine(handle: Long): String {
        val one = held[handle] ?: return ""
        while (true) {
            val got: String? = kotlin.synchronized(one) {
                poll(one)
                val done = over(one)
                val o = one.out.marks.peekFirst()
                val e = one.err.marks.peekFirst()
                val first: Boolean? = if (o == null && e == null) null else if (e == null) false else if (o == null) true else e < o
                if (first != null) {
                    (if (first) "e" else "o") + (takeLine(if (first) one.err else one.out, done) ?: "")
                } else if ((one.out.ended || done) && (one.err.ended || done)) {
                    if (one.out.bytes.size() > 0) {
                        "o" + takeRest(one.out)
                    } else if (one.err.bytes.size() > 0) {
                        "e" + takeRest(one.err)
                    } else {
                        ""
                    }
                } else {
                    null
                }
            }
            if (got != null) {
                return got
            }
            termSleep(2L)
        }
    }

    // everything left on the stream once it has ended (or the child is over)
    suspend fun rest(handle: Long, error: Boolean): String {
        val one = held[handle] ?: return ""
        while (true) {
            val got: String? = kotlin.synchronized(one) {
                poll(one)
                val stream = if (error) one.err else one.out
                if (stream.ended || over(one)) takeRest(stream) else null
            }
            if (got != null) {
                return got
            }
            termSleep(2L)
        }
    }

    suspend fun readChunk(handle: Long, error: Boolean, maximumBytes: Long, timeoutMilliseconds: Long): ByteArray {
        val one = held[handle] ?: return ByteArray(0)
        val deadline = if (timeoutMilliseconds > 0L) System.nanoTime() + timeoutMilliseconds * 1_000_000L else -1L
        while (true) {
            val got = kotlin.synchronized(one) {
                poll(one)
                takeChunk(if (error) one.err else one.out, over(one), maximumBytes)
            }
            if (got != null) {
                return got
            }
            if (deadline >= 0L && System.nanoTime() >= deadline) {
                return ByteArray(0)
            }
            termSleep(2L)
        }
    }

    fun streamEnded(handle: Long, error: Boolean): Boolean {
        val one = held[handle] ?: return true
        return kotlin.synchronized(one) {
            poll(one)
            val stream = if (error) one.err else one.out
            stream.bytes.size() == 0 && (stream.ended || over(one))
        }
    }

    // `data` written to the child's standard input. A child that exited without reading ends the write (EPIPE: the
    // JVM ignores SIGPIPE)
    suspend fun write(handle: Long, data: String) {
        val one = held[handle] ?: return
        val fd = kotlin.synchronized(one) { one.stdin }
        if (fd < 0) {
            return
        }
        val input = data.toByteArray(Charsets.UTF_8)
        if (input.isEmpty()) {
            return
        }
        val arena = java.lang.foreign.Arena.ofConfined()
        try {
            val buffer = arena.allocate(input.size.toLong(), 8L)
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
        }
    }

    fun close(handle: Long) {
        val one = held[handle] ?: return
        val fd = kotlin.synchronized(one) {
            val was = one.stdin
            one.stdin = -1
            was
        }
        closeFd(fd)
    }

    // the signal `number` (2 INT, 15 TERM, 9 KILL...), to the whole group when the child leads one. A child already
    // ended is left as it is
    fun sendSignal(handle: Long, number: Long) {
        val one = held[handle] ?: return
        kotlin.synchronized(one) {
            poll(one)
            if (one.started && one.exitedAt < 0L) {
                send(one.pid, one.group, number.toInt())
            }
        }
    }

    suspend fun wait(handle: Long): Long {
        val one = held[handle] ?: return -1L
        while (true) {
            var fd = -1
            val answer: Long? = kotlin.synchronized(one) {
                if (!one.started) {
                    -1L
                } else {
                    poll(one)
                    if (over(one)) {
                        fd = one.stdin
                        one.stdin = -1
                        if (one.fired) -2L else one.code
                    } else {
                        null
                    }
                }
            }
            if (answer != null) {
                closeFd(fd)
                return answer
            }
            termSleep(5L)
        }
    }

    fun signal(handle: Long): Long {
        val one = held[handle] ?: return 0L
        return kotlin.synchronized(one) { if (one.fired) 0L else one.signal }
    }

    // whether the child has exited, never waiting: one poll, which reaps it when it has. One that never started has
    // ended
    fun ended(handle: Long): Boolean {
        val one = held[handle] ?: return true
        return kotlin.synchronized(one) {
            if (!one.started) {
                true
            } else {
                poll(one)
                one.exitedAt >= 0L
            }
        }
    }

    // the code of an exited child, 128 plus the signal's number for a signal death, -1 for one that never started
    fun code(handle: Long): Long {
        val one = held[handle] ?: return -1L
        return kotlin.synchronized(one) { one.code }
    }

    // the signal that ended the child, 0 for none, a limit's TERM or KILL included
    fun endedSignal(handle: Long): Long {
        val one = held[handle] ?: return 0L
        return kotlin.synchronized(one) { one.signal }
    }
}
