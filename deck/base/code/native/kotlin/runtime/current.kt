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

  fun exit(code: Long): Nothing {
    System.exit(code.toInt())
    throw RuntimeException("unreachable")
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
    val name = signalName(signal) ?: return 0L
    return synchronized(this) { listening.values.count { it.first == name }.toLong() }
  }
}
