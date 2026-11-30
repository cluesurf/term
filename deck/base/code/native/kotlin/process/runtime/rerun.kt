// The lead for starting this same program again, for the kotlin target: the java binary (ProcessHandle's command),
// then the JVM's own arguments up to and including the main class or jar, read from ProcessHandle's argument array at
// the first word of `sun.java.command`, which names the main. Where the JVM cannot report its arguments, the java binary,
// then `-jar <jar>` or `-cp <class path> <main>` from the system properties, without the JVM's other flags. No words when
// the java binary or the main cannot be read. Fully qualified (no top-level imports) so the file can be prepended as a
// runtime prelude. Reached only through the public process/rerun API.
object rerun {
  fun lead(): MutableList<String> {
    val none = kotlin.collections.mutableListOf<String>()
    val info = ProcessHandle.current().info()
    val command = info.command().orElse("")
    if (command.isEmpty()) return none
    val words = (System.getProperty("sun.java.command") ?: "").split(" ").filter { it.isNotEmpty() }
    val main = words.firstOrNull() ?: return none
    val out = kotlin.collections.mutableListOf(command)
    val raw = info.arguments().orElse(null)
    if (raw != null) {
      val at = raw.indexOf(main)
      if (at >= 0) {
        out.addAll(raw.take(at + 1))
        return out
      }
    }
    if (main.endsWith(".jar")) {
      out.add("-jar")
      out.add(main)
    } else {
      out.add("-cp")
      out.add(System.getProperty("java.class.path") ?: "")
      out.add(main)
    }
    return out
  }
}
