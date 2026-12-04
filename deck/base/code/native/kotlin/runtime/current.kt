// Current-process runtime for the kotlin target. Reached only through the public process API.
//
// `listen` hears INT, TERM and HUP through `sun.misc.Signal` (jdk.unsupported, still exported by every JDK the
// toolchain builds with), so a listened signal runs its handlers and does not end the program, as on node, rust and
// swift (ruling 1787). A shutdown hook would run only once the JVM is already ending, and could not tell the three
// apart.
object current {
  fun id(): Long = ProcessHandle.current().pid()

  // the program's own arguments, as on every backend. `main(args)` sees them, and an entry point may store them in
  // `given`. Without one, they are what follows the main class or jar in the JVM's own argument array
  // (`ProcessHandle`'s, after `-cp` and the other options), each argument whole. The main is the first word of the
  // launcher's line, `sun.java.command`. That line, split on spaces, was the whole answer until 2026-10-04, and an
  // argument holding a space arrived as two (guides: library/processes). It is the answer still where the JVM
  // cannot report its arguments
  @JvmStatic var given: Array<String>? = null

  fun arguments(): MutableList<String> {
    given?.let { return it.toMutableList() }
    val words = (System.getProperty("sun.java.command") ?: "").split(" ").filter { it.isNotEmpty() }
    val main = words.firstOrNull()
    val raw = ProcessHandle.current().info().arguments().orElse(null)
    val at = if (main != null && raw != null) raw.indexOf(main) else -1
    return if (at >= 0) raw!!.drop(at + 1).toMutableList() else words.drop(1).toMutableList()
  }

  fun directory(): String = System.getProperty("user.dir") ?: ""

  fun executable(): String = ProcessHandle.current().info().command().orElse("")

  // the program the user ran: the jar (or class folder) this shim was loaded from, with every link followed, the
  // empty text when it cannot be read. Never `executable`, which names the java binary, so a walk up from it finds
  // the JDK and no package root (item 1507). The shim is compiled into the program, so its code source is the
  // program's own jar, also when the runtime's jars stand beside it on `-cp`
  fun programFile(): String {
    return try {
      val location = this.javaClass.protectionDomain?.codeSource?.location ?: return ""
      java.nio.file.Paths.get(location.toURI()).toRealPath().toString()
    } catch (problem: java.lang.Exception) {
      ""
    }
  }

  // the JVM's exit runs the exit handlers (the shutdown hook `listenExit` adds). Called from one of them, the process
  // ends at once with this code, the handlers after it not run (node's `process.exit` inside an `exit` listener),
  // through halt, since System.exit from inside a shutdown hook waits on itself forever
  fun exit(code: Long): Nothing {
    if (ending) {
      System.out.flush()
      System.err.flush()
      Runtime.getRuntime().halt(code.toInt())
    }
    System.exit(code.toInt())
    throw RuntimeException("unreachable")
  }

  // the handlers of the process's normal end (`listen` of "exit"), by the number `listen` answered, in the order they
  // began; whether they have run (once) and are running now; whether a signal's default end has begun; and whether the
  // hooks that run them are set. Guarded by `this`
  private val exits = java.util.LinkedHashMap<Long, () -> Unit>()
  @Volatile private var ended = false
  @Volatile private var ending = false
  @Volatile var bySignal = false
  private var endHooked = false

  // the JVM runs its shutdown hooks on every end: the main's return, System.exit, a raise nothing caught, AND the end
  // its own TERM, INT and HUP handlers make (exit 128 plus the number). So each of those three is first heard here, the
  // handler before it kept: this marks the end as a signal's and hands the signal on, and the hook then runs nothing,
  // as node runs no `exit` listener on a signal's default end. A Term handler that listens for the signal replaces
  // this one while it listens (`listen` keeps this as the handler before it), and an exit it calls runs the handlers
  private class SignalEnd(@Volatile var prior: sun.misc.SignalHandler?) : sun.misc.SignalHandler {
    override fun handle(signal: sun.misc.Signal) {
      current.bySignal = true
      val handOn = prior
      if (handOn == null) {
        Runtime.getRuntime().halt(128 + signal.number)
        return
      }
      try {
        handOn.handle(signal)
      } catch (problem: java.lang.Exception) {
        Runtime.getRuntime().halt(128 + signal.number)
      }
    }
  }

  // every exit handler, in the order they began, once, on the shutdown hook's thread: Kotlin's module values are
  // globals, so the thread does not matter
  private fun runExits() {
    val called = synchronized(this) {
      if (ended || bySignal) return
      ended = true
      exits.values.toList()
    }
    ending = true
    for (handler in called) {
      handler()
    }
    ending = false
  }

  // the answer is the number `unlisten` takes, from the signals' count
  private fun listenExit(handler: () -> Unit): Long {
    synchronized(this) {
      last += 1
      exits[last] = handler
      if (!endHooked) {
        endHooked = true
        for (name in kotlin.collections.listOf("TERM", "INT", "HUP")) {
          try {
            val prior = before[name]
            if (prior != null) {
              before[name] = SignalEnd(prior)
            } else {
              val end = SignalEnd(null)
              end.prior = sun.misc.Signal.handle(sun.misc.Signal(name), end)
            }
          } catch (problem: java.lang.Exception) {
            // a signal the JVM does not let us hear (ignored at start, or -Xrs): its end is not ours to mark
          }
        }
        Runtime.getRuntime().addShutdownHook(Thread { runExits() })
      }
      return last
    }
  }

  // the JVM's name of a signal `listen` takes, null for any other
  private fun signalName(signal: String): String? = when (signal) {
    "terminate" -> "TERM"
    "interrupt" -> "INT"
    "hangup" -> "HUP"
    else -> null
  }

  // each handler listening, by the number `listen` answered for it: the JVM's name of its signal and the handler, in
  // the order they began; the handler each signal had before the first listen, put back once none listens; and the
  // last number given. Guarded by `this`: the JVM runs a signal's handler on a thread of its own
  private val listening = java.util.LinkedHashMap<Long, Pair<String, () -> Unit>>()
  private val before = java.util.HashMap<String, sun.misc.SignalHandler>()
  private var last = 0L

  // every handler of `name`, called after the table is let go, so a handler may listen or unlisten
  private fun heard(name: String) {
    val called = synchronized(this) { listening.values.filter { it.first == name }.map { it.second } }
    for (handler in called) {
      handler()
    }
  }

  // `signal` is one of "terminate", "interrupt", "hangup", and the answer the number `unlisten` takes. Anything else
  // is ignored and answers 0. While any handler listens for a signal, the signal no longer ends the program, as on
  // node, rust and swift (ruling 1787): a real handler through sun.misc.Signal, never a shutdown hook, which runs only
  // once the JVM is already ending
  fun listen(signal: String, handler: () -> Unit): Long {
    if (signal == "exit") return listenExit(handler)
    val name = signalName(signal) ?: return 0L
    synchronized(this) {
      if (!before.containsKey(name)) {
        before[name] = sun.misc.Signal.handle(sun.misc.Signal(name)) { heard(name) }
      }
      last += 1
      listening[last] = Pair(name, handler)
      return last
    }
  }

  // end the handler `listen` answered `id` for. Once no handler listens for its signal, the handler it had before
  // comes back (the JVM's own, which ends the program), as it was before anything listened
  fun unlisten(id: Long) {
    synchronized(this) {
      if (exits.remove(id) != null) return
      val gone = listening.remove(id) ?: return
      val name = gone.first
      if (listening.values.none { it.first == name }) {
        val prior = before.remove(name) ?: return
        sun.misc.Signal.handle(sun.misc.Signal(name), prior)
      }
    }
  }

  // how many handlers listen for `signal` now, 0 for any other name
  fun listeningCount(signal: String): Long {
    if (signal == "exit") return synchronized(this) { exits.size.toLong() }
    val name = signalName(signal) ?: return 0L
    return synchronized(this) { listening.values.count { it.first == name }.toLong() }
  }
}
